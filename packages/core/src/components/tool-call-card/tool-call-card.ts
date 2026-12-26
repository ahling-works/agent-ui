import {
  LitElement,
  html,
  css,
  unsafeCSS,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import {
  formatMessage,
  getLocaleContext,
  subscribeLocaleContext,
  type LocaleContext,
} from '../../localization.js';
import styles from './tool-call-card.css?inline';
import { stateStyles } from '../../state-styles.js';
import { renderStateBody } from '../../surface-element.js';

/**
 * The silhouette drawn while `loading`. The summary row — the call's name
 * beside its headline — then the payload panel that opens under it.
 *
 * The row is a `.sk-row` rather than a bare bar because the summary IS a row,
 * and no `.sk-circle`: the phase dot is 8px, and a 32px placeholder for it
 * would reserve space nothing is coming to fill.
 */
const SILHOUETTE = html`<span class="sk-row"><span class="sk-line"></span
  ><span class="sk-line"></span></span><span class="sk-block"></span>`;

const STATE_COPY = {
  loading: { title: 'Preparing this step' },
  streaming: {
    title: 'Arguments are still being written',
    detail: 'The call has not been sent yet.',
  },
  empty: {
    title: 'No step to show',
    detail: 'Nothing has been called on this turn.',
    action: 'Ask for something',
  },
  error: {
    title: 'Could not show this step',
    detail: 'The step arrived without a name or a result.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this step was running',
    detail: 'Its outcome is unknown until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Step' },
} as const;

type StateKind = keyof typeof STATE_COPY;

/**
 * The two states that keep the step on screen rather than replacing it.
 *
 * `streaming` means the arguments are still being written, and the call's name
 * and headline are already known — hiding them would make a step that is
 * half-arrived look like no step at all. `offline` means the outcome is
 * unknown, which is exactly why the step it happened to is worth keeping
 * beside the warning. The payload BODY stays shut in both: an incomplete
 * argument list read as a complete one is the misreading this card exists to
 * prevent.
 *
 * The kept summary is therefore INERT, and it has to look and read that way in
 * all three registers: `disabled` plus `.summary[disabled]`'s default cursor
 * and unscoped-away hover (`tool-call-card.css`) for the pointer, no
 * `aria-expanded` for assistive technology — a disclosure control that
 * controls nothing while it is disabled should not claim a region either way —
 * and `data-open="false"` so the chevron does not point at a body that is shut
 * in every one of these states.
 */
const KEEPS_STEP: readonly StateKind[] = ['streaming', 'offline'];

/**
 * Where a call has got to. This is the library's own vocabulary, deliberately
 * not any run protocol's: the phases a person needs to tell apart are not the
 * same set as the events a transport happens to emit, and P1 keeps protocol
 * names out of every component but Surface/Shell.
 */
export const TOOL_PHASES = [
  'queued',
  'running',
  'awaiting-approval',
  'succeeded',
  'failed',
  'declined',
  'retrying',
  'cancelled',
] as const;

export type ToolPhase = (typeof TOOL_PHASES)[number];

const PHASE_HEADLINE: Record<ToolPhase, string> = {
  queued: 'Waiting to start',
  running: 'Working',
  'awaiting-approval': 'Needs your approval before it runs',
  succeeded: 'Done',
  failed: 'Did not complete',
  declined: 'You declined this step',
  retrying: 'Trying again',
  cancelled: 'Stopped before it finished',
};

function formatDuration(ms: number | null, context: LocaleContext): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '';
  if (ms < 1000) {
    return formatMessage(context, 'toolCallCard.duration.milliseconds', '{value}ms', {
      value: Math.round(ms),
    });
  }
  const seconds = ms / 1000;
  return seconds < 60
    ? formatMessage(context, 'toolCallCard.duration.seconds', '{value}s', { value: seconds.toFixed(1) })
    : formatMessage(context, 'toolCallCard.duration.minutes', '{value}m', {
        value: Math.round(seconds / 60),
      });
}

function formatPayload(payload: unknown): string {
  if (payload === null || payload === undefined) return '';
  if (typeof payload === 'string') return payload;
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    // A payload with a cycle in it is still worth showing something for —
    // an empty panel reads as "there was no output", which is a lie.
    return String(payload);
  }
}

/**
 * One step an agent took, shown so a person can see what was called, what it
 * was given, and what came back. It is tool-activity chrome, not the consent
 * surface for a host application: its awaiting-approval controls are inside
 * shadow DOM. Use ActionCard with host-projected light-DOM controls when a
 * product's confirm control is the safety control. The approval phases remain
 * for embedded widgets that genuinely own consent within their boundary.
 *
 * Takes data and tokens only. Approve and decline are reported as composed
 * events; this component never sends anything itself (P1).
 */
@customElement('aui-tool-call-card')
export class ToolCallCard extends LitElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** The name of what was called, shown verbatim in monospace. */
  @property({ type: String, attribute: 'tool-name' }) accessor toolName = '';

  /** Where the call has got to. */
  @property({ type: String }) accessor phase: ToolPhase = 'queued';

  /** A plain-language line about what this step is doing. Overrides the phase headline. */
  @property({ type: String }) accessor summary = '';

  /** What the call was given. Rendered as formatted JSON unless it is a string. */
  @property({ type: Object }) accessor input: unknown = null;

  /** What came back. Rendered as formatted JSON unless it is a string. */
  @property({ type: Object }) accessor output: unknown = null;

  /** What went wrong, in a person's words. Only shown when the phase is failed. */
  @property({ type: String }) accessor errorText = '';

  /** How long the call took, in milliseconds. */
  @property({ type: Number, attribute: 'duration-ms' }) accessor durationMs: number | null = null;

  /** Which of the designed states to show. `ready` renders the step. */
  @property({ type: String }) accessor state: StateKind = 'ready';

  /** Whether this person wants steps expanded on arrival. */
  @property({ type: Boolean, attribute: 'default-expanded' }) accessor defaultExpanded = false;

  /** Whether this person wants to see raw payloads rather than the summary alone. */
  @property({ type: Boolean, attribute: 'show-payloads' }) accessor showPayloads = false;

  @state() private accessor userOpen: boolean | null = null;
  private stopLocaleSubscription: (() => void) | undefined;

  override connectedCallback(): void {
    super.connectedCallback();
    this.stopLocaleSubscription = subscribeLocaleContext(this, () => this.requestUpdate());
  }

  override disconnectedCallback(): void {
    this.stopLocaleSubscription?.();
    this.stopLocaleSubscription = undefined;
    super.disconnectedCallback();
  }

  private get open(): boolean {
    // A call that is blocking on a person is opened whatever the preference —
    // an approval you cannot see is an approval you cannot give. An explicit
    // toggle still wins, so this never fights the reader.
    if (this.userOpen !== null) return this.userOpen;
    return this.defaultExpanded || this.phase === 'awaiting-approval';
  }

  private emit(action: 'approve' | 'decline'): void {
    this.dispatchEvent(
      new CustomEvent('aui-tool-action', {
        detail: { action, toolName: this.toolName },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    const previousToolName = changed.get('toolName');
    const previousPhase = changed.get('phase');
    const changedCall =
      changed.has('toolName') &&
      previousToolName !== undefined &&
      previousToolName !== this.toolName;
    const startedAwaitingApproval =
      changed.has('phase') &&
      previousPhase !== undefined &&
      previousPhase !== 'awaiting-approval' &&
      this.phase === 'awaiting-approval';

    // A host may reuse one element while streamed calls advance. Disclosure
    // intent belongs to the call and phase in which it was made: carrying a
    // stale collapse into a new call or a newly-blocking approval would hide
    // the decision controls. Once visible, an explicit collapse still wins.
    if (changedCall || startedAwaitingApproval) this.userOpen = null;
  }

  override render(): TemplateResult {
    const kind: StateKind = Object.hasOwn(STATE_COPY, this.state) ? this.state : 'error';
    const ready = kind === 'ready';
    const keepsStep = KEEPS_STEP.includes(kind);
    const phase: ToolPhase = TOOL_PHASES.includes(this.phase) ? this.phase : 'queued';
    const context = getLocaleContext(this);
    const open = this.open;
    // Disclosure is only real while the card is ready. The summary keeps its
    // carried-over `open` intent for when it comes back, but a disabled
    // button whose panel is force-collapsed must not tell a screen reader it
    // is expanded — `aria-expanded="true"` over a hidden body is a state that
    // cannot be acted on and does not exist. It claims neither value there:
    // the attribute is dropped while the card is not ready (see `KEEPS_STEP`).
    const headline =
      this.summary ||
      formatMessage(context, `toolCallCard.phase.${phase}`, PHASE_HEADLINE[phase]);
    const duration = formatDuration(this.durationMs, context);
    const inputText = this.showPayloads ? formatPayload(this.input) : '';
    const outputText = this.showPayloads ? formatPayload(this.output) : '';
    const hasBody = Boolean(
      inputText || outputText || (phase === 'failed' && this.errorText) || phase === 'awaiting-approval',
    );
    const canDisclose = ready && hasBody;
    const disclosed = canDisclose && open;

    return html`
      <div class="card" part="root" data-phase=${phase} data-open=${String(disclosed)}>
        <button
          type="button"
          class="summary"
          part="summary"
          ?hidden=${!ready && !keepsStep}
          ?disabled=${!canDisclose}
          aria-expanded=${canDisclose ? String(disclosed) : nothing}
          aria-controls=${canDisclose ? 'tool-details' : nothing}
          @click=${() => {
            this.userOpen = !open;
          }}
        >
          <span class="dot" aria-hidden="true"></span>
          <span class="summary-copy">
            <span class="headline" part="headline">${headline}</span>
            <span class="name">${this.toolName}</span>
          </span>
          ${duration ? html`<span class="meta">${duration}</span>` : nothing}
          <span class="chevron" aria-hidden="true" ?hidden=${!canDisclose}>›</span>
        </button>

        ${this.renderDetails({ context, phase, inputText, outputText, disclosed })}
        ${this.renderState(kind, context)}
      </div>
    `;
  }

  private renderDetails({ context, phase, inputText, outputText, disclosed }: {
    context: LocaleContext;
    phase: ToolPhase;
    inputText: string;
    outputText: string;
    disclosed: boolean;
  }): TemplateResult {
    return html`
      <div class="body" id="tool-details" ?hidden=${!disclosed}>
        ${inputText
          ? html`<div>
              <div class="section-label">${formatMessage(context, 'toolCallCard.section.input', 'Request')}</div>
              <pre>${inputText}</pre>
            </div>`
          : nothing}
        ${outputText
          ? html`<div>
              <div class="section-label">${formatMessage(context, 'toolCallCard.section.output', 'Result')}</div>
              <pre>${outputText}</pre>
            </div>`
          : nothing}
        ${phase === 'failed' && this.errorText
          ? html`<p class="error-text" part="error" role="alert">${this.errorText}</p>`
          : nothing}
        ${phase === 'awaiting-approval'
          ? html`<div class="actions" part="actions">
              <button type="button" class="action" data-variant="primary" @click=${() => this.emit('approve')}>
                ${formatMessage(context, 'toolCallCard.action.approve', 'Run it')}
              </button>
              <button type="button" class="action" @click=${() => this.emit('decline')}>
                ${formatMessage(context, 'toolCallCard.action.decline', "Don't run it")}
              </button>
            </div>`
          : nothing}
      </div>
    `;
  }

  private renderState(kind: StateKind, context: LocaleContext): TemplateResult {
    const copy = STATE_COPY[kind];
    const title = formatMessage(context, `toolCallCard.state.${kind}.title`, copy.title);
    const detail = 'detail' in copy ? formatMessage(context, `toolCallCard.state.${kind}.detail`, copy.detail) : undefined;
    const action = 'action' in copy ? formatMessage(context, `toolCallCard.state.${kind}.action`, copy.action) : undefined;
    return html`<div
      class="state" part="state" data-kind=${kind}
      role=${kind === 'error' ? 'alert' : 'status'}
      ?hidden=${kind === 'ready'}
    >${renderStateBody(this, kind, title, detail, action, SILHOUETTE)}</div>`;
  }
}

const payloadSchema = z.unknown();

/** The shape of the `input` and `output` props: any JSON-serializable value. */
export type ToolCallCardPayload = z.infer<typeof payloadSchema>;

export const ToolCallCardEntry = defineComponent({
  name: 'ToolCallCard',
  tagName: 'aui-tool-call-card',
  // Already the canonical A2UI-selectable entry: scripts/snapshot-a2ui.mts
  // and tools/protocol-acceptance/a2ui-golden-fixtures.test.ts hand-pick this
  // one (with HonestState) as the real, tested A2UI runtime surface. This
  // field records what was already true rather than changing anything.
  a2uiEligibility: 'a2ui-eligible',
  description:
    'Show one step you took: what you called, what you gave it, and what came back. ' +
    'Use it whenever a step is worth a person seeing rather than only its result. ' +
    'Its awaiting-approval controls live inside the widget shadow DOM, so use that phase only ' +
    'when the widget itself owns consent. For a product safety control, use ActionCard and ' +
    'project host-owned confirm and decline controls through its actions slot.',
  whenToUse:
    'Show one step you took when the step itself is worth seeing: what you called, what you ' +
    'gave it, and what came back. Use awaiting-approval only inside an embedded widget whose ' +
    'own boundary already owns consent.',
  doNotUse:
    'Do not gate a product safety decision with it in an ordinary page: its approve and decline ' +
    'controls live in shadow DOM, so a failure to upgrade takes the gate with it. Do not use one ' +
    'card per step to narrate a long run.',
  alternatives: ['ActionCard', 'ActivityLine', 'TaskList'],
  props: z.object({
    toolName: z.string().describe('The name of what was called, shown verbatim.'),
    phase: z
      .enum(TOOL_PHASES)
      .describe(
        'Where the call has got to: queued, running, awaiting-approval, succeeded, failed, declined, ' +
          'retrying (an earlier attempt did not work and another is under way), or cancelled (stopped ' +
          'before it finished).',
      ),
    summary: z
      .string()
      .optional()
      .describe('One plain-language line about what this step is doing, in a person"s words.'),
    input: payloadSchema
      .optional()
      .describe('What the call was given. Objects are shown as formatted JSON.'),
    output: payloadSchema
      .optional()
      .describe('What came back. Objects are shown as formatted JSON.'),
    errorText: z
      .string()
      .optional()
      .describe('What went wrong and what to do about it. Shown only when phase is failed.'),
    durationMs: z.number().optional().describe('How long the call took, in milliseconds.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the step itself can be shown.'),
  }),
  elementProperties: [
    { name: 'toolName', kind: 'string' },
    { name: 'phase', kind: 'string' },
    { name: 'summary', kind: 'string' },
    { name: 'input', kind: 'json' },
    { name: 'output', kind: 'json' },
    { name: 'errorText', kind: 'string' },
    { name: 'durationMs', kind: 'number' },
    { name: 'state', kind: 'string' },
    { name: 'defaultExpanded', kind: 'boolean' },
    { name: 'showPayloads', kind: 'boolean' },
  ],
  events: {
    Action: {
      browserName: 'aui-tool-action',
      description: 'Report whether the person approved or declined the pending tool call.',
      detail: z.object({
        action: z.enum(['approve', 'decline']).describe('The decision the person made.'),
        toolName: z.string().describe('The tool name displayed by the card.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'headline', 'summary', 'actions', 'error', 'state', 'state-glyph', 'state-action'],
  personalization: z.object({
    defaultExpanded: z
      .boolean()
      .default(false)
      .describe('Whether this person wants steps opened on arrival rather than collapsed.'),
    showPayloads: z
      .boolean()
      .default(false)
      .describe('Whether this person wants raw arguments and results, or the summary line alone.'),
  }),
  states: STATE_COPY,
  preview: {
    props: {
      toolName: 'find_open_invoices', phase: 'succeeded', durationMs: 268, state: 'ready',
      summary: 'Found 12 April invoices waiting for review.',
      input: { month: 'April', status: 'open' },
      output: { count: 12, queue: 'Accounts payable' },
      errorText: 'Could not load the April invoices. Try the lookup again.',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-tool-call-card
      tool-name=${String(props.toolName ?? '')}
      phase=${String(props.phase ?? 'queued')}
      summary=${String(props.summary ?? '')}
      state=${String(props.state ?? 'ready')}
      .input=${props.input ?? null}
      .output=${props.output ?? null}
      .errorText=${String(props.errorText ?? '')}
      .durationMs=${typeof props.durationMs === 'number' ? props.durationMs : null}
      .defaultExpanded=${props.defaultExpanded === true}
      .showPayloads=${props.showPayloads === true}
      @aui-tool-action=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-tool-call-card>
  `,
});

registerComponent(ToolCallCardEntry);
