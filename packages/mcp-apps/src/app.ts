import {
  McpAppBridge,
  type BridgeOptions,
  type BridgeRequestOptions,
  type MessageEventSource,
  type PostMessageTarget,
} from './bridge.js';
import {
  McpAppsError,
  type AppInfo,
  type CallToolResult,
  type DisplayMode,
  type HostContext,
  type JsonObject,
} from './types.js';

/**
 * One call that turns a hand-built view into an MCP App: it connects the
 * bridge, keeps the document styled from the host's context, reports the
 * document's size, and hands back the few host actions a custom app uses.
 *
 * A view built from catalog components already gets this from the built
 * widget. This entry is for an app that renders its own document.
 */

/** Custom properties only: a host cannot set `position` or `display` on the root through its variables. */
const CUSTOM_PROPERTY_NAME = /^--[a-z0-9-]{1,128}$/u;
const MAX_FONT_CSS_LENGTH = 100_000;
const HOST_FONTS_ATTRIBUTE = 'data-mcp-app-host-fonts';

/** The server answered a tool call with `isError`. `message` is its first text block, or built-in copy. */
export class McpAppToolError extends McpAppsError {
  readonly tool: string;
  readonly result: CallToolResult;

  constructor(tool: string, result: CallToolResult) {
    super(toolErrorText(result) ?? `The ${tool} tool reported an error.`);
    this.name = 'McpAppToolError';
    this.tool = tool;
    this.result = result;
  }
}

/** The first non-empty text block of a tool result. */
export function toolErrorText(result: CallToolResult): string | undefined {
  for (const block of result.content) {
    if (block.type === 'text' && typeof block.text === 'string' && block.text.trim().length > 0) return block.text;
  }
  return undefined;
}

export type HostStyleState = { variables: Set<string> };

function applyFonts(target: Document, css: string | undefined): void {
  let element = target.head.querySelector<HTMLStyleElement>(`style[${HOST_FONTS_ATTRIBUTE}]`);
  if (css === undefined || css.length === 0 || css.length > MAX_FONT_CSS_LENGTH) {
    element?.remove();
    return;
  }
  if (!element) {
    element = target.createElement('style');
    element.setAttribute(HOST_FONTS_ATTRIBUTE, '');
    target.head.append(element);
  }
  // textContent keeps the host's CSS inert as markup.
  if (element.textContent !== css) element.textContent = css;
}

function applyVariables(
  root: HTMLElement,
  variables: Readonly<Record<string, string>>,
  state: HostStyleState,
): void {
  const next = new Set<string>();
  for (const [name, value] of Object.entries(variables)) {
    if (typeof value !== 'string' || !CUSTOM_PROPERTY_NAME.test(name)) continue;
    root.style.setProperty(name, value);
    next.add(name);
  }
  // The wire replaces `styles.variables` wholesale, so a name the host stopped sending stops styling.
  for (const name of state.variables) {
    if (!next.has(name)) root.style.removeProperty(name);
  }
  state.variables = next;
}

/**
 * Style `root` from a host context: `data-theme` and `color-scheme` from the
 * theme, the host's custom properties inline, `data-display-mode`, and the
 * host's font CSS in one owned `<style>` in the document head. Pass the same
 * `state` on every call so revoked variables are removed.
 */
export function applyHostStyles(root: HTMLElement, context: HostContext, state: HostStyleState): void {
  if (context.theme === 'light' || context.theme === 'dark') {
    root.setAttribute('data-theme', context.theme);
    root.style.setProperty('color-scheme', context.theme);
  }
  if (context.displayMode) root.setAttribute('data-display-mode', context.displayMode);
  applyVariables(root, context.styles?.variables ?? {}, state);
  applyFonts(root.ownerDocument, context.styles?.css?.fonts);
}

export type ConnectMcpAppOptions = AppInfo & {
  /** Receives the theme, display mode and host style variables. Defaults to the document element. Size is always the document's. */
  readonly root?: HTMLElement;
  /** Display modes the view can render. Defaults to inline only. */
  readonly displayModes?: readonly DisplayMode[];
  /** Called once after connecting and again on every host context change, with the merged context. */
  readonly onHostContext?: (context: HostContext) => void;
  /** The complete arguments of the tool call that opened this view. */
  readonly onToolInput?: (arguments_: JsonObject | undefined) => void;
  /** The result of the tool call that opened this view. */
  readonly onToolResult?: (result: CallToolResult) => void;
  /** Awaited before the host removes the frame. */
  readonly onTeardown?: (reason: string) => void | Promise<void>;
  /**
   * Style `root` from the host's theme, variables and fonts. Defaults to true.
   * Pass false for a view with a fixed palette; `onHostContext` still runs.
   */
  readonly hostStyles?: boolean;
  /** Report the document's size to the host as it changes. Defaults to true. */
  readonly autoResize?: boolean;
  /** Wire bounds for inbound messages. Raise `maxEntries` for a view that reads very large tool results. */
  readonly protocolLimits?: BridgeOptions['protocolLimits'];
  /** An inbound message was malformed or over a limit and was dropped. The payload is never passed. */
  readonly onProtocolError?: (error: Error) => void;
  readonly requestTimeoutMs?: number;
  readonly initializeTimeoutMs?: number;
  /** Defaults to `window.parent`. */
  readonly target?: PostMessageTarget;
  /** Defaults to `window`. */
  readonly source?: MessageEventSource;
};

export type McpApp = {
  /** The underlying bridge, for anything this object does not wrap. */
  readonly bridge: McpAppBridge;
  /** The merged host context, patches applied. */
  readonly hostContext: HostContext | undefined;
  readonly canCallTools: boolean;
  readonly canOpenLinks: boolean;
  /** Calls a server tool. Throws `McpAppToolError` when the server answers with `isError`. */
  callTool(name: string, arguments_?: JsonObject, options?: BridgeRequestOptions): Promise<CallToolResult>;
  /** Whether both the view and the host offer the mode. */
  canShow(mode: DisplayMode): boolean;
  /** Resolves to the mode the host chose, which may differ from the one asked for. */
  requestDisplayMode(mode: DisplayMode): Promise<DisplayMode>;
  /** Asks the host to open an `http(s)` link. Resolves to whether it did. */
  openLink(url: string): Promise<boolean>;
  /** Stops size reports and disconnects. */
  close(): void;
};

/** Everything scrolled away from its start, shadow trees included. */
function scrolled(root: Element | ShadowRoot): Element[] {
  const found = root instanceof Element && (root.scrollTop !== 0 || root.scrollLeft !== 0) ? [root] : [];
  if (root instanceof Element && root.shadowRoot) found.push(...scrolled(root.shadowRoot));
  for (const child of root.children) found.push(...scrolled(child));
  return found;
}

/** The size a host should give the frame: the width it already has, and the height the content wants. */
function measure(page: HTMLElement): { readonly width: number; readonly height: number } {
  // A document stretched to its frame reports the frame's height back, so the frame could never shrink.
  const height = page.style.height;
  // A pane that scrolls because the page has a fixed height grows to fit for a moment, which sends it to its top.
  const places = scrolled(page).map((element) => ({ element, top: element.scrollTop, left: element.scrollLeft }));
  page.style.height = 'max-content';
  const box = page.getBoundingClientRect();
  page.style.height = height;
  for (const { element, top, left } of places) element.scrollTo({ top, left, behavior: 'instant' });
  return { width: Math.ceil(page.ownerDocument.defaultView?.innerWidth ?? box.width), height: Math.ceil(box.height) };
}

/** Reports the whole document whichever element is styled: a narrower element's width would shrink the frame. */
function observeSize(bridge: McpAppBridge, page: HTMLElement): () => void {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  let frame: number | undefined;
  const report = (): void => {
    frame = undefined;
    if (bridge.state !== 'connected') return;
    const { width, height } = measure(page);
    bridge.reportSize(width, height);
  };
  // One report per frame: a layout pass can fire the observer several times.
  const schedule = (): void => {
    frame ??= requestAnimationFrame(report);
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(page);
  observer.observe(page.ownerDocument.body);
  report();
  return () => {
    observer.disconnect();
    if (frame !== undefined) cancelAnimationFrame(frame);
  };
}

function createApp(
  bridge: McpAppBridge,
  displayModes: readonly DisplayMode[],
  stop: () => void,
): McpApp {
  const capabilities = bridge.initializeResult?.hostCapabilities ?? {};
  return {
    bridge,
    get hostContext() {
      return bridge.hostContext;
    },
    canCallTools: capabilities.serverTools !== undefined,
    canOpenLinks: capabilities.openLinks !== undefined,
    async callTool(name, arguments_ = {}, options) {
      const result = await bridge.callTool(name, arguments_, options);
      if (result.isError === true) throw new McpAppToolError(name, result);
      return result;
    },
    canShow(mode) {
      return displayModes.includes(mode) && (bridge.hostContext?.availableDisplayModes?.includes(mode) ?? false);
    },
    requestDisplayMode: (mode) => bridge.requestDisplayMode(mode),
    async openLink(url) {
      try {
        const result = await bridge.openLink(url);
        return result.isError !== true;
      } catch {
        return false;
      }
    },
    close() {
      stop();
      bridge.destroy();
    },
  };
}

/**
 * Connect this document to its MCP Apps host. Rejects when no host answers
 * `ui/initialize` in time, so the caller can show how to open the app.
 */
export async function connectMcpApp(options: ConnectMcpAppOptions): Promise<McpApp> {
  const root = options.root ?? document.documentElement;
  const displayModes = options.displayModes ?? ['inline'];
  const styles: HostStyleState = { variables: new Set() };
  const bridge = new McpAppBridge({
    target: options.target ?? window.parent,
    source: options.source ?? window,
    appInfo: { name: options.name, version: options.version },
    appCapabilities: { availableDisplayModes: displayModes },
    ...(options.requestTimeoutMs === undefined ? {} : { requestTimeoutMs: options.requestTimeoutMs }),
    ...(options.initializeTimeoutMs === undefined ? {} : { initializeTimeoutMs: options.initializeTimeoutMs }),
    ...(options.onTeardown === undefined ? {} : { onTeardown: options.onTeardown }),
    ...(options.protocolLimits === undefined ? {} : { protocolLimits: options.protocolLimits }),
  });

  let delivered = false;
  const receiveContext = (context: HostContext): void => {
    delivered = true;
    if (options.hostStyles !== false) applyHostStyles(root, context, styles);
    options.onHostContext?.(context);
  };
  // Subscribed before connecting: a host may send the opening tool's input and result right after initialize.
  bridge.on('hostContextChanged', receiveContext);
  if (options.onToolInput) {
    const onToolInput = options.onToolInput;
    bridge.on('toolInput', (input) => onToolInput(input.arguments));
  }
  if (options.onToolResult) bridge.on('toolResult', options.onToolResult);
  if (options.onProtocolError) {
    const onProtocolError = options.onProtocolError;
    bridge.on('protocolError', ({ error }) => onProtocolError(error));
  }

  try {
    await bridge.connect();
  } catch (error) {
    bridge.destroy();
    throw error;
  }
  // The bridge announces the context it connected with; this covers a host that sent none until later.
  if (!delivered && bridge.hostContext) receiveContext(bridge.hostContext);
  const stop = options.autoResize === false ? () => undefined : observeSize(bridge, root.ownerDocument.documentElement);
  return createApp(bridge, displayModes, stop);
}
