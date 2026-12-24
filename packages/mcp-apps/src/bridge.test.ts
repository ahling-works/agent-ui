import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { McpAppBridge, type MessageEventLike } from './bridge.js';
import { cloneJsonValue, parseInitializeResult, parseJsonRpcMessage } from './protocol.js';
import {
  CapabilityUnavailableError,
  DisconnectedError,
  MCP_APPS_PROTOCOL_VERSION,
  RequestTimeoutError,
  type AppEventMap,
  type AppToolCallContext,
  type CallToolResult,
  type HostCapabilities,
  type JsonObject,
} from './types.js';

// Compile-time contract: browser views can pass window/window.parent directly,
// while tests and native wrappers can inject the same minimal transport shape.
const browserTransportTypecheck = (): McpAppBridge => new McpAppBridge({
  target: window.parent,
  source: window,
  appInfo: { name: 'browser-app', version: '1.0.0' },
});
void browserTransportTypecheck;

const TYPED_TOOL_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'integer' },
    label: { type: 'string' },
    mode: { enum: ['compact', 'full'] },
    tags: { type: 'array', items: { type: 'string' } },
    nested: { type: 'object', properties: { flag: { type: 'boolean' } }, required: ['flag'] },
  },
  required: ['id', 'mode'],
  additionalProperties: false,
} as const;

// Compile-time contract: an `as const` inputSchema types the handler argument from
// the enforced subset, while an unnarrowed schema keeps the JsonObject signature.
const appToolInferenceTypecheck = (bridge: McpAppBridge): void => {
  bridge.registerAppTool({
    name: 'typed_tool',
    inputSchema: TYPED_TOOL_SCHEMA,
    handler: (arguments_) => {
      const id: number = arguments_.id;
      const mode: 'compact' | 'full' = arguments_.mode;
      const label: string | undefined = arguments_.label;
      const tags: string[] | undefined = arguments_.tags;
      const flag: boolean | undefined = arguments_.nested?.flag;
      // @ts-expect-error the inferred argument exposes only the schema properties
      void arguments_.undeclared;
      return { content: [{ type: 'text', text: `${id}${mode}${label ?? ''}${tags?.length ?? 0}${String(flag)}` }] };
    },
  });
  bridge.registerAppTool({
    name: 'untyped_tool',
    inputSchema: { type: 'object' },
    handler: (arguments_: JsonObject) => ({ content: [{ type: 'text', text: String(arguments_['id']) }] }),
  });
};
void appToolInferenceTypecheck;

type Handler = (event: MessageEventLike) => void;

function harness(options?: {
  hostCapabilities?: HostCapabilities;
  requestTimeoutMs?: number;
  allowedOrigins?: readonly string[];
  appCapabilities?: ConstructorParameters<typeof McpAppBridge>[0]['appCapabilities'];
  onTeardown?: (reason: string) => void | Promise<void>;
  maxConcurrentAppToolCalls?: number;
  maxQueuedAppToolCalls?: number;
  appToolTimeoutMs?: number;
}) {
  const sent: unknown[] = [];
  const listeners = new Set<Handler>();
  const target = { postMessage: (message: unknown) => void sent.push(message) };
  const source = {
    addEventListener: (_type: 'message', listener: Handler) => void listeners.add(listener),
    removeEventListener: (_type: 'message', listener: Handler) => void listeners.delete(listener),
  };
  const bridge = new McpAppBridge({
    target,
    source,
    appInfo: { name: 'test-app', version: '1.0.0' },
    appCapabilities: options?.appCapabilities ?? { availableDisplayModes: ['inline', 'fullscreen'] },
    ...(options?.requestTimeoutMs === undefined ? {} : {
      requestTimeoutMs: options.requestTimeoutMs,
      initializeTimeoutMs: options.requestTimeoutMs,
    }),
    ...(options?.allowedOrigins === undefined ? {} : { allowedOrigins: options.allowedOrigins }),
    ...(options?.onTeardown === undefined ? {} : { onTeardown: options.onTeardown }),
    ...(options?.maxConcurrentAppToolCalls === undefined ? {} : {
      maxConcurrentAppToolCalls: options.maxConcurrentAppToolCalls,
    }),
    ...(options?.maxQueuedAppToolCalls === undefined ? {} : {
      maxQueuedAppToolCalls: options.maxQueuedAppToolCalls,
    }),
    ...(options?.appToolTimeoutMs === undefined ? {} : {
      appToolTimeoutMs: options.appToolTimeoutMs,
    }),
  });
  const deliver = (
    data: unknown,
    event: { source?: unknown; origin?: string } = {},
  ) => listeners.forEach((listener) => listener({
    data,
    source: event.source ?? target,
    origin: event.origin ?? 'https://host.example',
  }));
  const initialize = async () => {
    const connected = bridge.connect();
    const init = sent.at(-1) as { id: number };
    deliver({
      jsonrpc: '2.0',
      id: init.id,
      result: {
        protocolVersion: MCP_APPS_PROTOCOL_VERSION,
        hostInfo: { name: 'test-host', version: '1.0.0' },
        hostCapabilities: options?.hostCapabilities ?? {
          openLinks: {}, serverTools: {}, serverResources: {}, logging: {},
          message: { text: {}, image: {} },
          updateModelContext: { text: {}, structuredContent: {} },
          downloadFile: {}, sampling: { tools: {} },
        },
        hostContext: {
          theme: 'dark',
          displayMode: 'inline',
          availableDisplayModes: ['inline', 'fullscreen'],
        },
      },
    });
    return connected;
  };
  return { bridge, sent, target, listeners, deliver, initialize };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('McpAppBridge display modes', () => {
  it('refuses a display-mode request when the host declared no availableDisplayModes (spec view MUST)', async () => {
    const h = harness();
    const pending = h.bridge.connect();
    h.deliver({
      jsonrpc: '2.0', id: 1, result: {
        protocolVersion: MCP_APPS_PROTOCOL_VERSION,
        hostInfo: { name: 'host', version: '1' },
        hostCapabilities: {},
        hostContext: { displayMode: 'inline' },
      },
    });
    await pending;
    const sentBefore = h.sent.length;
    await expect(h.bridge.requestDisplayMode('fullscreen')).rejects.toBeInstanceOf(CapabilityUnavailableError);
    expect(h.sent).toHaveLength(sentBefore);
    // A mode the app never declared is refused first.
    await expect(h.bridge.requestDisplayMode('pip')).rejects.toBeInstanceOf(CapabilityUnavailableError);
  });
});

describe('McpAppBridge initialization and transport security', () => {
  it('negotiates the stable protocol and announces initialized only after the response', async () => {
    const h = harness();
    const pending = h.bridge.connect();
    expect(h.sent).toEqual([{
      jsonrpc: '2.0',
      id: 1,
      method: 'ui/initialize',
      params: {
        appInfo: { name: 'test-app', version: '1.0.0' },
        appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
        protocolVersion: MCP_APPS_PROTOCOL_VERSION,
      },
    }]);
    h.deliver({
      jsonrpc: '2.0', id: 1, result: {
        protocolVersion: MCP_APPS_PROTOCOL_VERSION,
        hostInfo: { name: 'host', version: '1' },
        hostCapabilities: {},
        hostContext: { theme: 'dark' },
      },
    });
    await expect(pending).resolves.toMatchObject({ hostInfo: { name: 'host' } });
    expect(h.sent.at(-1)).toEqual({ jsonrpc: '2.0', method: 'ui/notifications/initialized' });
    expect(h.bridge.hostContext).toEqual({ theme: 'dark' });
  });

  it('completes the handshake with the reply Claude sends, which has keys set to undefined', async () => {
    const h = harness();
    const pending = h.bridge.connect();
    // Copied from Claude for Linux 19.56994.1 on 2026-12-24. A JSON fixture cannot hold the two undefined keys.
    h.deliver({
      result: {
        protocolVersion: '2026-01-26',
        hostCapabilities: {
          openLinks: {}, downloadFile: {},
          updateModelContext: { text: {}, image: {}, resource: {}, resourceLink: {}, structuredContent: {} },
          message: { text: {} },
          serverTools: { listChanged: false },
          serverResources: { subscribe: false, listChanged: false },
          logging: {}, experimental: { 'openai/modelContext': {} },
          sandbox: { permissions: undefined, csp: undefined },
        },
        hostInfo: { name: 'Claude', version: '1.0.0' },
        hostContext: { theme: 'dark', platform: 'desktop', availableDisplayModes: ['inline', 'fullscreen'] },
      },
      jsonrpc: '2.0',
      id: 1,
    });
    await expect(pending).resolves.toMatchObject({ hostInfo: { name: 'Claude' }, hostCapabilities: { sandbox: {} } });
    expect(h.sent.at(-1)).toEqual({ jsonrpc: '2.0', method: 'ui/notifications/initialized' });
  });

  it('requires MessageEvent.source identity and optionally an allowed origin', async () => {
    const h = harness({ allowedOrigins: ['https://host.example'] });
    const pending = h.bridge.connect();
    const response = {
      jsonrpc: '2.0', id: 1, result: {
        protocolVersion: MCP_APPS_PROTOCOL_VERSION,
        hostInfo: { name: 'host', version: '1' },
        hostCapabilities: {},
      },
    };
    h.deliver(response, { source: {}, origin: 'https://host.example' });
    h.deliver(response, { source: h.target, origin: 'https://attacker.example' });
    expect(h.bridge.state).toBe('connecting');
    h.deliver(response);
    await pending;
    expect(h.bridge.state).toBe('connected');
  });

  it('contains throwing MessageEvent fields and malformed RPC', async () => {
    const h = harness();
    const errors: Error[] = [];
    h.bridge.on('protocolError', ({ error }) => void errors.push(error));
    const pending = h.bridge.connect();
    const hostile = Object.defineProperty({ source: h.target, origin: 'https://host.example' }, 'data', {
      get: () => { throw new Error('boom'); },
    }) as MessageEventLike;
    expect(() => [...h.listeners].forEach((listener) => listener(hostile))).not.toThrow();
    h.deliver({ jsonrpc: '2.0', method: 'bad', params: [] });
    expect(errors).toHaveLength(2);
    h.deliver({
      jsonrpc: '2.0', id: 1, result: {
        protocolVersion: MCP_APPS_PROTOCOL_VERSION,
        hostInfo: { name: 'host', version: '1' }, hostCapabilities: {},
      },
    });
    await pending;
  });
});

describe('request correlation and capabilities', () => {
  it('correlates concurrent results and preserves structured tool data', async () => {
    const h = harness();
    await h.initialize();
    h.sent.length = 0;
    const tool = h.bridge.callTool('refresh', { page: 2 });
    const resource = h.bridge.readResource('ui://test/resource');
    expect(h.sent).toEqual([
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'refresh', arguments: { page: 2 } } },
      { jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'ui://test/resource' } },
    ]);
    h.deliver({ jsonrpc: '2.0', id: 3, result: { contents: [{ uri: 'ui://test/resource', text: 'x' }] } });
    h.deliver({
      jsonrpc: '2.0', id: 2, result: {
        content: [{ type: 'text', text: 'summary' }],
        structuredContent: { rows: [1, 2] },
        _meta: { privateCursor: 'next' },
      },
    });
    await expect(resource).resolves.toEqual({ contents: [{ uri: 'ui://test/resource', text: 'x' }] });
    await expect(tool).resolves.toMatchObject({
      structuredContent: { rows: [1, 2] },
      _meta: { privateCursor: 'next' },
    });
  });

  it('rejects JSON-RPC errors, timeouts, and pending work on disconnect', async () => {
    vi.useFakeTimers();
    const h = harness({ requestTimeoutMs: 50 });
    const connecting = h.bridge.connect();
    h.deliver({
      jsonrpc: '2.0', id: 1, result: {
        protocolVersion: MCP_APPS_PROTOCOL_VERSION,
        hostInfo: { name: 'host', version: '1' },
        hostCapabilities: { serverTools: {} },
      },
    });
    await connecting;
    const denied = h.bridge.callTool('denied');
    h.deliver({ jsonrpc: '2.0', id: 2, error: { code: -32000, message: 'Policy denied' } });
    await expect(denied).rejects.toEqual(expect.objectContaining({ code: -32000, message: 'Policy denied' }));

    const timedOut = h.bridge.callTool('slow');
    const timedOutAssertion = expect(timedOut).rejects.toBeInstanceOf(RequestTimeoutError);
    await vi.advanceTimersByTimeAsync(50);
    await timedOutAssertion;

    const abandoned = h.bridge.callTool('abandoned');
    h.bridge.disconnect();
    await expect(abandoned).rejects.toBeInstanceOf(DisconnectedError);
  });

  it('fails closed when a host capability was not negotiated', async () => {
    const h = harness({ hostCapabilities: {} });
    await h.initialize();
    await expect(h.bridge.callTool('refresh')).rejects.toBeInstanceOf(CapabilityUnavailableError);
    await expect(h.bridge.openLink('https://example.test')).rejects.toBeInstanceOf(CapabilityUnavailableError);
    expect(() => h.bridge.log('info', 'test')).toThrow(CapabilityUnavailableError);
    await expect(h.bridge.sendMessage('test')).rejects.toBeInstanceOf(CapabilityUnavailableError);
  });

  it('keeps a superseded initialize attempt from owning a later connection', async () => {
    const h = harness();
    const first = h.bridge.connect();
    h.bridge.disconnect('retry');
    const second = h.bridge.connect();
    await expect(first).rejects.toBeInstanceOf(DisconnectedError);
    h.deliver({ jsonrpc: '2.0', id: 2, result: {
      protocolVersion: MCP_APPS_PROTOCOL_VERSION,
      hostInfo: { name: 'host', version: '1' },
      hostCapabilities: {},
    } });
    await expect(second).resolves.toMatchObject({ hostInfo: { name: 'host' } });
    expect(h.bridge.state).toBe('connected');
  });
});

describe('stable MCP Apps interaction surface', () => {
  it('ingests tool input/result/cancelled and merges host context changes', async () => {
    const h = harness();
    await h.initialize();
    const seen: Array<[keyof AppEventMap, unknown]> = [];
    h.bridge.on('toolInputPartial', (value) => void seen.push(['toolInputPartial', value]));
    h.bridge.on('toolInput', (value) => void seen.push(['toolInput', value]));
    h.bridge.on('toolResult', (value) => void seen.push(['toolResult', value]));
    h.bridge.on('toolCancelled', (value) => void seen.push(['toolCancelled', value]));
    const protocolErrors: Error[] = [];
    h.bridge.on('protocolError', ({ error }) => void protocolErrors.push(error));
    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: {} });
    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/tool-input-partial', params: { arguments: { q: 'hel' } } });
    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: { q: 'hello' } } });
    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: {
      content: [{ type: 'text', text: 'ok' }], structuredContent: { value: 42 },
    } });
    h.deliver({ jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: [false, null] } });
    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/tool-cancelled', params: { reason: 'user' } });
    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: {} });
    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/tool-cancelled', params: {} });
    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: {
      displayMode: 'fullscreen', locale: 'de-DE',
    } });
    expect(seen).toEqual([
      ['toolInputPartial', { arguments: { q: 'hel' } }],
      ['toolInput', { arguments: { q: 'hello' } }],
      ['toolResult', { content: [{ type: 'text', text: 'ok' }], structuredContent: { value: 42 } }],
      ["toolResult", { content: [], structuredContent: [false, null] }],
      ['toolCancelled', { reason: 'user' }],
      ['toolInput', {}],
      ['toolCancelled', {}],
    ]);
    expect(h.bridge.hostContext).toMatchObject({ theme: 'dark', displayMode: 'fullscreen', locale: 'de-DE' });
    expect(protocolErrors).toEqual([]);
  });

  it('sends message/context/link/display/size/log methods and honors actual display mode', async () => {
    const h = harness();
    await h.initialize();
    h.sent.length = 0;
    const message = h.bridge.sendMessage('Continue with selection B');
    h.deliver({ jsonrpc: '2.0', id: 2, result: { isError: true, reason: 'blocked' } });
    await expect(message).resolves.toMatchObject({ isError: true, reason: 'blocked' });
    const context = h.bridge.updateModelContext({
      content: [{ type: 'text', text: 'Selected B' }],
      structuredContent: { selected: 'B' },
    });
    h.deliver({ jsonrpc: '2.0', id: 3, result: { _meta: { trace: 'safe' } } });
    await context;
    const link = h.bridge.openLink('https://example.test/path');
    h.deliver({ jsonrpc: '2.0', id: 4, result: { isError: false } });
    await expect(link).resolves.toMatchObject({ isError: false });
    const display = h.bridge.requestDisplayMode('fullscreen');
    h.deliver({ jsonrpc: '2.0', id: 5, result: { mode: 'inline' } });
    await expect(display).resolves.toBe('inline');
    // The host declared inline and fullscreen only; pip is the app's to
    // declare but the host's to refuse up front.
    await expect(h.bridge.requestDisplayMode('pip')).rejects.toBeInstanceOf(CapabilityUnavailableError);
    h.bridge.reportSize(480, 320);
    h.bridge.reportSize(480, 320);
    h.bridge.log('info', { event: 'ready' }, 'app');

    expect(h.sent).toContainEqual({
      jsonrpc: '2.0', id: 2, method: 'ui/message',
      params: { role: 'user', content: [{ type: 'text', text: 'Continue with selection B' }] },
    });
    expect(h.sent).toContainEqual({
      jsonrpc: '2.0', id: 3, method: 'ui/update-model-context',
      params: { content: [{ type: 'text', text: 'Selected B' }], structuredContent: { selected: 'B' } },
    });
    expect(h.sent).toContainEqual({
      jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 480, height: 320 },
    });
    expect(h.sent.filter((message) =>
      (message as { method?: string }).method === 'ui/notifications/size-changed')).toHaveLength(1);
  });

  it('normalizes non-Error abort reasons before sending and during a request', async () => {
    const h = harness();
    await h.initialize();
    h.sent.length = 0;
    await expect(h.bridge.ping({ signal: AbortSignal.abort('already stopped') }))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(h.sent).toHaveLength(0);

    const controller = new AbortController();
    const pending = h.bridge.ping({ signal: controller.signal });
    controller.abort('stop');
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });

    const failure = new Error('stop');
    await expect(h.bridge.ping({ signal: AbortSignal.abort(failure) })).rejects.toBe(failure);
  });

  it.each([
    { interim: 'inline', applied: 'fullscreen' },
    { interim: 'fullscreen', applied: 'inline' },
  ] as const)('applies a late $applied confirmation after a $interim context update', async ({ interim, applied }) => {
    const h = harness();
    await h.initialize();
    const controller = new AbortController();
    const pending = h.bridge.requestDisplayMode(applied, { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });

    h.deliver({
      jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { displayMode: interim, theme: 'light' },
    });
    expect(h.bridge.hostContext).toMatchObject({ displayMode: interim, theme: 'light' });

    h.deliver({ jsonrpc: '2.0', id: 2, result: { mode: applied } });
    expect(h.bridge.hostContext).toMatchObject({ displayMode: applied, theme: 'light' });

    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { displayMode: interim } });
    expect(h.bridge.hostContext).toMatchObject({ displayMode: interim, theme: 'light' });
  });

  it.each([
    {
      order: 'in request order',
      replies: [{ id: 2, mode: 'fullscreen' }, { id: 3, mode: 'inline' }],
      modes: ['fullscreen', 'inline'],
    },
    {
      order: 'after a concurrent request was declined',
      replies: [{ id: 3, mode: 'inline' }, { id: 2, mode: 'fullscreen' }],
      modes: ['inline', 'fullscreen'],
    },
    {
      order: 'when the host confirms inline last',
      replies: [{ id: 3, mode: 'fullscreen' }, { id: 2, mode: 'inline' }],
      modes: ['fullscreen', 'inline'],
    },
  ])('reconciles interrupted display replies $order', async ({ replies, modes }) => {
    const h = harness();
    await h.initialize();
    const controller = new AbortController();
    const signal = controller.signal;
    const expand = h.bridge.requestDisplayMode('fullscreen', { signal });
    const collapse = h.bridge.requestDisplayMode('inline', { signal });
    controller.abort();
    await expect(expand).rejects.toMatchObject({ name: 'AbortError' });
    await expect(collapse).rejects.toMatchObject({ name: 'AbortError' });

    const received = replies.map(({ id, mode }) => {
      h.deliver({ jsonrpc: '2.0', id, result: { mode } });
      return h.bridge.hostContext?.displayMode;
    });
    expect(received).toEqual(modes);
  });

  it('gates message/context modalities, downloads, and sampling tools', async () => {
    const h = harness({ hostCapabilities: {
      message: { text: {} },
      updateModelContext: { text: {} },
      downloadFile: {},
      sampling: {},
    } });
    await h.initialize();
    await expect(h.bridge.sendMessage([{ type: 'image', data: 'eA==', mimeType: 'image/png' }]))
      .rejects.toBeInstanceOf(CapabilityUnavailableError);
    await expect(h.bridge.updateModelContext({ structuredContent: { selected: true } }))
      .rejects.toBeInstanceOf(CapabilityUnavailableError);
    await expect(h.bridge.downloadFile([{ type: 'text', text: 'no' }]))
      .rejects.toThrow(/resource/i);
    await expect(h.bridge.createSamplingMessage({ messages: [{ role: 'user', content: { type: 'text', text: 'hi' } }], maxTokens: 32, tools: [] }))
      .rejects.toBeInstanceOf(CapabilityUnavailableError);

    const download = h.bridge.downloadFile([{ type: 'resource_link', name: 'file', uri: 'https://example.test/file' }]);
    h.deliver({ jsonrpc: '2.0', id: 2, result: { isError: false } });
    await expect(download).resolves.toMatchObject({ isError: false });
    const sampling = h.bridge.createSamplingMessage({ messages: [{ role: 'user', content: { type: 'text', text: 'hi' } }], maxTokens: 32 });
    h.deliver({ jsonrpc: '2.0', id: 3, result: { role: 'assistant', content: { type: 'text', text: 'ok' }, model: 'test' } });
    await expect(sampling).resolves.toMatchObject({ role: 'assistant', model: 'test' });
  });

  it('waits for a person and a model when sampling, long past the ordinary request timeout', async () => {
    const h = harness({ hostCapabilities: { sampling: {} } });
    await h.initialize();
    vi.useFakeTimers();
    try {
      const sampling = h.bridge.createSamplingMessage({ messages: [{ role: 'user', content: { type: 'text', text: 'hi' } }], maxTokens: 32 });
      await vi.advanceTimersByTimeAsync(119_000);
      h.deliver({ jsonrpc: '2.0', id: 2, result: { role: 'assistant', content: { type: 'text', text: 'ok' }, model: 'test' } });
      await expect(sampling).resolves.toMatchObject({ model: 'test' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('validates required standard fields on outbound content blocks', async () => {
    const h = harness({ hostCapabilities: {
      message: { text: {}, image: {}, audio: {}, resource: {}, resourceLink: {} },
      updateModelContext: { text: {}, resource: {} },
      downloadFile: {},
    } });
    await h.initialize();
    await expect(h.bridge.sendMessage([{ type: 'text' }])).rejects.toThrow(/\.text/i);
    await expect(h.bridge.sendMessage([{ type: 'image', data: 'not-base64', mimeType: 'image/png' }]))
      .rejects.toThrow(/base64/i);
    await expect(h.bridge.sendMessage([{ type: 'audio', data: 'eA==' }]))
      .rejects.toThrow(/mimeType/i);
    await expect(h.bridge.sendMessage([{ type: 'resource_link', uri: 'https://example.test/file' }]))
      .rejects.toThrow(/name/i);
    await expect(h.bridge.updateModelContext({ content: [{
      type: 'resource', resource: { uri: 'https://example.test/data', text: 'x', blob: 'eA==' },
    }] })).rejects.toThrow(/exactly one/i);
    await expect(h.bridge.downloadFile([{ type: 'resource_link', name: 'file', uri: 'relative' }]))
      .rejects.toThrow(/absolute URI/i);

    const message = h.bridge.sendMessage([{ type: 'image', data: 'eA==', mimeType: 'image/png' }]);
    h.deliver({ jsonrpc: '2.0', id: 2, result: {} });
    await expect(message).resolves.toEqual({});
    const context = h.bridge.updateModelContext({ content: [{
      type: 'resource', resource: { uri: 'https://example.test/data', text: '' },
    }] });
    h.deliver({ jsonrpc: '2.0', id: 3, result: { _meta: { trace: 'ok' } } });
    await expect(context).resolves.toBeUndefined();
  });

  it('accepts standard empty results carrying _meta', async () => {
    const h = harness();
    await h.initialize();
    const ping = h.bridge.ping();
    h.deliver({ jsonrpc: '2.0', id: 2, result: { _meta: { traceId: 'abc' } } });
    await expect(ping).resolves.toBeUndefined();
  });

  it('serves app tools over host requests and advertises list changes', async () => {
    const h = harness();
    h.bridge.registerAppTool({
      name: 'select_row',
      description: 'Select a row',
      inputSchema: { type: 'object' },
      handler: async (arguments_) => ({
        content: [{ type: 'text', text: `selected ${String(arguments_['id'])}` }],
        structuredContent: { selected: arguments_['id'] ?? null },
      }),
    });
    const connected = h.bridge.connect();
    expect(h.sent[0]).toMatchObject({ params: { appCapabilities: { tools: { listChanged: true } } } });
    h.deliver({
      jsonrpc: '2.0', id: 1, result: {
        protocolVersion: MCP_APPS_PROTOCOL_VERSION,
        hostInfo: { name: 'host', version: '1' }, hostCapabilities: {},
      },
    });
    await connected;
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'list', method: 'tools/list', params: {} });
    expect(h.sent[0]).toMatchObject({ id: 'list', result: { tools: [{ name: 'select_row' }] } });
    h.deliver({ jsonrpc: '2.0', id: 'call', method: 'tools/call', params: { name: 'select_row', arguments: { id: 7 } } });
    await vi.waitFor(() => expect(h.sent).toContainEqual({
      jsonrpc: '2.0', id: 'call', result: {
        content: [{ type: 'text', text: 'selected 7' }],
        structuredContent: { selected: 7 },
      },
    }));
  });

  it('validates advertised app-tool input and output schemas', async () => {
    const h = harness();
    const handler = vi.fn(async () => ({
      content: [{ type: 'text', text: 'bad output' }] as const,
      structuredContent: { selected: 'not-a-number' },
    }));
    h.bridge.registerAppTool({
      name: 'validated',
      inputSchema: {
        type: 'object', properties: { id: { type: 'integer' } }, required: ['id'], additionalProperties: false,
      },
      outputSchema: {
        type: 'object', properties: { selected: { type: 'integer' } }, required: ['selected'], additionalProperties: false,
      },
      handler,
    });
    await h.initialize();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'bad-input', method: 'tools/call', params: {
      name: 'validated', arguments: { id: '7' },
    } });
    await vi.waitFor(() => expect(h.sent).toContainEqual(expect.objectContaining({
      id: 'bad-input', error: expect.objectContaining({ code: -32602 }),
    })));
    expect(handler).not.toHaveBeenCalled();
    h.deliver({ jsonrpc: '2.0', id: 'bad-output', method: 'tools/call', params: {
      name: 'validated', arguments: { id: 7 },
    } });
    await vi.waitFor(() => expect(h.sent).toContainEqual(expect.objectContaining({
      id: 'bad-output', error: expect.objectContaining({ code: -32603 }),
    })));
    expect(handler).toHaveBeenCalledOnce();
    expect(() => h.bridge.registerAppTool({
      name: 'unsupported', inputSchema: { type: 'object', patternProperties: {} },
      handler: () => ({ content: [] }),
    })).toThrow(/unsupported JSON Schema keyword/i);
    expect(() => h.bridge.registerAppTool({
      name: 'non_object_input', inputSchema: { type: 'string' },
      handler: () => ({ content: [] }),
    })).toThrow(/inputSchema top-level type must be object/i);
    expect(() => h.bridge.registerAppTool({
      name: 'non_object_output', inputSchema: { type: 'object' }, outputSchema: { type: 'array' },
      handler: () => ({ content: [] }),
    })).toThrow(/outputSchema top-level type must be object/i);
  });

  it('bounds app-tool flooding with fixed active and queued capacity', async () => {
    const h = harness({ maxConcurrentAppToolCalls: 2, maxQueuedAppToolCalls: 2 });
    const releases: Array<() => void> = [];
    const started: number[] = [];
    const signals: AbortSignal[] = [];
    const diagnostics: AppEventMap['appToolDiagnostic'][] = [];
    h.bridge.on('appToolDiagnostic', (detail) => void diagnostics.push(detail));
    h.bridge.registerAppTool({
      name: 'bounded',
      inputSchema: { type: 'object' },
      handler: (arguments_, context) => new Promise((resolve) => {
        started.push(arguments_['index'] as number);
        if (context) signals.push(context.signal);
        releases.push(() => resolve({ content: [{ type: 'text', text: 'ok' }] }));
      }),
    });
    await h.initialize();
    h.sent.length = 0;

    for (let index = 0; index < 5; index += 1) {
      h.deliver({
        jsonrpc: '2.0',
        id: `call-${index}`,
        method: 'tools/call',
        params: { name: 'bounded', arguments: { index, secret: `private-${index}` } },
      });
    }

    expect(started).toEqual([0, 1]);
    expect(signals[0]).not.toBe(signals[1]);
    expect(h.sent).toContainEqual({
      jsonrpc: '2.0',
      id: 'call-4',
      error: { code: -32000, message: 'App tool capacity is exhausted.' },
    });
    expect(diagnostics).toEqual([{
      toolName: 'bounded',
      outcome: 'rejected',
      reason: 'capacity',
      activeCalls: 2,
      queuedCalls: 2,
    }]);
    expect(JSON.stringify(diagnostics)).not.toContain('private-');

    releases[0]?.();
    await vi.waitFor(() => expect(started).toEqual([0, 1, 2]));
    releases[1]?.();
    await vi.waitFor(() => expect(started).toEqual([0, 1, 2, 3]));
    releases[2]?.();
    releases[3]?.();
    await vi.waitFor(() => expect(h.sent.filter((message) =>
      (message as { result?: unknown }).result !== undefined)).toHaveLength(4));
  });

  it('aborts active and queued app tools during teardown and fences late completion', async () => {
    const h = harness({ maxConcurrentAppToolCalls: 1, maxQueuedAppToolCalls: 2 });
    let release!: (value: { content: readonly [{ type: 'text'; text: string }] }) => void;
    let activeSignal: AbortSignal | undefined;
    const handler = vi.fn((_arguments: JsonObject, context?: { signal: AbortSignal }) =>
      new Promise<{ content: readonly [{ type: 'text'; text: string }] }>((resolve) => {
        activeSignal = context?.signal;
        release = resolve;
      }));
    const diagnostics: AppEventMap['appToolDiagnostic'][] = [];
    h.bridge.on('appToolDiagnostic', (detail) => void diagnostics.push(detail));
    h.bridge.registerAppTool({ name: 'slow', inputSchema: { type: 'object' }, handler });
    await h.initialize();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'active', method: 'tools/call', params: {
      name: 'slow', arguments: { secret: 'active-secret' },
    } });
    h.deliver({ jsonrpc: '2.0', id: 'queued', method: 'tools/call', params: {
      name: 'slow', arguments: { secret: 'queued-secret' },
    } });

    expect(handler).toHaveBeenCalledOnce();
    h.deliver({ jsonrpc: '2.0', id: 'teardown', method: 'ui/resource-teardown', params: {} });
    await vi.waitFor(() => expect(h.sent).toContainEqual({ jsonrpc: '2.0', id: 'teardown', result: {} }));
    expect(activeSignal?.aborted).toBe(true);
    expect(handler).toHaveBeenCalledOnce();
    expect(diagnostics.map(({ outcome, reason }) => ({ outcome, reason }))).toEqual([
      { outcome: 'cancelled', reason: 'teardown' },
      { outcome: 'cancelled', reason: 'teardown' },
    ]);
    expect(JSON.stringify(diagnostics)).not.toMatch(/active-secret|queued-secret/u);

    release({ content: [{ type: 'text', text: 'late' }] });
    await Promise.resolve();
    await Promise.resolve();
    expect(h.sent.some((message) =>
      (message as { id?: unknown }).id === 'active' ||
      (message as { id?: unknown }).id === 'queued')).toBe(false);
  });

  it('cancels app tools on disconnect and ignores handlers that finish late', async () => {
    const h = harness({ maxConcurrentAppToolCalls: 1, maxQueuedAppToolCalls: 1 });
    let release!: (value: { content: readonly [{ type: 'text'; text: string }] }) => void;
    let signal: AbortSignal | undefined;
    h.bridge.registerAppTool({
      name: 'disconnecting',
      inputSchema: { type: 'object' },
      handler: (_arguments, context) => {
        signal = context?.signal;
        return new Promise((resolve) => { release = resolve; });
      },
    });
    await h.initialize();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'call', method: 'tools/call', params: {
      name: 'disconnecting', arguments: {},
    } });
    h.bridge.disconnect();
    expect(signal?.aborted).toBe(true);
    release({ content: [{ type: 'text', text: 'late' }] });
    await Promise.resolve();
    await Promise.resolve();
    expect(h.sent).toEqual([]);
  });

  it('retains abort-ignoring handlers against the concurrency limit after reconnect', async () => {
    const h = harness({ maxConcurrentAppToolCalls: 1, maxQueuedAppToolCalls: 0 });
    const releases: Array<() => void> = [];
    const started: string[] = [];
    h.bridge.registerAppTool({
      name: 'slow',
      inputSchema: { type: 'object' },
      handler: (arguments_) => new Promise((resolve) => {
        started.push(arguments_['id'] as string);
        releases.push(() => resolve({ content: [{ type: 'text', text: 'late' }] }));
      }),
    });
    await h.initialize();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'first', method: 'tools/call', params: {
      name: 'slow', arguments: { id: 'first' },
    } });
    h.bridge.disconnect();
    await h.initialize();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'second', method: 'tools/call', params: {
      name: 'slow', arguments: { id: 'second' },
    } });

    expect(started).toEqual(['first']);
    expect(h.sent).toContainEqual({
      jsonrpc: '2.0',
      id: 'second',
      error: { code: -32000, message: 'App tool capacity is exhausted.' },
    });
    releases[0]?.();
    await Promise.resolve();
    await Promise.resolve();
  });

  it('reports handler rejection without retaining arguments or error text', async () => {
    const h = harness();
    const diagnostics: AppEventMap['appToolDiagnostic'][] = [];
    h.bridge.on('appToolDiagnostic', (detail) => void diagnostics.push(detail));
    h.bridge.registerAppTool({
      name: 'rejecting',
      inputSchema: { type: 'object' },
      handler: async () => { throw new Error('private-handler-detail'); },
    });
    await h.initialize();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'rejected', method: 'tools/call', params: {
      name: 'rejecting', arguments: { secret: 'private-argument' },
    } });

    await vi.waitFor(() => expect(h.sent).toContainEqual({
      jsonrpc: '2.0',
      id: 'rejected',
      error: { code: -32603, message: 'App tool failed.' },
    }));
    expect(diagnostics).toEqual([{
      toolName: 'rejecting',
      outcome: 'failed',
      reason: 'handler-error',
      activeCalls: 1,
      queuedCalls: 0,
    }]);
    expect(JSON.stringify(diagnostics)).not.toMatch(/private-handler-detail|private-argument/u);
  });

  it('awaits teardown, replies, detaches, and exposes the reason', async () => {
    let released = false;
    const h = harness({ onTeardown: async () => { released = true; } });
    await h.initialize();
    const reasons: string[] = [];
    h.bridge.on('teardown', ({ reason }) => void reasons.push(reason));
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 99, method: 'ui/resource-teardown', params: { reason: 'host closed card' } });
    await vi.waitFor(() => expect(h.sent).toContainEqual({ jsonrpc: '2.0', id: 99, result: {} }));
    expect(released).toBe(true);
    expect(reasons).toEqual(['host closed card']);
    expect(h.bridge.state).toBe('idle');
    expect(h.listeners.size).toBe(0);
  });

  it('rejects reconnect while asynchronous teardown owns the transport', async () => {
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => { release = resolve; });
    const h = harness({ onTeardown: () => blocked });
    await h.initialize();
    h.deliver({ jsonrpc: '2.0', id: 99, method: 'ui/resource-teardown', params: {} });
    expect(h.bridge.state).toBe('tearing-down');
    await expect(h.bridge.connect()).rejects.toBeInstanceOf(DisconnectedError);
    h.bridge.disconnect();
    expect(h.bridge.state).toBe('tearing-down');
    await expect(h.bridge.connect()).rejects.toBeInstanceOf(DisconnectedError);
    release();
    await vi.waitFor(() => expect(h.bridge.state).toBe('idle'));
  });
});

describe('app-tool registry ergonomics', () => {
  it('serves a schema-typed handler and exposes the public definitions', async () => {
    const h = harness();
    h.bridge.registerAppTool({
      name: 'typed_tool',
      description: 'Typed registration',
      inputSchema: TYPED_TOOL_SCHEMA,
      outputSchema: { type: 'object', properties: { echoed: { type: 'string' } }, required: ['echoed'] },
      annotations: { readOnlyHint: true },
      handler: (arguments_) => ({
        content: [{ type: 'text', text: `${arguments_.id}:${arguments_.mode}` }],
        structuredContent: { echoed: `${arguments_.id}:${arguments_.mode}` },
      }),
    });
    expect(h.bridge.appTools).toEqual([{
      name: 'typed_tool',
      description: 'Typed registration',
      inputSchema: TYPED_TOOL_SCHEMA,
      outputSchema: { type: 'object', properties: { echoed: { type: 'string' } }, required: ['echoed'] },
      annotations: { readOnlyHint: true },
    }]);
    await h.initialize();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'typed', method: 'tools/call', params: {
      name: 'typed_tool', arguments: { id: 7, mode: 'compact' },
    } });
    await vi.waitFor(() => expect(h.sent).toContainEqual({
      jsonrpc: '2.0',
      id: 'typed',
      result: { content: [{ type: 'text', text: '7:compact' }], structuredContent: { echoed: '7:compact' } },
    }));
  });

  it('clears every app tool with a single list-changed notification', async () => {
    const h = harness();
    h.bridge.registerAppTool({ name: 'first', inputSchema: { type: 'object' }, handler: () => ({ content: [] }) });
    h.bridge.registerAppTool({ name: 'second', inputSchema: { type: 'object' }, handler: () => ({ content: [] }) });
    expect(h.bridge.appTools.map(({ name }) => name)).toEqual(['first', 'second']);
    await h.initialize();
    h.sent.length = 0;

    h.bridge.unregisterAllAppTools();
    expect(h.sent).toEqual([{ jsonrpc: '2.0', method: 'notifications/tools/list_changed' }]);
    expect(h.bridge.appTools).toEqual([]);
    h.bridge.unregisterAllAppTools();
    expect(h.sent).toHaveLength(1);
    h.deliver({ jsonrpc: '2.0', id: 'list', method: 'tools/list', params: {} });
    expect(h.sent.at(-1)).toEqual({ jsonrpc: '2.0', id: 'list', result: { tools: [] } });
  });

  it('stays quiet when clearing app tools before the host negotiated list changes', () => {
    const h = harness();
    h.bridge.registerAppTool({ name: 'first', inputSchema: { type: 'object' }, handler: () => ({ content: [] }) });
    h.sent.length = 0;
    h.bridge.unregisterAllAppTools();
    expect(h.sent).toEqual([]);
    expect(h.bridge.appTools).toEqual([]);
  });

  it('frees the concurrency slot when a call times out, even if its handler never settles', async () => {
    vi.useFakeTimers();
    const h = harness({ requestTimeoutMs: 200, appToolTimeoutMs: 40, maxConcurrentAppToolCalls: 1 });
    h.bridge.registerAppTool({
      name: 'hangs',
      inputSchema: { type: 'object' },
      handler: () => new Promise<CallToolResult>(() => {}),
    });
    h.bridge.registerAppTool({
      name: 'quick',
      inputSchema: { type: 'object' },
      handler: () => ({ content: [{ type: 'text', text: 'done' }] }),
    });
    await h.initialize();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'a', method: 'tools/call', params: { name: 'hangs', arguments: {} } });
    await vi.advanceTimersByTimeAsync(40);
    expect(h.sent).toEqual([{ jsonrpc: '2.0', id: 'a', error: { code: -32001, message: 'App tool timed out.' } }]);
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'b', method: 'tools/call', params: { name: 'quick', arguments: {} } });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.sent).toEqual([{ jsonrpc: '2.0', id: 'b', result: { content: [{ type: 'text', text: 'done' }] } }]);
  });

  it('times out an overrunning handler, fences its late result, and keeps arguments private', async () => {
    vi.useFakeTimers();
    const h = harness({ requestTimeoutMs: 200, appToolTimeoutMs: 40 });
    let release!: (value: CallToolResult) => void;
    let signal: AbortSignal | undefined;
    const diagnostics: AppEventMap['appToolDiagnostic'][] = [];
    h.bridge.on('appToolDiagnostic', (detail) => void diagnostics.push(detail));
    h.bridge.registerAppTool({
      name: 'overrunning',
      inputSchema: { type: 'object' },
      handler: (_arguments: JsonObject, context?: AppToolCallContext) =>
        new Promise<CallToolResult>((resolve) => {
          signal = context?.signal;
          release = resolve;
        }),
    });
    await h.initialize();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'overrun', method: 'tools/call', params: {
      name: 'overrunning', arguments: { secret: 'private-argument' },
    } });

    await vi.advanceTimersByTimeAsync(39);
    expect(h.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(h.sent).toEqual([{
      jsonrpc: '2.0',
      id: 'overrun',
      error: { code: -32001, message: 'App tool timed out.' },
    }]);
    expect(signal?.aborted).toBe(true);
    expect(diagnostics).toEqual([{
      toolName: 'overrunning',
      outcome: 'failed',
      reason: 'timeout',
      activeCalls: 1,
      queuedCalls: 0,
    }]);
    expect(JSON.stringify(diagnostics)).not.toContain('private-argument');

    release({ content: [{ type: 'text', text: 'late' }] });
    await Promise.resolve();
    await Promise.resolve();
    expect(h.sent).toHaveLength(1);
  });

  it('defaults the app-tool budget to the request timeout and bounds it', async () => {
    expect(() => harness({ appToolTimeoutMs: 300_001 })).toThrow(/timeout must be between/i);
    vi.useFakeTimers();
    const h = harness({ requestTimeoutMs: 25 });
    h.bridge.registerAppTool({
      name: 'stalled',
      inputSchema: { type: 'object' },
      handler: () => new Promise<CallToolResult>(() => {}),
    });
    await h.initialize();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 'stalled', method: 'tools/call', params: { name: 'stalled', arguments: {} } });
    await vi.advanceTimersByTimeAsync(25);
    expect(h.sent).toEqual([{
      jsonrpc: '2.0',
      id: 'stalled',
      error: { code: -32001, message: 'App tool timed out.' },
    }]);
  });
});

// Interop fixtures: real ui/initialize handshakes from three hosts (WagonWorks
// Desktop, claude-desktop, chatgpt) with genuinely different hostCapabilities,
// not synthetic per-test capability sets. Every gated bridge method must fail
// closed exactly when the fixture omits its capability, and actually post the
// request when the fixture grants it.
const INTEROP_FIXTURES = ['installer', 'claude-desktop', 'openai'] as const;

function loadFixtureHostCapabilities(name: (typeof INTEROP_FIXTURES)[number]): HostCapabilities {
  const raw = JSON.parse(
    readFileSync(
      join(import.meta.dirname, `../../../fixtures/mcp-apps/${name}-host-context.json`),
      'utf8',
    ),
  ) as { initializeResult: unknown };
  const envelope = parseJsonRpcMessage(cloneJsonValue(raw.initializeResult));
  if (!envelope || envelope.kind !== 'success') {
    throw new Error(`The ${name} fixture must contain a JSON-RPC initialize result.`);
  }
  return parseInitializeResult(envelope.result).hostCapabilities;
}

type GatedCase = {
  readonly name: string;
  readonly method: string;
  readonly present: (capabilities: HostCapabilities) => boolean;
  readonly invoke: (bridge: McpAppBridge) => unknown;
};

const GATED_CASES: readonly GatedCase[] = [
  {
    name: 'callTool',
    method: 'tools/call',
    present: (c) => Boolean(c.serverTools),
    invoke: (bridge) => bridge.callTool('refresh'),
  },
  {
    name: 'readResource',
    method: 'resources/read',
    present: (c) => Boolean(c.serverResources),
    invoke: (bridge) => bridge.readResource('ui://widget/resource'),
  },
  {
    name: 'openLink',
    method: 'ui/open-link',
    present: (c) => Boolean(c.openLinks),
    invoke: (bridge) => bridge.openLink('https://example.test'),
  },
  {
    name: 'sendMessage',
    method: 'ui/message',
    present: (c) => Boolean(c.message),
    invoke: (bridge) => bridge.sendMessage('interop check'),
  },
  {
    name: 'updateModelContext',
    method: 'ui/update-model-context',
    present: (c) => Boolean(c.updateModelContext),
    invoke: (bridge) => bridge.updateModelContext({ content: [{ type: 'text', text: 'interop' }] }),
  },
  {
    name: 'downloadFile',
    method: 'ui/download-file',
    present: (c) => Boolean(c.downloadFile),
    invoke: (bridge) => bridge.downloadFile([
      { type: 'resource_link', name: 'interop', uri: 'https://example.test/interop.txt' },
    ]),
  },
  {
    name: 'createSamplingMessage',
    method: 'sampling/createMessage',
    present: (c) => Boolean(c.sampling),
    invoke: (bridge) => bridge.createSamplingMessage({
      messages: [{ role: 'user', content: { type: 'text', text: 'hi' } }],
      maxTokens: 16,
    }),
  },
  {
    name: 'log',
    method: 'notifications/message',
    present: (c) => Boolean(c.logging),
    invoke: (bridge) => bridge.log('info', { event: 'interop' }),
  },
];

describe('McpAppBridge capability matrix across interop fixtures', () => {
  it.each(INTEROP_FIXTURES)(
    'gates every capability-checked method exactly per the %s fixture hostCapabilities',
    async (fixtureName) => {
      const hostCapabilities = loadFixtureHostCapabilities(fixtureName);
      const h = harness({ hostCapabilities });
      await h.initialize();

      for (const gated of GATED_CASES) {
        if (!gated.present(hostCapabilities)) {
          let thrown: unknown;
          try {
            const outcome = gated.invoke(h.bridge);
            if (outcome instanceof Promise) await outcome;
          } catch (error) {
            thrown = error;
          }
          expect(thrown, `${fixtureName}.${gated.name} should be gated`).toBeInstanceOf(
            CapabilityUnavailableError,
          );
          continue;
        }

        const before = h.sent.length;
        const outcome = gated.invoke(h.bridge);
        if (outcome instanceof Promise) outcome.catch(() => {});
        expect(h.sent.length, `${fixtureName}.${gated.name} should post its request`).toBeGreaterThan(before);
        expect(h.sent.at(-1)).toMatchObject({ method: gated.method });
      }

      h.bridge.disconnect();
    },
  );
});
