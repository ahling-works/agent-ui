import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import styles from './reasoning-panel.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this rationale' },
  streaming: {
    title: 'Rationale in progress',
    detail: 'The explanation may still change while the answer is being formed.',
  },
  empty: {
    title: 'No rationale was provided',
    detail: 'This answer has no supporting explanation to inspect.',
    action: 'Ask why',
  },
  error: {
    title: 'Could not show this rationale',
    detail: 'It arrived without the summary needed to identify what the detail explains.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the rationale received so far',
    detail: 'The connection dropped, so this explanation may be incomplete.',
    action: 'Reconnect',
  },
  ready: { title: 'Rationale' },
} as const satisfies SurfaceStateCopy;

const MAX_LABEL_CHARACTERS = 200;
const MAX_SUMMARY_CHARACTERS = 2_000;
const MAX_DETAIL_CHARACTERS = 20_000;
const MAX_ANNOUNCEMENT_CHARACTERS = 500;

type TextPreview = {
  readonly leading: string;
  readonly trailing: string;
  readonly truncated: boolean;
};

function safeLeadingBoundary(value: string, requested: number): number {
  let boundary = Math.min(requested, value.length);
  if (
    boundary > 0 &&
    boundary < value.length &&
    /[\uD800-\uDBFF]/u.test(value[boundary - 1] ?? '') &&
    /[\uDC00-\uDFFF]/u.test(value[boundary] ?? '')
  ) boundary -= 1;
  return boundary;
}

function safeTrailingBoundary(value: string, requested: number): number {
  let boundary = Math.max(requested, 0);
  if (
    boundary > 0 &&
    boundary < value.length &&
    /[\uD800-\uDBFF]/u.test(value[boundary - 1] ?? '') &&
    /[\uDC00-\uDFFF]/u.test(value[boundary] ?? '')
  ) boundary += 1;
  return boundary;
}

function previewOf(value: string, limit: number): TextPreview {
  if (value.length <= limit) return { leading: value, trailing: '', truncated: false };
  const leadingBoundary = safeLeadingBoundary(value, Math.ceil(limit / 2));
  const trailingBoundary = safeTrailingBoundary(value, value.length - Math.floor(limit / 2));
  return {
    leading: value.slice(0, leadingBoundary),
    trailing: value.slice(trailingBoundary),
    truncated: true,
  };
}

function leadingText(value: string, limit: number): string {
  return value.slice(0, safeLeadingBoundary(value, limit));
}

function liveUpdate(previous: string, current: string): string {
  if (previous === current) return '';
  const update = current.startsWith(previous) ? current.slice(previous.length) : current;
  const preview = previewOf(update.trim(), MAX_ANNOUNCEMENT_CHARACTERS);
  if (preview.leading === '' && preview.trailing === '') return '';
  return `${preview.leading}${preview.truncated ? ' … ' : ''}${preview.trailing}`;
}

/**
 * Progressive disclosure for a concise, human-readable explanation of an
 * agent result.
 *
 * This surface is deliberately NOT a chain-of-thought viewer. Hosts provide
 * only rationale they are allowed to show to the person: assumptions,
 * evidence, trade-offs, and a short account of why the answer follows. It has
 * no property for hidden tokens, encrypted reasoning, raw traces, or protocol
 * events. Both strings render as inert text, never HTML or Markdown.
 *
 * The summary remains visible while collapsed. Detail is optional; when none
 * exists, the header is static rather than a button that opens nothing.
 */
@customElement('aui-reasoning-panel')
export class ReasoningPanel extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Visible and accessible name for the explanation. */
  @property({ type: String }) accessor label = '';

  /** Concise explanation that remains visible when detail is collapsed. */
  @property({ type: String }) accessor summary = '';

  /** Optional shareable rationale: assumptions, evidence, and trade-offs. */
  @property({ type: String }) accessor detail = '';

  /** Whether the optional rationale detail is currently disclosed. The host owns this value. */
  @property({ type: Boolean, reflect: true }) accessor open = false;

  @state() private accessor announcement = '';

  private hasRenderedOnce = false;

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (
      typeof this.label !== 'string' ||
      typeof this.summary !== 'string' ||
      typeof this.detail !== 'string' ||
      typeof this.open !== 'boolean' ||
      this.label.trim() === '' ||
      this.label.length > MAX_LABEL_CHARACTERS
    ) return 'error';
    if (supplied === 'ready' && this.summary.trim() === '' && this.detail.trim() === '') return 'empty';
    if (this.detail.trim() !== '' && this.summary.trim() === '') return 'error';
    return supplied;
  }

  protected override firstUpdated(): void {
    this.hasRenderedOnce = true;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!this.hasRenderedOnce || (!changed.has('summary') && !changed.has('detail') && !changed.has('state'))) return;
    if (!this.isConnected || this.stateKind !== 'streaming') {
      this.announcement = '';
      return;
    }

    const summaryUpdate = changed.has('summary')
      ? liveUpdate(String(changed.get('summary') ?? ''), this.summary)
      : '';
    const detailUpdate = changed.has('detail')
      ? liveUpdate(String(changed.get('detail') ?? ''), this.detail)
      : '';
    this.announcement = summaryUpdate
      ? `Rationale summary updated: ${summaryUpdate}`
      : detailUpdate
        ? `Rationale detail updated: ${detailUpdate}`
        : '';
  }

  override disconnectedCallback(): void {
    this.announcement = '';
    super.disconnectedCallback();
  }

  private toggle(): void {
    if (this.detail.trim() === '') return;
    this.dispatchEvent(
      new CustomEvent('aui-reasoning-toggled', {
        detail: { open: !this.open },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderOmission(): TemplateResult {
    return html`<span class="omission" part="omission">
      <span aria-hidden="true"> … </span>
      <span class="visually-hidden">Middle content omitted from this bounded preview. </span>
    </span>`;
  }

  private renderNotice(kind: SurfaceState): TemplateResult | typeof nothing {
    if (kind !== 'loading' && kind !== 'streaming' && kind !== 'offline') return nothing;
    const copy = ReasoningPanel.stateCopy[kind];
    return html`
      <span
        class="state state-notice"
        part="state"
        data-kind=${kind}
        aria-label=${`${copy.title}${copy.detail ? `. ${copy.detail}` : ''}`}
      >${stateMark(kind)}
        <span class="notice-title">${copy.title}</span>
        ${copy.detail ? html`<span class="notice-detail">${copy.detail}</span>` : nothing}
      </span>
    `;
  }

  private renderPanel(kind: SurfaceState = 'ready'): TemplateResult {
    const hasDetail = this.detail.trim() !== '';
    const open = hasDetail && this.open;
    const label = leadingText(this.label, MAX_LABEL_CHARACTERS);
    const summary = previewOf(this.summary, MAX_SUMMARY_CHARACTERS);
    const detail = previewOf(this.detail, MAX_DETAIL_CHARACTERS);

    return html`
      <section
        class="root"
        part="root"
        aria-labelledby="reasoning-label"
        aria-busy=${kind === 'streaming' ? 'true' : nothing}
        data-open=${open ? 'true' : 'false'}
      >
        <div class="heading" part="heading">
          ${hasDetail
            ? html`
                <button
                  type="button"
                  class="trigger"
                  part="trigger"
                  aria-expanded=${open ? 'true' : 'false'}
                  aria-controls="reasoning-detail"
                  @click=${() => this.toggle()}
                >
                  <span class="mark" part="mark" aria-hidden="true">i</span>
                  <span class="summary-copy">
                    <span id="reasoning-label" class="label" part="label">${label}</span>
                    <span class="summary-text" part="summary"
                      >${summary.leading}${summary.truncated ? this.renderOmission() : nothing}${summary.trailing}</span
                    >
                  </span>
                  ${this.renderNotice(kind)}
                  <span class="chevron" part="chevron" aria-hidden="true"></span>
                </button>
              `
            : html`
                <div class="static-summary">
                  <span class="mark" part="mark" aria-hidden="true">i</span>
                  <span class="summary-copy">
                    <span id="reasoning-label" class="label" part="label">${label}</span>
                    <span class="summary-text" part="summary"
                      >${summary.leading}${summary.truncated ? this.renderOmission() : nothing}${summary.trailing}</span
                    >
                  </span>
                  ${this.renderNotice(kind)}
                  <span class="chevron" part="chevron" aria-hidden="true" hidden></span>
                </div>
              `}
        </div>
        <div
          id="reasoning-detail"
          class="detail"
          part="detail"
          role="region"
          aria-label=${formatMessage(
            this.locale.context,
            'reasoningPanel.details',
            '{label} details',
            { label },
          )}
          ?hidden=${!open}
          >${detail.leading}${detail.truncated ? this.renderOmission() : nothing}${detail.trailing}</div
        >
        ${summary.truncated || detail.truncated
          ? nothing
          : html`<span class="omission" part="omission" hidden aria-hidden="true"></span>`}
        <span class="announcement" role="status" aria-live="polite" aria-atomic="false">${this.announcement}</span>
      </section>
    `;
  }

  /**
   * The round mark beside the label, then the summary line under both.
   *
   * Seen only where nothing has arrived yet: once a summary exists,
   * `render()` keeps the panel on screen and marks it with the compact
   * notice instead.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderPanel();
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    const hasKnownContent = typeof this.summary === 'string' && this.summary.trim() !== '';
    if (hasKnownContent && (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')) {
      return this.renderSurface(this.renderPanel(kind));
    }
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

export const ReasoningPanelEntry = defineComponent({
  name: 'ReasoningPanel',
  tagName: 'aui-reasoning-panel',
  description:
    'Explain why an agent result follows without exposing private internal reasoning. Keep summary concise ' +
    'and visible; put optional shareable assumptions, evidence, and trade-offs in detail. Never pass hidden ' +
    'tokens, encrypted reasoning, raw traces, protocol events, secrets, or private chain-of-thought. Both ' +
    'fields render as inert plain text. Use state "streaming" while the rationale is still being written; ' +
    'known content remains readable, fresh updates are announced politely, and bounded previews name omitted ' +
    'middle content. The host owns open state and responds to Toggled requests. When there is no detail, the ' +
    'summary is static rather than a disclosure control that opens nothing.',
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(MAX_LABEL_CHARACTERS)
      .describe('Visible and accessible name for this explanation, e.g. "Why this is recommended".'),
    summary: limitedText()
      .max(MAX_SUMMARY_CHARACTERS)
      .describe('Concise human-readable explanation that remains visible while detail is collapsed.'),
    detail: limitedText()
      .max(MAX_DETAIL_CHARACTERS)
      .optional()
      .describe('Optional shareable assumptions, evidence, and trade-offs. Never private chain-of-thought or raw traces.'),
    open: z.boolean().optional().describe('Host-controlled disclosure state for the optional rationale detail.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Streaming and offline retain the rationale received so far.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'summary', kind: 'string' },
    { name: 'detail', kind: 'string' },
    { name: 'open', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Toggled: {
      browserName: 'aui-reasoning-toggled',
      description: 'Request that the host open or close the shareable rationale detail without mutating controlled state.',
      detail: z.object({
        open: z.boolean().describe('Requested host-controlled disclosure state.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'heading', 'trigger', 'mark', 'label', 'summary', 'chevron', 'detail', 'omission', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Why this is recommended',
      summary: 'Adoption is healthy, but onboarding delays make the renewal timing fragile.',
      detail:
        'Usage remains above the retention threshold in both accounts. The risk rating comes from implementation milestones that are more than 30 days late, not from declining product engagement.',
      open: true,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-reasoning-panel
      label=${String(props.label ?? '')}
      summary=${String(props.summary ?? '')}
      detail=${String(props.detail ?? '')}
      .open=${props.open === true}
      state=${String(props.state ?? 'ready')}
      @aui-reasoning-toggled=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-reasoning-panel>
  `,
});

registerComponent(ReasoningPanelEntry);
