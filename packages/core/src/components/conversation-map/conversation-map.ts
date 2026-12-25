import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './conversation-map.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this conversation' },
  streaming: {
    title: 'This conversation is still going',
    detail: 'New steps appear at the end as they happen.',
  },
  empty: {
    title: 'Nothing has happened in this conversation yet',
    detail: 'Ask a question and each step will be mapped here.',
    action: 'Ask a question',
  },
  error: {
    title: 'Could not map this conversation',
    detail: 'A step arrived without a unique id, a kind, or a title.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the conversation received so far',
    detail: 'The connection dropped, so newer steps may be missing and undo is paused.',
    action: 'Reconnect',
  },
  ready: { title: 'Conversation map' },
} as const satisfies SurfaceStateCopy;

/** What one step of a conversation was. */
export const CONVERSATION_TURN_KINDS = [
  'question',
  'answer',
  'card-proposed',
  'action-applied',
  'output-produced',
  'undo-point',
] as const;
export type ConversationTurnKind = (typeof CONVERSATION_TURN_KINDS)[number];

/** Which kinds are showing. `all` is every kind. */
export const CONVERSATION_MAP_FILTERS = ['all', ...CONVERSATION_TURN_KINDS] as const;
export type ConversationMapFilter = (typeof CONVERSATION_MAP_FILTERS)[number];

/**
 * Where an undo point's reversal stands — the same vocabulary as
 * `aui-undo-receipt`'s phase. Only `reversible` offers an undo; an unknown
 * phase is `irreversible`, never an offer that might fail.
 */
export const UNDO_POINT_PHASES = ['reversible', 'reversing', 'reversed', 'reversal-failed', 'irreversible'] as const;
export type UndoPointPhase = (typeof UNDO_POINT_PHASES)[number];

export const CONVERSATION_MAP_TEXT_LIMITS = Object.freeze({ id: 200, title: 512, at: 128, detail: 2_048 });

/** Keeps one map from materialising an unbounded history. */
export const MAX_RENDERED_TURNS = 500;

const KIND_LABEL: Record<ConversationTurnKind, string> = {
  question: 'Question',
  answer: 'Answer',
  'card-proposed': 'Card proposed',
  'action-applied': 'Action applied',
  'output-produced': 'Output produced',
  'undo-point': 'Undo point',
};

const FILTER_LABEL: Record<ConversationMapFilter, string> = {
  all: 'All',
  question: 'Questions',
  answer: 'Answers',
  'card-proposed': 'Cards',
  'action-applied': 'Actions',
  'output-produced': 'Outputs',
  'undo-point': 'Undo points',
};

const KIND_MARK: Record<ConversationTurnKind, string> = {
  question: '?',
  answer: '›',
  'card-proposed': '▢',
  'action-applied': '✓',
  'output-produced': '↓',
  'undo-point': '↺',
};

const PHASE_COPY: Record<UndoPointPhase, string> = {
  reversible: 'Can be undone',
  reversing: 'Undoing now',
  reversed: 'Undone',
  'reversal-failed': 'Undo did not go through',
  irreversible: 'Can no longer be undone',
};

const turnSchema = z.object({
  id: limitedText().trim().min(1).max(CONVERSATION_MAP_TEXT_LIMITS.id).describe('Stable opaque step id, unique within the map. Returned on jump.'),
  kind: z.enum(CONVERSATION_TURN_KINDS).describe('What this step represents.'),
  title: limitedText().trim().min(1).max(CONVERSATION_MAP_TEXT_LIMITS.title).describe('The step in a person\'s words, e.g. the question asked or the action\'s name.'),
  at: limitedText().max(CONVERSATION_MAP_TEXT_LIMITS.at).optional().describe('A person-visible time, e.g. "09:42".'),
  detail: limitedText().max(CONVERSATION_MAP_TEXT_LIMITS.detail).optional().describe('One supporting line.'),
  receiptId: limitedText().max(CONVERSATION_MAP_TEXT_LIMITS.id).optional().describe('For an undo point: the opaque receipt id returned when undo is chosen.'),
  undoPhase: z.enum(UNDO_POINT_PHASES).optional().describe('For an undo point: where its reversal stands. Only reversible offers undo.'),
});

export type ConversationTurn = z.infer<typeof turnSchema>;

const runActionSchema = z.object({
  action: z.enum(['cancel', 'retry', 'resume', 'branch']).describe('A capability explicitly supported by this host. Retry is a new attempt, not checkpoint resume.'),
  requestId: limitedText().trim().min(1).max(200).describe('Opaque intent id; use a new id for another attempt.'),
  runId: limitedText().trim().min(1).max(200).describe('Opaque run identity enforced by the host.'),
  phase: z.enum(['idle', 'pending', 'acknowledged', 'rejected', 'unknown']).describe('Host acknowledgment for this exact request. Acknowledged does not imply completion or persistence.'),
  checkpointId: limitedText().trim().min(1).max(200).optional().describe('Required host checkpoint for resume/branch; never inferred.'),
  parentBranchId: limitedText().trim().min(1).max(200).optional().describe('Required for branch: the original branch that the host must preserve.'),
  turnId: limitedText().trim().min(1).max(200).optional().describe('Required for branch: the visible step whose checkpoint starts the alternative.'),
}).superRefine((action, context) => {
  if ((action.action === 'resume' || action.action === 'branch') && !action.checkpointId)
    context.addIssue({ code: 'custom', path: ['checkpointId'], message: 'A host checkpoint is required.' });
  if (action.action === 'branch' && (!action.parentBranchId || !action.turnId))
    context.addIssue({ code: 'custom', path: ['parentBranchId'], message: 'Branch ancestry and a visible turn are required.' });
});

/** Host-supported intents only; omission offers no run or branch capability. */
export type ConversationRunAction = z.infer<typeof runActionSchema>;
const RUN_ACTION_LABEL = { cancel: 'Stop run', retry: 'Try again', resume: 'Resume checkpoint', branch: 'Explore an alternative' } as const;
const RUN_PHASE_LABEL = { pending: 'Request sent. Waiting for the host.', acknowledged: 'Request acknowledged by the host.', rejected: 'The host declined this request.', unknown: 'Outcome unknown. Check the run before trying again.' } as const;


function boundedText(value: unknown, limit: number): string {
  if (typeof value !== 'string') return '';
  if (value.length <= limit) return value;
  let end = limit - 1;
  const previous = value.charCodeAt(end - 1);
  const current = value.charCodeAt(end);
  if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff) end -= 1;
  return `${value.slice(0, end)}…`;
}

function isTurn(turn: unknown): turn is ConversationTurn {
  if (turn === null || typeof turn !== 'object') return false;
  const t = turn as Record<string, unknown>;
  return (
    typeof t.id === 'string' && t.id.trim() !== '' && t.id.length <= CONVERSATION_MAP_TEXT_LIMITS.id &&
    typeof t.title === 'string' && t.title.trim() !== '' &&
    CONVERSATION_TURN_KINDS.includes(t.kind as ConversationTurnKind)
  );
}

function phaseOf(turn: ConversationTurn): UndoPointPhase {
  return turn.undoPhase && UNDO_POINT_PHASES.includes(turn.undoPhase) ? turn.undoPhase : 'irreversible';
}

function canUndo(turn: ConversationTurn): boolean {
  return turn.kind === 'undo-point' && phaseOf(turn) === 'reversible' && typeof turn.receiptId === 'string' && turn.receiptId.trim() !== '';
}

/**
 * A map of one conversation: every question, answer, proposed card, applied
 * action, produced output, and undo point, top to bottom in the order they
 * happened.
 *
 * ### Reading and moving
 *
 * Each step's title is a control that reports `aui-jump` with the step id;
 * the host scrolls its transcript there. The step the reader is at is
 * `current`, marked `aria-current="step"`. A row of filter toggles narrows
 * the map to one kind; filtering is display-only and reported to nobody.
 * Every produced output is also collected in a side list, so the files a
 * conversation made are one glance away however long it ran.
 *
 * ### Undo asks twice, and only while it is real
 *
 * An undo point offers "Undo to here" only while its phase is `reversible`
 * and it carries a receipt id — the same rule `aui-undo-receipt` holds: a
 * reversal that cannot be proven open is never offered. Choosing it opens an
 * inline confirmation, with focus on "Keep" so the non-destructive answer is
 * the default; Escape keeps. Only the second "Undo" reports `aui-undo` with
 * the receipt id. This element reverses nothing and never counts a clock:
 * the host owns the reversal and updates the phase.
 */
@customElement('aui-conversation-map')
export class ConversationMap extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What this map is, in a person's words. Names the region. */
  @property({ type: String }) accessor label = '';

  /** The steps, oldest first. */
  @property({ type: Array, attribute: false }) accessor turns: readonly ConversationTurn[] = [];

  /** The id of the step the reader is at. */
  @property({ type: String }) accessor current = '';

  /** Which kind is showing. The filter toggles change it; a host may set it. */
  @property({ type: String, reflect: true }) accessor filter: ConversationMapFilter = 'all';

  /** Explicit host-supported capabilities, with request-specific acknowledgment. */
  @property({ type: Array, attribute: false }) accessor runActions: readonly ConversationRunAction[] = [];

  @state() private accessor sentRequestId = '';

  /** The undo point whose confirmation is open. Display-only. */
  @state() private accessor confirming = '';

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (!Array.isArray(this.turns)) return 'error';
    const ids = new Set<string>();
    for (const turn of this.turns) {
      if (!isTurn(turn) || ids.has(turn.id)) return 'error';
      ids.add(turn.id);
    }
    if (!Array.isArray(this.runActions) || this.runActions.length > 4) return 'error';
    const requests = new Set<string>();
    for (const action of this.runActions) {
      if (!runActionSchema.safeParse(action).success || requests.has(action.requestId)) return 'error';
      if (action.action === 'branch' && !ids.has(action.turnId!)) return 'error';
      requests.add(action.requestId);
    }
    if (supplied === 'ready' && this.turns.length === 0) return 'empty';
    return supplied;
  }

  /** The filter row, then three steps down the rail. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-line"></span></span
      ><span class="sk-row"><span class="sk-line"></span></span><span class="sk-row"><span class="sk-line"></span></span>`;
  }

  /** Steps already taken stay real while the conversation continues. */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /** The history received is still worth reading, marked stale. */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  private get filterKind(): ConversationMapFilter {
    return CONVERSATION_MAP_FILTERS.includes(this.filter) ? this.filter : 'all';
  }

  private get validTurns(): ConversationTurn[] {
    return (Array.isArray(this.turns) ? this.turns : []).filter(isTurn).slice(0, MAX_RENDERED_TURNS);
  }

  private jump(turnId: string): void {
    const kind = this.stateKind;
    if (kind !== 'ready' && kind !== 'offline') return;
    this.dispatchEvent(new CustomEvent('aui-jump', {
      detail: { turnId: boundedText(turnId, CONVERSATION_MAP_TEXT_LIMITS.id) },
      bubbles: true,
      composed: true,
    }));
  }

  private async openConfirm(turnId: string): Promise<void> {
    if (this.stateKind !== 'ready') return;
    this.confirming = turnId;
    await this.updateComplete;
    this.shadowRoot?.querySelector<HTMLButtonElement>('.confirm-keep')?.focus();
  }

  private async closeConfirm(): Promise<void> {
    const turnId = this.confirming;
    this.confirming = '';
    await this.updateComplete;
    this.shadowRoot
      ?.querySelector<HTMLButtonElement>(`.undo[data-turn="${CSS.escape(turnId)}"]`)
      ?.focus();
  }

  private undo(turn: ConversationTurn): void {
    this.confirming = '';
    if (this.stateKind !== 'ready' || !canUndo(turn)) return;
    this.dispatchEvent(new CustomEvent('aui-undo', {
      detail: { receiptId: boundedText(turn.receiptId, CONVERSATION_MAP_TEXT_LIMITS.id) },
      bubbles: true,
      composed: true,
    }));
  }

  private setFilter(filter: ConversationMapFilter): void {
    this.filter = filter;
    this.confirming = '';
  }

  private renderFilters(turns: readonly ConversationTurn[]): TemplateResult {
    const context = getLocaleContext(this);
    const present = new Set(turns.map((t) => t.kind));
    const active = this.filterKind;
    const options = CONVERSATION_MAP_FILTERS.filter((f) => f === 'all' || present.has(f) || f === active);
    return html`<div class="filters" part="filters" role="group" aria-label=${formatMessage(context, 'conversationMap.filter', 'Show')}>
      ${options.map((f) => html`<button
        type="button"
        class="filter"
        part="filter"
        aria-pressed=${f === active ? 'true' : 'false'}
        @click=${() => this.setFilter(f)}
      >${formatMessage(context, `conversationMap.filter.${f}`, FILTER_LABEL[f])}</button>`)}
    </div>`;
  }

  private renderUndo(turn: ConversationTurn, titleId: string, kind: SurfaceState): TemplateResult | typeof nothing {
    if (turn.kind !== 'undo-point') return nothing;
    const context = getLocaleContext(this);
    // A reversible phase with no receipt cannot be offered, so it is not shown as undoable either.
    const phase = phaseOf(turn) === 'reversible' && !canUndo(turn) ? 'irreversible' : phaseOf(turn);
    const status = html`<span class="phase" part="phase" data-phase=${phase}>${formatMessage(context, `conversationMap.phase.${phase}`, PHASE_COPY[phase])}</span>`;
    if (!canUndo(turn)) return status;
    if (this.confirming === turn.id) {
      return html`<div
        class="confirm"
        role="group"
        aria-labelledby=${`${titleId}-confirm`}
        @keydown=${(event: KeyboardEvent) => {
          if (event.key === 'Escape') { event.stopPropagation(); void this.closeConfirm(); }
        }}
      >
        <span class="confirm-text" id=${`${titleId}-confirm`}>${formatMessage(context, 'conversationMap.undoPrompt', 'Undo everything after this point?')}</span>
        <button type="button" class="confirm-undo" @click=${() => this.undo(turn)}>${formatMessage(context, 'conversationMap.undoDo', 'Undo')}</button>
        <button type="button" class="confirm-keep" @click=${() => void this.closeConfirm()}>${formatMessage(context, 'conversationMap.undoKeep', 'Keep')}</button>
      </div>`;
    }
    return html`<span class="undo-row">${status}<button
      type="button"
      class="undo"
      part="undo"
      data-turn=${turn.id}
      aria-describedby=${titleId}
      ?disabled=${kind !== 'ready'}
      @click=${() => void this.openConfirm(turn.id)}
    >${formatMessage(context, 'conversationMap.undo', 'Undo to here')}</button></span>`;
  }

  private actionPhase(action: ConversationRunAction): ConversationRunAction['phase'] {
    return action.requestId === this.sentRequestId && action.phase === 'idle' ? 'pending' : action.phase;
  }

  private get runRequestBlocked(): boolean {
    return this.runActions.some((action) => ['pending', 'unknown'].includes(this.actionPhase(action)));
  }

  private runActionIdentity(action: ConversationRunAction): string {
    return JSON.stringify([action.action, action.requestId, action.runId, action.checkpointId, action.parentBranchId, action.turnId]);
  }

  private requestRunAction(action: ConversationRunAction, renderedIdentity: string): void {
    const kind = this.stateKind;
    if ((kind !== 'ready' && kind !== 'streaming') || this.runRequestBlocked || this.actionPhase(action) !== 'idle') return;
    if (!this.runActions.includes(action) || !runActionSchema.safeParse(action).success) return;
    if (this.runActionIdentity(action) !== renderedIdentity) return;
    this.sentRequestId = action.requestId;
    this.dispatchEvent(new CustomEvent('aui-run-action-requested', {
      detail: { action: action.action, requestId: action.requestId, runId: action.runId,
        ...(action.checkpointId ? { checkpointId: action.checkpointId } : {}),
        ...(action.parentBranchId ? { parentBranchId: action.parentBranchId } : {}),
        ...(action.turnId ? { turnId: action.turnId } : {}) },
      bubbles: true, composed: true,
    }));
  }

  private renderRunActions(turnId?: string): TemplateResult[] {
    const actions = this.runActions.filter((action) => turnId === undefined ? action.action !== 'branch' : action.action === 'branch' && action.turnId === turnId);
    const context = getLocaleContext(this);
    const kind = this.stateKind;
    return actions.map((action) => {
      const phase = this.actionPhase(action);
      const identity = this.runActionIdentity(action);
      return html`<div class="run-action" part="run-action">
        <button type="button" class="undo run-action-button" ?disabled=${(kind !== 'ready' && kind !== 'streaming') || this.runRequestBlocked || phase !== 'idle'}
          @click=${() => this.requestRunAction(action, identity)}>${formatMessage(context, `conversationMap.run.${action.action}`, RUN_ACTION_LABEL[action.action])}</button>
        ${action.action === 'branch' ? html`<p class="run-note">${formatMessage(context, 'conversationMap.branchBoundary', 'The original conversation stays intact. Starting an alternative does not undo or repeat external actions.')}</p>` : nothing}
        ${phase !== 'idle' ? html`<p class="run-note" role="status">${formatMessage(context, `conversationMap.runPhase.${phase}`, RUN_PHASE_LABEL[phase])}</p>` : nothing}
      </div>`;
    });
  }

  private renderTurn(turn: ConversationTurn, index: number, kind: SurfaceState): TemplateResult {
    const context = getLocaleContext(this);
    const titleId = `turn-${index}`;
    const at = boundedText(turn.at, CONVERSATION_MAP_TEXT_LIMITS.at).trim();
    const detail = boundedText(turn.detail, CONVERSATION_MAP_TEXT_LIMITS.detail).trim();
    const isCurrent = turn.id === this.current;
    const jumpable = kind === 'ready' || kind === 'offline';
    return html`<li class="turn" part="turn" data-kind=${turn.kind} aria-current=${isCurrent ? 'step' : nothing}>
      <span class="mark" part="mark" aria-hidden="true">${KIND_MARK[turn.kind]}</span>
      <div class="turn-body">
        <span class="kind" part="kind">${formatMessage(context, `conversationMap.kind.${turn.kind}`, KIND_LABEL[turn.kind])}${at ? html`<span class="at" part="at"> · ${at}</span>` : nothing}</span>
        <button type="button" class="jump" part="jump" id=${titleId} dir="auto" ?disabled=${!jumpable} @click=${() => this.jump(turn.id)}>${boundedText(turn.title, CONVERSATION_MAP_TEXT_LIMITS.title)}</button>
        ${detail ? html`<p class="detail" part="detail" dir="auto">${detail}</p>` : nothing}
        ${this.renderUndo(turn, titleId, kind)}
        ${this.renderRunActions(turn.id)}
      </div>
    </li>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const turns = this.validTurns;
    const filter = this.filterKind;
    const shown = turns
      .map((turn, index) => ({ turn, index }))
      .filter(({ turn }) => filter === 'all' || turn.kind === filter);
    const outputs = turns.map((turn, index) => ({ turn, index })).filter(({ turn }) => turn.kind === 'output-produced');
    // Read once: the getter scans every turn, and each row needs its answer.
    const kind = this.stateKind;
    const jumpable = kind === 'ready' || kind === 'offline';
    const outputsLabel = formatMessage(context, 'conversationMap.outputs', 'Outputs');

    return html`<section class="root" part="root" aria-label=${this.label || formatMessage(context, 'conversationMap.label', 'Conversation map')}>
      ${this.renderRunActions()}
      ${this.renderFilters(turns)}
      <div class="layout">
        <ol class="turns" part="turns">
          ${shown.map(({ turn, index }) => this.renderTurn(turn, index, kind))}
        </ol>
        ${shown.length === 0 && turns.length > 0
          ? html`<p class="none">${formatMessage(context, 'conversationMap.noneOfKind', 'No steps of this kind. Choose All to see the whole conversation.')}</p>`
          : nothing}
        ${outputs.length === 0
          ? nothing
          : html`<aside class="outputs" part="outputs" aria-label=${outputsLabel}>
              <span class="outputs-label" aria-hidden="true">${outputsLabel}</span>
              <ul class="output-list">
                ${outputs.map(({ turn }) => html`<li><button
                  type="button"
                  class="output"
                  part="output"
                  dir="auto"
                  ?disabled=${!jumpable}
                  @click=${() => this.jump(turn.id)}
                >${boundedText(turn.title, CONVERSATION_MAP_TEXT_LIMITS.title)}</button></li>`)}
              </ul>
            </aside>`}
      </div>
    </section>`;
  }
}

export const ConversationMapEntry = defineComponent({
  name: 'ConversationMap',
  tagName: 'aui-conversation-map',
  description:
    'Oldest-first steps with unique ids, kinds and titles. current marks the active step. ' +
    'aui-jump requests navigation; outputs have a side list. Reversible receiptId points require ' +
    'confirmation for aui-undo. Hosts perform reversal and acknowledge supported runActions; no local execution.',
  props: z.object({
    label: z.string().optional().describe('What this map is, e.g. "This conversation". Names the region.'),
    turns: z.array(turnSchema).describe('The steps, oldest first. ids must be unique.'),
    current: z.string().optional().describe('The id of the step the reader is at.'),
    runActions: z.array(runActionSchema).max(4).optional().describe('Supported host intents only; omit unsupported resume/branch. The host enforces ancestry and idempotency; this surface never changes history or replays actions.'),
    filter: z.enum(CONVERSATION_MAP_FILTERS).optional().describe('Which kind of step is showing. Defaults to all.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "streaming" while the conversation is still producing steps.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'turns', kind: 'json' },
    { name: 'current', kind: 'string' },
    { name: 'runActions', kind: 'json' },
    { name: 'filter', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    RunActionRequested: {
      browserName: 'aui-run-action-requested',
      description: 'Request a host operation with acknowledgment by requestId. Never executes, persists, replays or reverses work.',
      detail: z.object({
        action: z.enum(['cancel', 'retry', 'resume', 'branch']).describe('Requested host capability.'),
        requestId: z.string().describe('Opaque request identity for acknowledgment and deduplication.'),
        runId: z.string().describe('Original run identity.'),
        checkpointId: z.string().optional().describe('Host-provided checkpoint for resume or branching.'),
        parentBranchId: z.string().optional().describe('Original branch that must remain intact.'),
        turnId: z.string().optional().describe('Visible source step for a branch request.'),
      }),
    },
    Jump: {
      browserName: 'aui-jump',
      description: 'Ask the host to move the reader to one step of the conversation.',
      detail: z.object({ turnId: z.string().describe('The id of the step to move to.') }),
    },
    Undo: {
      browserName: 'aui-undo',
      description: 'Ask the host to undo back to a confirmed undo point. Sent only after the person confirms.',
      detail: z.object({ receiptId: z.string().describe('The opaque receipt id of the undo point.') }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'filters', 'filter', 'turns', 'turn', 'mark', 'kind', 'at', 'jump', 'detail', 'phase', 'undo',
    'outputs', 'output', 'run-action', 'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'This conversation',
      current: 't4',
      state: 'ready',
      runActions: [{ action: 'cancel', runId: 'preview-run', requestId: 'preview-stop', phase: 'idle' }],
      turns: [
        { id: 't1', kind: 'question', title: 'Which renewals are due this month?', at: '09:40' },
        { id: 't2', kind: 'answer', title: 'Four renewals are due before the 30th.', at: '09:41', detail: 'Two are over the discount threshold.' },
        { id: 't3', kind: 'card-proposed', title: 'Create follow-up tasks for the four owners', at: '09:42' },
        { id: 't4', kind: 'action-applied', title: 'Created 4 follow-up tasks', at: '09:43' },
        { id: 't5', kind: 'undo-point', title: 'Before the follow-up tasks', at: '09:43', receiptId: 'receipt-1', undoPhase: 'reversible' },
        { id: 't6', kind: 'output-produced', title: 'Renewals summary.docx', at: '09:45' },
        { id: 't7', kind: 'undo-point', title: 'Before the summary', at: '09:45', receiptId: 'receipt-2', undoPhase: 'irreversible' },
      ],
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-conversation-map
      label=${String(props.label ?? '')}
      .turns=${(props.turns as ConversationTurn[]) ?? []}
      .runActions=${(props.runActions as ConversationRunAction[]) ?? []}
      current=${String(props.current ?? '')}
      filter=${String(props.filter ?? 'all')}
      state=${String(props.state ?? 'ready')}
      @aui-run-action-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-jump=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-undo=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-conversation-map>
  `,
});

registerComponent(ConversationMapEntry);
