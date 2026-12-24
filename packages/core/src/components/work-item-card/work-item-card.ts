import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './work-item-card.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this work item' },
  streaming: { title: 'This work item is still arriving', detail: 'Its details may change before the result settles.' },
  empty: { title: 'No work item returned', detail: 'The connected source did not return an item.', action: 'Change the request' },
  error: { title: 'Could not show this work item', detail: 'The result data is incomplete or inconsistent.', action: 'Retry' },
  offline: { title: 'Showing the last known work item', detail: 'The connection dropped, so these details may be out of date.', action: 'Reconnect' },
  ready: { title: 'Work item' },
} as const satisfies SurfaceStateCopy;

const TEXT_LIMITS = Object.freeze({
  label: 128, title: 512, status: 128, factId: 128, factLabel: 160,
  factValue: 512, note: 4_096, unavailable: 160, action: 128,
});

const factSchema = z.object({
  id: limitedText().trim().min(1).max(TEXT_LIMITS.factId).describe('Stable identity unique within this item.'),
  label: limitedText().trim().min(1).max(TEXT_LIMITS.factLabel).describe('What this fact is, such as Plan or Priority.'),
  value: limitedText().trim().min(1).max(TEXT_LIMITS.factValue).describe('The retrieved value in words a person can read.'),
});

/** One retrieved label/value fact shown on a work item. */
export type WorkItemCardFact = z.infer<typeof factSchema>;

function isFact(value: unknown): value is WorkItemCardFact {
  if (value === null || typeof value !== 'object') return false;
  const fact = value as Partial<WorkItemCardFact>;
  return typeof fact.id === 'string' && fact.id.trim().length > 0 && fact.id.length <= TEXT_LIMITS.factId
    && typeof fact.label === 'string' && fact.label.trim().length > 0 && fact.label.length <= TEXT_LIMITS.factLabel
    && typeof fact.value === 'string' && fact.value.trim().length > 0 && fact.value.length <= TEXT_LIMITS.factValue;
}

/**
 * One external work item returned by a connected work system: its source,
 * title, state, retrieved facts, note, unavailable fields and verified open
 * action. This is a read result. It never edits the item or exposes raw tool
 * payloads; use TaskEditor for a proposed change and ToolCallCard for call
 * diagnostics.
 */
@customElement('aui-work-item-card')
export class WorkItemCard extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Connected system and record kind, such as "Planner task". */
  @property({ type: String }) accessor label = '';
  /** Human-readable work-item title. */
  @property({ type: String, attribute: 'item-title' }) accessor title = '';
  /** Short source status, such as "Not started". */
  @property({ type: String, attribute: 'status-label' }) accessor statusLabel = '';
  /** Retrieved facts in reading order. */
  @property({ type: Array }) accessor facts: readonly WorkItemCardFact[] = [];
  /** Optional source note or description. */
  @property({ type: String }) accessor note = '';
  /** Field names the source could not establish. */
  @property({ type: Array, attribute: 'unavailable-fields' }) accessor unavailableFields: readonly string[] = [];
  /** Verified destination action text. Omit it when there is no verified destination. */
  @property({ type: String, attribute: 'action-label' }) accessor actionLabel = '';
  /** Whether the verified destination action is currently unavailable. */
  @property({ type: Boolean, reflect: true, attribute: 'action-disabled' }) accessor actionDisabled = false;

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    const ids = new Set<string>();
    const factsValid = Array.isArray(this.facts) && this.facts.length <= 100
      && this.facts.every((fact) => {
        if (!isFact(fact) || ids.has(fact.id)) return false;
        ids.add(fact.id);
        return true;
      });
    const unavailableValid = Array.isArray(this.unavailableFields)
      && this.unavailableFields.length <= 100
      && this.unavailableFields.every((field) => typeof field === 'string' && field.trim().length > 0 && field.length <= TEXT_LIMITS.unavailable);
    if (typeof this.label !== 'string' || this.label.trim().length === 0 || this.label.length > TEXT_LIMITS.label
      || typeof this.title !== 'string' || this.title.trim().length === 0 || this.title.length > TEXT_LIMITS.title
      || typeof this.statusLabel !== 'string' || this.statusLabel.length > TEXT_LIMITS.status
      || typeof this.note !== 'string' || this.note.length > TEXT_LIMITS.note
      || typeof this.actionLabel !== 'string' || this.actionLabel.length > TEXT_LIMITS.action
      || !factsValid || !unavailableValid) return 'error';
    return supplied;
  }

  protected override get keepsContentWhenOffline(): boolean { return true; }
  protected override get reservesReadyBox(): boolean { return true; }

  private activate(): void {
    if (!this.actionLabel || this.actionDisabled || this.stateKind !== 'ready') return;
    this.dispatchEvent(new CustomEvent('aui-work-item-card-action', {
      detail: { title: this.title }, bubbles: true, composed: true,
    }));
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    return html`
      <article class="root" part="root" aria-label=${`${this.label}: ${this.title}`}>
        <header class="header" part="header">
          <div class="identity">
            <span class="label" part="label">${this.label}</span>
            <div class="title-row">
              <h3 class="title" part="title" tabindex="-1">${this.title}</h3>
              ${this.statusLabel ? html`<span class="status" part="status">${this.statusLabel}</span>` : nothing}
            </div>
          </div>
          ${this.actionLabel ? html`
            <button class="action" part="action" type="button" ?disabled=${this.actionDisabled} @click=${this.activate}>
              ${this.actionLabel}
            </button>` : nothing}
        </header>
        ${this.facts.length > 0 ? html`
          <dl class="facts" part="facts" aria-label="Details">
            ${this.facts.map((fact) => html`
              <div class="fact" part="fact"><dt part="fact-label">${fact.label}</dt><dd part="fact-value">${fact.value}</dd></div>`)}
          </dl>` : nothing}
        ${this.note ? html`<p class="note" part="note">${this.note}</p>` : nothing}
        ${this.unavailableFields.length > 0 ? html`
          <p class="unavailable" part="unavailable">Unavailable: ${this.unavailableFields.join(', ')}</p>` : nothing}
      </article>`;
  }
}

export const WorkItemCardEntry = defineComponent({
  name: 'WorkItemCard', tagName: 'aui-work-item-card',
  description:
    'Show one external work item returned by a connected work system, including its source, title, ' +
    'status, retrieved facts, note, unavailable fields and verified open action. Use it for read results ' +
    'such as a Planner task. Use TaskEditor for proposed changes and ToolCallCard for call diagnostics.',
  props: z.object({
    label: limitedText().trim().min(1).max(TEXT_LIMITS.label).describe('Connected system and record kind, such as "Planner task".'),
    title: limitedText().trim().min(1).max(TEXT_LIMITS.title).describe('Human-readable work-item title.'),
    statusLabel: limitedText().max(TEXT_LIMITS.status).optional().describe('Short source status, such as "Not started".'),
    facts: z.array(factSchema).max(100).describe('Retrieved facts in the order a person should read them.'),
    note: limitedText().max(TEXT_LIMITS.note).optional().describe('Optional source note or description.'),
    unavailableFields: z.array(limitedText().trim().min(1).max(TEXT_LIMITS.unavailable)).max(100).optional().describe('Field names the source could not establish.'),
    actionLabel: limitedText().max(TEXT_LIMITS.action).optional().describe('Verified destination action text. Omit it when there is no verified destination.'),
    actionDisabled: z.boolean().optional().describe('Whether the verified destination action is currently unavailable.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Use ready for a complete retrieved item.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'title', kind: 'string' }, { name: 'statusLabel', kind: 'string' },
    { name: 'facts', kind: 'json' }, { name: 'note', kind: 'string' }, { name: 'unavailableFields', kind: 'json' },
    { name: 'actionLabel', kind: 'string' }, { name: 'actionDisabled', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    ActionActivated: {
      browserName: 'aui-work-item-card-action',
      description: 'Report that a person pressed the verified destination action.',
      detail: z.object({ title: z.string().describe('The title of the work item whose action was pressed.') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'header', 'label', 'title', 'status', 'action', 'facts', 'fact', 'fact-label', 'fact-value', 'note', 'unavailable', 'state', 'state-glyph', 'state-action'],
  personalization: null, states: STATE_COPY,
  preview: { props: {
    label: 'Planner task', title: 'Prepare the launch brief', statusLabel: 'In progress (40%)',
    facts: [
      { id: 'plan', label: 'Plan', value: 'Launch readiness' },
      { id: 'bucket', label: 'Bucket', value: 'In progress' },
      { id: 'priority', label: 'Priority', value: 'Important' },
      { id: 'assignee', label: 'Assigned to', value: 'Markus' },
    ],
      note: 'Confirm the rollout order with the team.', unavailableFields: ['Due date'],
    actionLabel: 'Open in Planner', actionDisabled: false, state: 'ready',
  } },
  render: ({ props, dispatch }) => html`
    <aui-work-item-card
      label=${String(props.label ?? '')} item-title=${String(props.title ?? '')}
      status-label=${String(props.statusLabel ?? '')} .facts=${(props.facts as WorkItemCardFact[]) ?? []}
      note=${String(props.note ?? '')} .unavailableFields=${(props.unavailableFields as string[]) ?? []}
      action-label=${String(props.actionLabel ?? '')} ?action-disabled=${props.actionDisabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-work-item-card-action=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-work-item-card>`,
});

registerComponent(WorkItemCardEntry);
