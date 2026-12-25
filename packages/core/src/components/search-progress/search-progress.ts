import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './search-progress.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this wait ready' },
  streaming: {
    title: 'What this wait is doing is still arriving',
    detail: 'The stage has not been named yet.',
  },
  empty: {
    title: 'Nothing is being searched',
    detail: 'No stage is running on this surface.',
    action: 'Start a search',
  },
  error: {
    title: 'Could not show this wait',
    detail: 'It arrived with nothing to say what stage is running, or with an outcome this surface does not know.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this stage was running',
    detail: 'Whether it finished is unknown until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Search progress' },
} as const satisfies SurfaceStateCopy;

/**
 * Where a long-running stage — the Microsoft 365 search a chat turn most often
 * waits on — has got to. `running` is the only non-terminal member; the other
 * four are the outcomes `HomeChat.razor`'s `ChatRunOutcome` already reports as
 * telemetry (`chat_stage_finished`), carried here as the vocabulary a person
 * reads rather than the one a log line does.
 */
export const SEARCH_OUTCOMES = ['running', 'completed', 'failed', 'timed_out', 'cancelled'] as const;

export type SearchOutcome = (typeof SEARCH_OUTCOMES)[number];

export const SEARCH_ACTIVITY_LIMIT = 240;
export const SEARCH_DETAIL_LIMIT = 160;

function isBoundedNonBlank(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= limit;
}

function isFiniteElapsed(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function formatElapsed(seconds: number): string {
  return `${Math.round(seconds)}s`;
}

/** The palette role per outcome. Decoration only — the words below carry the fact. */
const OUTCOME_PALETTE: Record<SearchOutcome, string> = {
  running: 'neutral',
  completed: 'success',
  failed: 'danger',
  timed_out: 'warning',
  cancelled: 'neutral',
};

/**
 * What is said, built from the stage's own name so every outcome names the
 * work it happened to, rather than a bare "Failed" that has forgotten what.
 * Never an apology (`failed`, `timed_out`) and never a euphemism (`cancelled`
 * reads as a stop, not as a quieter failure).
 */
function outcomeSentence(outcome: SearchOutcome, activity: string): string {
  switch (outcome) {
    case 'completed':
      return `${activity} — done.`;
    case 'failed':
      return `${activity} didn't finish.`;
    case 'timed_out':
      return `${activity} timed out.`;
    case 'cancelled':
      return `${activity} stopped.`;
    default:
      return activity;
  }
}

/**
 * The honest next move, per outcome — used only when the host has not supplied
 * its own `detail`. States what to do, never sorry, never vague: `failed` and
 * `timed_out` both name "send it again" as the one thing this surface knows
 * helps; `cancelled` says nothing was lost, because a customer who stopped a
 * run on purpose is not being told to recover from anything.
 */
const OUTCOME_FALLBACK_DETAIL: Record<SearchOutcome, string> = {
  running: '',
  completed: '',
  failed: 'Send it again, or ask a narrower question.',
  timed_out: "Microsoft 365 didn't answer in time. Send it again, or ask a narrower question.",
  cancelled: 'Nothing was lost. Ask again whenever you like.',
};

/**
 * A long-running, indeterminate stage, named while it runs and reported
 * distinctly by outcome once it ends — built for the wait production
 * telemetry shows is this product's most common one: 67% of
 * `searching_microsoft_365` stages (measured over 60 days, 377 stages) run
 * 10-30 seconds, and nothing owned that wait before this.
 *
 * ### Why not `aui-progress` or `aui-spinner`
 *
 * Both stop at "something is running" and hand back no outcome axis at all —
 * a spinner or an indeterminate bar simply disappears when the work ends, and
 * the calling surface improvises failed/timed-out/cancelled from scratch every
 * time (`HomeChat.razor` is the measured case: its `FailureCopy` has no
 * `TimedOut` arm, so a timeout and an ordinary failure render byte-identical
 * text today). `aui-activity-line`'s three phases (`working`/`succeeded`/
 * `failed`) have no `timed_out` or `cancelled` either, and it is display-only
 * by design (its own header: a control there would be "a consent gate hiding
 * in a status message"). `aui-tool-call-card` is not a `SurfaceElement` and
 * its phases are tool-call-shaped (`awaiting-approval`, `declined`), not
 * wait-shaped.
 *
 * ### No fraction, ever
 *
 * There is deliberately no `value` prop. `IHomeAssistantChat.SendAsync` is one
 * synchronous call with no per-service progress event, so a percentage here
 * would be invented — exactly the failure `aui-progress`'s own header
 * documents ("the most common way a progress bar lies"). An indeterminate
 * wait that names what it is doing is the honest shape of a search with no
 * measurable extent.
 *
 * ### No owned clock
 *
 * `elapsedSeconds` is read from the host on every render and never ticked
 * internally — the same rule `aui-progress`'s `value` follows. The host
 * already runs this clock (`HomeChat.razor`'s `TickRunAsync`); a second one
 * here would drift from it and would keep counting after the host stopped
 * caring, which is exactly the kind of fact this library does not invent.
 *
 * ### Cancel requests; it never cancels
 *
 * The `cancel` event reports that a person asked to stop. This element does
 * not know whether a cancellation succeeds, so it never assumes one — the
 * host sets `outcome="cancelled"` once it has actually happened, same as
 * `execution` on `aui-approval-card` is host-set, never self-declared.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-search-progress')
export class SearchProgress extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What is running, in a person's words, e.g. "Searching Microsoft 365". */
  @property({ type: String }) accessor activity = '';

  /** Where the stage has got to. `running` is the only one still in flight. */
  @property({ type: String }) accessor outcome: SearchOutcome = 'running';

  /** A host-declared qualifier, e.g. which places are being searched, or what to do next. */
  @property({ type: String }) accessor detail = '';

  /**
   * How long the stage has been running or took, in seconds — read from the
   * host on every render, never counted here. `null` means unknown; render as
   * indeterminate rather than as zero.
   */
  @property({ type: Number, attribute: 'elapsed-seconds' }) accessor elapsedSeconds: number | null = null;

  /** Whether a Stop control is offered. Only shown while `outcome` is `running`. */
  @property({ type: Boolean }) accessor cancellable = false;

  private get resolvedOutcome(): SearchOutcome {
    return SEARCH_OUTCOMES.includes(this.outcome) ? this.outcome : 'running';
  }

  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    if (!isBoundedNonBlank(this.activity, SEARCH_ACTIVITY_LIMIT)) return 'error';
    if (!SEARCH_OUTCOMES.includes(this.outcome)) return 'error';
    return kind;
  }

  #requestCancel = (): void => {
    this.dispatchEvent(
      new CustomEvent('aui-search-progress-cancel-requested', {
        bubbles: true,
        composed: true,
        detail: { activity: this.activity },
      }),
    );
  };

  /**
   * The mark per outcome — shape and colour both, never colour alone. `running`
   * draws the same breathing dots `aui-spinner` uses (an eased opacity swing,
   * because the token contract ships no linear easing for a rotation); every
   * terminal outcome draws a distinct stroke glyph so a reader who cannot see
   * colour still tells a completed run from a stopped one from a timed-out one.
   */
  private renderMark(outcome: SearchOutcome): TemplateResult {
    if (outcome === 'running') {
      return html`<span class="dots"><span class="dot"></span><span class="dot"></span><span class="dot"></span></span>`;
    }
    if (outcome === 'completed') {
      return html`<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false"
        ><path d="M5 13l4 4L19 7" /></svg>`;
    }
    if (outcome === 'failed') {
      return html`<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" focusable="false"
        ><path d="M6 6l12 12M18 6 6 18" /></svg>`;
    }
    if (outcome === 'timed_out') {
      return html`<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor"
        stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false"
        ><circle cx="12" cy="12" r="8" /><path d="M12 8v4.5l3 2" /></svg>`;
    }
    // cancelled — a stop square, distinct from the cross `failed` draws and the
    // check `completed` draws: cancelling on purpose is not a smaller failure.
    return html`<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linejoin="round" focusable="false"
      ><rect x="7" y="7" width="10" height="10" rx="1.5" /></svg>`;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span><span class="sk-line"></span>`;
  }

  /**
   * `loading` and `streaming` both lay this over the reserved box (see
   * `reservesReadyBox`), so it must render an honest, non-throwing shape from
   * blank props — the fallbacks below (`activity` empty, `outcome` defaulting
   * to `running`) are what make that safe.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * Whether a run finished is unknown while offline, not false — the same
   * reasoning `aui-activity-line` keeps its line for. The last known
   * activity and outcome stay on screen, under the offline notice, rather
   * than being replaced by it.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const outcome = this.resolvedOutcome;
    const activity = isBoundedNonBlank(this.activity, SEARCH_ACTIVITY_LIMIT) ? this.activity : '';
    const context = getLocaleContext(this);
    const sentence = formatMessage(
      context,
      `searchProgress.outcome.${outcome}`,
      outcomeSentence(outcome, activity),
      { activity },
    );
    const spoken = isFiniteElapsed(this.elapsedSeconds)
      ? `${sentence} · ${formatElapsed(this.elapsedSeconds)}`
      : sentence;
    const detailText = isBoundedNonBlank(this.detail, SEARCH_DETAIL_LIMIT)
      ? this.detail
      : OUTCOME_FALLBACK_DETAIL[outcome];
    // Always rendered, never `?hidden` or removed: an empty detail line still
    // occupies the detail line's own box, which is half of what keeps this
    // surface's height identical whether it is running, done, or stopped (the
    // other half is the cancel column below, held by `visibility`, not
    // `display`). A wait that grows the moment it has something to say is
    // exactly the shape U-064's reachability-floor work already fixed once.
    const showCancel = outcome === 'running' && this.cancellable === true;
    return html`
      <div class="root" part="root" data-outcome=${outcome} data-palette=${OUTCOME_PALETTE[outcome]}>
        <span class="indicator" part="indicator" aria-hidden="true">${this.renderMark(outcome)}</span>
        <div class="body" part="body">
          <p class="status" part="status" role="status" aria-atomic="true" dir="auto">${spoken}</p>
          <p class="detail" part="detail" dir="auto">${detailText}</p>
        </div>
        <span class="cancel-slot" part="cancel-slot">
          <button
            type="button"
            class="cancel"
            part="cancel-button"
            ?disabled=${!showCancel}
            aria-hidden=${showCancel ? nothing : 'true'}
            @click=${this.#requestCancel}
          >${formatMessage(context, 'searchProgress.cancel', 'Cancel')}</button>
        </span>
      </div>
    `;
  }
}

export const SearchProgressEntry = defineComponent({
  name: 'SearchProgress',
  tagName: 'aui-search-progress',
  description:
    'Say that a long, indeterminate stage is running, and name it — "Searching Microsoft 365", not ' +
    '"Loading". Use it for a wait with no measurable extent, most often the 10-30 second band a Microsoft ' +
    '365 search most commonly falls in. Set "outcome" to "completed", "failed", "timed_out" or "cancelled" ' +
    'once the stage ends, rather than removing the element — the four render with distinct shapes and ' +
    'distinct words, never by colour alone. There is no progress fraction: leave it indeterminate rather ' +
    'than inventing one.',
  whenToUse:
    'Show a single named stage of indeterminate length — most often a Microsoft 365 search — while a ' +
    'person waits, and report how it ended. Offer "cancellable" only while it is still running.',
  doNotUse:
    'Do not invent a percentage: there is no "value" prop, and a host with no per-step progress event ' +
    'should stay indeterminate. Do not use it once real, incremental progress exists — reach for ' +
    'ActivityLine or Progress instead. It never calls anything itself: "cancel" only reports that a person ' +
    'asked to stop, and the host decides whether "outcome" moves to "cancelled".',
  alternatives: ['ActivityLine', 'Spinner', 'Progress'],
  props: z.object({
    activity: limitedText()
      .trim()
      .min(1)
      .max(SEARCH_ACTIVITY_LIMIT)
      .describe(
        `What is running, in a person's words, e.g. "Searching Microsoft 365". Maximum ${SEARCH_ACTIVITY_LIMIT} characters.`,
      ),
    outcome: z
      .enum(SEARCH_OUTCOMES)
      .describe(
        'Where the stage has got to: "running" while it is still in flight, or "completed", "failed", ' +
          '"timed_out", or "cancelled" once it ends. Each terminal value renders with its own shape and words.',
      ),
    detail: limitedText()
      .trim()
      .max(SEARCH_DETAIL_LIMIT)
      .optional()
      .describe(
        'A host-declared qualifier, e.g. which places are being searched, or what to do next after a ' +
          `failure. Falls back to a built-in honest next step when omitted. Maximum ${SEARCH_DETAIL_LIMIT} characters.`,
      ),
    elapsedSeconds: z
      .number()
      .finite()
      .nonnegative()
      .nullable()
      .optional()
      .describe(
        'How long the stage has been running or took, in seconds, read fresh on every render. Pass null ' +
          '(or leave it out) when unknown — this element never counts its own clock. Defaults to null.',
      ),
    cancellable: z
      .boolean()
      .optional()
      .describe(
        'Whether a Stop control is offered. Shown only while "outcome" is "running"; ignored once the ' +
          'stage has ended. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the stage can be named.'),
  }),
  elementProperties: [
    { name: 'activity', kind: 'string' },
    { name: 'outcome', kind: 'string' },
    { name: 'detail', kind: 'string' },
    { name: 'elapsedSeconds', kind: 'number' },
    { name: 'cancellable', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    CancelRequested: {
      browserName: 'aui-search-progress-cancel-requested',
      description:
        'Report that a person asked to stop the running stage. This element never cancels anything ' +
        'itself; the host performs the cancellation and sets "outcome" to "cancelled" once it has happened.',
      detail: z.object({
        activity: z.string().describe('What was running when the person asked to stop it.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'indicator', 'body', 'status', 'detail', 'cancel-slot', 'cancel-button', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      activity: 'Searching Microsoft 365',
      outcome: 'running',
      detail: 'Outlook, SharePoint, and Teams',
      elapsedSeconds: 14,
      cancellable: true,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-search-progress
      activity=${String(props.activity ?? '')}
      outcome=${String(props.outcome ?? 'running')}
      detail=${String(props.detail ?? '')}
      .elapsedSeconds=${typeof props.elapsedSeconds === 'number' ? props.elapsedSeconds : null}
      ?cancellable=${props.cancellable === true}
      state=${String(props.state ?? 'ready')}
      @aui-search-progress-cancel-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-search-progress>
  `,
});

registerComponent(SearchProgressEntry);
