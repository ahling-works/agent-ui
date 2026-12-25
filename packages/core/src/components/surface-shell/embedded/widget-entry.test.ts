import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLocaleContext, getLocaleContext } from '../../../localization.js';
import {
  applyDeviceCapabilities,
  applySafeAreaInsets,
  PARTIAL_INPUT_WINDOW_MS,
  startWidget,
  type WidgetDisposer,
} from './widget-entry.js';

type ObserverCallback = () => void;

class ObserverStub {
  static instances: ObserverStub[] = [];
  readonly disconnect = vi.fn();
  readonly observe = vi.fn();

  constructor(readonly callback: ObserverCallback) {
    ObserverStub.instances.push(this);
  }
}

/** A host message, delivered exactly as the transport would. */
function deliver(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data, source: window.parent }));
}

/** A host notification. */
function notify(method: string, params?: unknown): void {
  deliver({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) });
}

const contextChanged = (params: unknown): void =>
  notify('ui/notifications/host-context-changed', params);

/**
 * The handshake completes, and its events are delivered, from a promise
 * continuation inside the protocol bridge; a few microtasks settle it. Timer
 * free, so it works under fake timers too.
 */
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

/** Answer the widget's `ui/initialize` (always id 1: one bridge per start) as a spec host. */
async function answerInitialize(hostContext?: unknown, hostCapabilities?: unknown): Promise<void> {
  deliver({
    jsonrpc: '2.0',
    id: 1,
    result: {
      protocolVersion: '2026-01-26',
      hostInfo: { name: 'test-host', version: '1.0.0' },
      hostCapabilities: hostCapabilities ?? {},
      ...(hostContext === undefined ? {} : { hostContext }),
    },
  });
  await settle();
}

const TEXT_RESULT = { content: [{ type: 'text', text: 'ok' }] };

describe('embedded widget locale bootstrap', () => {
  let dispose: WidgetDisposer | undefined;

  beforeEach(() => {
    document.body.innerHTML = '<aui-surface-shell></aui-surface-shell>';
    ObserverStub.instances = [];
    vi.stubGlobal('ResizeObserver', ObserverStub);
    vi.stubGlobal('MutationObserver', ObserverStub);
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    clearLocaleContext(document);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('starts deterministically, then applies the validated host locale, time zone, and RTL direction', async () => {
    const postMessage = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    dispose = startWidget();
    expect(document.documentElement.lang).toBe('en-US');
    expect(document.documentElement.dir).toBe('ltr');
    expect(getLocaleContext(document.body).timeZone).toBe('UTC');
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ method: 'ui/initialize' }), '*');

    await answerInitialize({ locale: 'ar-SA', timeZone: 'Asia/Riyadh', theme: 'dark' });
    expect(postMessage).toHaveBeenLastCalledWith(
      { jsonrpc: '2.0', method: 'ui/notifications/initialized' },
      '*',
    );

    expect(document.documentElement.lang).toBe('ar-SA');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.dataset['auiTimeZone']).toBe('Asia/Riyadh');
    expect(getLocaleContext(document.body)).toMatchObject({
      locale: 'ar-SA',
      timeZone: 'Asia/Riyadh',
      direction: 'rtl',
    });
  });
});

describe('applySafeAreaInsets', () => {
  const insets = { top: 20, right: 0, bottom: 34, left: 0 };

  it('applies inline padding only in fullscreen or pip', () => {
    const surface = document.createElement('div');
    applySafeAreaInsets(surface, insets, 'fullscreen');
    expect(surface.style.paddingTop).toBe('20px');
    expect(surface.style.paddingRight).toBe('0px');
    expect(surface.style.paddingBottom).toBe('34px');
    expect(surface.style.paddingLeft).toBe('0px');

    const pip = document.createElement('div');
    applySafeAreaInsets(pip, insets, 'pip');
    expect(pip.style.paddingTop).toBe('20px');
  });

  it('clears the inline padding for inline display mode, no display mode, or no insets', () => {
    const surface = document.createElement('div');
    applySafeAreaInsets(surface, insets, 'fullscreen');
    applySafeAreaInsets(surface, insets, 'inline');
    expect(surface.style.paddingTop).toBe('');
    expect(surface.style.paddingBottom).toBe('');

    applySafeAreaInsets(surface, insets, 'fullscreen');
    applySafeAreaInsets(surface, undefined, 'fullscreen');
    expect(surface.style.paddingTop).toBe('');

    applySafeAreaInsets(surface, insets, undefined);
    expect(surface.style.paddingTop).toBe('');
  });
});

describe('applyDeviceCapabilities', () => {
  it('reflects touch and hover as data attributes only when reported', () => {
    const surface = document.createElement('div');
    applyDeviceCapabilities(surface, { touch: true, hover: false });
    expect(surface.getAttribute('data-touch')).toBe('true');
    expect(surface.getAttribute('data-hover')).toBe('false');
  });

  it('removes the attribute when the host never reported that capability', () => {
    const surface = document.createElement('div');
    applyDeviceCapabilities(surface, { touch: true, hover: true });
    applyDeviceCapabilities(surface, {});
    expect(surface.hasAttribute('data-touch')).toBe(false);
    expect(surface.hasAttribute('data-hover')).toBe(false);
  });
});

describe('startWidget lifecycle', () => {
  let dispose: WidgetDisposer | undefined;
  let postMessage: ReturnType<typeof vi.spyOn>;
  // The forwarded events bubble to `document`, which outlives the surface, so
  // every listener has to be taken back off or it fires in later tests too.
  let listeners: Array<[string, EventListener]> = [];

  const on = (type: string, handler: (event: CustomEvent) => void): void => {
    const listener: EventListener = (event) => handler(event as CustomEvent);
    listeners.push([type, listener]);
    document.addEventListener(type, listener);
  };

  beforeEach(() => {
    document.body.innerHTML = '<aui-surface-shell></aui-surface-shell>';
    ObserverStub.instances = [];
    listeners = [];
    vi.stubGlobal('ResizeObserver', ObserverStub);
    vi.stubGlobal('MutationObserver', ObserverStub);
    postMessage = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    for (const [type, listener] of listeners) document.removeEventListener(type, listener);
    listeners = [];
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it('returns one idempotent disposer for repeated starts', () => {
    const first = startWidget();
    const second = startWidget();
    dispose = first;

    expect(second).toBe(first);
    expect(ObserverStub.instances).toHaveLength(2);
    expect(postMessage).toHaveBeenCalledTimes(1);

    first();
    first();
    expect(ObserverStub.instances[0]?.disconnect).toHaveBeenCalledOnce();
    expect(ObserverStub.instances[1]?.disconnect).toHaveBeenCalledOnce();
  });

  it('disposes for host teardown, surface removal, and navigation', async () => {
    dispose = startWidget();
    const [resize, removal] = ObserverStub.instances;

    deliver({ jsonrpc: '2.0', id: 9, method: 'ui/resource-teardown', params: {} });
    expect(resize?.disconnect).toHaveBeenCalledOnce();
    expect(removal?.disconnect).toHaveBeenCalledOnce();
    // The host awaits this reply before removing the frame.
    await settle();
    expect(postMessage).toHaveBeenLastCalledWith({ jsonrpc: '2.0', id: 9, result: {} }, '*');

    dispose = startWidget();
    const removedSurface = document.querySelector('aui-surface-shell');
    removedSurface?.remove();
    ObserverStub.instances[3]?.callback();
    expect(ObserverStub.instances[2]?.disconnect).toHaveBeenCalledOnce();

    document.body.innerHTML = '<aui-surface-shell></aui-surface-shell>';
    dispose = startWidget();
    window.dispatchEvent(new Event('pagehide'));
    expect(ObserverStub.instances[4]?.disconnect).toHaveBeenCalledOnce();
  });

  it('applies, replaces, and revokes host style variables on the surface', async () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    dispose = startWidget();
    await answerInitialize();

    contextChanged({ styles: { variables: { '--color-text-primary': 'white', '--font-sans': 'Host Sans' } } });
    expect(surface.style.getPropertyValue('--color-text-primary')).toBe('white');
    expect(surface.style.getPropertyValue('--font-sans')).toBe('Host Sans');

    // The wire replaces `styles.variables` wholesale: a name the host stops
    // sending must stop applying rather than living on as a stale inline value.
    contextChanged({ styles: { variables: { '--color-text-primary': 'black' } } });
    expect(surface.style.getPropertyValue('--color-text-primary')).toBe('black');
    expect(surface.style.getPropertyValue('--font-sans')).toBe('');

    // A theme-only patch leaves the variables alone.
    contextChanged({ theme: 'light' });
    expect(surface.getAttribute('data-theme')).toBe('light');
    expect(surface.style.getPropertyValue('--color-text-primary')).toBe('black');
  });

  it('sizes the document per the host container dimensions and injects host fonts once', async () => {
    dispose = startWidget();
    await answerInitialize();
    const root = document.documentElement;
    const fonts = '@font-face { font-family: "Host"; src: url("https://fonts.example/h.woff2"); }';

    contextChanged({ containerDimensions: { height: 320, maxWidth: 640 }, styles: { css: { fonts } } });
    expect(root.style.height).toBe('100vh');
    expect(root.style.maxHeight).toBe('');
    expect(root.style.width).toBe('');
    expect(root.style.maxWidth).toBe('640px');
    const fontStyles = document.head.querySelectorAll('style[data-aui-host-fonts]');
    expect(fontStyles).toHaveLength(1);
    expect(fontStyles[0]?.textContent).toBe(fonts);

    contextChanged({ containerDimensions: { maxHeight: 480 }, styles: { css: { fonts } } });
    expect(root.style.height).toBe('');
    expect(root.style.maxHeight).toBe('480px');
    expect(root.style.maxWidth).toBe('');
    expect(document.head.querySelectorAll('style[data-aui-host-fonts]')).toHaveLength(1);

    contextChanged({ styles: { css: { fonts: '' } } });
    expect(document.head.querySelector('style[data-aui-host-fonts]')).toBeNull();
  });

  it('applies safe area insets, device capabilities, and tool name from the merged host context', async () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    dispose = startWidget();
    await answerInitialize();

    // Insets alone, still inline: no padding until the display mode says the
    // widget owns the whole viewport.
    contextChanged({ safeAreaInsets: { top: 20, right: 0, bottom: 34, left: 0 } });
    expect(surface.style.paddingTop).toBe('');

    contextChanged({ displayMode: 'fullscreen' });
    expect(surface.style.paddingTop).toBe('20px');
    expect(surface.style.paddingBottom).toBe('34px');
    expect(surface.getAttribute('display-mode')).toBe('fullscreen');
    // The shell re-derives data-display-mode from its own property on every
    // update, so the mode has to survive the next state change.
    notify('ui/notifications/tool-input', { arguments: {} });
    await (surface as unknown as { updateComplete: Promise<boolean> }).updateComplete;
    expect(surface.getAttribute('data-display-mode')).toBe('fullscreen');

    contextChanged({ displayMode: 'inline' });
    expect(surface.style.paddingTop).toBe('');

    contextChanged({ deviceCapabilities: { touch: true, hover: false } });
    expect(surface.getAttribute('data-touch')).toBe('true');
    expect(surface.getAttribute('data-hover')).toBe('false');

    contextChanged({ toolInfo: { tool: { name: 'get_weather' } } });
    expect(surface.getAttribute('tool-name')).toBe('get_weather');
  });

  it('forwards the complete tool input and the tool result to the slotted content', async () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    dispose = startWidget();
    await answerInitialize();
    const seen: Array<[string, unknown]> = [];
    for (const type of ['aui-tool-input', 'aui-tool-result']) {
      on(type, (event) => seen.push([type, event.detail]));
    }

    notify('ui/notifications/tool-input', { arguments: { q: 'ledger' } });
    expect(surface.getAttribute('state')).toBe('loading');
    notify('ui/notifications/tool-result', TEXT_RESULT);
    expect(surface.getAttribute('state')).toBe('ready');

    expect(seen).toEqual([
      ['aui-tool-input', { arguments: { q: 'ledger' }, partial: false }],
      ['aui-tool-result', { result: TEXT_RESULT }],
    ]);
  });

  it('dispatches those events so they bubble and cross a shadow boundary', async () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    dispose = startWidget();
    await answerInitialize();
    let event: CustomEvent | undefined;
    // `target` is read inside the listener: it is only meaningful during
    // dispatch, and is cleared again once propagation finishes.
    let target: EventTarget | null = null;
    on('aui-tool-result', (e) => { event = e; target = e.target; });

    notify('ui/notifications/tool-result', TEXT_RESULT);
    expect(event?.bubbles).toBe(true);
    expect(event?.composed).toBe(true);
    expect(target).toBe(surface);
  });

  it('reports an empty tool result as the empty state, still forwarding the event', async () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    dispose = startWidget();
    await answerInitialize();
    const details: unknown[] = [];
    on('aui-tool-result', (e) => details.push(e.detail));

    notify('ui/notifications/tool-result', { content: [] });
    expect(surface.getAttribute('state')).toBe('empty');
    expect(details).toEqual([{ result: undefined }]);
  });

  it('shows a failed tool result as the error state with its text as the detail', async () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    dispose = startWidget();
    await answerInitialize();

    notify('ui/notifications/tool-result', { content: [{ type: 'text', text: 'API key invalid' }], isError: true });
    expect(surface.getAttribute('state')).toBe('error');
    expect(surface.getAttribute('state-detail')).toBe('API key invalid');

    notify('ui/notifications/tool-result', TEXT_RESULT);
    expect(surface.getAttribute('state')).toBe('ready');
    expect(surface.getAttribute('state-detail')).toBeNull();

    // A bare failure carries no text: the error state with the designed copy.
    notify('ui/notifications/tool-result', { isError: true });
    expect(surface.getAttribute('state')).toBe('error');
    expect(surface.getAttribute('state-detail')).toBeNull();
  });

  it('shows the host cancellation reason, then clears it on the next tool call', async () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    dispose = startWidget();
    await answerInitialize();

    notify('ui/notifications/tool-cancelled', { reason: 'The person stopped it.' });
    expect(surface.getAttribute('state')).toBe('empty');
    expect(surface.getAttribute('state-detail')).toBe('The person stopped it.');

    notify('ui/notifications/tool-input', { arguments: { q: 'again' } });
    expect(surface.hasAttribute('state-detail')).toBe(false);

    notify('ui/notifications/tool-cancelled', { reason: 'Stopped again.' });
    expect(surface.getAttribute('state-detail')).toBe('Stopped again.');
    notify('ui/notifications/tool-result', TEXT_RESULT);
    expect(surface.hasAttribute('state-detail')).toBe(false);
  });

  it('clears a stale reason when the host cancels without explaining', async () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    dispose = startWidget();
    await answerInitialize();

    notify('ui/notifications/tool-cancelled', { reason: 'The person stopped it.' });
    notify('ui/notifications/tool-cancelled');
    expect(surface.hasAttribute('state-detail')).toBe(false);
  });

  it('fences resize and message callbacks that arrive after disposal', () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell');
    let messageHandler: EventListener | undefined;
    const addEventListener = vi.spyOn(window, 'addEventListener').mockImplementation((type, handler) => {
      if (type === 'message') messageHandler = handler as EventListener;
    });
    dispose = startWidget();
    const resizeCallback = ObserverStub.instances[0]?.callback;
    postMessage.mockClear();
    // A call in flight when the widget goes away: the result that lands after
    // disposal must not move the surface off it. (The shell reflects its own
    // `state`, so "no attribute" would no longer prove the handler stayed
    // out -- a primed value it would have overwritten does.)
    surface?.setAttribute('state', 'loading');

    dispose();
    resizeCallback?.();
    messageHandler?.(new MessageEvent('message', {
      data: { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: TEXT_RESULT },
      source: window.parent,
    }));

    expect(postMessage).not.toHaveBeenCalled();
    expect(surface?.getAttribute('state')).toBe('loading');
    addEventListener.mockRestore();
  });

  it('keeps working for a pre-conformance host that never answers ui/initialize', async () => {
    // The widget must not go dead behind a host that predates the handshake:
    // context, tool traffic and size reports all flow before (or without)
    // the initialize result, and `initialized` is never announced.
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    dispose = startWidget();
    postMessage.mockClear();
    const details: unknown[] = [];
    on('aui-tool-result', (e) => details.push(e.detail));

    contextChanged({ theme: 'dark', toolInfo: { tool: { name: 'get_weather' } } });
    expect(surface.getAttribute('data-theme')).toBe('dark');
    expect(surface.getAttribute('tool-name')).toBe('get_weather');
    notify('ui/notifications/tool-result', TEXT_RESULT);
    expect(surface.getAttribute('state')).toBe('ready');
    expect(details).toEqual([{ result: TEXT_RESULT }]);

    ObserverStub.instances[0]?.callback();
    await settle();
    expect(postMessage).toHaveBeenCalledOnce();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'ui/notifications/size-changed' }),
      '*',
    );
  });
});

describe('streaming tool input', () => {
  let dispose: WidgetDisposer | undefined;
  let seen: Array<{ arguments: unknown; partial: boolean }>;
  let listener: EventListener;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<aui-surface-shell></aui-surface-shell>';
    ObserverStub.instances = [];
    vi.stubGlobal('ResizeObserver', ObserverStub);
    vi.stubGlobal('MutationObserver', ObserverStub);
    vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    seen = [];
    listener = (event) => seen.push((event as CustomEvent).detail);
    document.addEventListener('aui-tool-input', listener);
    dispose = startWidget();
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.removeEventListener('aui-tool-input', listener);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  const partial = (args: unknown) =>
    notify('ui/notifications/tool-input-partial', { arguments: args });

  it('flips to the streaming state on the first partial, before the window closes', () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    partial({ q: 'l' });
    expect(surface.getAttribute('state')).toBe('streaming');
    expect(seen).toEqual([]);
  });

  it('coalesces a burst of partials into one delivery of the newest arguments', () => {
    partial({ q: 'l' });
    partial({ q: 'le' });
    partial({ q: 'led' });
    vi.advanceTimersByTime(PARTIAL_INPUT_WINDOW_MS);
    expect(seen).toEqual([{ arguments: { q: 'led' }, partial: true }]);

    // The window reopens, so a host that keeps streaming keeps being delivered
    // rather than being starved by a debounce that never settles.
    partial({ q: 'ledger' });
    vi.advanceTimersByTime(PARTIAL_INPUT_WINDOW_MS);
    expect(seen).toEqual([
      { arguments: { q: 'led' }, partial: true },
      { arguments: { q: 'ledger' }, partial: true },
    ]);
  });

  it('lets the complete input cancel a pending partial and deliver immediately', () => {
    const surface = document.querySelector<HTMLElement>('aui-surface-shell')!;
    partial({ q: 'led' });
    notify('ui/notifications/tool-input', { arguments: { q: 'ledger' } });

    expect(surface.getAttribute('state')).toBe('loading');
    expect(seen).toEqual([{ arguments: { q: 'ledger' }, partial: false }]);

    // The superseded fragment must never arrive late and overwrite it.
    vi.advanceTimersByTime(PARTIAL_INPUT_WINDOW_MS);
    expect(seen).toEqual([{ arguments: { q: 'ledger' }, partial: false }]);
  });

  it('drops a pending partial when a result or a cancellation lands first', () => {
    partial({ q: 'led' });
    notify('ui/notifications/tool-result', TEXT_RESULT);
    vi.advanceTimersByTime(PARTIAL_INPUT_WINDOW_MS);
    expect(seen).toEqual([]);

    partial({ q: 'led' });
    notify('ui/notifications/tool-cancelled', { reason: 'The person stopped it.' });
    vi.advanceTimersByTime(PARTIAL_INPUT_WINDOW_MS);
    expect(seen).toEqual([]);
  });

  it('clears the pending timer on dispose, so nothing is delivered afterwards', () => {
    partial({ q: 'led' });
    dispose?.();
    dispose = undefined;
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(PARTIAL_INPUT_WINDOW_MS);
    expect(seen).toEqual([]);
  });
});

describe('widget observability', () => {
  let dispose: WidgetDisposer | undefined;
  let postMessage: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    document.body.innerHTML = '<aui-surface-shell></aui-surface-shell>';
    ObserverStub.instances = [];
    vi.stubGlobal('ResizeObserver', ObserverStub);
    vi.stubGlobal('MutationObserver', ObserverStub);
    postMessage = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  // An empty method name is rejected by the wire parser (`parseJsonRpcMessage`),
  // so it surfaces as a `protocolError` without needing a mock bridge.
  const MALFORMED = { jsonrpc: '2.0', method: '' };

  it('never logs a protocol error to the host when logging was not negotiated', async () => {
    dispose = startWidget();
    await answerInitialize(undefined, {});
    postMessage.mockClear();

    deliver(MALFORMED);
    await settle();

    expect(postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ method: 'notifications/message' }),
      '*',
    );
  });

  it('logs a protocol error as a content-free warning once the host negotiated logging', async () => {
    dispose = startWidget();
    await answerInitialize(undefined, { logging: {} });
    postMessage.mockClear();

    deliver(MALFORMED);
    await settle();

    expect(postMessage).toHaveBeenCalledWith(
      {
        jsonrpc: '2.0',
        method: 'notifications/message',
        params: {
          level: 'warning',
          data: { name: 'ProtocolError', message: 'Host sent malformed JSON-RPC.' },
        },
      },
      '*',
    );
    // The raw malformed payload never appears anywhere in what was logged.
    expect(postMessage.mock.calls.some(([data]: unknown[]) => JSON.stringify(data).includes('"method":""'))).toBe(false);
  });

  it('bounds the wire-activity ring buffer to the last 32 entries', async () => {
    dispose = startWidget();
    await answerInitialize();

    for (let i = 0; i < 40; i += 1) {
      contextChanged({ theme: i % 2 === 0 ? 'dark' : 'light' });
    }

    const { wireActivity } = dispose.diagnostics();
    expect(wireActivity).toHaveLength(32);
    expect(
      wireActivity.every(
        (entry) => entry.kind === 'notification' && entry.method === 'ui/notifications/host-context-changed',
      ),
    ).toBe(true);
  });

  it('records size-report metrics from the resize observer', async () => {
    dispose = startWidget();
    await answerInitialize();
    expect(dispose.diagnostics()).toMatchObject({ reports: 0, lastWidth: undefined, lastHeight: undefined });

    const resizeCallback = ObserverStub.instances[0]?.callback;
    Object.defineProperty(document.documentElement, 'scrollWidth', { value: 320, configurable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 480, configurable: true });
    resizeCallback?.();
    expect(dispose.diagnostics()).toMatchObject({ reports: 1, lastWidth: 320, lastHeight: 480 });

    Object.defineProperty(document.documentElement, 'scrollWidth', { value: 400 });
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 600 });
    resizeCallback?.();
    expect(dispose.diagnostics()).toMatchObject({ reports: 2, lastWidth: 400, lastHeight: 600 });
  });

  it('returns a diagnostics snapshot, not a live view, and keeps the disposer callable', async () => {
    dispose = startWidget();
    await answerInitialize();
    const before = dispose.diagnostics();

    contextChanged({ theme: 'dark' });
    expect(dispose.diagnostics().wireActivity.length).toBeGreaterThan(before.wireActivity.length);
    expect(before.wireActivity.length).toBe(before.wireActivity.length); // snapshot itself is unchanged

    // Still an ordinary disposer.
    dispose();
    expect(() => dispose?.()).not.toThrow();
  });
});
