import { describe, expect, it } from 'vitest';
import {
  cloneJsonValue,
  mergeHostContext,
  parseCallToolResult,
  parseHostContext,
  parseInitializeResult,
  parseJsonRpcMessage,
} from './protocol.js';
import { MCP_APPS_PROTOCOL_VERSION, ProtocolError } from './types.js';

describe('hostile-input-safe JSON and JSON-RPC parsing', () => {
  it('clones JSON into prototype-safe data and blocks pollution keys', () => {
    const cloned = cloneJsonValue({ nested: { ok: true } });
    expect(cloned).toEqual({ nested: { ok: true } });
    expect(Object.getPrototypeOf(cloned)).toBeNull();
    expect(() => cloneJsonValue(JSON.parse('{"__proto__":{"polluted":true}}'))).toThrow(ProtocolError);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it.each([
    Object.defineProperty({}, 'jsonrpc', { get: () => { throw new Error('boom'); } }),
    new Proxy({}, { ownKeys: () => { throw new Error('boom'); } }),
    { jsonrpc: '2.0', method: 'x', params: { get value(): never { throw new Error('boom'); } } },
    { jsonrpc: '2.0', id: 1, result: Number.NaN },
    { jsonrpc: '2.0', id: 1, method: 'x', params: [] },
    { jsonrpc: '2.0', id: 1, result: {}, error: { code: -1, message: 'both' } },
  ])('returns null without throwing for malformed or hostile input', (raw) => {
    expect(() => parseJsonRpcMessage(raw)).not.toThrow();
    expect(parseJsonRpcMessage(raw)).toBeNull();
  });

  it('strictly distinguishes request, notification, success, and failure', () => {
    expect(parseJsonRpcMessage({ jsonrpc: '2.0', id: 7, method: 'ping', params: {} }))
      .toEqual({ kind: 'request', id: 7, method: 'ping', params: {} });
    expect(parseJsonRpcMessage({ jsonrpc: '2.0', method: 'notifications/message', params: { level: 'info' } }))
      .toEqual({ kind: 'notification', method: 'notifications/message', params: { level: 'info' } });
    expect(parseJsonRpcMessage({ jsonrpc: '2.0', id: 7, result: null }))
      .toEqual({ kind: 'success', id: 7, result: null });
    expect(parseJsonRpcMessage({ jsonrpc: '2.0', id: 7, error: { code: -32000, message: 'denied', data: { why: 'policy' } } }))
      .toEqual({ kind: 'failure', id: 7, error: { code: -32000, message: 'denied', data: { why: 'policy' } } });
  });

  it('reads a key set to undefined as absent, and refuses undefined in an array', () => {
    expect(Object.keys(cloneJsonValue({ kept: null, dropped: undefined }) as object)).toEqual(['kept']);
    expect(parseJsonRpcMessage({ jsonrpc: '2.0', method: 'x', id: undefined, params: undefined }))
      .toEqual({ kind: 'notification', method: 'x' });
    expect(parseJsonRpcMessage({ jsonrpc: '2.0', id: 1, result: undefined })).toBeNull();
    expect(() => cloneJsonValue([undefined])).toThrow(ProtocolError);
  });

  it('enforces explicit depth and entry limits', () => {
    expect(parseJsonRpcMessage(
      { jsonrpc: '2.0', method: 'x', params: { a: { b: 1 } } },
      { maxDepth: 2, maxEntries: 100, maxArrayLength: 100, maxStringLength: 100 },
    )).toBeNull();
  });
});

describe('MCP Apps stable protocol decoding', () => {
  const initialize = {
    protocolVersion: MCP_APPS_PROTOCOL_VERSION,
    hostInfo: { name: 'test-host', version: '1.0.0' },
    hostCapabilities: {
      openLinks: {},
      serverTools: { listChanged: true },
      serverResources: {},
      logging: {},
      message: { text: {}, image: {}, ignored: {} },
      updateModelContext: { text: {}, structuredContent: {} },
      downloadFile: {},
      sampling: { tools: {} },
      sandbox: {
        permissions: { clipboardWrite: {} },
        csp: { connectDomains: ['https://api.example.test'] },
      },
    },
    hostContext: {
      theme: 'dark',
      styles: {
        variables: { '--color-text-primary': '#fff', color: 'dropped', '--bad': 4 },
        css: { fonts: '@font-face {}' },
      },
      displayMode: 'inline',
      availableDisplayModes: ['inline', 'fullscreen'],
      containerDimensions: { width: 400, maxHeight: 600 },
      locale: 'en-US',
      timeZone: 'America/Los_Angeles',
      platform: 'web',
      deviceCapabilities: { touch: true, hover: false },
      safeAreaInsets: { top: 1, right: 2, bottom: 3, left: 4 },
    },
  };

  it('keeps the display modes it understands when a host advertises an unknown one', () => {
    // The wire type is string[]; a newer host must not wipe out the whole
    // declaration, which would leave every ui/request-display-mode blocked.
    expect(parseHostContext({ availableDisplayModes: ['inline', 'floating', 'pip', 'inline'] }))
      .toEqual({ availableDisplayModes: ['inline', 'pip'] });
    expect(parseHostContext({ availableDisplayModes: ['floating'] }))
      .toEqual({ availableDisplayModes: [] });
    expect(parseHostContext({ availableDisplayModes: 'inline' }, true)).toBeNull();
  });

  it('parses a structuredContent-only tool result with an empty content array', () => {
    expect(parseCallToolResult({ structuredContent: { rows: 3 } }))
      .toEqual({ content: [], structuredContent: { rows: 3 } });
    expect(() => parseCallToolResult({ content: 'nope' })).toThrow(ProtocolError);
  });

  it.each([false, 0, "", null, ["row", 2]])("preserves structured JSON value %j", (value) => {
    expect(parseCallToolResult({ structuredContent: value })).toEqual({ content: [], structuredContent: value });
  });

  it('drops non-finite container dimensions rather than forwarding them', () => {
    expect(parseHostContext({
      containerDimensions: { height: Number.POSITIVE_INFINITY, maxHeight: 600, width: Number.NaN },
    })).toEqual({ containerDimensions: { maxHeight: 600 } });
  });

  it('parses initialize negotiation and the complete host context surface', () => {
    expect(parseInitializeResult(cloneJsonValue(initialize))).toEqual({
      ...initialize,
      hostCapabilities: {
        ...initialize.hostCapabilities,
        message: { text: {}, image: {} },
      },
      hostContext: {
        ...initialize.hostContext,
        styles: {
          variables: { '--color-text-primary': '#fff' },
          css: { fonts: '@font-face {}' },
        },
      },
    });
  });

  it('rejects another protocol version or incomplete host identity/capabilities', () => {
    expect(() => parseInitializeResult(cloneJsonValue({ ...initialize, protocolVersion: 'draft' })))
      .toThrow(/unsupported/i);
    expect(() => parseInitializeResult(cloneJsonValue({ protocolVersion: MCP_APPS_PROTOCOL_VERSION })))
      .toThrow(/hostInfo/i);
  });

  it('keeps structuredContent and private metadata in tool results', () => {
    const result = parseCallToolResult(cloneJsonValue({
      content: [{ type: 'text', text: 'model summary' }],
      structuredContent: { rows: [{ id: 1 }] },
      _meta: { cursor: 'private' },
      isError: false,
    }));
    expect(result.structuredContent).toEqual({ rows: [{ id: 1 }] });
    expect(result._meta).toEqual({ cursor: 'private' });
  });

  it('parses a partial host-context patch without inventing omitted fields', () => {
    expect(parseHostContext(cloneJsonValue({ displayMode: 'fullscreen' }), true))
      .toEqual({ displayMode: 'fullscreen' });
    expect(parseHostContext(cloneJsonValue({ unknown: true }), true)).toBeNull();
  });

  it('merges top-level context fields and replaces explicitly supplied nested fields', () => {
    const first = parseHostContext(cloneJsonValue({
      theme: 'dark',
      styles: { variables: { '--a': '1', '--b': '2' } },
      deviceCapabilities: { touch: true },
    }))!;
    const second = parseHostContext(cloneJsonValue({
      displayMode: 'fullscreen',
      styles: { variables: { '--a': '9' } },
      deviceCapabilities: { hover: true },
    }), true)!;
    expect(mergeHostContext(first, second)).toEqual({
      theme: 'dark',
      displayMode: 'fullscreen',
      styles: { variables: { '--a': '9' } },
      deviceCapabilities: { hover: true },
    });
  });
});
