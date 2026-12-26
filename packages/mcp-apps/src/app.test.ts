import { afterEach, describe, expect, it, vi } from 'vitest';
import { McpAppToolError, applyHostStyles, connectMcpApp, toolErrorText, type McpApp } from './app.js';
import type { MessageEventLike } from './bridge.js';
import { MCP_APPS_PROTOCOL_VERSION, type HostCapabilities, type HostContext, type JsonObject } from './types.js';

type Sent = { readonly id?: number; readonly method?: string; readonly params?: JsonObject };

/** A host on the other side of postMessage: answers initialize, then whatever the test scripts. */
function createHost(hostContext: HostContext = {}, hostCapabilities: HostCapabilities = { serverTools: {}, openLinks: {} }) {
  const listeners = new Set<(event: MessageEventLike) => void>();
  const sent: Sent[] = [];
  const answers = new Map<string, (params: JsonObject | undefined) => unknown>();
  const target = {
    postMessage(message: unknown): void {
      const request = message as Sent;
      sent.push(request);
      if (request.id === undefined || request.method === undefined) return;
      const result =
        request.method === 'ui/initialize'
          ? { protocolVersion: MCP_APPS_PROTOCOL_VERSION, hostCapabilities, hostInfo: { name: 'test-host', version: '1.0.0' }, hostContext }
          : answers.get(request.method)?.(request.params);
      queueMicrotask(() => deliver({ jsonrpc: '2.0', id: request.id, result: result ?? {} }));
    },
  };
  function deliver(data: unknown): void {
    for (const listener of listeners) listener({ data, source: target, origin: 'https://host.example' });
  }
  const source = {
    addEventListener: (_type: 'message', listener: (event: MessageEventLike) => void) => void listeners.add(listener),
    removeEventListener: (_type: 'message', listener: (event: MessageEventLike) => void) => void listeners.delete(listener),
  };
  return {
    target,
    source,
    sent,
    answer: (method: string, handler: (params: JsonObject | undefined) => unknown) => answers.set(method, handler),
    notify: (method: string, params: JsonObject) => deliver({ jsonrpc: '2.0', method, params }),
    notifyRaw: deliver,
  };
}

let app: McpApp | undefined;

afterEach(() => {
  app?.close();
  app = undefined;
  document.head.querySelectorAll('style[data-mcp-app-host-fonts]').forEach((element) => element.remove());
});

function root(): HTMLElement {
  return document.createElement('main');
}

describe('connectMcpApp', () => {
  it('styles the root from the host context it connected with', async () => {
    const host = createHost({
      theme: 'dark',
      displayMode: 'inline',
      styles: { variables: { '--color-background-primary': '#101418' }, css: { fonts: '@font-face{font-family:Host}' } },
    });
    const element = root();
    const seen: HostContext[] = [];

    app = await connectMcpApp({ name: 'inbox', version: '1.0.0', root: element, onHostContext: (context) => seen.push(context), ...host });

    expect(element.getAttribute('data-theme')).toBe('dark');
    expect(element.style.getPropertyValue('color-scheme')).toBe('dark');
    expect(element.getAttribute('data-display-mode')).toBe('inline');
    expect(element.style.getPropertyValue('--color-background-primary')).toBe('#101418');
    expect(document.head.querySelector('style[data-mcp-app-host-fonts]')?.textContent).toBe('@font-face{font-family:Host}');
    expect(seen).toHaveLength(1);
  });

  it('follows a host context change and drops variables the host stopped sending', async () => {
    const host = createHost({ theme: 'light', styles: { variables: { '--color-text-primary': '#111111' } } });
    const element = root();
    const onHostContext = vi.fn();
    app = await connectMcpApp({ name: 'inbox', version: '1.0.0', root: element, onHostContext, ...host });

    host.notify('ui/notifications/host-context-changed', {
      theme: 'dark',
      styles: { variables: { '--color-border-primary': '#333333' } },
    });

    expect(element.getAttribute('data-theme')).toBe('dark');
    expect(element.style.getPropertyValue('--color-border-primary')).toBe('#333333');
    expect(element.style.getPropertyValue('--color-text-primary')).toBe('');
    expect(onHostContext).toHaveBeenCalledTimes(2);
  });

  it('declares the display modes the view offers and reports which it can show', async () => {
    const host = createHost({ availableDisplayModes: ['inline', 'fullscreen', 'pip'] });
    host.answer('ui/request-display-mode', (params) => ({ mode: params?.['mode'] }));

    app = await connectMcpApp({ name: 'inbox', version: '1.0.0', root: root(), displayModes: ['inline', 'fullscreen'], ...host });

    const initialize = host.sent.find((message) => message.method === 'ui/initialize');
    expect(initialize?.params?.['appCapabilities']).toEqual({ availableDisplayModes: ['inline', 'fullscreen'] });
    expect(app.canShow('fullscreen')).toBe(true);
    expect(app.canShow('pip')).toBe(false);
    await expect(app.requestDisplayMode('fullscreen')).resolves.toBe('fullscreen');
  });

  it('returns a tool result and throws the server text when the tool reports an error', async () => {
    const host = createHost();
    host.answer('tools/call', (params) =>
      params?.['name'] === 'read_inbox'
        ? { content: [], structuredContent: { data: { items: 2 } } }
        : { isError: true, content: [{ type: 'text', text: 'Paperclip timed out.' }] },
    );
    app = await connectMcpApp({ name: 'inbox', version: '1.0.0', root: root(), ...host });

    await expect(app.callTool('read_inbox', { limit: 2 })).resolves.toMatchObject({ structuredContent: { data: { items: 2 } } });
    const failure = await app.callTool('update_issue').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(McpAppToolError);
    expect(failure).toMatchObject({ message: 'Paperclip timed out.', tool: 'update_issue' });
    expect(host.sent.find((message) => message.method === 'tools/call')?.params).toEqual({ name: 'read_inbox', arguments: { limit: 2 } });
  });

  it('resolves openLink to whether the host opened it', async () => {
    const host = createHost();
    host.answer('ui/open-link', (params) => (params?.['url'] === 'https://example.com/ok' ? {} : { isError: true }));
    app = await connectMcpApp({ name: 'inbox', version: '1.0.0', root: root(), ...host });

    await expect(app.openLink('https://example.com/ok')).resolves.toBe(true);
    await expect(app.openLink('https://example.com/blocked')).resolves.toBe(false);
    await expect(app.openLink('javascript:alert(1)')).resolves.toBe(false);
  });

  it('reports host capabilities the view can check before offering an action', async () => {
    const host = createHost({}, {});

    app = await connectMcpApp({ name: 'inbox', version: '1.0.0', root: root(), ...host });

    expect(app.canCallTools).toBe(false);
    expect(app.canOpenLinks).toBe(false);
  });

  it('delivers the opening tool input and result', async () => {
    const host = createHost();
    const onToolInput = vi.fn();
    const onToolResult = vi.fn();
    app = await connectMcpApp({ name: 'inbox', version: '1.0.0', root: root(), onToolInput, onToolResult, ...host });

    host.notify('ui/notifications/tool-input', { arguments: { project: 'fleet' } });
    host.notify('ui/notifications/tool-result', { content: [], structuredContent: { open: 3 } });

    expect(onToolInput).toHaveBeenCalledWith({ project: 'fleet' });
    expect(onToolResult).toHaveBeenCalledWith({ content: [], structuredContent: { open: 3 } });
  });

  it('leaves a fixed-palette view unstyled and still reports the context', async () => {
    const host = createHost({ theme: 'dark', styles: { variables: { '--color-text-primary': '#eeeeee' } } });
    const element = root();
    const onHostContext = vi.fn();

    app = await connectMcpApp({ name: 'inbox', version: '1.0.0', root: element, hostStyles: false, onHostContext, ...host });

    expect(element.hasAttribute('data-theme')).toBe(false);
    expect(element.getAttribute('style')).toBeNull();
    expect(onHostContext).toHaveBeenCalledTimes(1);
  });

  it('gives one slow tool its own budget without widening every request', async () => {
    vi.useFakeTimers();
    try {
      const host = createHost();
      host.target.postMessage = (message: unknown) => {
        const request = message as Sent;
        host.sent.push(request);
      };
      const onProtocolError = vi.fn();
      const connecting = connectMcpApp({ name: 'inbox', version: '1.0.0', root: root(), requestTimeoutMs: 1_000, initializeTimeoutMs: 1_000, autoResize: false, onProtocolError, ...host });
      const initialize = host.sent.find((message) => message.method === 'ui/initialize');
      host.notifyRaw({ jsonrpc: '2.0', id: initialize?.id, result: { protocolVersion: MCP_APPS_PROTOCOL_VERSION, hostCapabilities: { serverTools: {} }, hostInfo: { name: 'test-host', version: '1.0.0' } } });
      app = await connecting;

      const quick = app.callTool('read_inbox').catch((error: unknown) => error);
      const slow = app.callTool('scan_disk', {}, { timeoutMs: 5_000 }).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(1_500);
      await expect(quick).resolves.toMatchObject({ name: 'RequestTimeoutError' });
      const scan = host.sent.filter((message) => message.method === 'tools/call')[1];
      host.notifyRaw({ jsonrpc: '2.0', id: scan?.id, result: { content: [] } });
      await expect(slow).resolves.toEqual({ content: [] });

      const [first] = host.sent.filter((message) => message.method === 'tools/call');
      expect(host.sent).toContainEqual({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: first?.id } });
      host.notifyRaw({ jsonrpc: '2.0', id: first?.id, result: { content: [] } });
      expect(onProtocolError).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports a dropped inbound message instead of waiting in silence', async () => {
    const host = createHost();
    const onProtocolError = vi.fn();
    app = await connectMcpApp({ name: 'inbox', version: '1.0.0', root: root(), onProtocolError, ...host });

    host.notifyRaw({ jsonrpc: '1.0', method: 'ui/notifications/tool-result' });

    expect(onProtocolError).toHaveBeenCalledTimes(1);
    expect(onProtocolError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });

  it('rejects when no host answers, so the view can say how to open it', async () => {
    const silent = { postMessage: () => undefined };
    const source = { addEventListener: () => undefined, removeEventListener: () => undefined };

    await expect(
      connectMcpApp({ name: 'inbox', version: '1.0.0', root: root(), target: silent, source, initializeTimeoutMs: 10 }),
    ).rejects.toThrow();
  });
});

describe('applyHostStyles', () => {
  it('ignores names that are not custom properties', () => {
    const element = root();

    applyHostStyles(element, { styles: { variables: { position: 'fixed', '--ok': '1px', '--Bad Name': 'x' } } }, { variables: new Set() });

    expect(element.style.getPropertyValue('position')).toBe('');
    expect(element.style.getPropertyValue('--ok')).toBe('1px');
    expect(element.getAttribute('style')).not.toContain('Bad');
  });

  it('removes the font style when the host revokes its fonts', () => {
    const element = root();
    document.body.append(element);
    const state = { variables: new Set<string>() };
    applyHostStyles(element, { styles: { css: { fonts: '@font-face{font-family:Host}' } } }, state);

    applyHostStyles(element, {}, state);

    expect(document.head.querySelector('style[data-mcp-app-host-fonts]')).toBeNull();
    element.remove();
  });
});

describe('toolErrorText', () => {
  it('skips blank text blocks', () => {
    expect(toolErrorText({ content: [{ type: 'text', text: '  ' }, { type: 'text', text: 'Declined.' }] })).toBe('Declined.');
    expect(toolErrorText({ content: [] })).toBeUndefined();
  });
});
