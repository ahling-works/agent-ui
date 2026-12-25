import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import { slottedControls } from '../../slotted-controls.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './approval-card.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this approval request' },
  streaming: {
    title: 'This approval request is still arriving',
    detail: 'Wait until the effects and evidence are complete before deciding.',
  },
  empty: {
    title: 'No approval request to review',
    detail: 'This checkpoint arrived without a title or description.',
    action: 'Ask the host for the complete request',
  },
  error: {
    title: 'Could not show this approval request',
    detail: 'The checkpoint contains incomplete or invalid approval details.',
    action: 'Ask the host to refresh it',
  },
  offline: {
    title: 'Showing the last approval request received',
    detail: 'The connection dropped, so approval and denial are unavailable.',
    action: 'Reconnect before deciding',
  },
  ready: { title: 'Approval required' },
} as const satisfies SurfaceStateCopy;

export const APPROVAL_RISKS = ['low', 'moderate', 'high', 'critical'] as const;
export type ApprovalRisk = (typeof APPROVAL_RISKS)[number];

export const APPROVAL_DECISIONS = ['pending', 'approved', 'denied'] as const;
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];

/**
 * How reversible the proposed operation is, which is what decides how much of
 * a person's attention this checkpoint is allowed to take.
 *
 * `irreversible` is first and is the default, so every existing consumer keeps
 * today's behaviour exactly: a blocking, synchronous request that waits
 * inline. The other two tiers exist because a queue that stops for everything
 * trains people to clear it without reading, which spends the attention the
 * irreversible case actually needs.
 */
export const APPROVAL_RISK_TIERS = ['irreversible', 'medium', 'reversible'] as const;
export type ApprovalRiskTier = (typeof APPROVAL_RISK_TIERS)[number];

/** Whether the host reviews every checkpoint or only the ones it escalates. */
export const APPROVAL_HITL_MODES = ['always-review', 'exception-only'] as const;
export type ApprovalHitlMode = (typeof APPROVAL_HITL_MODES)[number];

/** Whether the host is offering an editable view of the proposed operation. */
export const APPROVAL_EDIT_MODES = ['locked', 'editable'] as const;
export type ApprovalEditMode = (typeof APPROVAL_EDIT_MODES)[number];

/**
 * What happened AFTER a decision — a separate machine from the decision.
 *
 * `decision` answers "did a person agree?"; this answers "did the work run?".
 * Collapsing the two loses the case that matters most: approved, ran, failed.
 */
export const APPROVAL_EXECUTIONS = ['idle', 'executing', 'succeeded', 'failed', 'retried'] as const;
export type ApprovalExecution = (typeof APPROVAL_EXECUTIONS)[number];

/** Whether the checkpoint is held inline or control was returned to the host. */
export const APPROVAL_HANDOFFS = ['inline', 'returned'] as const;
export type ApprovalHandoff = (typeof APPROVAL_HANDOFFS)[number];

/**
 * The three review postures the tier and the mode resolve to.
 *
 * Derived, never set: a host that could set both the tier and the posture
 * could state a contradiction, and the card would have to pick a winner.
 */
export const APPROVAL_POSTURES = ['blocking', 'queued', 'auto'] as const;
export type ApprovalPosture = (typeof APPROVAL_POSTURES)[number];

/** One named fact in the evidence pack. */
export type ApprovalEvidenceFact = { readonly label: string; readonly value: string };

/** One field of a host-projected edit form, as read back for the host. */
export type ApprovalEditField = { readonly name: string; readonly value: string };

const DECISION_COPY: Record<ApprovalDecision, string> = {
  pending: 'Waiting for your decision',
  approved: 'Approved by the host',
  denied: 'Denied by the host',
};

const RISK_COPY: Record<ApprovalRisk, string> = {
  low: 'low risk',
  moderate: 'moderate risk',
  high: 'high risk',
  critical: 'critical risk',
};

/**
 * Execution phase as WORDS, never as a colour alone.
 *
 * A border that turns red is invisible to a person who cannot see red and is
 * repainted by a forced-colours theme. The sentence is the signal; the
 * `data-execution` hook beside it is only for a host that wants to add to it.
 */
const EXECUTION_COPY: Record<ApprovalExecution, string> = {
  idle: 'Not started',
  executing: 'Running now',
  succeeded: 'Finished',
  failed: 'Did not finish',
  retried: 'Started again after a failure',
};

/**
 * The promise the card makes, per posture.
 *
 * `blocking` keeps the exact sentence AND the exact message id the surface has
 * always used: it is the sentence the consent boundary is written about, and
 * consumers already translate it under that id.
 */
const POSTURE_COPY: Record<ApprovalPosture, { readonly id: string; readonly text: string }> = {
  blocking: {
    id: 'approvalCard.consentBoundary',
    text: 'The controls below belong to the host. This card does not approve, deny, or perform the operation.',
  },
  queued: {
    id: 'approvalCard.consentBoundary.queued',
    text: 'Queued for review. Nothing runs until a reviewer decides, and the host holds this checkpoint until one does.',
  },
  auto: {
    id: 'approvalCard.consentBoundary.auto',
    text: 'Applied without waiting, because this operation can be undone. Read what changed and undo it from the host controls if it was wrong.',
  },
};

function isEvidenceFact(value: unknown): value is ApprovalEvidenceFact {
  if (typeof value !== 'object' || value === null) return false;
  const fact = value as Partial<ApprovalEvidenceFact>;
  return typeof fact.label === 'string' && fact.label.trim() !== '' && typeof fact.value === 'string';
}

/**
 * Reads a host-projected edit form back as plain name/value pairs.
 *
 * Deliberately DOM-shaped rather than schema-shaped: the form is the host's,
 * written in the host's framework, and the only vocabulary both sides already
 * share is `name` and `value`. A typed payload here would be this repository
 * inventing a schema for somebody else's form.
 */
function readEditFields(container: Element): ApprovalEditField[] {
  const fields: ApprovalEditField[] = [];
  const candidates: Element[] = container.matches('[name]') ? [container] : [];
  candidates.push(...container.querySelectorAll('[name]'));
  for (const node of candidates) {
    const named = node as Element & { name?: unknown; value?: unknown; type?: unknown; checked?: unknown };
    const name = typeof named.name === 'string' && named.name !== '' ? named.name : node.getAttribute('name');
    if (typeof name !== 'string' || name === '') continue;
    const type = typeof named.type === 'string' ? named.type : '';
    if ((type === 'checkbox' || type === 'radio') && named.checked !== true) continue;
    fields.push({ name, value: typeof named.value === 'string' ? named.value : '' });
  }
  return fields;
}

/**
 * An explicit human-consent checkpoint for a proposed operation.
 *
 * This element never performs, schedules, or persists the operation it
 * describes. The host owns `decision` and projects its controls through the
 * `actions` slot, so the consent gate remains in light DOM even if this custom
 * element is blocked, fails to upgrade, or throws.
 *
 * Everything added for the queue, the edit view, the evidence pack and the
 * execution machine keeps that boundary: every control this surface gained is
 * a SLOT the host fills, and every event it emits reports a fact the host had
 * already set — a queued checkpoint, an auto-applied reversible action, an
 * edited draft, a returned handoff. None of them is a decision.
 */
@customElement('aui-approval-card')
export class ApprovalCard extends SurfaceElement {
  static override styles = [stateStyles, slottedControls, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Plain-language name of the operation awaiting consent. */
  @property({ type: String }) accessor title = '';

  /** What the operation will do and why approval is being requested. */
  @property({ type: String }) accessor description = '';

  /** Host-assessed risk level for the proposed operation. */
  @property({ type: String }) accessor risk: ApprovalRisk = 'moderate';

  /** Concrete, plain-language effects expected if the host proceeds. */
  @property({ type: Array }) accessor effects: readonly string[] = [];

  /** Host-controlled outcome. This element never mutates it. */
  @property({ type: String }) accessor decision: ApprovalDecision = 'pending';

  /** Stable identity of this checkpoint, carried on every event it emits. */
  @property({ type: String, attribute: 'checkpoint-id' }) accessor checkpointId = '';

  /** How reversible the operation is. Drives the review posture. */
  @property({ type: String, attribute: 'risk-tier' }) accessor riskTier: ApprovalRiskTier = 'irreversible';

  /** Whether the host reviews everything, or only what it escalates. */
  @property({ type: String, attribute: 'hitl-mode' }) accessor hitlMode: ApprovalHitlMode = 'always-review';

  /** Why this checkpoint was escalated. Present means review, in either mode. */
  @property({ type: String, attribute: 'review-reason' }) accessor reviewReason = '';

  /** Whether the host offers the proposed operation as an editable draft. */
  @property({ type: String }) accessor editing: ApprovalEditMode = 'locked';

  /** Condensed reason the operation is proposed, for the evidence pack. */
  @property({ type: String }) accessor rationale = '';

  /** Named facts that make the proposal legible without opening the artifact. */
  @property({ type: Array }) accessor evidence: readonly ApprovalEvidenceFact[] = [];

  /** Host-controlled execution phase, distinct from the approval decision. */
  @property({ type: String }) accessor execution: ApprovalExecution = 'idle';

  /** Whether the checkpoint is held inline or control returned to the host. */
  @property({ type: String }) accessor handoff: ApprovalHandoff = 'inline';

  /** The last edit draft read back from the projected form. Host-readable. */
  get editedFields(): readonly ApprovalEditField[] {
    return this.#editedFields;
  }

  #editedFields: readonly ApprovalEditField[] = [];

  /** Checkpoint ids already announced, so a rehydration never re-announces. */
  #queued: string | null = null;

  #autoApplied: string | null = null;

  /**
   * The posture, derived once so the render and the events cannot disagree.
   *
   * Reading order is the ruling order: an irreversible operation always
   * blocks, `always-review` always blocks, an escalation reason always blocks,
   * and only then does the tier get to choose the cheaper posture.
   */
  get posture(): ApprovalPosture {
    if (this.riskTier === 'irreversible') return 'blocking';
    if (this.hitlMode === 'always-review') return 'blocking';
    if (typeof this.reviewReason === 'string' && this.reviewReason.trim() !== '') return 'blocking';
    return this.riskTier === 'medium' ? 'queued' : 'auto';
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.title !== 'string' || typeof this.description !== 'string') return 'error';
    if (this.title.trim() === '' || this.description.trim() === '') {
      return supplied === 'ready' ? 'empty' : supplied;
    }
    if (!APPROVAL_RISKS.includes(this.risk) || !APPROVAL_DECISIONS.includes(this.decision)) {
      return 'error';
    }
    if (!Array.isArray(this.effects) || this.effects.some((effect) => typeof effect !== 'string' || effect.trim() === '')) {
      return 'error';
    }
    if (!APPROVAL_RISK_TIERS.includes(this.riskTier) || !APPROVAL_HITL_MODES.includes(this.hitlMode)) {
      return 'error';
    }
    if (!APPROVAL_EDIT_MODES.includes(this.editing) || !APPROVAL_EXECUTIONS.includes(this.execution)) {
      return 'error';
    }
    if (!APPROVAL_HANDOFFS.includes(this.handoff)) return 'error';
    if (typeof this.reviewReason !== 'string' || typeof this.rationale !== 'string') return 'error';
    if (!Array.isArray(this.evidence) || !this.evidence.every(isEvidenceFact)) return 'error';
    return supplied;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Light-DOM listeners, on purpose: the edit form is the host's own child,
    // so its events reach this element without ever entering the shadow root.
    this.addEventListener('input', this.#handleEdit);
    this.addEventListener('change', this.#handleEdit);
  }

  override disconnectedCallback(): void {
    this.removeEventListener('input', this.#handleEdit);
    this.removeEventListener('change', this.#handleEdit);
    super.disconnectedCallback();
  }

  #handleEdit = (event: Event): void => {
    if (this.editing !== 'editable') return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const form = target.closest('[slot="edits"]');
    if (form === null) return;
    this.#editedFields = readEditFields(form);
    this.#emit('aui-approval-edits-proposed', {
      checkpointId: this.checkpointId,
      fields: this.#editedFields,
    });
  };

  #emit(name: string, detail: Record<string, unknown>): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }));
  }

  /**
   * Announces the posture ONCE per checkpoint.
   *
   * Once, not once-per-render, is the whole point of the queue contract: the
   * host persists agent state on `aui-approval-queued`, and a card that
   * re-announced on rehydration would have the backend enqueue the same
   * checkpoint twice. It de-duplicates on `checkpointId`, so re-rendering the
   * same checkpoint with a decision that arrived later is silent, while a
   * genuinely new checkpoint in a recycled element is not.
   */
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.stateKind === 'error') return;
    const id = this.checkpointId;
    const posture = this.posture;
    if (posture === 'queued' && this.#queued !== id) {
      this.#queued = id;
      this.#emit('aui-approval-queued', { checkpointId: id, riskTier: this.riskTier });
    }
    if (posture === 'auto' && this.#autoApplied !== id) {
      this.#autoApplied = id;
      this.#emit('aui-approval-auto-applied', { checkpointId: id, riskTier: this.riskTier });
    }
    if (changed.has('handoff') && this.handoff === 'returned') {
      this.#emit('aui-approval-control-returned', {
        checkpointId: id,
        reason: typeof this.reviewReason === 'string' ? this.reviewReason : '',
      });
    }
  }

  private renderEvidencePack(context: ReturnType<typeof getLocaleContext>): TemplateResult | typeof nothing {
    const rationale = typeof this.rationale === 'string' ? this.rationale.trim() : '';
    const facts = Array.isArray(this.evidence) ? this.evidence : [];
    if (rationale === '' && facts.length === 0) return nothing;
    // A disclosure, not a wall. The WagonWorks desktop settled this shape on
    // 2026-09-02 in ChatDecisionCard.razor: the specifics go behind "What will
    // change?", not between the customer and the decision.
    return html`
      <details class="pack">
        <summary class="pack-summary">${formatMessage(
          context,
          'approvalCard.evidence.summary',
          'What will change?',
        )}</summary>
        ${rationale !== '' ? html`<p class="rationale">${rationale}</p>` : nothing}
        ${facts.length > 0 ? html`
          <dl class="facts">
            ${facts.map((fact) => html`<dt>${fact.label}</dt><dd>${fact.value}</dd>`)}
          </dl>
        ` : nothing}
      </details>
    `;
  }

  private renderCard(kind: SurfaceState): TemplateResult {
    const transient = kind === 'loading' || kind === 'streaming' || kind === 'offline';
    const context = getLocaleContext(this);
    const posture = this.posture;
    const reviewReason = typeof this.reviewReason === 'string' ? this.reviewReason.trim() : '';
    const recoverable = this.execution === 'failed' || this.execution === 'retried' || posture === 'auto';
    const { title: stateTitle, detail: stateDetail } = this.stateCopyFor(kind);
    return html`
      <section
        class="root"
        part="root"
        data-risk=${this.risk}
        data-decision=${this.decision}
        data-risk-tier=${this.riskTier}
        data-posture=${posture}
        data-execution=${this.execution}
        aria-labelledby="approval-title"
        aria-describedby="approval-description consent-boundary"
        aria-busy=${kind === 'streaming' ? 'true' : nothing}
      >
        <header class="heading" part="heading">
          <span class="eyebrow">${kind === 'loading'
            ? formatMessage(context, 'approvalCard.loading.eyebrow', 'Loading request')
            : kind === 'streaming'
              ? formatMessage(context, 'approvalCard.streaming.eyebrow', 'Request arriving')
              : formatMessage(context, 'approvalCard.eyebrow', 'Approval required')}</span>
          <span class="risk" part="risk">${formatMessage(
            context,
            `approvalCard.risk.${this.risk}`,
            RISK_COPY[this.risk],
          )}</span>
          <h2 id="approval-title" class="title" part="title">${this.title}</h2>
          <p id="approval-description" class="description" part="description">${this.description}</p>
          ${reviewReason !== '' ? html`
            <p class="review-reason">
              <span class="review-reason-label">${formatMessage(
                context,
                'approvalCard.reviewReason.label',
                'Escalated because',
              )}</span>
              <span class="review-reason-text">${reviewReason}</span>
            </p>
          ` : nothing}
        </header>

        ${this.effects.length > 0 ? html`
          <div class="effects" part="effects">
            <h3>${formatMessage(context, 'approvalCard.effects.heading', 'Expected effects')}</h3>
            <ul>${this.effects.map((effect) => html`<li>${effect}</li>`)}</ul>
          </div>
        ` : nothing}

        <div class="evidence" part="evidence">
          ${this.renderEvidencePack(context)}
          <slot name="evidence"></slot>
        </div>

        ${this.editing === 'editable' ? html`
          <div class="edits" part="edits">
            <h3>${formatMessage(context, 'approvalCard.edits.heading', 'Change what will be approved')}</h3>
            <p class="edits-note">${formatMessage(
              context,
              'approvalCard.edits.note',
              'Edits here change what the host is asked to approve. The host still owns the decision.',
            )}</p>
            <slot name="edits"></slot>
          </div>
        ` : nothing}

        <p id="consent-boundary" class="boundary" part="boundary" data-posture=${posture}>
          ${formatMessage(context, POSTURE_COPY[posture].id, POSTURE_COPY[posture].text)}
        </p>

        ${this.execution !== 'idle' ? html`
          <div class="execution" part="execution" data-execution=${this.execution}>
            <span class="execution-label">${formatMessage(
              context,
              'approvalCard.execution.label',
              'After the decision',
            )}</span>
            <span class="execution-value">${formatMessage(
              context,
              `approvalCard.execution.${this.execution}`,
              EXECUTION_COPY[this.execution],
            )}</span>
          </div>
        ` : nothing}

        ${recoverable ? html`
          <div class="recovery" part="recovery">
            <slot name="recovery"></slot>
          </div>
        ` : nothing}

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

        <div class="footer" part="footer">
          <span class="decision" part="decision" role="status">${formatMessage(
            context,
            `approvalCard.decision.${this.decision}`,
            DECISION_COPY[this.decision],
          )}</span>
          ${this.handoff === 'returned' ? html`
            <p class="handoff" part="handoff">${formatMessage(
              context,
              'approvalCard.handoff',
              'Control returned to the host. This checkpoint is no longer waiting here.',
            )}</p>
          ` : html`
            <div class="actions" part="actions">
              <slot name="actions"></slot>
            </div>
          `}
        </div>
      </section>
    `;
  }

  /**
   * The eyebrow beside the risk badge, then the operation's title.
   *
   * With known details the eyebrow names the arrival state without moving
   * or covering the consent controls. This silhouette is for a request that
   * has not supplied those details yet.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span><span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderCard('ready');
  }

  /** Translations for this card were published under `approvalCard`, not its tag. */
  protected override get stateMessageKey(): string {
    return 'approvalCard';
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    let content: TemplateResult;
    if (typeof this.title === 'string' && typeof this.description === 'string' &&
      this.title.trim() !== '' && this.description.trim() !== '' &&
      (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')) {
      content = this.renderCard(kind);
    } else {
      content = this.renderStateBlock(kind);
    }
    return this.renderSurface(content);
  }
}

export const ApprovalCardEntry = defineComponent({
  name: 'ApprovalCard',
  tagName: 'aui-approval-card',
  description:
    'Present an explicit human-consent checkpoint for a proposed operation. The host owns the decision, ' +
    'projects supporting evidence and consent controls, and validates authority. Put controls in the ' +
    '"actions" slot so they remain host-owned light DOM; this surface emits no decision event and never ' +
    'executes, schedules, or persists the described operation. "riskTier" chooses how much attention a ' +
    'checkpoint takes: irreversible blocks inline, medium queues for asynchronous review, reversible ' +
    'reports an operation that already ran and can be undone.',
  whenToUse:
    'Put one proposed operation in front of a person for explicit consent, with its host-assessed ' +
    'risk and supporting evidence beside it. Project the consent controls into the "actions" slot ' +
    'so they stay host-owned light DOM. Reach for "riskTier" with "hitlMode" set to exception-only ' +
    'when a queue would otherwise stop for operations nobody needs to read.',
  doNotUse:
    'Do not expect it to carry the decision: it emits no decision event and never runs, schedules ' +
    'or records the operation. Do not use it for a plain question with no consequence attached. Do ' +
    'not set "execution" to describe a run the host has not actually started.',
  alternatives: ['ActionCard', 'InterruptPrompt', 'ToolCallCard'],
  props: z.object({
    title: z.string().describe('Plain-language name of the operation awaiting consent.'),
    description: z.string().describe('What the proposed operation will do and why approval is requested.'),
    risk: z.enum(APPROVAL_RISKS).describe('Host-assessed risk level: low, moderate, high, or critical.'),
    effects: z.array(z.string()).describe('Concrete plain-language effects expected if the operation proceeds.'),
    decision: z.enum(APPROVAL_DECISIONS).describe('Host-controlled outcome: pending, approved, or denied.'),
    checkpointId: z
      .string()
      .optional()
      .describe('Stable identity of this checkpoint, carried on every event so a host can de-duplicate.'),
    riskTier: z
      .enum(APPROVAL_RISK_TIERS)
      .optional()
      .describe(
        'How reversible the operation is: irreversible blocks inline, medium queues for asynchronous ' +
          'review, reversible reports an already-applied action that can be undone. Defaults to irreversible.',
      ),
    hitlMode: z
      .enum(APPROVAL_HITL_MODES)
      .optional()
      .describe(
        'Whether the host reviews every checkpoint (always-review, the default) or only escalated ones ' +
          '(exception-only, where the risk tier chooses the posture).',
      ),
    reviewReason: z
      .string()
      .optional()
      .describe('Why this checkpoint was escalated. Any non-empty reason forces a blocking review.'),
    editing: z
      .enum(APPROVAL_EDIT_MODES)
      .optional()
      .describe('Whether the proposal is shown as a locked summary or an editable draft. Defaults to locked.'),
    rationale: z
      .string()
      .optional()
      .describe('Condensed reason the operation is proposed, shown inside the evidence pack disclosure.'),
    evidence: z
      .array(
        z.object({
          label: z.string().describe('Name of the fact, such as "Files touched".'),
          value: z.string().describe('The fact itself, already formatted for reading.'),
        }),
      )
      .optional()
      .describe('Named facts that make the proposal legible in seconds without opening the raw artifact.'),
    execution: z
      .enum(APPROVAL_EXECUTIONS)
      .optional()
      .describe(
        'What happened after the decision: idle, executing, succeeded, failed, or retried. Separate ' +
          'from the decision, so an approved-then-failed operation stays legible. Defaults to idle.',
      ),
    handoff: z
      .enum(APPROVAL_HANDOFFS)
      .optional()
      .describe('Whether the checkpoint waits here (inline, the default) or control returned to the host.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'title', kind: 'string' },
    { name: 'description', kind: 'string' },
    { name: 'risk', kind: 'string' },
    { name: 'effects', kind: 'json' },
    { name: 'decision', kind: 'string' },
    { name: 'checkpointId', kind: 'string' },
    { name: 'riskTier', kind: 'string' },
    { name: 'hitlMode', kind: 'string' },
    { name: 'reviewReason', kind: 'string' },
    { name: 'editing', kind: 'string' },
    { name: 'rationale', kind: 'string' },
    { name: 'evidence', kind: 'json' },
    { name: 'execution', kind: 'string' },
    { name: 'handoff', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    // None of these is a decision. Each reports a fact the host already set,
    // which is what keeps this entry off the consent-boundary allowlist.
    EditsProposed: {
      browserName: 'aui-approval-edits-proposed',
      description:
        'Report the current draft read back from the host-projected edit form, so the host carries the ' +
        'edited payload into its own approval. Never a decision.',
      detail: z.object({
        checkpointId: z.string().describe('Stable identity of the checkpoint being edited.'),
        fields: z
          .array(
            z.object({
              name: z.string().describe('The form control name attribute.'),
              value: z.string().describe('The current value of that control.'),
            }),
          )
          .describe('Name and value of every named control inside the projected edit form.'),
      }),
    },
    QueueRecorded: {
      browserName: 'aui-approval-queued',
      description:
        'Report that a medium-tier checkpoint is waiting for asynchronous review, so the host can ' +
        'persist the paused agent state and rehydrate the same card when a decision arrives. Emitted ' +
        'once per checkpoint id.',
      detail: z.object({
        checkpointId: z.string().describe('Stable identity the host stores the paused run against.'),
        riskTier: z.enum(APPROVAL_RISK_TIERS).describe('The tier that produced the queued posture.'),
      }),
    },
    AutoApplied: {
      browserName: 'aui-approval-auto-applied',
      description:
        'Report that a reversible checkpoint was applied without waiting, so the host can log the ' +
        'after-the-fact notice. The host set the tier and the outcome; this only reports them.',
      detail: z.object({
        checkpointId: z.string().describe('Stable identity of the checkpoint that was applied.'),
        riskTier: z.enum(APPROVAL_RISK_TIERS).describe('The tier that produced the auto posture.'),
      }),
    },
    ControlReturned: {
      browserName: 'aui-approval-control-returned',
      description:
        'Report a single handoff: the checkpoint stopped waiting here and control went back to the ' +
        'host, which now owns where the person is asked.',
      detail: z.object({
        checkpointId: z.string().describe('Stable identity of the checkpoint that was handed back.'),
        reason: z.string().describe('The escalation reason at handoff time, or an empty string.'),
      }),
    },
  },
  acceptsChildren: true,
  parts: [
    'root', 'heading', 'risk', 'title', 'description', 'effects', 'evidence', 'edits',
    'boundary', 'execution', 'recovery', 'state', 'footer', 'decision', 'actions', 'handoff',
    'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Deploy the release to production',
      description: 'Publish the reviewed release to the governed production environment.',
      risk: 'high',
      effects: ['Replace the currently served application version', 'Notify active deployment observers'],
      decision: 'pending',
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-approval-card
      title=${String(props.title ?? '')}
      description=${String(props.description ?? '')}
      risk=${String(props.risk ?? 'moderate')}
      .effects=${(props.effects as string[]) ?? []}
      decision=${String(props.decision ?? 'pending')}
      checkpoint-id=${String(props.checkpointId ?? '')}
      risk-tier=${String(props.riskTier ?? 'irreversible')}
      hitl-mode=${String(props.hitlMode ?? 'always-review')}
      review-reason=${String(props.reviewReason ?? '')}
      editing=${String(props.editing ?? 'locked')}
      rationale=${String(props.rationale ?? '')}
      .evidence=${(props.evidence as ApprovalEvidenceFact[]) ?? []}
      execution=${String(props.execution ?? 'idle')}
      handoff=${String(props.handoff ?? 'inline')}
      state=${String(props.state ?? 'ready')}
      @aui-approval-edits-proposed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-approval-queued=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-approval-auto-applied=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-approval-control-returned=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('evidence')}${children('edits')}${children('recovery')}${children('actions')}</aui-approval-card>
  `,
});

registerComponent(ApprovalCardEntry);
