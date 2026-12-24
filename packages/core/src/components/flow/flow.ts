import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './flow.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this flow' },
  streaming: {
    title: 'This flow is still being prepared',
    detail: 'The current step may change as more context arrives.',
  },
  empty: {
    title: 'No steps to work through',
    detail: 'This process arrived without a sequence of steps.',
    action: 'Start the process',
  },
  error: {
    title: 'Could not show this flow',
    detail: 'One or more steps were missing an identity or label.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last flow received',
    detail: 'The connection dropped, so this step may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Flow' },
} as const satisfies SurfaceStateCopy;

/** The readable status of one step; these are roles, never palette names. */
export const FLOW_STEP_STATUSES = ['pending', 'current', 'completed', 'blocked'] as const;

export type FlowStepStatus = (typeof FLOW_STEP_STATUSES)[number];

const MAX_STEPS = 100;
const MAX_STEP_ID_LENGTH = 128;
const MAX_STEP_LABEL_LENGTH = 300;
const MAX_STEP_DESCRIPTION_LENGTH = 2_000;
const MAX_BRANCH_LENGTH = 300;
const MAX_FLOW_LABEL_LENGTH = 300;
const MAX_BLOCKED_REASON_LENGTH = 2_000;

const flowStepSchema = z.object({
  id: limitedText()
    .trim()
    .min(1)
    .max(MAX_STEP_ID_LENGTH)
    .describe('Stable step identity, used by current and navigation events.'),
  label: limitedText()
    .trim()
    .min(1)
    .max(MAX_STEP_LABEL_LENGTH)
    .describe('What this step asks or accomplishes, in a few words.'),
  description: limitedText()
    .max(MAX_STEP_DESCRIPTION_LENGTH)
    .optional()
    .describe('Supporting explanation for a step when its label is ambiguous.'),
  branch: limitedText()
    .max(MAX_BRANCH_LENGTH)
    .optional()
    .describe('Optional branch label, e.g. "For returning customers".'),
  status: z
    .enum(FLOW_STEP_STATUSES)
    .optional()
    .describe('Known progress for a non-current step. current always wins when its id matches current.'),
});

/** One step in a person-operated, host-controlled process. */
export type FlowStep = z.infer<typeof flowStepSchema>;

const STATUS_WORD: Record<FlowStepStatus, string> = {
  pending: 'Not started',
  current: 'Current step',
  completed: 'Completed',
  blocked: 'Needs attention',
};

const STATUS_MARK: Record<FlowStepStatus, string> = {
  pending: '○',
  current: '•',
  completed: '✓',
  blocked: '!',
};

function isStep(step: unknown): step is FlowStep {
  return (
    step !== null &&
    typeof step === 'object' &&
    'id' in step &&
    typeof step.id === 'string' &&
    step.id.trim() !== '' &&
    step.id === step.id.trim() &&
    step.id.length <= MAX_STEP_ID_LENGTH &&
    'label' in step &&
    typeof step.label === 'string' &&
    step.label.trim() !== '' &&
    step.label.length <= MAX_STEP_LABEL_LENGTH &&
    (!('description' in step) ||
      step.description === undefined ||
      (typeof step.description === 'string' && step.description.length <= MAX_STEP_DESCRIPTION_LENGTH)) &&
    (!('branch' in step) ||
      step.branch === undefined ||
      (typeof step.branch === 'string' && step.branch.length <= MAX_BRANCH_LENGTH)) &&
    (!('status' in step) ||
      step.status === undefined ||
      (typeof step.status === 'string' && FLOW_STEP_STATUSES.includes(step.status as FlowStepStatus)))
  );
}

/**
 * A controlled multi-step process. The host decides which step is current and
 * whether it may advance; Flow supplies the readable sequence, an optional
 * branch label, and conventional Back/Continue requests. It never runs a
 * validation rule, submits data, or decides that a person approved anything.
 *
 * This makes it safe for declarative agent UI: a server can expose a form or
 * interview within the default slot, then accept or reject the navigation
 * event using its own validation and policy. `canAdvance=false` is the only
 * gate Flow honours, and `blockedReason` explains the gate before a person
 * reaches a disabled control.
 */
@customElement('aui-flow')
export class Flow extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Short name for this process, exposed as the navigation landmark label. */
  @property({ type: String }) accessor label = '';

  /** Steps in their intended order. Each id must be stable and unique. */
  @property({ type: Array }) accessor steps: readonly FlowStep[] = [];

  /** Id of the step currently shown; an empty id starts safely at the first step. */
  @property({ type: String }) accessor current = '';

  /** Whether host validation currently permits a request to continue. */
  @property({ type: Boolean }) accessor canAdvance = true;

  /** What needs attention before Continue becomes available. */
  @property({ type: String }) accessor blockedReason = '';

  /** Whether a person may return to a previous step. Defaults to true. */
  @property({ type: Boolean }) accessor allowBack = true;

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (
      typeof this.label !== 'string' ||
      this.label.trim() === '' ||
      this.label.length > MAX_FLOW_LABEL_LENGTH ||
      typeof this.current !== 'string' ||
      this.current !== this.current.trim() ||
      this.current.length > MAX_STEP_ID_LENGTH ||
      typeof this.canAdvance !== 'boolean' ||
      typeof this.blockedReason !== 'string' ||
      this.blockedReason.length > MAX_BLOCKED_REASON_LENGTH ||
      typeof this.allowBack !== 'boolean' ||
      !Array.isArray(this.steps) ||
      this.steps.length > MAX_STEPS
    ) return 'error';
    const ids = new Set<string>();
    for (const step of this.steps) {
      if (!isStep(step) || ids.has(step.id)) return 'error';
      ids.add(step.id);
    }
    if (this.steps.length > 0 && this.current && !ids.has(this.current)) return 'error';
    return supplied === 'ready' && this.steps.length === 0 ? 'empty' : supplied;
  }

  private get currentIndex(): number {
    const index = this.steps.findIndex((step) => step.id === this.current);
    return index >= 0 ? index : 0;
  }

  private statusOf(step: FlowStep, index: number): FlowStepStatus {
    if (index === this.currentIndex) return 'current';
    // `current` is the one controlled source of position. A stale per-step
    // status must never create a second aria-current marker while the host is
    // replacing a flow or reconciling a delayed navigation event.
    if (step.status === 'current') return 'pending';
    return step.status && FLOW_STEP_STATUSES.includes(step.status) ? step.status : 'pending';
  }

  private request(direction: 'back' | 'next' | 'complete'): void {
    // Re-check the controlled boundary inside the event handler. The host may
    // change state or validation after Lit rendered but before a queued click
    // is delivered, and a stale enabled button must not escape that gate.
    if (this.stateKind !== 'ready') return;
    const from = this.steps[this.currentIndex];
    if (!from) return;
    const offset = direction === 'back' ? -1 : direction === 'next' ? 1 : 0;
    const target = this.steps[this.currentIndex + offset] ?? from;
    if (
      (direction === 'back' && (!this.allowBack || target === from)) ||
      ((direction === 'next' || direction === 'complete') && !this.canAdvance)
    ) {
      return;
    }

    this.dispatchEvent(
      new CustomEvent('aui-flow-navigate', {
        detail: { direction, from: from.id, to: target.id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderStep(step: FlowStep, index: number): TemplateResult {
    const status = this.statusOf(step, index);
    const context = getLocaleContext(this);
    return html`
      <li class="step" part="step" data-status=${status} aria-current=${status === 'current' ? 'step' : nothing}>
        <span class="marker" part="marker" aria-hidden="true">${STATUS_MARK[status]}</span>
        <span class="step-copy">
          <span class="step-label">${step.label}</span>
          <span class="step-status">${formatMessage(
            context,
            `flow.status.${status}`,
            STATUS_WORD[status],
          )}</span>
          ${step.description ? html`<span class="step-description">${step.description}</span>` : nothing}
          ${step.branch ? html`<span class="branch">${step.branch}</span>` : nothing}
        </span>
      </li>
    `;
  }

  private renderFlow(kind: SurfaceState = 'ready'): TemplateResult {
    const current = this.steps[this.currentIndex];
    const terminal = this.currentIndex === this.steps.length - 1;
    const interactive = kind === 'ready';
    const copy = Flow.stateCopy[kind];
    const context = getLocaleContext(this);
    const stateTitle = formatMessage(context, `flow.state.${kind}.title`, copy.title);
    const stateDetail = copy.detail !== undefined
      ? formatMessage(context, `flow.state.${kind}.detail`, copy.detail)
      : undefined;
    const stateNoticeLabel = stateDetail === undefined
      ? stateTitle
      : formatMessage(context, 'flow.stateNotice.withDetail', '{title}. {detail}', {
          title: stateTitle,
          detail: stateDetail,
        });
    const notice = kind === 'loading' || kind === 'streaming' || kind === 'offline';
    // The host's validation explanation remains part of the known step while
    // loading, streaming, or offline. Hiding it would reflow the surface and
    // separate a disabled action from the reason it is unavailable.
    const blocked = !this.canAdvance;
    const blockedCopy =
      this.blockedReason.trim() ||
      formatMessage(
        context,
        'flow.blocked.default',
        'Complete the required information before continuing.',
      );

    return html`
      <section class="root" part="root">
        <div class="heading" part="heading">
          <span class="label">${this.label}</span>
          ${notice
            ? html`
                <span
                  class="state state-notice"
                  part="state"
                  data-kind=${kind}
                  aria-label=${stateNoticeLabel}
                >${stateMark(kind)}
                  <span class="notice-title">${stateTitle}</span>
                  ${stateDetail !== undefined ? html`<span class="notice-detail">${stateDetail}</span>` : nothing}
                </span>
              `
            : nothing}
        </div>
        <nav class="sequence" part="sequence" aria-label=${this.label}>
          <ol class="steps" part="steps">
            ${this.steps.map((step, index) => this.renderStep(step, index))}
          </ol>
        </nav>
        <div class="panel" part="panel" role="region" aria-label=${current?.label ?? this.label}>
          <slot></slot>
        </div>
        <p
          id="flow-blocked-reason"
          class="blocked-reason"
          part="blocked-reason"
          role="status"
          ?hidden=${!blocked}
        >
          ${blockedCopy}
        </p>
        <div class="actions" part="actions">
          <button
            type="button"
            part="back"
            ?disabled=${!interactive || !this.allowBack || this.currentIndex === 0}
            @click=${() => this.request('back')}
          >
            ${formatMessage(context, 'flow.action.back', 'Back')}
          </button>
          <button
            type="button"
            class="continue"
            part="continue"
            ?disabled=${!interactive || !this.canAdvance}
            aria-describedby=${blocked ? 'flow-blocked-reason' : nothing}
            @click=${() => this.request(terminal ? 'complete' : 'next')}
          >
            ${terminal
              ? formatMessage(context, 'flow.action.complete', 'Complete')
              : formatMessage(context, 'flow.action.continue', 'Continue')}
          </button>
        </div>
      </section>
    `;
  }

  protected override renderReady(): TemplateResult {
    return this.renderFlow();
  }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const context = getLocaleContext(this);
    const copy = Flow.stateCopy[kind];
    const detail = copy.detail !== undefined
      ? formatMessage(context, `flow.state.${kind}.detail`, copy.detail)
      : undefined;
    const action = copy.action !== undefined
      ? formatMessage(context, `flow.state.${kind}.action`, copy.action)
      : undefined;
    return html`
      <div class="state" part="state" data-kind=${kind}>
        ${this.renderStateBody(
          kind,
          formatMessage(context, `flow.state.${kind}.title`, copy.title),
          detail !== undefined ? detail : undefined,
          action !== undefined ? action : undefined,
        )}
      </div>
    `;
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (
      Array.isArray(this.steps) &&
      this.steps.length > 0 &&
      (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')
    ) {
      return this.renderSurface(this.renderFlow(kind));
    }
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

export const FlowEntry = defineComponent({
  name: 'Flow',
  tagName: 'aui-flow',
  description:
    'Guide a person through an ordered, host-controlled process. Provide the current step and project ' +
    'that step\'s form, interview, or content into the default slot. Flow only reports Back, Continue, ' +
    'or Complete requests; the host validates, persists, and decides whether to accept them. Set ' +
    'canAdvance false with a blockedReason when the current answer is incomplete. Use Stepper instead ' +
    'when the agent moves the sequence and the person should not navigate it.',
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(MAX_FLOW_LABEL_LENGTH)
      .describe('Name of this process, e.g. "Set up your briefing".'),
    steps: z
      .array(flowStepSchema)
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
      .describe('At most 100 steps in intended order. ids must be non-empty and unique.'),
    current: limitedText()
      .trim()
      .max(MAX_STEP_ID_LENGTH)
      .describe('Id of the step currently shown. It must match a supplied step when non-empty.'),
    canAdvance: z.boolean().describe('Whether host validation currently permits continuing from the current step.'),
    blockedReason: limitedText()
      .max(MAX_BLOCKED_REASON_LENGTH)
      .optional()
      .describe('What needs attention before Continue is available. Show it whenever canAdvance is false.'),
    allowBack: z.boolean().optional().describe('Allow returning to a prior step. Defaults to true.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Loading and streaming retain the current flow without reflow.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'steps', kind: 'json' },
    { name: 'current', kind: 'string' },
    { name: 'canAdvance', kind: 'boolean' },
    { name: 'blockedReason', kind: 'string' },
    { name: 'allowBack', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    FlowNavigate: {
      browserName: 'aui-flow-navigate',
      description: 'Report a request to move back, continue, or complete the current flow.',
      detail: z.object({
        direction: z.enum(['back', 'next', 'complete']).describe('The requested navigation direction.'),
        from: z.string().describe('Id of the step the request started from.'),
        to: z.string().describe('Id of the requested destination; completion repeats the final step id.'),
      }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'heading', 'sequence', 'steps', 'step', 'marker', 'panel', 'actions', 'back', 'continue', 'blocked-reason', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Set up your briefing',
      steps: [
        { id: 'audience', label: 'Audience', status: 'completed' },
        { id: 'focus', label: 'Focus', description: 'Choose the decision this briefing should support.' },
        { id: 'cadence', label: 'Cadence', branch: 'For recurring briefings' },
      ],
      current: 'focus',
      canAdvance: false,
      blockedReason: 'Choose a briefing focus before continuing.',
      allowBack: true,
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-flow
      label=${String(props.label ?? '')}
      .steps=${(props.steps as FlowStep[]) ?? []}
      current=${String(props.current ?? '')}
      .canAdvance=${props.canAdvance !== false}
      blocked-reason=${String(props.blockedReason ?? '')}
      .allowBack=${props.allowBack !== false}
      state=${String(props.state ?? 'ready')}
      @aui-flow-navigate=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-flow>
  `,
});

registerComponent(FlowEntry);
