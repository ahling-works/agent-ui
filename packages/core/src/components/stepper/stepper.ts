import { LitElement, html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import styles from './stepper.css?inline';
import { stateStyles } from '../../state-styles.js';
import { renderArrivingLayout, renderStateBody } from '../../surface-element.js';

/**
 * The silhouette drawn while `loading`. The step markers and the labels
 * between them, in a row, as the stepper lays them out.
 */
const SILHOUETTE = html`<span class="sk-row"><span class="sk-circle"></span
  ><span class="sk-line"></span><span class="sk-circle"></span
  ><span class="sk-line"></span><span class="sk-circle"></span></span>`;

const STATE_COPY = {
  loading: { title: 'Loading the steps' },
  streaming: {
    title: 'The steps are still arriving',
    detail: 'More of this conversation is on the way.',
  },
  empty: {
    title: 'No steps to show',
    detail: 'This conversation has nothing to work through yet.',
    action: 'Start the interview',
  },
  error: {
    title: 'Could not show these steps',
    detail: 'The list arrived with missing or inconsistent step data.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last progress received',
    detail: 'The connection dropped, so this may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Progress' },
} as const;

type StateKind = keyof typeof STATE_COPY;

/** Where one step in an ordered set has got to. */
export const STEP_STATUSES = ['pending', 'current', 'done'] as const;

export type StepStatus = (typeof STEP_STATUSES)[number];

const MAX_STEPS = 100;
const MAX_STEP_ID_LENGTH = 128;
const MAX_STEP_LABEL_LENGTH = 300;

const stepSchema = z.object({
  id: limitedText()
    .trim()
    .min(1)
    .max(MAX_STEP_ID_LENGTH)
    .describe('A stable id for this step, matched against current. ids must be unique.'),
  label: limitedText()
    .trim()
    .min(1)
    .max(MAX_STEP_LABEL_LENGTH)
    .describe('What this step asks, in a few words a person reads.'),
  status: z
    .enum(STEP_STATUSES)
    .optional()
    .describe('Where this step has got to: pending, current, or done. Defaults to pending.'),
});

export type Step = z.infer<typeof stepSchema>;

const STATUS_COPY: Record<StepStatus, { readonly id: string; readonly fallback: string }> = {
  pending: { id: 'stepper.status.pending', fallback: 'Not answered yet' },
  current: { id: 'stepper.status.current', fallback: 'Answering now' },
  done: { id: 'stepper.status.done', fallback: 'Answered' },
};

function isStep(step: unknown): step is Step {
  return (
    step !== null &&
    typeof step === 'object' &&
    'id' in step &&
    typeof step.id === 'string' &&
    step.id.trim().length > 0 &&
    step.id.trim().length <= MAX_STEP_ID_LENGTH &&
    'label' in step &&
    typeof step.label === 'string' &&
    step.label.trim().length > 0 &&
    step.label.trim().length <= MAX_STEP_LABEL_LENGTH
  );
}

/**
 * Progress across an ordered set of steps: what is answered, what is being
 * asked, and what is still to come.
 *
 * **Display only.** It emits nothing and owns no control — the host owns
 * navigation, because a stepper that could move the conversation would be a
 * second, competing driver of a flow the agent is already driving. It is not
 * an approval gate either: nothing here records a decision at all, and
 * anything a person must approve belongs in `aui-action-card` with its
 * confirm and decline controls projected from the host's light DOM (this
 * repo's issue #18).
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-stepper')
export class Stepper extends LitElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** The steps, in the order they are worked through. */
  @property({ type: Array }) accessor steps: readonly Step[] = [];

  /**
   * The id of the step being asked now.
   *
   * Wins over any `status` a step carries: the two can disagree — a host
   * updating one field and not the other is the ordinary case — and a single
   * rule about which one governs is what keeps two steps from both rendering
   * as current.
   */
  @property({ type: String }) accessor current = '';

  /** Which of the designed states to show. `ready` renders the steps. */
  @property({ type: String }) accessor state: StateKind = 'ready';

  private get validatedSteps(): readonly Step[] | null {
    if (!Array.isArray(this.steps) || this.steps.length > MAX_STEPS || typeof this.current !== 'string') {
      return null;
    }

    const ids = new Set<string>();
    let statusCurrentCount = 0;
    for (const step of this.steps) {
      if (!isStep(step)) return null;
      const id = step.id.trim();
      if (ids.has(id)) return null;
      ids.add(id);
      if (step.status === 'current') statusCurrentCount += 1;
    }

    const current = this.current.trim();
    if (current && !ids.has(current)) return null;
    if (!current && statusCurrentCount > 1) return null;
    return this.steps;
  }

  private statusOf(step: Step): StepStatus {
    const current = this.current.trim();
    if (current && step.id.trim() === current) return 'current';
    if (current && step.status === 'current') return 'pending';
    return step.status && STEP_STATUSES.includes(step.status) ? step.status : 'pending';
  }

  private renderStep(step: Step, index: number): TemplateResult {
    const status = this.statusOf(step);
    const currentStep = status === 'current';
    const copy = STATUS_COPY[status];
    return html`
      <li class="step" part="step" data-status=${status} aria-current=${currentStep ? 'step' : nothing}>
        <span class="marker" part="marker" aria-hidden="true">${status === 'done' ? '✓' : String(index + 1)}</span>
        <span class="step-text">
          <span class="step-label">${step.label}</span>
          <span class="step-status">${formatMessage(this.locale.context, copy.id, copy.fallback)}</span>
        </span>
      </li>
    `;
  }

  override render(): TemplateResult {
    // Model-generated props: an unrecognised state becomes `error` rather than
    // an unlabelled blank frame.
    const supplied: StateKind = Object.hasOwn(STATE_COPY, this.state) ? this.state : 'error';
    const steps = this.validatedSteps;
    const kind: StateKind =
      supplied === 'error' || steps === null
        ? 'error'
        : supplied === 'ready' && steps.length === 0
          ? 'empty'
          : supplied;
    const copy = STATE_COPY[kind];
    // Steps already known stay on screen under offline (the last progress
    // received) and, now that the arrival states reserve this component's own
    // box (`docs/components/states.md`, "Reserved size"), under loading and
    // streaming too — the same "keep what arrived" reasoning offline alone
    // used to carry.
    const arriving = kind === 'loading' || kind === 'streaming';
    const showsSteps = kind === 'ready' || kind === 'offline' || arriving;
    const renderableSteps = steps ?? [];
    const done = renderableSteps.filter((step) => this.statusOf(step) === 'done').length;

    const content = html`
      <p class="summary" aria-live="polite" aria-atomic="true" ?hidden=${!showsSteps}>
        ${done} of ${renderableSteps.length} answered
      </p>
      <ol class="steps" part="steps" ?hidden=${!showsSteps}>
        ${renderableSteps.map((step, index) => this.renderStep(step, index))}
      </ol>
    `;

    const block = html`<div
          class="state"
          part="state"
          data-kind=${kind}
          role=${kind === 'error' ? 'alert' : 'status'}
          ?hidden=${kind === 'ready'}
        >
          ${renderStateBody(
          this,
          kind,
          copy.title,
          'detail' in copy ? copy.detail : undefined,
          'action' in copy ? copy.action : undefined,
          SILHOUETTE,
        )}
        </div>`;

    // Two bindings rather than one `html\`${content}${block}\``: a template
    // that opens with a binding starts with lit-html's node marker, the one
    // position happy-dom mis-parses (see `surface-element.ts`'s `renderSurface`).
    return html`
      <div class="root" part="root">
        ${arriving ? renderArrivingLayout(kind, content, block, true) : content}
        ${arriving ? nothing : block}
      </div>
    `;
  }
}

export const StepperEntry = defineComponent({
  name: 'Stepper',
  tagName: 'aui-stepper',
  description:
    'Show where a person is in an ordered set of questions: what is answered, what is being ' +
    'asked now, and what is still to come. Use it beside a one-question-per-turn interview so ' +
    'the length of the conversation is visible from the first turn. It is display only — it ' +
    'emits nothing and owns no control, because the agent, not this element, moves the ' +
    'conversation on.',
  props: z.object({
    steps: z
      .array(stepSchema)
      .max(MAX_STEPS)
      .superRefine((steps, context) => {
        const ids = new Set<string>();
        for (const [index, step] of steps.entries()) {
          if (ids.has(step.id)) {
            context.addIssue({
              code: 'custom',
              path: [index, 'id'],
              message: 'Step ids must be unique.',
            });
          }
          ids.add(step.id);
        }
      })
      .describe('At most 100 steps, in the order they are worked through. ids must be unique.'),
    current: limitedText()
      .trim()
      .max(MAX_STEP_ID_LENGTH)
      .describe('The id of the step being asked now. Wins over any status a step carries.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the steps can be shown.'),
  }),
  elementProperties: [
    { name: 'steps', kind: 'json' },
    { name: 'current', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'steps', 'step', 'marker', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      steps: [
        { id: 'audience', label: 'Who reads this briefing', status: 'done' },
        { id: 'weighting', label: 'What it should lead with', status: 'done' },
        { id: 'depth', label: 'How much context to carry', status: 'current' },
        { id: 'people', label: 'People and projects to watch', status: 'pending' },
        { id: 'cadence', label: 'When it arrives', status: 'pending' },
      ],
      current: 'depth',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-stepper
      .steps=${(props.steps as Step[]) ?? []}
      current=${String(props.current ?? '')}
      state=${String(props.state ?? 'ready')}
    ></aui-stepper>
  `,
});

registerComponent(StepperEntry);
