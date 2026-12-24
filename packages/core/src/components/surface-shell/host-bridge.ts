import {
  McpAppBridge,
  type AppToolDiagnostic,
  type JsonObject,
  type JsonValue,
  type LogLevel,
  type MessageEventLike,
} from '@ahling_dev/agent-ui-mcp-apps';
import {
  hostContextPatchFromBridge,
  mergeHostContext,
  parseHostMessage,
  toolCancelledFromBridge,
  toolInputFromBridge,
  toolResultFromBridge,
  type DisplayMode,
  type HostContext,
  type HostMessage,
} from './host-protocol.js';
import { widgetTools } from './embedded/widget-connection.js';

/**
 * The embedded widget's transport, folded onto `McpAppBridge` from
 * @ahling_dev/agent-ui-mcp-apps. Everything above it still holds only our own
 * types (see host-protocol.ts): this is the one file in the core package that
 * imports the protocol package, and its public surface exposes none of it.
 * Injecting target and source rather than reaching for window keeps this
 * testable without a DOM and keeps the element free of transport concerns.
 *
 * McpAppBridge owns the MCP Apps handshake (spec 2026-01-26): connect() opens
 * with a `ui/initialize` REQUEST correlated by id and bounded by a timeout;
 * the host's result seeds getHostContext() and only then is
 * `ui/notifications/initialized` announced. It also validates every inbound
 * notification, answers `ui/resource-teardown` in any state, and rejects
 * outbound requests (display mode, links) with a real error instead of
 * posting into the void.
 *
 * Degradation for a pre-conformance host — one that never answers
 * `ui/initialize`, or answers it with a result that is not a spec initialize
 * result: McpAppBridge drops notifications until the handshake completes
 * (emitting `protocolError`, which is deliberately not surfaced), rejects
 * connect() once INITIALIZE_TIMEOUT_MS elapses and detaches its own listener.
 * That must not leave the widget dead, so this bridge keeps exactly ONE
 * listener on `source` for its whole connection and feeds every event to
 * McpAppBridge first; while McpAppBridge is not `connected` it also parses
 * the raw payload itself (parseHostMessage, the same P2 parser) and delivers
 * notifications passively, replying to teardown only once McpAppBridge is no
 * longer attached. Size reports go straight to the wire on that path too. No
 * reconnect is attempted: a host that ignored one `ui/initialize` gains
 * nothing from a second, and the passive path already serves it. A spec host
 * never sends a notification before it has received `initialized`, so the
 * passive path is by construction silent for conformant hosts and nothing is
 * ever delivered twice.
 *
 * All outbound postMessage calls target origin '*'. This is not laziness: the
 * spec puts the view behind a sandboxed proxy frame on an origin the view has
 * no way to know in advance, so a specific target origin cannot be supplied.
 * The payloads sent are limited to the initialize handshake (app name/version,
 * protocol version, display modes), `{width,height}`, `{mode}` and `{url}` —
 * nothing sent here is sensitive enough for '*' to matter.
 */

// Sent as appInfo in the ui/initialize handshake. The version mirrors
// packages/core/package.json; it is identification, not a compatibility gate —
// hosts negotiate on protocolVersion, never on appInfo. A literal (not a
// package.json import) keeps the browser bundle free of the manifest; the
// mirror is enforced by a host-bridge test that compares the wire message
// against packages/core/package.json, so a release bump cannot drift it again
// (the 0.2.1 bump did, silently).
const APP_INFO = { name: '@ahling_dev/agent-ui-core', version: '0.13.2' } as const;

/**
 * Every mode the shell can lay out: widget-entry.ts reflects `data-display-mode`
 * and applies safe-area insets for fullscreen and pip. Declared so the host may
 * offer them and so McpAppBridge lets requestDisplayMode() ask for them.
 */
const APP_CAPABILITIES = { availableDisplayModes: ['inline', 'fullscreen', 'pip'] } as const;

/**
 * Generous on purpose: the passive path serves the widget meanwhile, so the
 * only cost of waiting is a late `initialized` for a slow but conformant host,
 * while giving up early would leave such a host without one at all.
 */
const INITIALIZE_TIMEOUT_MS = 60_000;

/** The words in a sampling answer. The protocol allows one block or several. */
function completionText(answer: { readonly content?: unknown }): string {
  const blocks: readonly unknown[] = Array.isArray(answer.content) ? answer.content : [answer.content];
  return blocks
    .map((block) => (typeof block === 'object' && block !== null && 'text' in block && typeof block.text === 'string' ? block.text : ''))
    .join('');
}

export type BridgeTarget = { postMessage(data: unknown, origin: string): void };

type MessageHandler = (event: { data: unknown; source?: unknown; origin?: string }) => void;

export type BridgeSource = {
  addEventListener(type: 'message', handler: MessageHandler): void;
  removeEventListener(type: 'message', handler: MessageHandler): void;
};

export type BridgeOptions = {
  target: BridgeTarget;
  source: BridgeSource;
  /**
   * Exact WindowProxy allowed to send host messages; every inbound
   * MessageEvent.source must be identical to it. Defaults to `target`. Set
   * this in every embedded widget.
   */
  eventSource?: unknown;
  onMessage: (message: HostMessage) => void;
  /** The host is removing the frame; `reason` is its explanation, or a default. */
  onTeardown?: (reason: string) => void;
  /** How long to wait for the host's `ui/initialize` result before going passive. */
  initializeTimeoutMs?: number;
  /**
   * A malformed inbound message. Content-free: error name/message only, the
   * raw payload is never passed through — see McpAppBridge's `protocolError`.
   */
  onProtocolError?: (error: Error) => void;
  /** Content-free lifecycle detail for an app-tool call outcome, as-is. */
  onAppToolDiagnostic?: (diagnostic: AppToolDiagnostic) => void;
};

export class HostBridge {
  #options: BridgeOptions;
  #bridge: McpAppBridge;
  #expectedSource: unknown;
  /** The one listener registered on `source`, while connected. */
  #listener: MessageHandler | undefined;
  /** McpAppBridge's own handler, while it is attached; it never touches `source` directly. */
  #bridgeListener: ((event: MessageEventLike) => void) | undefined;
  #connected = false;
  #lastSize: string | undefined;
  #lastMeasurement: { readonly width: number; readonly height: number } | undefined;
  #context: HostContext | undefined;

  constructor(options: BridgeOptions) {
    this.#options = options;
    this.#expectedSource = options.eventSource === undefined ? options.target : options.eventSource;
    this.#bridge = new McpAppBridge({
      target: options.target,
      // A private relay rather than `options.source`: McpAppBridge attaches
      // and detaches on its own schedule (connect, timeout, teardown), and a
      // second real listener would double-process every message. This bridge
      // holds the only real listener and forwards to whichever handler
      // McpAppBridge currently has registered here.
      source: {
        addEventListener: (_type, listener) => {
          this.#bridgeListener = listener;
        },
        removeEventListener: () => {
          this.#bridgeListener = undefined;
        },
      },
      appInfo: APP_INFO,
      appCapabilities: APP_CAPABILITIES,
      expectedSource: this.#expectedSource,
      targetOrigin: '*',
      initializeTimeoutMs: options.initializeTimeoutMs ?? INITIALIZE_TIMEOUT_MS,
      onTeardown: (reason) => this.#teardown(reason),
    });
    widgetTools.set(this, {
      // callTool clones its arguments through the JSON validator, so a value
      // that is not JSON is refused there rather than trusted here.
      callTool: (name, args) => this.#bridge.callTool(name, args as JsonObject),
      canCallTools: () => this.#bridge.initializeResult?.hostCapabilities.serverTools !== undefined,
      sendMessage: async (text) => (await this.#bridge.sendMessage(text)).isError !== true,
      canSendMessages: () => this.#bridge.initializeResult?.hostCapabilities.message !== undefined,
      shareContext: (text) => this.#bridge.updateModelContext({ content: [{ type: 'text', text }] }),
      canShareContext: () => this.#bridge.initializeResult?.hostCapabilities.updateModelContext !== undefined,
      complete: async ({ system, text, maxTokens, signal }) => completionText(await this.#bridge.createSamplingMessage({
        systemPrompt: system, messages: [{ role: 'user', content: { type: 'text', text } }], maxTokens,
      }, { signal })),
      canComplete: () => this.#bridge.initializeResult?.hostCapabilities.sampling !== undefined,
      openLink: async (url) => (await this.#bridge.openLink(url)).isError !== true,
      canOpenLinks: () => this.#bridge.initializeResult?.hostCapabilities.openLinks !== undefined,
      requestDisplayMode: (mode) => this.requestDisplayMode(mode),
      canShow: (mode) => this.#context?.availableDisplayModes?.includes(mode) === true,
    });
    this.#bridge.on('hostContextChanged', (context) => {
      // McpAppBridge has merged already, so the patch is the whole context and
      // replaces ours outright — the handshake result is authoritative over
      // anything the passive path accumulated before it arrived.
      const patch = hostContextPatchFromBridge(context);
      this.#context = mergeHostContext(undefined, patch);
      this.#deliver({ kind: 'host-context', patch });
    });
    // The first ResizeObserver delivery lands before the handshake can round
    // trip, so it went out on the passive path and was recorded as the last
    // size. A conformant host only honours reports made after initialize, and
    // a static widget may never measure again — so the last measurement is
    // re-issued through McpAppBridge the moment the handshake completes.
    this.#bridge.on('initialized', () => {
      const measurement = this.#lastMeasurement;
      if (!measurement) return;
      this.#lastSize = undefined;
      this.reportSize(measurement.width, measurement.height);
    });
    this.#bridge.on('toolInput', (input) => this.#deliver(toolInputFromBridge(input, false)));
    this.#bridge.on('toolInputPartial', (input) => this.#deliver(toolInputFromBridge(input, true)));
    this.#bridge.on('toolResult', (result) => this.#deliver(toolResultFromBridge(result)));
    this.#bridge.on('toolCancelled', (event) => this.#deliver(toolCancelledFromBridge(event)));
    // Surfaced for observability only, never acted on here: the caller
    // decides what to do with a malformed message or a tool-call outcome
    // (typically forwarding it on as a `log()` call). Before initialization
    // `protocolError` fires for every notification the passive path is about
    // to deliver anyway; that is expected noise, not a reason to withhold it.
    this.#bridge.on('protocolError', ({ error }) => this.#options.onProtocolError?.(error));
    this.#bridge.on('appToolDiagnostic', (diagnostic) => this.#options.onAppToolDiagnostic?.(diagnostic));
  }

  connect(): void {
    // Idempotent: a stray second call (re-show after hide, hot reload) must not
    // leak the first listener or double-process every subsequent message.
    // disconnect() first rather than early-returning, so connect() always
    // yields exactly one live listener regardless of prior state.
    this.disconnect();
    // A fresh handshake is re-established precisely to get authoritative
    // state, so context accumulated under the previous connection must not
    // leak into this one — a field the new host never re-announces would
    // otherwise read as current forever.
    this.#context = undefined;
    this.#lastSize = undefined;
    this.#lastMeasurement = undefined;
    this.#listener = (event) => this.#receive(event);
    this.#options.source.addEventListener('message', this.#listener);
    this.#connected = true;
    this.#bridge.connect().catch(() => {
      // Timed out, a result that is not a spec initialize result, or our own
      // disconnect(). McpAppBridge has detached itself; the passive path in
      // #receive keeps serving the host (see the file comment).
    });
  }

  disconnect(): void {
    this.#connected = false;
    // Rejects the pending initialize (handled above), clears its timer and
    // detaches McpAppBridge from the relay. Idempotent.
    this.#bridge.disconnect();
    if (!this.#listener) return;
    this.#options.source.removeEventListener('message', this.#listener);
    this.#listener = undefined;
  }

  /**
   * The current host context, merged from the initialize result and every
   * host-context-changed patch since. Undefined until the host has reported
   * context at least once — callers render their own defaults until then.
   */
  getHostContext(): HostContext | undefined {
    return this.#context;
  }

  reportSize(width: number, height: number): void {
    if (!this.#connected) return;
    // Hosts resize the frame on every notification, so repeating an unchanged
    // size causes visible thrash.
    const key = `${width}x${height}`;
    if (key === this.#lastSize) return;
    this.#lastSize = key;
    this.#lastMeasurement = { width, height };
    if (this.#bridge.state === 'connected') {
      try {
        this.#bridge.reportSize(width, height);
      } catch {
        // A teardown or disconnect can race a queued ResizeObserver delivery,
        // and a non-finite measurement is refused; neither is worth a throw
        // from inside an observer callback.
      }
      return;
    }
    // Not yet (or never) initialized: McpAppBridge refuses to report, but a
    // pre-conformance host sizes its frame from exactly this notification, so
    // it goes straight to the wire as it always has.
    this.#options.target.postMessage(
      { jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width, height } },
      '*',
    );
  }

  /**
   * Ask the host to switch display mode. Resolves to the mode the host actually
   * chose (which may differ), and getHostContext() reflects it before the
   * promise settles. Rejects when not initialized, when the host has not
   * offered that mode, or when the host answers with an error or not at all.
   */
  requestDisplayMode(mode: DisplayMode): Promise<DisplayMode> {
    return this.#bridge.requestDisplayMode(mode);
  }

  /**
   * Ask the host to open a credential-free HTTP(S) URL. Resolves to whether the
   * host reports having opened it. Rejects when not initialized, when the host
   * did not negotiate link opening, or when it answers with an error or not at
   * all.
   */
  async openLink(url: string): Promise<boolean> {
    const result = await this.#bridge.openLink(url);
    return result.isError !== true;
  }

  /**
   * Forward one log entry to the host over MCP's `notifications/message`.
   * A silent no-op — never a throw — when the host did not negotiate the
   * logging capability or the bridge is not currently connected, so callers
   * (see widget-entry.ts's observability forwarding) can log opportunistically
   * without guarding every call site against a host that may not support it.
   */
  log(level: LogLevel, data: JsonValue, logger?: string): void {
    if (this.#bridge.state !== 'connected') return;
    if (!this.#bridge.initializeResult?.hostCapabilities.logging) return;
    try {
      this.#bridge.log(level, data, logger);
    } catch {
      // A disconnect racing this call, or invalid logger metadata — never
      // worth surfacing from what is meant to be a best-effort log line.
    }
  }

  #receive(event: { data: unknown; source?: unknown; origin?: string }): void {
    if (!this.#connected) return;
    if (event.source !== this.#expectedSource) return;
    const bridgeListener = this.#bridgeListener;
    bridgeListener?.({
      data: event.data,
      source: event.source,
      origin: typeof event.origin === 'string' ? event.origin : '',
    });
    // McpAppBridge delivered it (or dropped it as malformed), or a teardown
    // it handled has just disconnected this bridge.
    if (!this.#connected || this.#bridge.state === 'connected') return;
    // The passive path: handshake pending, timed out or refused.
    const message = parseHostMessage(event.data);
    if (!message) return;
    if (message.kind === 'teardown') {
      // McpAppBridge answers teardown itself in every state while attached;
      // only once it has let go (after a failed handshake) is the reply ours.
      if (bridgeListener) return;
      // The host awaits this reply before tearing the frame down; without it
      // the surface can be removed mid-write.
      this.#options.target.postMessage({ jsonrpc: '2.0', id: message.id, result: {} }, '*');
      this.#teardown('Host requested teardown.');
      return;
    }
    if (message.kind === 'host-context') {
      // Merge before forwarding, so a handler that reads getHostContext()
      // inside onMessage sees the state this message produced.
      this.#context = mergeHostContext(this.#context, message.patch);
    }
    this.#deliver(message);
  }

  #teardown(reason: string): void {
    if (!this.#connected) return;
    this.#options.onTeardown?.(reason);
    // Disconnecting here does not swallow McpAppBridge's own reply: it posts
    // the teardown result to `target` directly once onTeardown has returned.
    this.disconnect();
  }

  #deliver(message: HostMessage): void {
    if (!this.#connected) return;
    this.#options.onMessage(message);
  }
}
