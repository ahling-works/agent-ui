import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { HostBridge, type BridgeOptions } from './host-bridge.js';
import type { HostMessage } from './host-protocol.js';

type Handler = (event: { data: unknown; source?: unknown; origin?: string }) => void;

const bridges: HostBridge[] = [];

afterEach(() => {
  // A pending initialize holds a real (generous) timer; disconnecting clears it.
  for (const bridge of bridges.splice(0)) bridge.disconnect();
});

/**
 * McpAppBridge completes the handshake and emits events from a promise
 * continuation, so anything that follows the host's initialize result lands a
 * few microtasks later. Timer-free, so it also works under fake timers.
 */
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

function harness(
  options: Partial<
    Pick<BridgeOptions, 'onTeardown' | 'initializeTimeoutMs' | 'onProtocolError' | 'onAppToolDiagnostic'>
  > = {},
) {
  const sent: unknown[] = [];
  const listeners = new Set<Handler>();
  const received: HostMessage[] = [];
  const target = { postMessage: (data: unknown) => void sent.push(data) };
  const bridge = new HostBridge({
    target,
    source: {
      addEventListener: (_type, handler) => void listeners.add(handler),
      removeEventListener: (_type, handler) => void listeners.delete(handler),
    },
    onMessage: (message) => void received.push(message),
    ...options,
  });
  bridges.push(bridge);
  return {
    bridge,
    sent,
    received,
    target,
    // `source` defaults to the target: the exact-source check is on in every test.
    deliver: (data: unknown, source: unknown = target) =>
      listeners.forEach((handler) => handler({ data, source, origin: '' })),
    listenerCount: () => listeners.size,
  };
}

const INIT_REQUEST = {
  jsonrpc: '2.0',
  id: 1,
  method: 'ui/initialize',
  params: {
    appInfo: { name: '@ahling_dev/agent-ui-core', version: '0.14.0' },
    appCapabilities: { availableDisplayModes: ['inline', 'fullscreen', 'pip'] },
    protocolVersion: '2026-01-26',
  },
};

const INITIALIZED = { jsonrpc: '2.0', method: 'ui/notifications/initialized' };

const initResult = (
  hostContext: unknown,
  options: { id?: number; hostCapabilities?: unknown } = {},
) => ({
  jsonrpc: '2.0',
  id: options.id ?? 1,
  result: {
    protocolVersion: '2026-01-26',
    hostInfo: { name: 'test-host', version: '1.0.0' },
    hostCapabilities: options.hostCapabilities ?? {},
    ...(hostContext === undefined ? {} : { hostContext }),
  },
});

const notification = (method: string, params?: unknown) => ({
  jsonrpc: '2.0',
  method,
  ...(params === undefined ? {} : { params }),
});

const TEXT_RESULT = { content: [{ type: 'text', text: 'ok' }] };

/** Connect and complete the handshake, leaving `sent` empty. */
async function connected(h: ReturnType<typeof harness>, hostContext?: unknown) {
  h.bridge.connect();
  h.deliver(initResult(hostContext));
  await settle();
  h.sent.length = 0;
  h.received.length = 0;
}

describe('HostBridge', () => {
  it('opens with the ui/initialize request on connect, not the initialized notification', () => {
    const h = harness();
    h.bridge.connect();
    expect(h.sent).toEqual([INIT_REQUEST]);
  });

  it('mirrors packages/core/package.json in the wire appInfo version', () => {
    // APP_INFO.version is a literal (a package.json import would drag the
    // manifest into the browser bundle), so nothing structural stops it
    // drifting on a release bump — the 0.2.1 bump shipped an appInfo still
    // claiming 0.2.0. This asserts the WIRE message, not the source text, so
    // the gate goes red whenever the two disagree in either direction.
    const pkg = JSON.parse(
      readFileSync(join(import.meta.dirname, '../../../package.json'), 'utf8'),
    ) as { name: string; version: string };
    const h = harness();
    h.bridge.connect();
    const init = h.sent[0] as { params: { appInfo: { name: string; version: string } } };
    expect(init.params.appInfo.name).toBe(pkg.name);
    expect(init.params.appInfo.version).toBe(pkg.version);
  });

  it('announces initialized only after the host answers initialize', async () => {
    const h = harness();
    h.bridge.connect();
    h.sent.length = 0;
    await settle();
    expect(h.sent).toEqual([]);
    h.deliver(initResult({ theme: 'dark' }));
    await settle();
    expect(h.sent).toEqual([INITIALIZED]);
  });

  it('seeds getHostContext from the initialize result and surfaces it as a host-context message', async () => {
    const h = harness();
    h.bridge.connect();
    expect(h.bridge.getHostContext()).toBeUndefined();
    h.deliver(
      initResult({
        theme: 'dark',
        displayMode: 'inline',
        containerDimensions: { maxHeight: 480 },
        safeAreaInsets: { top: 20, right: 0, bottom: 34, left: 0 },
      }),
    );
    await settle();
    expect(h.bridge.getHostContext()).toEqual({
      theme: 'dark',
      variables: {},
      displayMode: 'inline',
      maxHeight: 480,
      containerDimensions: { maxHeight: 480 },
      safeAreaInsets: { top: 20, right: 0, bottom: 34, left: 0 },
    });
    expect(h.received).toEqual([
      {
        kind: 'host-context',
        patch: {
          theme: 'dark',
          displayMode: 'inline',
          maxHeight: 480,
          containerDimensions: { maxHeight: 480 },
          safeAreaInsets: { top: 20, right: 0, bottom: 34, left: 0 },
        },
      },
    ]);
  });

  it('completes the handshake even when the host result carries no context', async () => {
    const h = harness();
    h.bridge.connect();
    h.sent.length = 0;
    h.deliver(initResult(undefined));
    await settle();
    expect(h.sent).toEqual([INITIALIZED]);
    expect(h.bridge.getHostContext()).toBeUndefined();
    expect(h.received).toEqual([]);
  });

  it('merges host-context-changed partials so unmentioned fields survive', async () => {
    const h = harness();
    await connected(h, { theme: 'dark', containerDimensions: { maxHeight: 480 } });
    h.deliver(notification('ui/notifications/host-context-changed', { displayMode: 'fullscreen' }));
    expect(h.bridge.getHostContext()).toEqual({
      theme: 'dark',
      variables: {},
      maxHeight: 480,
      containerDimensions: { maxHeight: 480 },
      displayMode: 'fullscreen',
    });
  });

  it('replaces the variables set wholesale, so a host can revoke a variable', async () => {
    const h = harness();
    await connected(h, {
      styles: { variables: { '--color-text-primary': 'white', '--font-sans': 'Host Sans' } },
    });
    h.deliver(
      notification('ui/notifications/host-context-changed', {
        styles: { variables: { '--color-text-primary': 'black' } },
      }),
    );
    expect(h.bridge.getHostContext()?.variables).toEqual({ '--color-text-primary': 'black' });
  });

  it('has merged a patch by the time onMessage observes it', async () => {
    const seen: Array<string | undefined> = [];
    const listeners = new Set<Handler>();
    const target = { postMessage: () => {} };
    const bridge = new HostBridge({
      target,
      source: {
        addEventListener: (_type, handler) => void listeners.add(handler),
        removeEventListener: (_type, handler) => void listeners.delete(handler),
      },
      onMessage: () => void seen.push(bridge.getHostContext()?.theme),
    });
    bridges.push(bridge);
    const deliver = (data: unknown) =>
      listeners.forEach((handler) => handler({ data, source: target, origin: '' }));
    bridge.connect();
    // Passive path (handshake pending) and handshake path alike.
    deliver(notification('ui/notifications/host-context-changed', { theme: 'dark' }));
    deliver(initResult({ theme: 'light' }));
    await settle();
    deliver(notification('ui/notifications/host-context-changed', { theme: 'dark' }));
    expect(seen).toEqual(['dark', 'light', 'dark']);
  });

  it('forwards recognised host messages as our types', async () => {
    const h = harness();
    await connected(h);
    h.deliver(notification('ui/notifications/tool-result', TEXT_RESULT));
    h.deliver(notification('ui/notifications/tool-input', { arguments: { q: 'a' } }));
    h.deliver(notification('ui/notifications/tool-input-partial', { arguments: { q: 'ab' } }));
    h.deliver(notification('ui/notifications/tool-cancelled', { reason: '  Stopped.  ' }));
    expect(h.received).toEqual([
      { kind: 'tool-result', payload: TEXT_RESULT },
      { kind: 'tool-input', payload: { q: 'a' }, partial: false },
      { kind: 'tool-input', payload: { q: 'ab' }, partial: true },
      { kind: 'tool-cancelled', reason: 'Stopped.' },
    ]);
  });

  it('reports a result with no content and no structuredContent as an undefined payload', async () => {
    const h = harness();
    await connected(h);
    h.deliver(notification('ui/notifications/tool-result', { content: [] }));
    h.deliver(notification('ui/notifications/tool-result', { content: [], structuredContent: { n: 1 } }));
    expect(h.received).toEqual([
      { kind: 'tool-result', payload: undefined },
      { kind: 'tool-result', payload: { content: [], structuredContent: { n: 1 } } },
    ]);
  });

  it('ignores messages it does not recognise instead of throwing', async () => {
    const h = harness();
    await connected(h);
    expect(() => h.deliver(notification('other/thing'))).not.toThrow();
    expect(() => h.deliver('garbage')).not.toThrow();
    // Not a CallToolResult (content present but not an array): dropped, on
    // the handshake path as on the passive one.
    expect(() => h.deliver(notification('ui/notifications/tool-result', { content: 42 }))).not.toThrow();
    expect(h.received).toEqual([]);
    // No content at all is an empty CallToolResult, not garbage.
    h.deliver(notification('ui/notifications/tool-result', { result: 42 }));
    expect(h.received).toEqual([{ kind: 'tool-result', payload: undefined }]);
  });

  it('rejects messages from any window other than the configured host source', async () => {
    const sent: unknown[] = [];
    const received: HostMessage[] = [];
    const trusted = {};
    const listeners = new Set<Handler>();
    const bridge = new HostBridge({
      target: { postMessage: (data) => void sent.push(data) },
      source: {
        addEventListener: (_type, handler) => void listeners.add(handler),
        removeEventListener: (_type, handler) => void listeners.delete(handler),
      },
      eventSource: trusted,
      onMessage: (message) => void received.push(message),
    });
    bridges.push(bridge);
    const deliver = (data: unknown, source: unknown) =>
      listeners.forEach((handler) => handler({ data, source, origin: '' }));
    bridge.connect();
    // Neither the handshake nor a notification may come from a look-alike.
    deliver(initResult({ theme: 'dark' }), {});
    await settle();
    expect(sent).toHaveLength(1);
    expect(bridge.getHostContext()).toBeUndefined();
    const result = notification('ui/notifications/tool-result', TEXT_RESULT);
    deliver(result, {});
    expect(received).toEqual([]);
    deliver(result, trusted);
    expect(received).toEqual([{ kind: 'tool-result', payload: TEXT_RESULT }]);
  });

  it('replies to teardown, because the host awaits the response — even before the handshake completes', async () => {
    const onTeardown = vi.fn();
    const h = harness({ onTeardown });
    h.bridge.connect();
    h.sent.length = 0;
    h.deliver({ jsonrpc: '2.0', id: 9, method: 'ui/resource-teardown', params: {} });
    expect(onTeardown).toHaveBeenCalledOnce();
    expect(onTeardown).toHaveBeenCalledWith('Host requested teardown.');
    await settle();
    expect(h.sent).toEqual([{ jsonrpc: '2.0', id: 9, result: {} }]);
    // The frame is going away: nothing further is delivered or posted.
    h.deliver(notification('ui/notifications/tool-result', TEXT_RESULT));
    h.bridge.reportSize(1, 1);
    expect(h.received).toEqual([]);
    expect(h.sent).toHaveLength(1);
    expect(h.listenerCount()).toBe(0);
  });

  it('passes the host reason for a teardown through, after the handshake too', async () => {
    const onTeardown = vi.fn();
    const h = harness({ onTeardown });
    await connected(h);
    h.deliver({ jsonrpc: '2.0', id: 9, method: 'ui/resource-teardown', params: { reason: 'Closing.' } });
    expect(onTeardown).toHaveBeenCalledOnce();
    expect(onTeardown).toHaveBeenCalledWith('Closing.');
    await settle();
    expect(h.sent).toEqual([{ jsonrpc: '2.0', id: 9, result: {} }]);
  });

  it('log() forwards a notification only once the host negotiated logging, and no-ops otherwise', async () => {
    const h = harness();
    await connected(h);
    // Not negotiated: the harness's default initResult carries hostCapabilities: {}.
    expect(() => h.bridge.log('warning', { code: 'x' })).not.toThrow();
    expect(h.sent).toEqual([]);

    h.bridge.disconnect();
    h.bridge.connect();
    h.deliver(initResult(undefined, { id: 2, hostCapabilities: { logging: {} } }));
    await settle();
    h.sent.length = 0;

    h.bridge.log('warning', { code: 'x' }, 'widget');
    expect(h.sent).toEqual([
      { jsonrpc: '2.0', method: 'notifications/message', params: { level: 'warning', data: { code: 'x' }, logger: 'widget' } },
    ]);
  });

  it('log() no-ops before the handshake completes instead of throwing', () => {
    const h = harness();
    h.bridge.connect();
    expect(() => h.bridge.log('warning', { code: 'x' })).not.toThrow();
    expect(h.sent).toEqual([INIT_REQUEST]);
  });

  it('forwards a malformed message as a content-free protocolError', async () => {
    const onProtocolError = vi.fn();
    const h = harness({ onProtocolError });
    await connected(h);
    h.deliver('garbage');
    expect(onProtocolError).toHaveBeenCalledOnce();
    const error = onProtocolError.mock.calls[0]?.[0] as Error;
    expect(error.name).toBe('ProtocolError');
    expect(error.message).toBe('Host sent malformed JSON-RPC.');
  });

  it('reports size changes before the handshake completes, straight to the wire', () => {
    const h = harness();
    h.bridge.connect();
    h.sent.length = 0;
    h.bridge.reportSize(320, 240);
    expect(h.sent).toEqual([
      { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 320, height: 240 } },
    ]);
  });

  it('re-issues the pre-handshake measurement through the protocol bridge once initialized', async () => {
    // The first ResizeObserver delivery beats the initialize round trip and
    // goes out passively; a conformant host only honours reports made after
    // initialize, and a static widget never measures again.
    const h = harness();
    h.bridge.connect();
    h.bridge.reportSize(320, 240);
    h.sent.length = 0;
    h.deliver(initResult({ theme: 'dark' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.sent.filter((m) => (m as { method?: string }).method === 'ui/notifications/size-changed')).toEqual([
      { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 320, height: 240 } },
    ]);
    // Still deduped afterwards.
    h.sent.length = 0;
    h.bridge.reportSize(320, 240);
    expect(h.sent).toEqual([]);
  });

  it('reports size changes through the protocol bridge once initialized', async () => {
    const h = harness();
    await connected(h);
    h.bridge.reportSize(320, 240);
    expect(h.sent).toEqual([
      { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 320, height: 240 } },
    ]);
  });

  it('does not re-send an identical size', async () => {
    const h = harness();
    h.bridge.connect();
    h.bridge.reportSize(100, 100);
    h.sent.length = 0;
    h.bridge.reportSize(100, 100);
    expect(h.sent).toEqual([]);
    // Nor once the handshake completes: the host already has this size.
    h.deliver(initResult(undefined));
    await settle();
    h.sent.length = 0;
    h.bridge.reportSize(100, 100);
    expect(h.sent).toEqual([]);
  });

  it('tolerates a size the protocol bridge refuses instead of throwing from the observer', async () => {
    const h = harness();
    await connected(h);
    expect(() => h.bridge.reportSize(Number.NaN, 10)).not.toThrow();
    expect(h.sent).toEqual([]);
  });

  it('requests a display mode and opens links as correlated requests after the initialize id', async () => {
    const h = harness();
    await connected(h, undefined);
    // openLinks must be negotiated; the harness default declares nothing.
    h.bridge.disconnect();
    h.bridge.connect();
    h.deliver(initResult({ availableDisplayModes: ['inline', 'fullscreen'] }, { id: 2, hostCapabilities: { openLinks: {} } }));
    await settle();
    h.sent.length = 0;

    const mode = h.bridge.requestDisplayMode('fullscreen');
    const opened = h.bridge.openLink('https://example.test/a');
    expect(h.sent).toEqual([
      { jsonrpc: '2.0', id: 3, method: 'ui/request-display-mode', params: { mode: 'fullscreen' } },
      { jsonrpc: '2.0', id: 4, method: 'ui/open-link', params: { url: 'https://example.test/a' } },
    ]);
    h.deliver({ jsonrpc: '2.0', id: 3, result: { mode: 'fullscreen' } });
    h.deliver({ jsonrpc: '2.0', id: 4, result: { isError: true } });
    await expect(mode).resolves.toBe('fullscreen');
    await expect(opened).resolves.toBe(false);
    expect(h.bridge.getHostContext()?.displayMode).toBe('fullscreen');
  });

  it('rejects a display-mode request the host did not offer, and one made before initialization', async () => {
    const h = harness();
    h.bridge.connect();
    await expect(h.bridge.requestDisplayMode('fullscreen')).rejects.toThrow();
    h.deliver(initResult({ availableDisplayModes: ['inline'] }));
    await settle();
    h.sent.length = 0;
    await expect(h.bridge.requestDisplayMode('pip')).rejects.toThrow();
    expect(h.sent).toEqual([]);
  });

  it('survives a hostile initialize result without throwing or completing the handshake', async () => {
    const h = harness();
    h.bridge.connect();
    h.sent.length = 0;
    // `'result' in record` sees the key without invoking the getter; reading
    // it throws. The guarded parser must swallow this, leave the handshake
    // pending, and still accept the genuine result afterwards.
    const hostile = {
      jsonrpc: '2.0',
      id: 1,
      get result(): never {
        throw new Error('boom');
      },
    };
    expect(() => h.deliver(hostile)).not.toThrow();
    await settle();
    expect(h.sent).toEqual([]);
    expect(h.bridge.getHostContext()).toBeUndefined();
    h.deliver(initResult({ theme: 'dark' }));
    await settle();
    expect(h.sent).toEqual([INITIALIZED]);
    expect(h.bridge.getHostContext()?.theme).toBe('dark');
  });

  it('survives a proxy that throws on every property read', () => {
    const h = harness();
    h.bridge.connect();
    const hostile = new Proxy(
      {},
      {
        get(): never {
          throw new Error('boom');
        },
      },
    );
    expect(() => h.deliver(hostile)).not.toThrow();
    expect(h.received).toEqual([]);
  });

  it('resets context on reconnect, so a stale field cannot outlive its connection', async () => {
    const h = harness();
    await connected(h, { theme: 'dark', platform: 'desktop', locale: 'en-US' });
    expect(h.bridge.getHostContext()?.platform).toBe('desktop');
    h.bridge.connect(); // re-show after hide: fresh handshake is authoritative
    expect(h.bridge.getHostContext()).toBeUndefined();
    expect(h.sent).toEqual([{ ...INIT_REQUEST, id: 2 }]);
    h.deliver(initResult({ theme: 'light' }, { id: 2 }));
    await settle();
    expect(h.bridge.getHostContext()).toEqual({ theme: 'light', variables: {} });
  });

  it('does not treat a response to a non-initialize request as the handshake', async () => {
    const h = harness();
    await connected(h, { theme: 'dark', availableDisplayModes: ['inline', 'fullscreen'] });
    const mode = h.bridge.requestDisplayMode('fullscreen'); // takes id 2
    h.deliver({ jsonrpc: '2.0', id: 2, result: { mode: 'fullscreen' } });
    await expect(mode).resolves.toBe('fullscreen');
    // No second initialized notification, no reset of the context.
    expect(h.sent).toEqual([
      { jsonrpc: '2.0', id: 2, method: 'ui/request-display-mode', params: { mode: 'fullscreen' } },
    ]);
    expect(h.bridge.getHostContext()?.theme).toBe('dark');
  });

  it('detaches its listener on disconnect', () => {
    const h = harness();
    h.bridge.connect();
    expect(h.listenerCount()).toBe(1);
    h.bridge.disconnect();
    expect(h.listenerCount()).toBe(0);
  });

  it('drops queued outbound work after disconnect', async () => {
    const h = harness();
    await connected(h, undefined);
    h.bridge.disconnect();

    // A ResizeObserver delivery can already be queued when widget teardown
    // disconnects the bridge. It must not post into the dead host afterward.
    h.bridge.reportSize(640, 480);
    await expect(h.bridge.requestDisplayMode('fullscreen')).rejects.toThrow();
    await expect(h.bridge.openLink('https://example.com')).rejects.toThrow();

    expect(h.sent).toEqual([]);
  });

  it('reports the current size again after reconnecting', async () => {
    const h = harness();
    await connected(h);
    h.bridge.reportSize(640, 480);
    h.bridge.disconnect();
    h.bridge.connect();
    h.sent.length = 0;

    h.bridge.reportSize(640, 480);

    expect(h.sent).toEqual([
      {
        jsonrpc: '2.0',
        method: 'ui/notifications/size-changed',
        params: { width: 640, height: 480 },
      },
    ]);
  });

  // The harness tracks a listener set, not a single slot, so a stray extra
  // registration — this bridge's own, or one McpAppBridge might make if it
  // were ever handed the real source — is actually observable.
  it('does not leak a listener or double-process messages when connected twice', async () => {
    const h = harness();
    h.bridge.connect();
    h.bridge.connect();
    expect(h.listenerCount()).toBe(1);
    h.deliver(initResult(undefined, { id: 2 }));
    await settle();
    h.deliver(notification('ui/notifications/tool-result', TEXT_RESULT));
    expect(h.received).toEqual([{ kind: 'tool-result', payload: TEXT_RESULT }]);
  });

  it('leaves no listener attached after connect, connect, disconnect', () => {
    const h = harness();
    h.bridge.connect();
    h.bridge.connect();
    h.bridge.disconnect();
    expect(h.listenerCount()).toBe(0);
  });
});

describe('HostBridge with a pre-conformance host', () => {
  it('serves notifications while the host has not answered initialize, without announcing initialized', async () => {
    const h = harness();
    h.bridge.connect();
    h.sent.length = 0;
    h.deliver(notification('ui/notifications/host-context-changed', { theme: 'dark' }));
    h.deliver(notification('ui/notifications/tool-input', { arguments: { q: 'a' } }));
    h.deliver(notification('ui/notifications/tool-result', TEXT_RESULT));
    await settle();
    expect(h.received).toEqual([
      { kind: 'host-context', patch: { theme: 'dark' } },
      { kind: 'tool-input', payload: { q: 'a' }, partial: false },
      { kind: 'tool-result', payload: TEXT_RESULT },
    ]);
    expect(h.bridge.getHostContext()).toEqual({ theme: 'dark', variables: {} });
    expect(h.sent).toEqual([]);
  });

  it('keeps serving, and answers teardown itself, after the initialize request times out', async () => {
    vi.useFakeTimers();
    try {
      const onTeardown = vi.fn();
      const h = harness({ onTeardown, initializeTimeoutMs: 1_000 });
      h.bridge.connect();
      h.sent.length = 0;
      await vi.advanceTimersByTimeAsync(1_000);
      expect(h.sent).toEqual([]);
      expect(h.listenerCount()).toBe(1);

      h.deliver(notification('ui/notifications/tool-result', TEXT_RESULT));
      h.bridge.reportSize(10, 20);
      expect(h.received).toEqual([{ kind: 'tool-result', payload: TEXT_RESULT }]);
      expect(h.sent).toEqual([
        { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 10, height: 20 } },
      ]);
      h.sent.length = 0;

      h.deliver({ jsonrpc: '2.0', id: 7, method: 'ui/resource-teardown', params: {} });
      expect(h.sent).toEqual([{ jsonrpc: '2.0', id: 7, result: {} }]);
      expect(onTeardown).toHaveBeenCalledOnce();
      expect(h.listenerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('accepts a late initialize result that arrives after passive deliveries, and takes it as authoritative', async () => {
    const h = harness();
    h.bridge.connect();
    h.deliver(notification('ui/notifications/host-context-changed', { theme: 'dark', platform: 'web' }));
    h.deliver(initResult({ theme: 'light' }));
    await settle();
    expect(h.bridge.getHostContext()).toEqual({ theme: 'light', variables: {} });
    // Only ever delivered once per message, from whichever path was live.
    expect(h.received).toEqual([
      { kind: 'host-context', patch: { theme: 'dark', platform: 'web' } },
      { kind: 'host-context', patch: { theme: 'light' } },
    ]);
  });
});
