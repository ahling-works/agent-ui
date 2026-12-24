import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import {
  MCP_APP_CAPABILITIES,
  MCP_APP_CAPABILITY_SUMMARIES,
  SUPPORTED_RENDER_MODES,
  buildIframeAllow,
  buildMcpAppCsp,
  buildSandboxTokens,
  parseCapabilityLabels,
  parseCapabilityList,
  parseHostReport,
  partitionCapabilities,
  type McpAppCapability,
  type McpAppHostReport,
  type SupportedMcpAppRenderMode,
} from '@ahling_dev/agent-ui-mcp-apps';
import * as z from 'zod';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './app-host.css?inline';

/**
 * The host frame for an app this surface did not write.
 *
 * Everything here starts from one assumption: the framed document may be
 * hostile, or merely wrong, and neither the person nor the surrounding surface
 * should have to find that out the hard way. So the element grants nothing by
 * default, contains a crash instead of propagating it, and never renders a
 * control that decides anything on the person's behalf.
 *
 * ### It does not own consent, and that is the design
 *
 * `tools/guards/consent-boundary.test.ts` is an allowlist naming `ToolCallCard`
 * as the only entry permitted to render a consent control inside its own shadow
 * root, and the reason is stated in that file: a gate that lives in a shadow
 * root disappears with the custom element, so a blocked or un-upgraded element
 * takes the gate with it rather than merely its styling. An app-host is exactly
 * the surface where that matters most.
 *
 * So a capability request LEAVES: the element emits
 * `aui-app-capability-requested` and stops. Whether to grant is the host
 * application's decision, rendered on the host's own consent surface with the
 * controls in its light DOM, and it comes back as a changed
 * `allowed-capabilities`. Until it does, the capability is denied and the
 * denial is recorded. The element renders the fact of a denial - in the access
 * summary, and in the `error` state when the app cannot proceed without it -
 * and never the choice.
 *
 * A denied permission is deliberately NOT a sixth state (ruled 2026-09-02):
 * `packages/core/src/states.ts` has five and they are the five.
 *
 * ### Rendering modes
 *
 * Wave 1 delivers `sandboxed-iframe` and `structured`. `remote-dom` and
 * `safe-html` exist in `McpAppRenderMode` in `@ahling_dev/agent-ui-mcp-apps` as
 * named extension points with no implementation behind them; asking for one
 * here is a prop the schema does not accept, which is the honest refusal.
 *
 * ### Policy is never hand-written
 *
 * The CSP comes from `buildMcpAppCsp`, the `allow` list from `buildIframeAllow`
 * and the sandbox tokens from `buildSandboxTokens`. This element assembles no
 * policy fragment of its own - a host that writes its own has silently forked
 * the one the server declared and the guard suite checks.
 */
const STATE_COPY = {
  loading: { title: 'Opening this app', detail: 'Preparing an isolated frame for it.' },
  streaming: { title: 'This app is still starting', detail: 'It has not finished loading yet.' },
  empty: {
    title: 'No app selected',
    detail: 'Nothing has been handed to this frame yet.',
    action: 'Choose an app',
  },
  error: {
    title: 'This app could not start',
    detail: 'It failed to load, stopped responding, or needs access it has not been given.',
    action: 'Reload',
  },
  offline: {
    title: 'Showing this app as it was last loaded',
    detail: 'The connection dropped, so what it shows may be out of date.',
  },
  ready: { title: 'App' },
} as const satisfies SurfaceStateCopy;

/** Why the frame is not running, when it is not. Drives the failure detail line. */
type FailureKind = 'none' | 'load-failed' | 'crashed' | 'capability-blocked';

export const APP_HOST_TEXT_LIMITS = Object.freeze({
  resourceUri: 2_048,
  appName: 256,
  appSource: 256,
  reason: 512,
  document: 2_000_000,
});

function boundedText(value: string, limit: number): string {
  if (value.length <= limit) return value;
  let end = limit - 1;
  const previous = value.charCodeAt(end - 1);
  const current = value.charCodeAt(end);
  if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff) end -= 1;
  return `${value.slice(0, end)}...`;
}

@customElement('aui-app-host')
export class AppHost extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The ui:// identity of the app being framed. Displayed, audited, and named in the open-elsewhere request. */
  @property({ type: String, attribute: 'resource-uri' }) accessor resourceUri = '';

  /** The app display name, as its publisher declared it. */
  @property({ type: String, attribute: 'app-name' }) accessor appName = '';

  /** Where the app came from, in words a person can judge: a publisher, a server, a workspace. */
  @property({ type: String, attribute: 'app-source' }) accessor appSource = '';

  /** How to render the app. `structured` shows the summary and the host-projected fallback without running anything. */
  @property({ type: String }) accessor mode: SupportedMcpAppRenderMode = 'sandboxed-iframe';

  /**
   * The sandbox policy. `strict` is the only value: scripts, and nothing else.
   *
   * A single-valued enum is deliberate. It reserves the attribute, makes the
   * policy something a reader can see rather than a default they have to know,
   * and refuses the shape where a host widens isolation by typing a word.
   */
  @property({ type: String }) accessor sandbox: 'strict' = 'strict';

  /** Capability ids the host has already granted. Everything absent from this list is denied. */
  @property({ type: Array, attribute: 'allowed-capabilities' })
  accessor allowedCapabilities: readonly string[] = [];

  /** Capability ids the app declares it will ask for, so the access summary is honest before it runs. */
  @property({ type: Array, attribute: 'requested-capabilities' })
  accessor requestedCapabilities: readonly string[] = [];

  /**
   * App-supplied wording for the access summary, `{ [capability]: label }`, so a
   * real app can say "Read your messages" instead of the framework's generic
   * line. Words only: every declared capability still renders a row with its
   * own in-use or blocked mark, unknown keys are dropped, values are trimmed,
   * bounded and rendered as text, and a missing or blank label falls back to
   * the localized or default summary.
   */
  @property({
    attribute: 'capability-labels',
    converter: {
      fromAttribute: (value: string | null): unknown => parseCapabilityLabels(value ?? ''),
    },
  })
  accessor capabilityLabels: Readonly<Record<string, string>> = {};

  /**
   * The app HTML, with its policy already inlined - the `document` field of
   * `createMcpAppHostPlan`. A property rather than an attribute: a whole
   * document does not belong in markup.
   */
  @property({ attribute: false }) accessor appDocument = '';

  /**
   * The CSP the resource declared, passed straight through to `buildMcpAppCsp`.
   * Absent, the element builds the spec's restrictive default.
   */
  @property({ attribute: false }) accessor csp: Parameters<typeof buildMcpAppCsp>[0] = undefined;

  /** The sandbox permissions the resource declared. Absent, the app gets none. */
  @property({ attribute: false }) accessor permissions: Parameters<typeof buildIframeAllow>[0] = undefined;

  @state() private accessor failure: FailureKind = 'none';
  @state() private accessor blockedCapability: McpAppCapability | undefined = undefined;

  #frameWindow: WindowProxy | null = null;
  readonly #onMessage = (event: MessageEvent): void => this.#receive(event);

  override connectedCallback(): void {
    super.connectedCallback();
    // `window` may be absent under a non-browser render; the element still has
    // to construct and draw its structured fallback there.
    globalThis.window?.addEventListener('message', this.#onMessage);
  }

  override disconnectedCallback(): void {
    globalThis.window?.removeEventListener('message', this.#onMessage);
    this.#frameWindow = null;
    super.disconnectedCallback();
  }

  protected override updated(): void {
    // Inline app scripts can report a startup failure before iframe load.
    // Capture its browsing context as soon as Lit inserts the frame, while
    // retaining exact source authentication for every incoming report.
    this.#frameWindow = this.shadowRoot?.querySelector('iframe')?.contentWindow ?? null;
  }

  /** Capability ids the host has granted, after unknown ids are dropped. */
  get grantedCapabilities(): readonly McpAppCapability[] {
    return parseCapabilityList(this.allowedCapabilities);
  }

  /** What the app said it wants, after unknown ids are dropped. */
  get declaredCapabilities(): readonly McpAppCapability[] {
    return parseCapabilityList(this.requestedCapabilities);
  }

  /** The app's own capability wording, after unknown keys and blank values are dropped. */
  get labels(): Readonly<Partial<Record<McpAppCapability, string>>> {
    return parseCapabilityLabels(this.capabilityLabels);
  }

  /** The words a disclosure row uses: the app's label, else the localized or default summary. */
  private capabilityText(capability: McpAppCapability): string {
    return (
      this.labels[capability] ??
      this.text(`capability.${capability}`, MCP_APP_CAPABILITY_SUMMARIES[capability])
    );
  }

  /** The finished CSP for this app. Built, never written. */
  get policy(): string {
    try {
      return buildMcpAppCsp(this.csp);
    } catch {
      return buildMcpAppCsp();
    }
  }

  /** The finished iframe `allow` value. Built, never written. */
  get allow(): string {
    try {
      return buildIframeAllow(this.permissions);
    } catch {
      return '';
    }
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (this.failure !== 'none') return 'error';
    if (this.resourceUri.trim() === '') return supplied === 'ready' ? 'empty' : supplied;
    if (this.mode === 'sandboxed-iframe' && this.appDocument.trim() === '' && supplied === 'ready') {
      return 'empty';
    }
    return supplied;
  }

  /**
   * Inbound messages from the framed app.
   *
   * Authenticated by exact `MessageEvent.source` identity against the frame
   * this element created - the same scheme the bridge and the sandbox relay
   * use, and the only one available here: the frame runs in an opaque origin,
   * so its `event.origin` is the string "null" and matches every other
   * sandboxed frame on the page. Origin is not an identity when there is none.
   *
   * `parseHostReport` is total: anything that is not a well-formed report,
   * including input that throws while being read, comes back `null` and is
   * dropped without a trace on the surface.
   */
  #receive(event: MessageEvent): void {
    if (this.#frameWindow === null || event.source !== this.#frameWindow) return;
    const report = parseHostReport(event.data);
    if (report === null) return;
    this.handleReport(report);
  }

  /**
   * Applies one report. Exposed to the component's own tests so the message
   * path can be proven without a real cross-document post, which no
   * DOM-in-Node implementation delivers faithfully.
   */
  handleReport(report: McpAppHostReport): void {
    switch (report.kind) {
      case 'ready':
        this.failure = 'none';
        this.blockedCapability = undefined;
        return;
      case 'error':
        this.fail('crashed', report.reason);
        return;
      case 'capability-request':
        this.requestCapability(report);
    }
  }

  /**
   * A capability the app asked for.
   *
   * Already granted: recorded as used, and nothing is asked of anyone. Not
   * granted: the request is handed OUT as an event, the denial is recorded, and
   * the element renders the fact. It never renders the question - see this
   * file's header.
   */
  private requestCapability(report: Extract<McpAppHostReport, { kind: 'capability-request' }>): void {
    const { granted } = partitionCapabilities([report.capability], this.grantedCapabilities);
    if (granted.length > 0) {
      this.audit(report.capability, 'used', report.requestId);
      return;
    }
    this.blockedCapability = report.capability;
    this.audit(report.capability, 'blocked', report.requestId);
    this.dispatchEvent(
      new CustomEvent('aui-app-capability-requested', {
        detail: {
          resourceUri: boundedText(this.resourceUri, APP_HOST_TEXT_LIMITS.resourceUri),
          capability: report.capability,
          requestId: report.requestId,
          reason: boundedText(report.reason, APP_HOST_TEXT_LIMITS.reason),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private audit(
    capability: McpAppCapability,
    outcome: 'granted' | 'blocked' | 'used',
    requestId: string,
  ): void {
    this.dispatchEvent(
      new CustomEvent('aui-app-audit-recorded', {
        detail: {
          resourceUri: boundedText(this.resourceUri, APP_HOST_TEXT_LIMITS.resourceUri),
          capability,
          outcome,
          requestId,
          atMs: Date.now(),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Containment. The frame is dropped, the surface says so in words, and the
   * failure is reported once - a crashed app must not be able to keep a host
   * surface busy, and it must not take the surface down with it.
   */
  private fail(kind: Exclude<FailureKind, 'none'>, reason: string): void {
    if (this.failure === kind) return;
    this.failure = kind;
    this.#frameWindow = null;
    this.dispatchEvent(
      new CustomEvent('aui-app-load-failed', {
        detail: {
          resourceUri: boundedText(this.resourceUri, APP_HOST_TEXT_LIMITS.resourceUri),
          reason: boundedText(reason, APP_HOST_TEXT_LIMITS.reason),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Marks the app stopped because a capability it needs is not granted. The
   * host calls this after deciding not to grant; the element never decides.
   */
  blockOnCapability(capability: McpAppCapability): void {
    this.blockedCapability = capability;
    this.fail('capability-blocked', `The app needs access it has not been given: ${capability}.`);
  }

  private request(action: 'reload' | 'open-externally'): void {
    this.dispatchEvent(
      new CustomEvent(`aui-app-${action}-requested`, {
        detail: { resourceUri: boundedText(this.resourceUri, APP_HOST_TEXT_LIMITS.resourceUri) },
        bubbles: true,
        composed: true,
      }),
    );
    if (action === 'reload') {
      this.failure = 'none';
      this.blockedCapability = undefined;
    }
  }

  private text(key: string, fallback: string): string {
    return formatMessage(getLocaleContext(this), `appHost.${key}`, fallback);
  }

  /**
   * The persistent access summary. Non-interactive by construction: it is a
   * statement of reach, not a control. A focusable control here would put this
   * element in front of `consent-boundary.test.ts` for no gain, and the words
   * avoid the vocabulary of consent for the same reason.
   */
  private renderDisclosure(): TemplateResult {
    const declared = this.declaredCapabilities;
    const { granted, blocked } = partitionCapabilities(declared, this.grantedCapabilities);
    return html`<div
      class="disclosure"
      part="disclosure"
      role="note"
      aria-label=${this.text('disclosure', 'Access summary')}
    >
      <span class="disclosure-lead">${this.text('reach', 'This app can access:')}</span>
      ${declared.length === 0
        ? html`<span class="disclosure-none"
            >${this.text('reach.none', 'Nothing. It has asked for no access.')}</span
          >`
        : html`<ul class="capabilities" part="capabilities">
            ${declared.map(
              (capability) => html`<li
                class="capability"
                part="capability"
                data-granted=${granted.includes(capability) ? 'true' : 'false'}
              >
                <span class="capability-summary">${this.capabilityText(capability)}</span>
                <span class="capability-mark" part="capability-mark"
                  >${granted.includes(capability)
                    ? this.text('capability.open', 'in use')
                    : this.text('capability.blocked', 'blocked')}</span
                >
              </li>`,
            )}
          </ul>`}
      ${blocked.length > 0
        ? html`<span class="disclosure-note"
            >${this.text(
              'reach.blocked',
              'Anything marked blocked stays blocked until this workspace gives it access.',
            )}</span
          >`
        : nothing}
    </div>`;
  }

  private renderIdentity(): TemplateResult {
    return html`<header class="identity" part="identity">
      <span class="app-name" part="app-name" id="app-host-name"
        >${boundedText(this.appName, APP_HOST_TEXT_LIMITS.appName) ||
        this.text('unnamed', 'Unnamed app')}</span
      >
      <span class="app-source" part="app-source"
        >${boundedText(this.appSource, APP_HOST_TEXT_LIMITS.appSource) ||
        this.text('unknown-source', 'Source not declared')}</span
      >
      <span class="app-resource" part="app-resource"
        >${boundedText(this.resourceUri, APP_HOST_TEXT_LIMITS.resourceUri)}</span
      >
    </header>`;
  }

  /**
   * The panel the app will occupy, while it is not there yet.
   *
   * One block, not three bars: what is coming is a single framed document, and
   * a placeholder only earns its place if it is the shape of the thing it
   * stands in for. The identity and the access summary are already on screen
   * above it in every state, so this stands in for the frame alone.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span>`;
  }

  /**
   * The skeleton. Present for `loading` and `streaming` so the frame's own
   * blank first paint is not the only thing on screen while an app that may
   * never answer is starting.
   *
   * It is also this component's state block for those two kinds — the panel
   * and the words about it are one thing, not a placeholder with a second
   * notice beside it saying what the placeholder already means. `part` carries
   * both names so a consumer styling `::part(skeleton)` since 0.6 keeps
   * working while `::part(state)` resolves here like it does everywhere else.
   */
  private renderSkeleton(kind: 'loading' | 'streaming'): TemplateResult {
    const copy = STATE_COPY[kind];
    return html`<div class="skeleton state" part="skeleton state" data-kind=${kind}>
      ${this.renderStateBody(
        kind,
        this.text(`state.${kind}.title`, copy.title),
        this.text(`state.${kind}.detail`, copy.detail),
      )}
    </div>`;
  }

  private renderFrame(): TemplateResult {
    const title =
      boundedText(this.appName, APP_HOST_TEXT_LIMITS.appName) || this.text('unnamed', 'Unnamed app');
    return html`<iframe
      class="frame"
      part="frame"
      title=${title}
      sandbox=${buildSandboxTokens()}
      allow=${this.allow}
      referrerpolicy="no-referrer"
      srcdoc=${boundedText(this.appDocument, APP_HOST_TEXT_LIMITS.document)}
      @load=${(event: Event) => {
        this.#frameWindow = (event.currentTarget as HTMLIFrameElement).contentWindow;
      }}
      @error=${() => this.fail('load-failed', 'The app document did not load.')}
    ></iframe>`;
  }

  /**
   * The structured fallback: what a host shows when the app must not run, or
   * cannot. Same identity, same access summary, plus whatever summary the host
   * projects - never a rendering of the app's own markup, which would be the
   * safe-HTML mode this wave does not implement.
   */
  private renderStructured(): TemplateResult {
    return html`<div class="structured" part="structured">
      <slot name="summary"
        ><p class="structured-empty">
          ${this.text(
            'structured.empty',
            'This app is not running. Its summary has not been provided.',
          )}
        </p></slot
      >
    </div>`;
  }

  /**
   * The failure block: what broke, and the two things a person can do about it.
   *
   * Both are REQUESTS. This element neither reloads nor navigates: a host that
   * has just contained a misbehaving app is the only party that should decide
   * whether to run it again or hand it to a browser.
   */
  private renderFailure(): TemplateResult {
    const detail =
      this.failure === 'capability-blocked' && this.blockedCapability !== undefined
        ? this.labels[this.blockedCapability] !== undefined
          ? // App wording carries its own capitalisation, so it is named after a
            // colon rather than spliced into "cannot ...".
            `${this.text('blocked.labelled', 'It stopped because it needs access it has not been given')}: ${
              this.labels[this.blockedCapability]
            }`
          : this.text(
              `blocked.${this.blockedCapability}`,
              `It stopped because it cannot ${MCP_APP_CAPABILITY_SUMMARIES[this.blockedCapability]}.`,
            )
        : this.failure === 'crashed'
          ? this.text('failure.crashed', 'It stopped responding and was closed.')
          : this.failure === 'load-failed'
            ? this.text('failure.load', 'Its document did not load.')
            : this.text('state.error.detail', STATE_COPY.error.detail);
    // No `role` here, deliberately. `renderSurface`'s live channels are the ONLY
    // place a state transition is announced; a `role="alert"` on the visible
    // block as well makes a person hear the same failure twice
    // (`tools/guards/announcements.test.ts`, and the contract on
    // `SurfaceElement.renderSurface`).
    return html`<div class="failure state" part="failure state" data-kind="error">
      ${stateMark('error')}
      <span class="state-text">
        <span class="failure-title"
          >${this.text('state.error.title', STATE_COPY.error.title)}</span
        >
        <span class="failure-detail">${detail}</span>
        <div class="failure-actions" part="actions">
          <button type="button" part="reload-button" @click=${() => this.request('reload')}>
            ${this.text('failure.reload', 'Reload')}
          </button>
          <button
            type="button"
            part="open-externally-button"
            @click=${() => this.request('open-externally')}
          >
            ${this.text('failure.open', 'Open in a browser')}
          </button>
        </div>
      </span>
    </div>`;
  }

  private renderBody(kind: SurfaceState): TemplateResult {
    if (kind === 'error') return this.renderFailure();
    if (kind === 'empty') return this.renderStateBlock('empty');
    // Before the mode branch, not after it. An app that has not started has
    // nothing to project in either mode, and the structured fallback drawn
    // under `loading` claims a rendering that is not there — which is how
    // `structured` previously reached `loading` and `streaming` with no state
    // block on screen at all.
    if (kind === 'loading' || kind === 'streaming') return this.renderSkeleton(kind);
    if (this.mode === 'structured') return this.renderStructured();
    return this.renderFrame();
  }

  private renderShell(kind: SurfaceState): TemplateResult {
    const offline = kind === 'offline';
    return html`<section
      class="root"
      part="root"
      data-mode=${this.mode}
      data-kind=${kind}
      aria-labelledby="app-host-name"
      aria-busy=${kind === 'loading' || kind === 'streaming' ? 'true' : nothing}
    >
      ${this.renderIdentity()} ${this.renderDisclosure()}
      ${offline
        ? // The compact form of the block: the stale marker beside the words,
          // because the app itself is still on screen underneath and a
          // full-height block over it would be hiding what it is warning
          // about. `stateMark` is the same marker the full block draws.
          html`<div class="state notice" part="state" data-kind="offline">${stateMark('offline')}
            <span class="state-text">
              <span class="state-title"
                >${this.text('state.offline.title', STATE_COPY.offline.title)}</span
              >
              <span class="state-detail"
                >${this.text('state.offline.detail', STATE_COPY.offline.detail)}</span
              >
            </span>
          </div>`
        : nothing}
      ${this.renderBody(kind)}
    </section>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderShell('ready');
  }

  override render(): TemplateResult {
    return this.renderSurface(this.renderShell(this.stateKind));
  }
}

const CAPABILITY_ENUM = z.enum(MCP_APP_CAPABILITIES);

export const AppHostEntry = defineComponent({
  name: 'AppHost',
  tagName: 'aui-app-host',
  description:
    'Frame an MCP Apps ui:// resource in a strictly sandboxed iframe under the policy its server declared. ' +
    'Every capability is denied until the host grants it; a request leaves as an event for the host to decide, ' +
    'and every grant, denial and use leaves as an audit event. A crashed app is contained here, not propagated.',
  whenToUse:
    'Use when a surface must run an app it did not write - an MCP Apps widget, a third-party panel - and the ' +
    'isolation, the access summary and the audit trail have to be visible rather than assumed.',
  doNotUse:
    'Do not use it to render your own trusted markup, and do not use it as a consent surface: it asks, it never ' +
    'decides. For a control a person must act on, use ActionCard, whose controls stay in the host light DOM.',
  alternatives: ['SurfaceShell', 'ActionCard', 'ArtifactPreview'],
  props: z.object({
    resourceUri: z
      .string()
      .describe(
        'The ui:// identity of the app being framed. Shown to the person and recorded in every audit event.',
      ),
    appName: z
      .string()
      .describe('The app display name as its publisher declared it, also used as the frame title.'),
    appSource: z
      .string()
      .optional()
      .describe(
        'Where the app came from, in words a person can judge: a publisher, a server, or a workspace.',
      ),
    mode: z
      .enum(SUPPORTED_RENDER_MODES)
      .optional()
      .describe(
        'How to render the app: sandboxed-iframe runs it in isolation, structured shows the summary and never runs it.',
      ),
    sandbox: z
      .enum(['strict'])
      .optional()
      .describe('The sandbox policy. Only strict exists: the app gets scripts and nothing else.'),
    allowedCapabilities: z
      .array(CAPABILITY_ENUM)
      .optional()
      .describe('Capability ids this workspace has granted. Anything absent from this list is denied.'),
    requestedCapabilities: z
      .array(CAPABILITY_ENUM)
      .optional()
      .describe(
        'Capability ids the app declares it will ask for, so the access summary is honest before it runs.',
      ),
    // String keys, not CAPABILITY_ENUM: like `parseCapabilityList`, an id this
    // build does not know is DROPPED rather than refused, so a newer app's
    // wording map never stops an older host from framing it.
    capabilityLabels: z
      .record(z.string(), z.string())
      .optional()
      .describe(
        'Plain wording per capability id for the access summary, e.g. "Read your messages". Words only: every declared capability still shows with its in-use or blocked mark; unknown ids and blank labels are ignored.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe(
        'Which designed surface state to render. A capability the app was refused is not a state of its own: it renders as error.',
      ),
  }),
  elementProperties: [
    { name: 'resourceUri', kind: 'string' },
    { name: 'appName', kind: 'string' },
    { name: 'appSource', kind: 'string' },
    { name: 'mode', kind: 'string' },
    { name: 'sandbox', kind: 'string' },
    { name: 'allowedCapabilities', kind: 'json' },
    { name: 'requestedCapabilities', kind: 'json' },
    { name: 'capabilityLabels', kind: 'json' },
    { name: 'state', kind: 'string' },
    {
      name: 'appDocument',
      kind: 'string',
      description:
        'The app HTML with its policy already inlined, from the document field of createMcpAppHostPlan.',
    },
  ],
  events: {
    CapabilityRequested: {
      browserName: 'aui-app-capability-requested',
      description:
        'The framed app asked for access this workspace has not given it. The host decides on its own surface; this element only asks.',
      detail: z.object({
        resourceUri: z.string().describe('The app that asked.'),
        capability: CAPABILITY_ENUM.describe('The capability id the app asked for.'),
        requestId: z
          .string()
          .describe('The app-supplied id for this request, for correlating the host decision.'),
        reason: z
          .string()
          .describe('The app-supplied plain-text reason, bounded and never rendered as markup.'),
      }),
    },
    AuditRecorded: {
      browserName: 'aui-app-audit-recorded',
      description:
        'One line of the audit stream: a capability was granted, blocked, or used. Where it is stored is the host decision.',
      detail: z.object({
        resourceUri: z.string().describe('The app the record belongs to.'),
        capability: CAPABILITY_ENUM.describe('The capability id the record is about.'),
        outcome: z.enum(['granted', 'blocked', 'used']).describe('What happened to it.'),
        requestId: z.string().describe('The request this record correlates with.'),
        atMs: z.number().describe('When it happened, in milliseconds since the epoch.'),
      }),
    },
    LoadFailed: {
      browserName: 'aui-app-load-failed',
      description:
        'The app failed to load or stopped responding. It has already been contained; this reports it.',
      detail: z.object({
        resourceUri: z.string().describe('The app that failed.'),
        reason: z.string().describe('Bounded plain text naming what failed.'),
      }),
    },
    ReloadRequested: {
      browserName: 'aui-app-reload-requested',
      description: 'Ask the host to run the app again. This element never reloads it itself.',
      detail: z.object({ resourceUri: z.string().describe('The app to run again.') }),
    },
    OpenExternallyRequested: {
      browserName: 'aui-app-open-externally-requested',
      description: 'Ask the host to open the app outside this surface. This element never navigates.',
      detail: z.object({ resourceUri: z.string().describe('The app to open elsewhere.') }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'identity', 'app-name', 'app-source', 'app-resource', 'disclosure', 'capabilities', 'capability', 'capability-mark', 'skeleton', 'frame', 'structured', 'failure', 'actions', 'reload-button', 'open-externally-button', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      resourceUri: 'ui://aui/expense-review',
      appName: 'Expense review',
      appSource: 'Finance workspace server',
      mode: 'structured',
      sandbox: 'strict',
      allowedCapabilities: ['read-workspace-state'],
      requestedCapabilities: ['read-workspace-state', 'propose-edits', 'commit-edits-on-grant'],
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-app-host
      resource-uri=${String(props.resourceUri ?? '')}
      app-name=${String(props.appName ?? '')}
      app-source=${String(props.appSource ?? '')}
      mode=${String(props.mode ?? 'sandboxed-iframe')}
      sandbox=${String(props.sandbox ?? 'strict')}
      .allowedCapabilities=${props.allowedCapabilities ?? []}
      .requestedCapabilities=${props.requestedCapabilities ?? []}
      .capabilityLabels=${props.capabilityLabels ?? {}}
      state=${String(props.state ?? 'ready')}
      @aui-app-capability-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-app-audit-recorded=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-app-load-failed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-app-reload-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-app-open-externally-requested=${(event: Event) =>
        dispatch?.((event as CustomEvent).detail)}
      >${children('children')}</aui-app-host
    >
  `,
});

registerComponent(AppHostEntry);
