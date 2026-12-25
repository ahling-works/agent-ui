import { LitElement, html, css, unsafeCSS, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import '@ahling_dev/agent-ui-core/components/textarea';
import {
  displayModeProp,
  expandableProp,
  expandRequestedEvent,
  renderExpandControl,
  type DisplayMode,
} from '@ahling_dev/agent-ui-core/expandable';
import { expandControlStyles } from '../../expandable-styles.js';
import styles from './diff-view.css?inline';
import { stateStyles } from '../../state-styles.js';
import { renderArrivingLayout, renderStateBody } from '../../surface-element.js';

/**
 * The silhouette drawn while `loading`. The two panes, side by side as they will be compared.
 */
const SILHOUETTE = html`<span class="sk-row"><span class="sk-block"></span
  ><span class="sk-block"></span></span>`;

const STATE_COPY = {
  loading: { title: 'Preparing this comparison' },
  streaming: {
    title: 'The change is still arriving',
    detail: 'The comparison fills in as it streams.',
  },
  empty: {
    title: 'Nothing to compare',
    detail: 'There is no change to show yet.',
    action: 'Make an edit',
  },
  error: {
    title: 'Could not show this change',
    detail: 'It arrived without a before or an after.',
    action: 'Retry',
  },
  offline: {
    title: 'Disconnected before the change arrived',
    detail: 'The comparison may be stale until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Change' },
} as const;

type StateKind = keyof typeof STATE_COPY;

const fieldValueSchema = z.union([z.string(), z.number(), z.null()]);
const currencyCodeSchema = z.union([z.literal('USD'), limitedText().length(3)]);
const fieldChangeSchema = z.object({
  key: limitedText().trim().min(1).max(200).describe('Opaque host-owned key for this business field.'),
  label: limitedText().trim().min(1).max(200).describe('Business field name shown to the person.'),
  before: fieldValueSchema.describe('Original business value retained by the host.'),
  after: fieldValueSchema.describe('Proposed business value retained by the host.'),
  format: z.enum(['text', 'date', 'number', 'currency']).optional().describe('Readable display format. Defaults to text.'),
  currency: currencyCodeSchema.optional().describe('ISO 4217 currency code used when format is currency.'),
  decision: z.enum(['pending', 'accepted', 'reverted']).optional().describe('Host-accepted review state. Defaults to pending.'),
});

export type DiffFieldChange = z.infer<typeof fieldChangeSchema>;

const MAX_RENDERED_LINES = 200;
const MAX_RENDERED_CHARACTERS = 20_000;
const MAX_PANE_LABEL_CHARACTERS = 128;
const RENDERED_EDGE_LINES = MAX_RENDERED_LINES / 2;
const RENDERED_EDGE_CHARACTERS = MAX_RENDERED_CHARACTERS / 2;

type TextPreview = {
  readonly beforeOmission: string;
  readonly afterOmission: string;
  readonly truncated: boolean;
};

function boundedLabel(value: string): string {
  if (value.length <= MAX_PANE_LABEL_CHARACTERS) return value;
  let boundary = MAX_PANE_LABEL_CHARACTERS - 1;
  if (
    /[\uD800-\uDBFF]/u.test(value[boundary - 1] ?? '')
    && /[\uDC00-\uDFFF]/u.test(value[boundary] ?? '')
  ) boundary -= 1;
  return `${value.slice(0, boundary)}…`;
}

function endOfLeadingLines(value: string, lineLimit: number, characterLimit: number): number {
  const boundary = Math.min(value.length, characterLimit);
  let lines = 1;
  for (let index = 0; index < boundary; index += 1) {
    const character = value[index];
    if (character !== '\n' && character !== '\r') continue;
    if (character === '\r' && index + 1 < boundary && value[index + 1] === '\n') index += 1;
    lines += 1;
    if (lines > lineLimit) return index + 1;
  }
  return boundary;
}

function startOfTrailingLines(value: string, lineLimit: number, characterLimit: number): number {
  const searchBoundary = Math.max(value.length - characterLimit, 0);
  let lines = 1;
  for (let index = value.length - 1; index >= searchBoundary; index -= 1) {
    const character = value[index];
    if (character !== '\n' && character !== '\r') continue;
    const boundary = index + 1;
    if (character === '\n' && value[index - 1] === '\r') index -= 1;
    lines += 1;
    if (lines > lineLimit) return boundary;
  }
  return searchBoundary;
}

function safeLeadingBoundary(value: string, requested: number): number {
  let boundary = Math.min(requested, value.length);
  const splitSurrogate = boundary > 0 && boundary < value.length
    && /[\uD800-\uDBFF]/u.test(value[boundary - 1] ?? '')
    && /[\uDC00-\uDFFF]/u.test(value[boundary] ?? '');
  const splitCrLf = value[boundary - 1] === '\r' && value[boundary] === '\n';
  if (splitSurrogate || splitCrLf) boundary -= 1;
  return boundary;
}

function safeTrailingBoundary(value: string, requested: number): number {
  let boundary = Math.max(requested, 0);
  const splitSurrogate = boundary > 0 && boundary < value.length
    && /[\uD800-\uDBFF]/u.test(value[boundary - 1] ?? '')
    && /[\uDC00-\uDFFF]/u.test(value[boundary] ?? '');
  const splitCrLf = value[boundary - 1] === '\r' && value[boundary] === '\n';
  if (splitSurrogate || splitCrLf) boundary += 1;
  return boundary;
}

function previewOf(value: string): TextPreview {
  const leadingBoundary = safeLeadingBoundary(
    value,
    endOfLeadingLines(value, RENDERED_EDGE_LINES, RENDERED_EDGE_CHARACTERS),
  );
  const trailingBoundary = safeTrailingBoundary(
    value,
    startOfTrailingLines(value, RENDERED_EDGE_LINES, RENDERED_EDGE_CHARACTERS),
  );

  if (leadingBoundary >= trailingBoundary) {
    return { beforeOmission: value, afterOmission: '', truncated: false };
  }

  return {
    beforeOmission: value.slice(0, leadingBoundary),
    afterOmission: value.slice(trailingBoundary),
    truncated: true,
  };
}

/**
 * Two labelled monospace panes showing a value as it is and as it would
 * become. Presentation only: it computes no diff, edits nothing, and emits
 * nothing — the consumer supplies both texts and keeps any editing surface
 * as its own controls beside this component.
 */
@customElement('aui-diff')
export class DiffView extends LitElement {
  static override styles = [stateStyles, expandControlStyles, css`${unsafeCSS(styles)}`];

  /**
   * The value as it is now, verbatim in monospace. Named beforeText (not
   * `before`) because every element inherits ChildNode.before()/after() from
   * the DOM — a string property would shadow those methods and break any code
   * that moves this element. The ATTRIBUTE stays `before`, the htmlFor <->
   * `for` idiom, so markup reads as the surface intends.
   */
  @property({ type: String, attribute: 'before' }) accessor beforeText = '';

  /** The value as it would become, verbatim in monospace. See beforeText for the naming. */
  @property({ type: String, attribute: 'after' }) accessor afterText = '';

  /** The heading over the before pane. */
  @property({ type: String, attribute: 'before-label' }) accessor beforeLabel = 'Before';

  /** The heading over the after pane. */
  @property({ type: String, attribute: 'after-label' }) accessor afterLabel = 'After';

  /** Which of the designed states to show. `ready` renders the comparison. */
  @property({ type: String }) accessor state: StateKind = 'ready';

  /** Show a controlled Textarea for editing the proposed text in place. */
  @property({ type: Boolean }) accessor editable = false;

  /** Business-field changes rendered with readable dates and currencies. */
  @property({ type: Array, attribute: 'field-changes' }) accessor fieldChanges: readonly DiffFieldChange[] = [];

  /** Locale used only for readable structured-field presentation. */
  @property({ type: String }) accessor locale = 'en-US';

  /** Currency used when a currency field does not provide one. */
  @property({ type: String }) accessor currency = 'USD';

  /** Prevent text edits and field decisions during host validation or execution. */
  @property({ type: Boolean }) accessor disabled = false;

  /** Whether this surface offers a control that asks the host for a full canvas. */
  @property({ type: Boolean }) accessor expandable = false;

  /** How much room the host has given this surface. Reflected; the reflow is CSS. */
  @property({ type: String, attribute: 'display-mode', reflect: true })
  accessor displayMode: DisplayMode = 'inline';

  @state() private accessor draftText = '';

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('afterText')) this.draftText = this.afterText;
  }

  private request(name: string, detail: object): void {
    if (this.disabled || this.state !== 'ready') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private onProposalInput(event: Event): void {
    event.stopPropagation();
    const proposedText = (event as CustomEvent<{ value?: string }>).detail?.value;
    if (typeof proposedText !== 'string') return;
    this.draftText = proposedText;
    this.request('aui-diff-proposal-input', { originalText: this.beforeText, proposedText });
  }

  private onProposalChange(event: Event): void {
    event.stopPropagation();
    const proposedText = (event as CustomEvent<{ value?: string }>).detail?.value;
    if (typeof proposedText === 'string') this.request('aui-diff-proposal-change', { originalText: this.beforeText, proposedText });
  }

  private formatFieldValue(field: DiffFieldChange, value: string | number | null): string {
    if (value === null || value === '') return 'Not set';
    try {
      if (field.format === 'date') {
        const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value);
        const date = new Date(dateOnly ? `${value}T00:00:00Z` : value);
        if (!Number.isNaN(date.valueOf())) return new Intl.DateTimeFormat(this.locale, { dateStyle: 'medium', ...(dateOnly ? { timeZone: 'UTC' } : {}) }).format(date);
      }
      if (field.format === 'currency' && typeof value === 'number') {
        return new Intl.NumberFormat(this.locale, { style: 'currency', currency: field.currency ?? this.currency }).format(value);
      }
      if (field.format === 'number' && typeof value === 'number') return new Intl.NumberFormat(this.locale).format(value);
    } catch {
      // Invalid host formatting metadata falls back to the readable raw value.
    }
    return String(value);
  }

  private renderFields(): TemplateResult {
    return html`<section class="field-comparison" part="field-comparison" aria-label="Business field changes" ?hidden=${this.fieldChanges.length === 0}>
      ${this.fieldChanges.map((field) => html`<article class="field-change" part="field-change" data-decision=${field.decision ?? 'pending'}>
        <header><strong>${boundedLabel(field.label)}</strong><span>${field.decision ?? 'pending'}</span></header>
        <dl><div><dt>Before</dt><dd>${this.formatFieldValue(field, field.before)}</dd></div><div><dt>After</dt><dd>${this.formatFieldValue(field, field.after)}</dd></div></dl>
        <div class="field-actions">
          <button type="button" ?disabled=${this.disabled || this.state !== 'ready' || field.decision === 'accepted'} @click=${() => this.request('aui-diff-field-decision-requested', { fieldKey: field.key, decision: 'accepted' })}>Accept</button>
          <button type="button" ?disabled=${this.disabled || this.state !== 'ready' || field.decision === 'reverted'} @click=${() => this.request('aui-diff-field-decision-requested', { fieldKey: field.key, decision: 'reverted' })}>Revert</button>
        </div>
      </article>`)}
    </section>`;
  }

  private renderPane(side: 'before' | 'after', label: string, value: string): TemplateResult {
    const preview = previewOf(value);
    const renderedLabel = boundedLabel(label);
    const labelId = `diff-${side}-label`;
    const omissionId = `diff-${side}-omission`;

    return html`
      <div class="pane" part="pane" data-side=${side}>
        <div class="pane-label" part="pane-label" id=${labelId}>${renderedLabel}</div>
        <pre
          aria-labelledby=${labelId}
          aria-describedby=${preview.truncated ? omissionId : nothing}
        >${preview.beforeOmission}${preview.truncated
          ? html`<span class="omission-marker" aria-hidden="true">\n…\n</span>`
          : nothing}${preview.afterOmission}</pre>
        ${preview.truncated
          ? html`
              <p class="omission" id=${omissionId}>
                Middle content omitted. This preview is limited to ${MAX_RENDERED_LINES} lines
                and ${MAX_RENDERED_CHARACTERS.toLocaleString('en-US')} characters.
              </p>
            `
          : nothing}
      </div>
    `;
  }

  override render(): TemplateResult {
    const kind: StateKind = Object.hasOwn(STATE_COPY, this.state) ? this.state : 'error';
    const copy = STATE_COPY[kind];
    const ready = kind === 'ready';
    // `streaming` and `offline` keep both panes: the text that has arrived is
    // the text a person is being asked to agree to, and a comparison replaced
    // by a notice is a change nobody can read while it is still being written.
    // `empty` and `error` have no comparison to keep.
    const showPanes = ready || kind === 'streaming' || kind === 'offline';
    // `loading` and `streaming` reserve the ready box instead of stacking
    // their own (`docs/components/states.md`, "Reserved size"): the spacer
    // renders exactly what `ready` would from the SAME props, `kind` itself
    // set aside — and this component has no data-validity gate the way
    // DataGrid or Chart do, so that is simply both panes, always.
    const arriving = kind === 'loading' || kind === 'streaming';
    const bodyShowsPanes = arriving ? true : showPanes;

    const body = html`
      <div class="panes" part="root" ?hidden=${!bodyShowsPanes}>
        ${renderExpandControl(this, { expandable: this.expandable, displayMode: this.displayMode, surface: this.beforeLabel + ' and ' + this.afterLabel, localeKey: 'diff', tagBase: 'diff' })}
        ${this.renderPane('before', this.beforeLabel, this.beforeText)}
        <div class="proposal">
          ${this.editable ? html`<aui-textarea label="Edit proposed text" .value=${this.draftText} .rows=${8} .maxlength=${0} ?disabled=${this.disabled || !ready} resizable state="ready" @aui-textarea-input-requested=${this.onProposalInput} @aui-textarea-change-requested=${this.onProposalChange}></aui-textarea>` : nothing}
          ${this.renderPane('after', this.afterLabel, this.editable ? this.draftText : this.afterText)}
        </div>
      </div>
    `;

    const renderState = (hidden: boolean): TemplateResult => html`
      <div
        class="state"
        part="state"
        data-kind=${kind}
        role=${kind === 'error' ? 'alert' : 'status'}
        ?hidden=${hidden}
      >
        ${renderStateBody(
          this,
          kind,
          copy.title,
          'detail' in copy ? copy.detail : undefined,
          'action' in copy ? copy.action : undefined,
          SILHOUETTE,
        )}
      </div>
    `;

    if (arriving) {
      // The reserved box must include every region ready renders. Structured
      // field review sits below the text panes, so omitting it from the hidden
      // spacer makes loading and streaming collapse when fields are present.
      const readyBody = html`<div class="diff-root" style="display: contents">
        <div class="diff-body" style="display: contents">${body}</div>
        <div class="diff-fields" style="display: contents">${this.renderFields()}</div>
      </div>`;
      return renderArrivingLayout(kind, readyBody, renderState(false), true);
    }
    // Opens with a literal element, not `${body}`: a template that opens
    // with a binding starts with lit-html's own node marker, the one
    // position happy-dom mis-parses — see `renderSurface` in
    // `surface-element.ts` for the fuller account of this parser hazard.
    // `display: contents` keeps `.panes` and `.state` the host's effective
    // children for layout and for every selector in this stylesheet.
    return html`<div class="diff-root" style="display: contents">
      <div class="diff-body" style="display: contents">${body}</div>
      <div class="diff-fields" style="display: contents">${this.renderFields()}</div>
      <div class="diff-state" style="display: contents">${renderState(ready)}</div>
    </div>`;
  }
}

export const DiffViewEntry = defineComponent({
  name: 'DiffView',
  tagName: 'aui-diff',
  description:
    'Show a value as it is and as it would become, side by side in monospace. ' +
    'Use it whenever you propose changing something a person already has — ' +
    'file content, a field, a setting — so they see exactly what changes before ' +
    'agreeing. Set editable to compose Textarea with a continuously updated proposed pane. Supply fieldChanges for readable business-field dates, currencies, numbers, and host-controlled accept/revert decisions. The component only requests changes; the host must preserve original-match and live-file revalidation before applying text.',
  props: z.object({
    beforeText: z
      .string()
      .describe('The value as it is now, shown verbatim in monospace.'),
    afterText: z
      .string()
      .describe('The value as it would become, shown verbatim in monospace.'),
    beforeLabel: z
      .string()
      .optional()
      .describe('The heading over the before pane. Defaults to "Before".'),
    afterLabel: z
      .string()
      .optional()
      .describe('The heading over the after pane. Defaults to "After".'),
    editable: z.boolean().optional().describe('Show a controlled Textarea above the proposed pane and emit immediate edit requests.'),
    fieldChanges: z.array(fieldChangeSchema).max(100).optional().describe('Structured business-field comparisons with host-controlled accept or revert state.'),
    locale: limitedText().min(2).max(35).optional().describe('BCP 47 locale used to present dates, numbers, and currencies. Defaults to en-US.'),
    currency: currencyCodeSchema.optional().describe('Fallback ISO 4217 currency code. Defaults to USD.'),
    disabled: z.boolean().optional().describe('Keep comparison content visible while preventing edit and decision requests.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once both values can be shown.'),
    expandable: expandableProp,
    displayMode: displayModeProp,
  }),
  elementProperties: [
    { name: 'expandable', kind: 'boolean' },
    { name: 'displayMode', kind: 'string' },
    { name: 'beforeText', kind: 'string' },
    { name: 'afterText', kind: 'string' },
    { name: 'beforeLabel', kind: 'string' },
    { name: 'afterLabel', kind: 'string' },
    { name: 'editable', kind: 'boolean' },
    { name: 'fieldChanges', kind: 'json' },
    { name: 'locale', kind: 'string' },
    { name: 'currency', kind: 'string' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Expanded: expandRequestedEvent('diff'),
    ProposalInput: { browserName: 'aui-diff-proposal-input', description: 'Report each proposed text edit so the visible comparison can update continuously.', detail: z.object({ originalText: z.string().describe('Original text that the edit was prepared against.'), proposedText: z.string().describe('Current proposed text from the editor.') }) },
    ProposalChange: { browserName: 'aui-diff-proposal-change', description: 'Report a committed proposed text edit for host preparation and validation.', detail: z.object({ originalText: z.string().describe('Original text that the edit was prepared against.'), proposedText: z.string().describe('Committed proposed text from the editor.') }) },
    FieldDecisionRequested: { browserName: 'aui-diff-field-decision-requested', description: 'Request accept or revert for one opaque host-owned business field.', detail: z.object({ fieldKey: z.string().describe('Opaque host-owned business field key.'), decision: z.enum(['accepted', 'reverted']).describe('Requested review decision.') }) },
  },
  acceptsChildren: false,
  parts: ['root', 'pane', 'pane-label', 'field-comparison', 'field-change', 'expand', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      beforeText: 'Renewal date: 2026-09-01',
      afterText: 'Renewal date: 2026-10-01',
      beforeLabel: 'Current',
      afterLabel: 'Proposed',
      editable: true,
      fieldChanges: [
        { key: 'renewal-date', label: 'Renewal date', before: '2026-09-01', after: '2026-10-01', format: 'date', decision: 'pending' },
        { key: 'amount', label: 'Amount', before: 12000, after: 13500, format: 'currency', currency: 'USD', decision: 'pending' },
      ],
      locale: 'en-US',
      currency: 'USD',
      disabled: false,
      expandable: true,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-diff
      before=${String(props.beforeText ?? '')}
      after=${String(props.afterText ?? '')}
      before-label=${String(props.beforeLabel ?? 'Before')}
      after-label=${String(props.afterLabel ?? 'After')}
      ?editable=${props.editable === true}
      .fieldChanges=${(props.fieldChanges as DiffFieldChange[]) ?? []}
      locale=${String(props.locale ?? 'en-US')}
      currency=${String(props.currency ?? 'USD')}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      ?expandable=${props.expandable === true}
      display-mode=${String(props.displayMode ?? 'inline')}
      @aui-diff-expand-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-diff-proposal-input=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-diff-proposal-change=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-diff-field-decision-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-diff>
  `,
});

registerComponent(DiffViewEntry);
