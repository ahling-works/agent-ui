import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import { slottedControls } from '../../slotted-controls.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './decision-card.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this decision' },
  streaming: {
    title: 'This decision is still arriving',
    detail: 'Wait until the detail is complete before deciding.',
  },
  empty: {
    title: 'No decision to show',
    detail: 'This card arrived without a summary.',
    action: 'Ask the host for the complete request',
  },
  error: {
    title: 'Could not show this decision',
    detail: 'The card contains incomplete or invalid decision details.',
    action: 'Ask the host to refresh it',
  },
  offline: {
    title: 'Showing the last decision request received',
    detail: 'The connection dropped, so the decision is unavailable.',
    action: 'Reconnect before deciding',
  },
  ready: { title: 'Decision requested' },
} as const satisfies SurfaceStateCopy;

export const DECISION_CARD_DECISIONS = ['pending', 'approved', 'declined'] as const;
export type DecisionCardDecision = (typeof DECISION_CARD_DECISIONS)[number];

/**
 * What happened AFTER the decision — a separate machine from the decision
 * itself, mirroring `approval-card`'s split.
 *
 * `decision` answers "did a person agree?"; this answers "did the work run?".
 * ChatDecisionCard.razor conflated the two into one `Phase` enum
 * (`offered → working → succeeded/failed/declined`); this card keeps them
 * apart on purpose so an approved-then-still-running card never has to lie
 * about the decision to describe the run, and so nothing about the box
 * changes shape while only the run progresses (see `.execution` in the
 * stylesheet and the render-order note below).
 */
export const DECISION_CARD_EXECUTIONS = ['idle', 'executing', 'succeeded', 'failed', 'retried'] as const;
export type DecisionCardExecution = (typeof DECISION_CARD_EXECUTIONS)[number];

export const DECISION_CARD_TONES = ['neutral', 'caution', 'destructive'] as const;
export type DecisionCardTone = (typeof DECISION_CARD_TONES)[number];

const DECISION_COPY: Record<DecisionCardDecision, string> = {
  pending: 'Waiting for your decision',
  approved: 'Approved',
  declined: 'You declined this',
};

/** Execution phase as WORDS, never as a colour alone — same reasoning as `approval-card`. */
const EXECUTION_COPY: Record<DecisionCardExecution, string> = {
  idle: 'Not started',
  executing: 'Running now',
  succeeded: 'Finished',
  failed: 'Did not finish',
  retried: 'Started again after a failure',
};

function syncOptionalSection(event: Event): void {
  const slot = event.currentTarget;
  if (!(slot instanceof HTMLSlotElement)) return;
  const section = slot.closest<HTMLElement>('[data-optional-section]');
  if (section) section.hidden = slot.assignedElements().length === 0;
}

/**
 * ONE SHAPE FOR EVERY CONFIRMATION HOME ASKS FOR.
 *
 * Extracted from `ChatDecisionCard.razor` (WagonWorks desktop, card shell
 * 2026-09-08), which unified four hand-rolled confirm surfaces — an
 * action-ledger proposal, a Microsoft-work proposal, a clearance span and a
 * per-meeting cancellation — into one order and one emphasis: the question,
 * what is proposed, the promise that nothing happens yet, "What will
 * change?" for the detail, then the options.
 *
 * NOT an extension of `approval-card`. That component already closed most of
 * the human-in-the-loop gaps a 2026-09-03 catalogue once listed against it
 * (decision distinct from execution, an editable draft, an evidence pack,
 * HITL modes, a returned handoff) and sits at the 12 KB budget's edge; its
 * vocabulary is a risk-assessed checkpoint (title/description/risk/effects),
 * which shares nothing with what this card actually needs
 * (question/headline/notice/fields/preview/details/recovery). The razor's own
 * words for what it owns — "the ORDER and the emphasis" — describe a
 * different shape than a risk tier and a posture.
 *
 * NOT an extension of `action-card` either, even though the razor's own
 * `Phase`/`Summary`/`StatusCopy`/`Tone` are exactly `action-card`'s
 * vocabulary and the razor wraps `AuiActionCard` today: `action-card`'s
 * single `phase` enum is precisely the decision/execution conflation this
 * card exists to split apart, and `NOT_YET_SURFACES` in
 * `tools/guards/announcements.test.ts` names it as a component not yet ready
 * to template off.
 *
 * THE CONSENT BOUNDARY. This element never approves, declines, executes,
 * schedules, or persists the operation it describes — it only requests. The
 * confirm and decline controls are the host's own light-DOM children,
 * projected through the `actions` slot exactly as `action-card` and
 * `approval-card` already do (README, "Consent boundary and copy rules"): if
 * this custom element is blocked, fails to upgrade, or throws, the buttons
 * the host already rendered stay standing, because they were never inside
 * this element's shadow root. This card emits no event at all — not even a
 * decision-reporting one — so `tools/guards/consent-boundary.test.ts`'s
 * second check (no event carries a consent decision) is satisfied by
 * construction, not by omission from an allowlist.
 */
@customElement('aui-decision-card')
export class DecisionCard extends SurfaceElement {
  static override styles = [stateStyles, slottedControls, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** One plain-language line naming what this decision will do or did. Required. */
  @property({ type: String }) accessor summary = '';

  /**
   * The opening question, asked the same way by every surface — the razor's
   * own reasoning for keeping this a plain string rather than a fragment like
   * `headline`/`notice`/`fields`/`preview`, which vary per surface. Shown
   * only while `decision` is `pending`.
   */
  @property({ type: String }) accessor question = '';

  /** A plain-language status line. Overrides the built-in decision/execution copy. */
  @property({ type: String, attribute: 'status-copy' }) accessor statusCopy = '';

  /** Decision accent: neutral, caution, or destructive. */
  @property({ type: String }) accessor tone: DecisionCardTone = 'neutral';

  /** Host-controlled outcome. This element never mutates it. */
  @property({ type: String }) accessor decision: DecisionCardDecision = 'pending';

  /** Host-controlled execution phase, distinct from the approval decision. */
  @property({ type: String }) accessor execution: DecisionCardExecution = 'idle';

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.summary !== 'string') return 'error';
    if (this.summary.trim() === '') return supplied === 'ready' ? 'empty' : supplied;
    if (!DECISION_CARD_DECISIONS.includes(this.decision)) return 'error';
    if (!DECISION_CARD_EXECUTIONS.includes(this.execution)) return 'error';
    if (!DECISION_CARD_TONES.includes(this.tone)) return 'error';
    if (typeof this.question !== 'string' || typeof this.statusCopy !== 'string') return 'error';
    return supplied;
  }

  private renderCard(kind: SurfaceState): TemplateResult {
    const transient = kind === 'loading' || kind === 'streaming' || kind === 'offline';
    const context = getLocaleContext(this);
    const pending = this.decision === 'pending';
    // Blazor's `ShowsEditableFields => Phase is not (succeeded or declined)`,
    // mapped onto the split machine: an edit stops mattering once the write
    // has finished or the person said no.
    const showsFields = this.execution !== 'succeeded' && this.decision !== 'declined';
    const question = typeof this.question === 'string' ? this.question.trim() : '';
    const statusOverride = typeof this.statusCopy === 'string' ? this.statusCopy.trim() : '';
    const status = statusOverride || formatMessage(
      context,
      `decisionCard.decision.${this.decision}`,
      DECISION_COPY[this.decision],
    );
    const { title: stateTitle, detail: stateDetail } = this.stateCopyFor(kind);

    return html`
      <section
        class="root"
        part="root"
        data-decision=${this.decision}
        data-execution=${this.execution}
        data-tone=${this.tone}
        aria-labelledby="decision-card-summary"
        aria-describedby="decision-card-status"
        aria-busy=${kind === 'streaming' ? 'true' : nothing}
      >
        <header class="heading" part="heading">
          <span class="dot" aria-hidden="true"></span>
          <span id="decision-card-summary" class="summary" part="summary" dir="auto"
            >${this.summary}</span
          >
          <span id="decision-card-status" class="status" part="status" role="status" dir="auto"
            >${status}</span
          >
        </header>

        ${pending && question !== '' ? html`
          <p class="question" part="question" data-testid="decision-card-question">${question}</p>
        ` : nothing}

        <div class="headline" part="headline"><slot name="headline"></slot></div>

        ${pending ? html`
          <div class="notice" part="notice"><slot name="notice"></slot></div>
        ` : nothing}

        ${showsFields ? html`
          <div class="fields" part="fields"><slot name="fields"></slot></div>
        ` : nothing}

        <div class="preview" part="preview"><slot name="preview"></slot></div>

        <details class="disclosure" part="disclosure" data-optional-section hidden>
          <summary class="disclosure-summary" part="disclosure-summary">${formatMessage(
            context,
            'decisionCard.details.summary',
            'What will change?',
          )}</summary>
          <div class="disclosure-body"><slot name="details" @slotchange=${syncOptionalSection}></slot></div>
        </details>

        ${!pending ? html`
          <div class="execution" part="execution" data-execution=${this.execution}>
            <span class="execution-label" part="execution-label">${formatMessage(
              context,
              'decisionCard.execution.label',
              'After the decision',
            )}</span>
            <span class="execution-value" part="execution-value">${formatMessage(
              context,
              `decisionCard.execution.${this.execution}`,
              EXECUTION_COPY[this.execution],
            )}</span>
          </div>
        ` : nothing}

        <div class="recovery" part="recovery"><slot name="recovery"></slot></div>

        <div
          class="state-notice"
          part="state"
          data-kind=${kind}
          ?hidden=${!transient}
        >
          ${this.renderStateBody(
          kind,
          transient ? stateTitle : '',
          transient && stateDetail !== undefined ? stateDetail : undefined,
        )}
        </div>

        ${pending ? html`
          <div class="footer" part="footer" data-optional-section hidden>
            <div class="actions" part="actions"><slot name="actions" @slotchange=${syncOptionalSection}></slot></div>
          </div>
        ` : html`
          <div class="footer" part="footer">
            <p class="decided" part="decided" role="status">${status}</p>
          </div>
        `}

        <slot></slot>
      </section>
    `;
  }

  /**
   * Two bars, the summary and the status — the same silhouette shape
   * `approval-card` uses, sized for the same reason: this is a chip pinned
   * to the card's corner (`.state-notice`), not the whole card, so a
   * full-height panel would stand in for nothing.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span><span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderCard('ready');
  }

  /** Translations for this card are published under `decisionCard`, not its tag. */
  protected override get stateMessageKey(): string {
    return 'decisionCard';
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    let content: TemplateResult;
    if (typeof this.summary === 'string' && this.summary.trim() !== '' &&
      (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')) {
      content = this.renderCard(kind);
    } else {
      content = this.renderStateBlock(kind);
    }
    return this.renderSurface(content);
  }
}

export const DecisionCardEntry = defineComponent({
  name: 'DecisionCard',
  tagName: 'aui-decision-card',
  description:
    'The confirm-first gate for a proposed operation: one question, what is proposed, the promise ' +
    'that nothing happens until the host acts, "What will change?" for the detail, then the options. ' +
    'The host owns "decision" and "execution" and projects its confirm/decline controls into the ' +
    '"actions" slot so they remain host-owned light DOM; this element never approves, declines, ' +
    'executes, schedules, or persists the described operation, and emits no event.',
  whenToUse:
    'Gate one proposed operation behind an explicit human decision, in the order a person already ' +
    'reads it: the question, what changes, the "nothing happens yet" promise, the detail on demand, ' +
    'then the confirm/decline controls. Put the controls in the "actions" slot so they stay host-owned ' +
    'light DOM. Use "execution" once the host starts the work, so a still-running approved decision ' +
    'never has to borrow the decision\'s own words to describe the run.',
  doNotUse:
    'Do not expect it to carry the decision: it emits no event and never runs, schedules, or records ' +
    'the operation. Do not use it for a risk-assessed checkpoint with tiers and an asynchronous review ' +
    'queue — that is ApprovalCard. Do not use it to narrate a step nobody decides on — that is ToolCallCard.',
  alternatives: ['ApprovalCard', 'ActionCard', 'ToolCallCard'],
  props: z.object({
    summary: z.string().describe('One plain-language line naming what this decision will do or did.'),
    question: z
      .string()
      .optional()
      .describe('The opening question, shown only while the decision is pending.'),
    statusCopy: z
      .string()
      .optional()
      .describe('A plain-language status line. Overrides the built-in decision/execution copy.'),
    tone: z
      .enum(DECISION_CARD_TONES)
      .optional()
      .describe('Decision accent: neutral, caution, or destructive. Defaults to neutral.'),
    decision: z
      .enum(DECISION_CARD_DECISIONS)
      .describe('Host-controlled outcome: pending, approved, or declined.'),
    execution: z
      .enum(DECISION_CARD_EXECUTIONS)
      .optional()
      .describe(
        'What happened after the decision: idle, executing, succeeded, failed, or retried. Separate ' +
          'from the decision, so a still-running approved decision stays legible. Defaults to idle.',
      ),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'summary', kind: 'string' },
    { name: 'question', kind: 'string' },
    { name: 'statusCopy', kind: 'string' },
    { name: 'tone', kind: 'string' },
    { name: 'decision', kind: 'string' },
    { name: 'execution', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  // Zero events, deliberately: this element reports nothing and decides
  // nothing. The host already owns `decision`/`execution` and the buttons
  // that change them; an event here would be a second, easier-to-miss path
  // to the same state the host set itself.
  events: {},
  acceptsChildren: true,
  slots: [
    {
      name: 'headline',
      description:
        'What is being proposed, in the surface\'s own wording — a sentence, an operation and its ' +
        'target, a subject line, a count. Shown before and after the decision, so a decided card can ' +
        'still be read as a receipt.',
    },
    {
      name: 'notice',
      description:
        'The surface\'s own "nothing happens yet" sentence, in its own element and its own words. ' +
        'Shown only while the decision is pending.',
    },
    {
      name: 'fields',
      description:
        'The fields this decision will write, editable before it does. Hidden once the write has ' +
        'finished or the decision was declined.',
    },
    {
      name: 'preview',
      description: 'Content the decision proposes to write, at a bounded height that scrolls inside the card.',
    },
    {
      name: 'details',
      description:
        'What the person gets behind "What will change?" — the file, the fields, the meetings. ' +
        'Rendered inside the card\'s own disclosure.',
    },
    {
      name: 'recovery',
      description: 'A control that must outlive the decision, such as "Try again" after a failure or an undo.',
    },
    {
      name: 'actions',
      description:
        'The confirm and decline controls, with their own labels and testids. Host-owned light DOM: ' +
          'this is the consent gate itself. Shown only while the decision is pending.',
    },
  ],
  parts: [
    'root', 'heading', 'summary', 'status', 'question', 'headline', 'notice', 'fields', 'preview',
    'disclosure', 'disclosure-summary', 'execution', 'execution-label', 'execution-value', 'recovery',
    'state', 'footer', 'actions', 'decided', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      summary: 'Cancel the "Weekly sync" meeting on Thursday',
      question: 'What would you like to do with this?',
      decision: 'pending',
      execution: 'idle',
      tone: 'caution',
      state: 'ready',
    },
  },
  render: ({ props, children }) => html`
    <aui-decision-card
      summary=${String(props.summary ?? '')}
      question=${String(props.question ?? '')}
      status-copy=${String(props.statusCopy ?? '')}
      tone=${String(props.tone ?? 'neutral')}
      decision=${String(props.decision ?? 'pending')}
      execution=${String(props.execution ?? 'idle')}
      state=${String(props.state ?? 'ready')}
    >${children('headline')}${children('notice')}${children('fields')}${children('preview')}${children('details')}${children('recovery')}${children('actions')}</aui-decision-card>
  `,
});

registerComponent(DecisionCardEntry);
