import { LitElement, html, css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import styles from './surface-shell.css?inline';
import type { DisplayMode } from './host-protocol.js';
import { stateStyles } from '../../state-styles.js';
import { renderArrivingLayout, renderStateBody } from '../../surface-element.js';

/** The slotted surface's own area, as one block. */
const SILHOUETTE = html`<span class="sk-block"></span>`;

const STATE_COPY = {
  loading: { title: 'Loading this surface' },
  streaming: { title: 'Receiving content', detail: 'Partial results are shown as they arrive.' },
  empty: { title: 'Nothing to show yet', action: 'Run a tool to populate this surface' },
  error: { title: 'Could not render this surface', detail: 'The host sent no usable content.', action: 'Retry' },
  offline: { title: 'Disconnected from the host', action: 'Reconnect' },
  ready: { title: 'Surface' },
} as const;

type StateKind = keyof typeof STATE_COPY;

/**
 * The one protocol-aware component (P1). It owns display mode, host theme sync,
 * resize reporting and teardown; every other component takes data and tokens.
 *
 * The element itself renders only from its own properties — the bridge is
 * attached by the embedded-mode entry point (see ./embedded/build-widget.ts), so
 * controlled and declarative consumers pay nothing for transport they do not use.
 */
@customElement('aui-surface-shell')
export class SurfaceShell extends LitElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /**
   * Which of the five designed states to show. `ready` renders slotted content.
   *
   * Reflected: it is what lets `state-styles.css`'s shared
   * `:host(:where([state='loading'], [state='streaming']))` rule make this
   * host the containing block for the reserved-size overlay
   * (`docs/components/states.md`, "Reserved size") without a rule of its own.
   */
  @property({ type: String, reflect: true }) accessor state: StateKind = 'ready';

  /** How the host is presenting this surface. */
  @property({ type: String, attribute: 'display-mode' }) accessor displayMode: DisplayMode = 'inline';

  /** How strongly tenant branding overrides host styling. */
  @property({ type: String, attribute: 'brand-strength' }) accessor brandStrength:
    | 'inherit-host'
    | 'blend'
    | 'brand-forward' = 'blend';

  /** Name of the tool call that produced this surface, when the host reports it. */
  @property({ type: String, attribute: 'tool-name' }) accessor toolName = '';

  /**
   * Replaces the built-in detail line of whichever state is showing. The
   * embedded entry point sets it to a host-supplied cancellation reason; a
   * controlled consumer may set it for any state that needs to say something
   * more specific than the designed copy. Empty means "use the built-in copy".
   */
  @property({ type: String, attribute: 'state-detail' }) accessor stateDetail = '';

  override willUpdate(): void {
    // Reflected as data-* so per-surface CSS can scope to the themed element —
    // a var() inside a custom property resolves where it is DECLARED.
    this.setAttribute('data-display-mode', this.displayMode);
    this.setAttribute('data-brand-strength', this.brandStrength);
    if (this.toolName) this.setAttribute('data-tool', this.toolName);
    else this.removeAttribute('data-tool');
  }

  override render(): TemplateResult {
    // `state` is fed straight from model-generated A2UI props (see the
    // catalog entry's render() below) — the least trusted input in the
    // system. STATE_COPY[this.state] is otherwise an unguarded index access:
    // an unrecognised value (wrong case, a typo, a future state we don't
    // know yet) would throw, leaving an empty shadow root with no
    // diagnostic. Coercing to 'error' rather than 'ready' or the last-known
    // state is deliberate: it is honest about something being wrong, rather
    // than silently showing stale or absent content.
    const ready = this.state === 'ready';
    const kind: StateKind = Object.hasOwn(STATE_COPY, this.state) ? this.state : 'error';
    const copy = STATE_COPY[kind];
    // The exported STATE_COPY stays the static contract the catalog publishes
    // (assertStateCopy, A2UI docs) — this only layers the live tool name onto
    // the rendered title for the two states that name "waiting on something",
    // so the copy never says "Loading this surface" while a specific tool
    // name is known.
    const title =
      this.toolName && (kind === 'loading' || kind === 'streaming')
        ? `${kind === 'loading' ? 'Waiting for' : 'Receiving'} ${this.toolName}`
        : copy.title;
    // Same layering rule as the title: STATE_COPY stays the static contract,
    // and a live, more specific line (a host's cancellation reason) overrides
    // only what is rendered. It applies to every state, including the three
    // whose designed copy carries no detail line at all.
    const detail = this.stateDetail || ('detail' in copy ? copy.detail : undefined);
    // The two arrival states keep the shell's own box (the reserved-size
    // contract, `docs/components/states.md`): the slot stays in flow as the
    // spacer under `loading` -- hidden and inert, last render's content a
    // reader must not reach -- and readable under `streaming`, because what
    // is already projected is real and current. `renderArrivingLayout` lays
    // the state block over it, out of flow, so it contributes no height; the
    // three destination states below keep the shape this component has
    // always had, `.state` and `<slot>` as two `?hidden`-toggled siblings.
    const arriving = kind === 'loading' || kind === 'streaming';
    // Both render every time within their own branch — the same template
    // shape on every call within it — rather than a freshly created
    // `<div class="state">`. A live region has to already be in the DOM
    // before its content changes for most screen readers to announce it;
    // recreating the div on every ready<->non-ready transition means it
    // usually isn't. `hidden` (not a conditional template) is what keeps a
    // single `.state` node mounted for as long as this component stays
    // within one side of the arriving/destination split.
    // No explicit aria-live: role="alert" implies assertive and role="status"
    // implies polite already, so a role-appropriate aria-live here would only
    // ever restate or (for error, previously) contradict it — an explicit
    // aria-live="polite" was silently downgrading error's implicit assertive.
    const block = html`
      <div class="state" part="state" data-kind=${kind} role=${kind === 'error' ? 'alert' : 'status'} ?hidden=${ready}>
        ${renderStateBody(
          this,
          kind,
          title,
          detail ? detail : undefined,
          'action' in copy ? copy.action : undefined,
          SILHOUETTE,
        )}
      </div>
    `;
    const slot = html`<slot part="root" ?hidden=${!ready && !arriving}></slot>`;

    // Opens with a literal element, not a binding: a template that starts
    // with `${…}` opens with lit-html's own node marker, which happy-dom
    // mis-parses (the same hazard `renderArrivingLayout` and `renderOffline`
    // document).
    return arriving
      ? renderArrivingLayout(kind, slot, block, true)
      : html`<div class="destination-root" style="display: contents">${block}${slot}</div>`;
  }
}

export const SurfaceShellEntry = defineComponent({
  name: 'SurfaceShell',
  tagName: 'aui-surface-shell',
  description:
    'The outermost container for an agent surface. Wrap other components in it; ' +
    'do not nest one Surface inside another. It owns display mode and host theming.',
  whenToUse:
    'Wrap the whole agent surface in exactly one of these, outermost. It owns display mode, host ' +
    'theming, and the designed state the entire surface shows.',
  doNotUse:
    'Do not nest one inside another, and do not reach for it as a section container within a ' +
    'page — it is the boundary, not a box.',
  alternatives: ['SplitShell', 'Card', 'Container'],
  props: z.object({
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to show your own content.'),
    displayMode: z
      .enum(['inline', 'fullscreen', 'pip'])
      .describe('How the host presents this surface: inline in the transcript, fullscreen, or picture-in-picture.'),
    toolName: z
      .string()
      .optional()
      .describe(
        'Name of the tool call driving this surface, when known. Shown in the loading and streaming state copy.',
      ),
    stateDetail: z
      .string()
      .optional()
      .describe(
        'A specific detail line for the current state, such as why a tool call was cancelled. Replaces the built-in detail copy.',
      ),
  }),
  elementProperties: [
    { name: 'state', kind: 'string' },
    { name: 'displayMode', kind: 'string' },
    {
      name: 'brandStrength',
      kind: 'string',
      description: 'How strongly tenant branding overrides host styling.',
    },
    { name: 'toolName', kind: 'string' },
    { name: 'stateDetail', kind: 'string' },
  ],
  // Dispatched by the embedded entry point (see ./embedded/widget-entry.ts),
  // which is the only place that speaks to a host. Declared here because they
  // are part of this element's public contract wherever it is consumed: the
  // shell forwards the host's tool traffic outward so slotted content can
  // render it without itself knowing the transport.
  events: {
    ToolInput: {
      browserName: 'aui-tool-input',
      description: 'Report the tool arguments the host sent for this surface.',
      detail: z.object({
        arguments: z
          .unknown()
          .describe('The tool arguments exactly as the host sent them, already a structured clone.'),
        partial: z
          .boolean()
          .describe('Whether these arguments are a still-streaming fragment rather than the complete input.'),
      }),
    },
    ToolResult: {
      browserName: 'aui-tool-result',
      description: 'Report the tool result the host sent for this surface.',
      detail: z.object({
        result: z
          .unknown()
          .describe('The tool result exactly as the host sent it, or undefined when it carried none.'),
      }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: z.object({
    preferredDisplayMode: z
      .enum(['inline', 'fullscreen', 'pip'])
      .describe('The display mode this person prefers when the host allows a choice.'),
  }),
  states: STATE_COPY,
  // Tooling mounts an entry from its preview when one is declared, and from a
  // schema-derived sample otherwise. The sample fills every string prop, which
  // for this entry would put a placeholder tool name and detail line into the
  // rendered state copy — a visual baseline of "sample" rather than of the
  // designed copy. The preview pins the shell to its designed states.
  preview: { props: { state: 'ready', displayMode: 'inline' } },
  render: ({ props, children }) => html`
    <aui-surface-shell
      state=${String(props.state ?? 'ready')}
      display-mode=${String(props.displayMode ?? 'inline')}
      tool-name=${String(props.toolName ?? '')}
      state-detail=${String(props.stateDetail ?? '')}
    >${children('children')}</aui-surface-shell>
  `,
});

registerComponent(SurfaceShellEntry);
