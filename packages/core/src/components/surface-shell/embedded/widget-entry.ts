import './strict-policy.js';
import '../surface-shell.js';
import {
  DEFAULT_LOCALE_CONTEXT,
  setLocaleContext,
  type LocaleContext,
} from '../../../localization.js';
import { bindToolResult } from './bind-structured-content.js';
import { widgetConnections, widgetTools } from './widget-connection.js';
import { HostBridge } from '../host-bridge.js';
import { isToolResultError, readToolResultError } from '../host-protocol.js';
import type {
  ContainerDimensions,
  DisplayMode,
  HostContext,
  HostMessage,
  SafeAreaInsets,
} from '../host-protocol.js';
import { applyHostOrder } from './host-order.js';

const HOST_FONTS_ATTRIBUTE = 'data-aui-host-fonts';

/**
 * How long a burst of `tool-input-partial` deliveries is coalesced before the
 * newest arguments are forwarded to the slotted content.
 *
 * This is a trailing window, not a restarting debounce: the first partial
 * opens the window and every later one inside it only replaces the pending
 * arguments, so a host that streams continuously still gets a delivery about
 * every 50 ms instead of none at all. The `state` attribute is set outside the
 * window, so the surface flips to streaming on the very first partial.
 */
export const PARTIAL_INPUT_WINDOW_MS = 50;

/** Custom events the shell forwards to its slotted content — see surface-shell.ts. */
const TOOL_INPUT_EVENT = 'aui-tool-input';
const TOOL_RESULT_EVENT = 'aui-tool-result';

const gridScrollCaps = new WeakMap<Element, CSSStyleSheet>();

/** Caps a grid's scroll area at the host's maximum height, or lifts the cap. */
function capGridScroll(grid: HTMLElement, maxHeight: number | undefined): void {
  const shadow = grid.shadowRoot;
  if (!shadow) return;
  let sheet = gridScrollCaps.get(grid);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    gridScrollCaps.set(grid, sheet);
    shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet];
  }
  sheet.replaceSync(maxHeight === undefined ? '' : `:host([data-aui-content-height]) .scroll { max-block-size: ${maxHeight}px; }`);
}

/**
 * Spec "Container Dimensions — View Behavior": a fixed axis fills the
 * container, a flexible axis is content-sized up to its bound, an omitted
 * axis is unbounded. Applied to the root element so the ResizeObserver below
 * reports the resulting document size back to the host.
 */
export function applyContainerDimensions(
  root: HTMLElement,
  dimensions: ContainerDimensions | undefined,
): void {
  const style = root.style;
  if (dimensions?.height !== undefined) {
    style.setProperty('height', '100vh');
    style.removeProperty('max-height');
  } else {
    style.removeProperty('height');
    if (dimensions?.maxHeight !== undefined) style.setProperty('max-height', `${dimensions.maxHeight}px`);
    else style.removeProperty('max-height');
  }
  if (dimensions?.width !== undefined) {
    style.setProperty('width', '100vw');
    style.removeProperty('max-width');
  } else {
    style.removeProperty('width');
    if (dimensions?.maxWidth !== undefined) style.setProperty('max-width', `${dimensions.maxWidth}px`);
    else style.removeProperty('max-width');
  }
  // A standalone grid must size from its rows when its host sizes the frame
  // from the body. A viewport-relative scroll cap would shrink with the frame,
  // so the host's own maximum height becomes the cap instead.
  const grid = root.querySelector<HTMLElement>('body > aui-surface-shell > aui-data-grid:only-child');
  if (!grid) return;
  grid.toggleAttribute('data-aui-content-height', dimensions?.height === undefined);
  capGridScroll(grid, dimensions?.maxHeight);
}

/**
 * Spec "Safe Area Insets": padding that keeps content clear of device chrome
 * (a notch, a home indicator). Meaningful only when the host owns the whole
 * viewport — inline is laid out by the host page around the frame, so insets
 * there would double up on padding the host itself already applies. Applied
 * as inline padding (not a `--aui-*` custom property: component CSS may
 * only ever consume those, never have new ones invented for it here) directly
 * on the surface element, so it composes with whatever internal padding a
 * ready-state consumer's content supplies.
 */
export function applySafeAreaInsets(
  surface: HTMLElement,
  insets: SafeAreaInsets | undefined,
  displayMode: DisplayMode | undefined,
): void {
  const style = surface.style;
  if (insets && (displayMode === 'fullscreen' || displayMode === 'pip')) {
    style.setProperty('padding-top', `${insets.top}px`);
    style.setProperty('padding-right', `${insets.right}px`);
    style.setProperty('padding-bottom', `${insets.bottom}px`);
    style.setProperty('padding-left', `${insets.left}px`);
  } else {
    style.removeProperty('padding-top');
    style.removeProperty('padding-right');
    style.removeProperty('padding-bottom');
    style.removeProperty('padding-left');
  }
}

/**
 * `deviceCapabilities.touch`/`.hover`, reflected as `data-touch`/`data-hover`
 * so component CSS can widen hit targets for a touch host or shrink them for
 * a hover-capable one. `context` is the merged host context, so a field the
 * host has never reported (not merely absent from the latest patch) reads as
 * `undefined` here and the attribute is removed rather than left stale.
 */
export function applyDeviceCapabilities(
  surface: HTMLElement,
  context: Pick<HostContext, 'touch' | 'hover'>,
): void {
  if (context.touch === undefined) surface.removeAttribute('data-touch');
  else surface.setAttribute('data-touch', String(context.touch));
  if (context.hover === undefined) surface.removeAttribute('data-hover');
  else surface.setAttribute('data-hover', String(context.hover));
}

/**
 * Host fonts go in at document level: `@font-face` does not cross a shadow
 * boundary, so a component stylesheet cannot carry them. One owned `<style>`
 * is replaced in place, so a host that re-sends or revokes its fonts never
 * accumulates stale rules. `textContent` keeps the CSS inert as markup.
 */
export function applyHostFonts(target: Document, fontCss: string | undefined): void {
  let element = target.head.querySelector<HTMLStyleElement>(`style[${HOST_FONTS_ATTRIBUTE}]`);
  if (fontCss === undefined || fontCss.length === 0) {
    element?.remove();
    return;
  }
  if (!element) {
    element = target.createElement('style');
    element.setAttribute(HOST_FONTS_ATTRIBUTE, '');
    target.head.append(element);
  }
  if (element.textContent !== fontCss) element.textContent = fontCss;
}

export function applyWidgetLocale(
  target: Document,
  hostContext: Pick<HostContext, 'locale' | 'timeZone'> = {},
): LocaleContext {
  const context = setLocaleContext(target, {
    locale: hostContext.locale ?? DEFAULT_LOCALE_CONTEXT.locale,
    timeZone: hostContext.timeZone ?? DEFAULT_LOCALE_CONTEXT.timeZone,
  });
  target.documentElement.lang = context.locale;
  target.documentElement.dir = context.direction;
  target.documentElement.dataset['auiTimeZone'] = context.timeZone;
  return context;
}

/**
 * The embedded-mode entry point. Attaching the bridge here rather than inside
 * the element is what keeps controlled and declarative consumers from paying
 * for transport they never use.
 *
 * `startWidget()` is exported rather than run at module scope so importing
 * this module never touches `window.parent`, `ResizeObserver` or the DOM as a
 * side effect. Module-scope side effects here were previously protected from
 * the guard suite only by living in a nested directory the component loader
 * (tools/guards/load-real-components.ts) happens not to walk — nothing
 * asserts it stays shallow, and the first time it becomes recursive this
 * would execute inside happy-dom and take the suite down. The document that
 * ships this widget calls `startWidget()` itself in a two-line inline
 * bootstrap after the bundle loads (see ./build-widget.ts).
 */
/** One entry of wire traffic, classified by its JSON-RPC 2.0 envelope shape alone. */
export type WireActivityKind = 'notification' | 'request' | 'response' | 'error';

/**
 * Content-free by construction: `method` is a protocol operation name, never
 * tool arguments, results, or any other host payload; a response or error
 * entry carries no `method` at all, since the envelope that identifies one
 * (`{ id, result }` / `{ id, error }`) does not name the request it answers.
 */
export type WireActivityEntry = {
  readonly kind: WireActivityKind;
  readonly method?: string;
  /** `performance.now()` at the moment the message crossed the wire. */
  readonly at: number;
};

/** Everything `diagnostics()` reports: recent wire traffic and size-report activity. */
export type WidgetDiagnostics = {
  readonly wireActivity: readonly WireActivityEntry[];
  readonly reports: number;
  readonly lastWidth: number | undefined;
  readonly lastHeight: number | undefined;
};

export type WidgetDisposer = {
  (): void;
  /** A snapshot, not a live view — safe to hold onto after the widget disposes. */
  diagnostics(): WidgetDiagnostics;
};

/** Last 32 entries only; older activity is dropped, oldest first. */
const WIRE_ACTIVITY_LIMIT = 32;

/**
 * Classifies a raw postMessage payload by its JSON-RPC 2.0 shape alone — a
 * `method` field makes it a notification (no `id`) or a request (`id` set);
 * otherwise an `error` or `result` field makes it an error or a response.
 * Anything else (not an object, or none of the above) is not wire traffic
 * this ring buffer tracks. Never reads any other field, so nothing content-
 * bearing (arguments, results, host payloads) can end up in an entry.
 */
function classifyWireMessage(data: unknown): { kind: WireActivityKind; method?: string } | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const record = data as Record<string, unknown>;
  if (typeof record['method'] === 'string') {
    return { kind: record['id'] === undefined ? 'notification' : 'request', method: record['method'] };
  }
  if ('error' in record) return { kind: 'error' };
  if ('result' in record) return { kind: 'response' };
  return undefined;
}

function setOrRemove(element: HTMLElement, name: string, value: string | undefined): void {
  if (value === undefined) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

let activeDisposer: WidgetDisposer | undefined;

export function startWidget(): WidgetDisposer {
  if (activeDisposer) return activeDisposer;

  const surface = document.querySelector<HTMLElement>('aui-surface-shell');
  const lifetime = new AbortController();
  applyWidgetLocale(document);
  let disposed = false;
  // Names applied from the previous context, so a host that stops sending a
  // variable (the wire replaces `styles.variables` wholesale) also stops
  // styling with it, instead of the stale inline value living on.
  let appliedVariables = new Set<string>();
  // The newest partial arguments awaiting the end of the coalescing window,
  // boxed so an `undefined` payload is still a real pending delivery.
  let pendingPartial: { readonly payload: unknown } | undefined;
  let partialTimer: ReturnType<typeof setTimeout> | undefined;

  function clearPendingPartial(): void {
    if (partialTimer !== undefined) clearTimeout(partialTimer);
    partialTimer = undefined;
    pendingPartial = undefined;
  }

  // Bounded ring buffer of wire traffic for diagnostics() — see
  // classifyWireMessage for what makes it into an entry.
  const wireActivity: WireActivityEntry[] = [];
  function recordWireActivity(data: unknown): void {
    const classified = classifyWireMessage(data);
    if (!classified) return;
    wireActivity.push({
      kind: classified.kind,
      ...(classified.method === undefined ? {} : { method: classified.method }),
      at: performance.now(),
    });
    if (wireActivity.length > WIRE_ACTIVITY_LIMIT) wireActivity.shift();
  }

  let sizeReportCount = 0;
  let lastReportedWidth: number | undefined;
  let lastReportedHeight: number | undefined;

  function diagnostics(): WidgetDiagnostics {
    return {
      wireActivity: [...wireActivity],
      reports: sizeReportCount,
      lastWidth: lastReportedWidth,
      lastHeight: lastReportedHeight,
    };
  }

  /**
   * The shell is the event target, so slotted content listens on it (or on
   * `document`, which the composed bubble reaches) and never has to know the
   * host transport. Details are the values `parseHostMessage` read out of a
   * postMessage payload, so they are already structured clones — nothing is
   * copied or re-serialised here.
   */
  function emit(type: string, detail: unknown): void {
    if (disposed || !surface) return;
    surface.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  /** Replaces the host's style variables wholesale, as the wire does. */
  function applyVariables(shell: HTMLElement, variables: Readonly<Record<string, string>>): void {
    const next = new Set(Object.keys(variables));
    for (const name of appliedVariables) {
      if (!next.has(name)) shell.style.removeProperty(name);
    }
    for (const [name, value] of Object.entries(variables)) {
      shell.style.setProperty(name, value);
    }
    appliedVariables = next;
  }

  function applyHostContext(shell: HTMLElement): void {
    // The message carries only the changed fields; the bridge merges patches
    // before delivering, so the accessor is always the full current context.
    const context = bridge.getHostContext();
    if (!context) return;
    applyWidgetLocale(document, context);
    shell.setAttribute('data-theme', context.theme);
    // The element's own attribute, not the derived data-display-mode: the
    // shell reflects displayMode into data-* on every update, so writing the
    // derived one directly is undone by the next state change.
    if (context.displayMode) shell.setAttribute('display-mode', context.displayMode);
    applyVariables(shell, context.variables);
    applyHostOrder(shell, context);
    applyContainerDimensions(document.documentElement, context.containerDimensions);
    applySafeAreaInsets(shell, context.safeAreaInsets, context.displayMode);
    applyDeviceCapabilities(shell, context);
    setOrRemove(shell, 'tool-name', context.toolName);
    applyHostFonts(document, context.fontCss);
  }

  function applyToolInput(shell: HTMLElement, payload: unknown, partial: boolean): void {
    shell.setAttribute('state', partial ? 'streaming' : 'loading');
    // Any cancellation reason on screen describes a call that is over.
    shell.removeAttribute('state-detail');
    if (!partial) {
      // The complete input supersedes whatever fragment is still pending.
      clearPendingPartial();
      emit(TOOL_INPUT_EVENT, { arguments: payload, partial: false });
      return;
    }
    pendingPartial = { payload };
    partialTimer ??= setTimeout(() => {
      partialTimer = undefined;
      const latest = pendingPartial;
      pendingPartial = undefined;
      if (disposed || !latest) return;
      emit(TOOL_INPUT_EVENT, { arguments: latest.payload, partial: true });
    }, PARTIAL_INPUT_WINDOW_MS);
  }

  function applyToolResult(shell: HTMLElement, payload: unknown): void {
    clearPendingPartial();
    // A failed CallToolResult (isError) is the designed error state, not a
    // ready slot with nothing to bind; its first text block is the detail.
    const errorDetail = readToolResultError(payload);
    const failed = isToolResultError(payload);
    shell.setAttribute('state', failed ? 'error' : payload === undefined ? 'empty' : 'ready');
    setOrRemove(shell, 'state-detail', errorDetail);
    // One call site on purpose: everything the built document needs to turn
    // a result into a rendered component lives in ./bind-structured-content.
    bindToolResult(shell, payload);
    emit(TOOL_RESULT_EVENT, { result: payload });
  }

  function apply(message: HostMessage): void {
    if (disposed || !surface) return;
    if (message.kind === 'host-context') applyHostContext(surface);
    if (message.kind === 'tool-input') applyToolInput(surface, message.payload, message.partial);
    if (message.kind === 'tool-result') applyToolResult(surface, message.payload);
    if (message.kind === 'tool-cancelled') {
      clearPendingPartial();
      surface.setAttribute('state', 'empty');
      setOrRemove(surface, 'state-detail', message.reason);
    }
  }

  // Declared before `bridge` so its teardown can disconnect both without
  // relying on TDZ timing: the observer only ever fires asynchronously,
  // after both consts below are fully initialized.
  const observer = new ResizeObserver(() => {
    if (disposed) return;
    const root = document.documentElement;
    const width = root.scrollWidth;
    const fixedHeight = bridge.getHostContext()?.containerDimensions?.height !== undefined;
    // The root's scroll height is at least the iframe viewport, even after
    // content shrinks. Let flexible hosts shrink back to the body height.
    const height = fixedHeight ? root.scrollHeight : document.body.scrollHeight || root.scrollHeight;
    sizeReportCount += 1;
    lastReportedWidth = width;
    lastReportedHeight = height;
    bridge.reportSize(width, height);
  });

  const removalObserver = new MutationObserver(() => {
    if (surface && !surface.isConnected) dispose();
  });

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    lifetime.abort();
    if (surface) widgetConnections.delete(surface);
    clearPendingPartial();
    bridge.disconnect();
    observer.disconnect();
    removalObserver.disconnect();
    window.removeEventListener('pagehide', dispose);
    if (activeDisposer === disposer) activeDisposer = undefined;
  }

  // `dispose` is a hoisted function declaration, so it is already callable
  // here even though this line sits above its own definition in the file.
  const disposer = dispose as WidgetDisposer;
  disposer.diagnostics = diagnostics;

  // The wrapped target/source below add nothing to what already crosses the
  // wire — every message they see was going to be posted or received either
  // way — they only mirror its JSON-RPC envelope into the ring buffer above.
  // Exactly one listener is ever registered at a time (HostBridge.connect()
  // always disconnects first), so a single slot is enough to pair each
  // removeEventListener with the wrapper that addEventListener created for it.
  let wrappedMessageHandler: ((event: { data: unknown; source?: unknown; origin?: string }) => void) | undefined;

  const bridge = new HostBridge({
    target: {
      postMessage: (data, origin) => {
        recordWireActivity(data);
        window.parent.postMessage(data, origin);
      },
    },
    source: {
      addEventListener: (type, handler) => {
        wrappedMessageHandler = (event) => {
          recordWireActivity(event.data);
          handler(event);
        };
        window.addEventListener(type, wrappedMessageHandler);
      },
      removeEventListener: (type) => {
        if (wrappedMessageHandler) window.removeEventListener(type, wrappedMessageHandler);
        wrappedMessageHandler = undefined;
      },
    },
    eventSource: window.parent,
    onMessage: apply,
    onTeardown: dispose,
    // Content-free forwarding: an error's name/message, and the diagnostic's
    // already-content-free fields as-is — never tool arguments, results, or
    // any other host payload. bridge.log() itself no-ops when the host never
    // negotiated logging, so no capability check is needed here.
    onProtocolError: (error) => bridge.log('warning', { name: error.name, message: error.message }),
    onAppToolDiagnostic: (diagnostic) => bridge.log('warning', { ...diagnostic }),
  });

  const tools = widgetTools.get(bridge);
  if (surface && tools) widgetConnections.set(surface, { ...tools, signal: lifetime.signal });
  bridge.connect();
  observer.observe(document.documentElement);
  observer.observe(document.body);
  removalObserver.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('pagehide', dispose);
  activeDisposer = disposer;
  return disposer;
}
