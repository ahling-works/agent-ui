import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './process-map.css?inline';

const stateCopy = {
  loading: { title: 'Loading process steps' },
  streaming: { title: 'Receiving process steps', detail: 'More steps may appear as the source is read.' },
  empty: { title: 'No process steps', detail: 'The source has not supplied a sequence.', action: 'Choose a source' },
  error: { title: 'Could not read this process', detail: 'Check the process name and step details.', action: 'Review the source' },
  offline: { title: 'Showing the last process outline', detail: 'Source links are unavailable while offline.', action: 'Reconnect' },
  ready: { title: 'Process map' },
} as const satisfies SurfaceStateCopy;

const stepSchema = z.object({
  id: limitedText().trim().min(1).max(128).describe('Stable step identifier within the process.'),
  label: limitedText().trim().min(1).max(160).describe('Short step title in reading order.'),
  description: limitedText().trim().min(1).max(480).optional().describe('What happens at this step.'),
  source: z.object({
    id: limitedText().trim().min(1).max(128).describe('Source identifier resolved by the host.'),
    label: limitedText().trim().min(1).max(120).describe('Readable source name or timestamp.'),
  }).optional().describe('Evidence behind this step.'),
});

const stepsSchema = z.array(stepSchema).max(20)
  .refine(steps => new Set(steps.map(step => step.id)).size === steps.length, 'Step identifiers must be unique.');

export type ProcessStep = z.infer<typeof stepSchema>;

const sampleSteps: ProcessStep[] = [
  { id: 'request', label: 'Receive request', description: 'Check the contact details and requested start date.' },
  { id: 'review', label: 'Review request', description: 'Confirm that the request meets the intake criteria.',
    source: { id: 'review-notes', label: 'Intake notes · 2:14' } },
  { id: 'reply', label: 'Send a reply', description: 'Tell the requester what will happen next.' },
];

/** An ordered process and its evidence. The host resolves any source request. */
@customElement('aui-process-map')
export class ProcessMap extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = stateCopy;

  @property({ type: String }) accessor label = '';
  @property({ attribute: false }) accessor steps: readonly ProcessStep[] = [];
  @property({ type: Boolean }) accessor interactive = false;

  private parsed: readonly ProcessStep[] | null = [];

  protected override willUpdate(changed: PropertyValues) {
    if (!changed.has('steps')) return;
    const result = stepsSchema.safeParse(this.steps);
    this.parsed = result.success ? result.data : null;
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    if (!this.label.trim() || this.label.length > 160 || !this.parsed) return 'error';
    return this.parsed.length ? 'ready' : 'empty';
  }

  protected override get keepsContentWhenOffline(): boolean {
    return Boolean(this.parsed?.length);
  }

  private openSource(stepId: string, sourceId: string) {
    if (this.stateKind !== 'ready' || !this.interactive) return;
    this.dispatchEvent(new CustomEvent('aui-process-map-source-requested', {
      detail: { stepId, sourceId }, bubbles: true, composed: true,
    }));
  }

  private renderSource(step: ProcessStep) {
    const source = step.source;
    if (!source) return nothing;
    if (!this.interactive || this.stateKind !== 'ready') return html`<p class="source" part="source">${source.label}</p>`;
    return html`<button class="source" type="button" part="source" aria-label=${'Open ' + source.label + ' for ' + step.label}
      @click=${() => this.openSource(step.id, source.id)}>${source.label}</button>`;
  }

  protected override renderReady(): TemplateResult {
    const steps = this.parsed ?? [];
    return html`<section aria-label=${this.label} class="root" part="root">
      <ol role="list" class="steps" part="steps" ?data-diagram=${steps.length > 1 && steps.length <= 4}>
        ${steps.map((step, index) => html`<li class="step" part="step">
          <span class="position" aria-hidden="true">${index + 1}</span>
          <strong class="step-title" part="step-title">${step.label}</strong>
          ${step.description ? html`<p class="step-detail" part="step-detail">${step.description}</p>` : nothing}
          ${this.renderSource(step)}
        </li>`)}
      </ol>
    </section>`;
  }

  /** With nothing to keep the size of, the state stands alone. */
  protected override get reservesReadyBox(): boolean {
    return Boolean(this.parsed?.length);
  }

  protected override renderLoading(): TemplateResult {
    return html`<div class="sk-row steps" data-diagram aria-hidden="true">
      ${[1, 2, 3].map(() => html`<span class="sk-row step"><span class="sk-circle"></span><span class="sk-line"></span><span class="sk-line"></span></span>`)}
    </div>`;
  }
}

export const ProcessMapEntry = defineComponent({
  name: 'ProcessMap',
  tagName: 'aui-process-map',
  description: 'Show an ordered process as a compact diagram that becomes a readable outline in a narrow pane. Attach a source label per step and enable source requests only when the host can open them. The component never navigates or executes steps.',
  props: z.object({
    label: limitedText().trim().min(1).max(160).describe('Accessible process name.'),
    steps: stepsSchema.describe('Steps in reading order with unique identifiers.'),
    interactive: z.boolean().optional().describe('Offer buttons that request opening the evidence in the host. Defaults to false.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'steps', kind: 'json' },
    { name: 'interactive', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    SourceRequested: {
      browserName: 'aui-process-map-source-requested',
      description: 'Ask the host to open the source for one step.',
      detail: z.object({
        stepId: z.string().describe('The step associated with the request.'),
        sourceId: z.string().describe('The source identity supplied by the host.'),
      }),
    },
  },
  acceptsChildren: false,
  personalization: null,
  states: stateCopy,
  parts: ['root', 'steps', 'step', 'step-title', 'step-detail', 'source', 'state', 'state-glyph', 'state-action'],
  preview: { props: { label: 'Request intake', steps: sampleSteps, interactive: false, state: 'ready' } },
  render: ({ props, dispatch }) => html`<aui-process-map label=${String(props.label ?? '')}
    .steps=${props.steps ?? []} .interactive=${props.interactive === true} state=${String(props.state ?? 'ready')}
    @aui-process-map-source-requested=${(event: CustomEvent) => dispatch?.(event.detail)}></aui-process-map>`,
});

registerComponent(ProcessMapEntry);
