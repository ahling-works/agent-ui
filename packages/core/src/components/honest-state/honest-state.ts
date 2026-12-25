import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, renderArrivingLayout, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './honest-state.css?inline';

const STATE_COPY = {
  loading: { title: 'Reading the source' },
  streaming: {
    title: 'The reading is still coming in',
    detail: 'It is not final until every source has answered.',
  },
  empty: {
    title: 'Nothing to report on',
    detail: 'This surface was given no reading to describe.',
    action: 'Name what should be measured here',
  },
  error: {
    title: 'Could not say what this reading is',
    detail: 'It arrived without a status this surface recognises, so no figure is shown.',
    action: 'Retry',
  },
  offline: {
    // Worded for what this state now DRAWS: a figure that really was measured
    // stays on screen behind the stale marker, and anything else is replaced.
    // "Nothing is drawn" was the old behaviour's promise and would be a lie
    // sitting directly above the figure it denies. The title stays true of
    // both cases, because it is also what the polite channel announces when
    // there is no reading to keep — see `OFFLINE_WITHOUT_READING`.
    title: 'Lost contact with this source',
    detail: 'The reading kept here is the last answer this source gave, and nothing has updated it since.',
    action: 'Reconnect',
  },
  ready: { title: 'Reading' },
} as const satisfies SurfaceStateCopy;

/**
 * What `offline` says when there is NO reading to keep.
 *
 * The declared `offline` detail above describes the one case where a reading
 * survives: a MEASURED figure that would have rendered stays on screen and is
 * marked stale. Everything else is replaced — an unrecognised status, a blank
 * label, a `measured` status with no figure, and the three unmeasured statuses
 * whose notes are claims about a read that just stopped being true. In all of
 * those there is nothing on screen to describe, and the declared sentence
 * would name a reading the person cannot see. This component exists to stop a
 * surface saying something its own screen contradicts, so it says the other
 * true thing instead.
 *
 * The TITLE is unchanged between the two, deliberately: the title is what the
 * polite channel announces (`SurfaceElement.renderSurface`), and a visible
 * heading that differed from the announced one would be the same defect in the
 * other channel.
 */
const OFFLINE_WITHOUT_READING = 'There was no reading to keep, so none is shown.';

/**
 * The four answers a source can give about a figure.
 *
 * The same vocabulary `wagonworks-installer`'s `HomeOverviewMetricState`
 * already models, deliberately: this component exists to stop that enum being
 * re-decided in every screen, so borrowing its words is the point. `pending`
 * is not here — a first read that has not come back is the shared `loading`
 * state, which every component in this catalog already owns.
 */
export const HONEST_STATUSES = ['measured', 'empty', 'unavailable', 'unwired'] as const;

export type HonestStatus = (typeof HONEST_STATUSES)[number];

type UnmeasuredStatus = Exclude<HonestStatus, 'measured'>;

const TEXT_LIMITS = {
  value: 128,
  label: 200,
  copy: 2_000,
  actionLabel: 120,
} as const;

function isBoundedText(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength;
}

function isBoundedNonBlankText(value: unknown, maxLength: number): value is string {
  return isBoundedText(value, maxLength) && value.trim() !== '';
}

/**
 * The brand that makes a figure unforgeable.
 *
 * Module-private and never exported: nothing outside this file can name it, so
 * nothing outside this file can mint a `MeasuredFigure`.
 */
declare const MEASURED_READING: unique symbol;

/**
 * A figure that has been PROVEN to come from a measured reading.
 *
 * It is a string at runtime and something no string literal satisfies at
 * compile time. `renderFigure` below takes this type and nothing else, so
 * there is no edit that puts a number on screen without going back through
 * `takeReading`'s `status === 'measured'` branch and writing the one cast that
 * produces one. That cast appears exactly once in this file, and
 * `honest-state.test.ts` fails if a second ever appears — which is what makes
 * this a structure rather than a convention.
 */
type MeasuredFigure = string & { readonly [MEASURED_READING]: true };

/**
 * What this surface has to draw: a figure, or words. Never both, never
 * neither.
 *
 * A discriminated union rather than "a value that might be empty" is the
 * whole design. `{ value: string }` with an emptiness convention is what
 * every screen that has ever rendered a zero over an unreadable folder was
 * holding; a union has no shape for "a figure I could not measure".
 */
type Reading =
  | { readonly kind: 'figure'; readonly figure: MeasuredFigure }
  | { readonly kind: 'note'; readonly note: string };

/**
 * What each non-measured status says when the caller supplies nothing.
 *
 * Defaults rather than blanks: a surface that was told "unavailable" and given
 * no words would otherwise render an empty box, which is the unlabelled blank
 * this component exists to replace. Each names what is missing and, where
 * there is one, what to do — never an apology, never "something went wrong".
 */
const DEFAULT_COPY: Record<UnmeasuredStatus, string> = {
  empty: 'Nothing is here yet.',
  unavailable:
    'This could not be read just now. That is not the same as it being empty — nothing was counted.',
  unwired: 'Nothing is connected to this yet, so there is no reading to give.',
};

/**
 * One reading, and the honest answer when there is no reading to give.
 *
 * ### Measured, empty, unavailable, unwired are four different facts
 *
 * Measured 2026-08-18 in `wagonworks-installer`: six screens each hand-roll
 * this distinction in branchy markup, and its doctrine is stated in prose in
 * six file headers. `TrailsListView` puts it plainest — "`Trails: []` is a
 * read that SUCCEEDED and found nothing; `Unavailable: true` is a read that
 * FAILED. They must never produce the same sentence" — and `IntakePage` runs
 * it to four outcomes with four sentences. Two panes in `SettingsSectioned`
 * go further and refuse to draw at all rather than fabricate a seat roster or
 * a write-scope tree.
 *
 * The failure they are all avoiding is one screen: a `0` sitting over a folder
 * nobody could read. It is the worst defect this product can ship, because it
 * is indistinguishable from a correct answer — a person acts on it.
 *
 * So this component does not take a figure and a status and trust the caller
 * to keep them consistent. `status` is the only route to a figure at all: the
 * `value` prop is read in exactly one place, inside the `measured` branch, and
 * what comes out is a `MeasuredFigure` — a type with no other producer. Every
 * other status renders WORDS, because words are what an unmeasured source has
 * to offer.
 *
 * ### The two urgencies
 *
 * `unavailable` is `role="alert"`: something broke, and a person who cannot
 * see the surface still needs telling that the reading is missing rather than
 * merely small. `empty` and `unwired` are `role="status"`: nothing broke, and
 * interrupting someone to say a folder is empty trains them to ignore alerts.
 * `measured` announces nothing at all — it is just a number on a screen.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-honest-state')
export class HonestState extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Which of the four answers this source is giving. */
  @property({ type: String, reflect: true }) accessor status: HonestStatus = 'unwired';

  /** The reading itself. Drawn ONLY when status is "measured". */
  @property({ type: String }) accessor value = '';

  /** What is being reported on, e.g. "Files waiting in intake". */
  @property({ type: String }) accessor label = '';

  /** What to say when the source answered and held nothing. */
  @property({ type: String, attribute: 'empty-copy' }) accessor emptyCopy = '';

  /** What to say when the source exists and could not be read. */
  @property({ type: String, attribute: 'unavailable-copy' }) accessor unavailableCopy = '';

  /** What to say when nothing is wired to this reading yet. */
  @property({ type: String, attribute: 'unwired-copy' }) accessor unwiredCopy = '';

  /** The words on the one control that changes this, if there is one. */
  @property({ type: String, attribute: 'action-label' }) accessor actionLabel = '';

  /**
   * The status, or `null` when it is not one this surface recognises.
   *
   * Model-generated props will eventually arrive carrying `"ok"`, `"loaded"`,
   * or nothing at all. Treating an unrecognised status as measured is the
   * whole defect; treating it as empty would be a different lie. `null` here
   * becomes the `error` state below, which says in words that the status was
   * not understood.
   */
  private get statusKind(): HonestStatus | null {
    return (HONEST_STATUSES as readonly string[]).includes(this.status)
      ? (this.status as HonestStatus)
      : null;
  }

  /**
   * The three ways a "ready" reading is not one, each resolving to `error`.
   *
   * `error` rather than a quiet blank, because every one of these is an
   * authoring defect that renders perfectly: an unknown status, a measured
   * reading with no figure in it, and a figure with nothing naming what it
   * counts. The last two are the same failure from opposite ends — a number
   * nobody can interpret, and an interpretation with no number.
   */
  private get readingIsRenderable(): boolean {
    const status = this.statusKind;
    if (status === null) return false;
    if (!isBoundedNonBlankText(this.label, TEXT_LIMITS.label)) return false;
    if (status === 'measured' && !isBoundedNonBlankText(this.value, TEXT_LIMITS.value)) return false;
    if (!isBoundedText(this.emptyCopy, TEXT_LIMITS.copy)) return false;
    if (!isBoundedText(this.unavailableCopy, TEXT_LIMITS.copy)) return false;
    if (!isBoundedText(this.unwiredCopy, TEXT_LIMITS.copy)) return false;
    if (!isBoundedText(this.actionLabel, TEXT_LIMITS.actionLabel)) return false;
    return true;
  }

  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    return this.readingIsRenderable ? 'ready' : 'error';
  }

  private copyFor(status: UnmeasuredStatus): string {
    const supplied = { empty: this.emptyCopy, unavailable: this.unavailableCopy, unwired: this.unwiredCopy }[status];
    return supplied.trim() === ''
      ? formatMessage(getLocaleContext(this), `honestState.${status}`, DEFAULT_COPY[status])
      : supplied;
  }

  /**
   * The ONE place `value` is read, and the only producer of a `MeasuredFigure`.
   *
   * Everything downstream sees a `Reading`, so "draw the figure" and "draw the
   * words" are separate branches of a type rather than two paths through one
   * template that a stray edit can cross.
   */
  private takeReading(status: HonestStatus): Reading {
    if (status === 'measured') {
      return { kind: 'figure', figure: this.value.trim() as MeasuredFigure };
    }
    return { kind: 'note', note: this.copyFor(status) };
  }

  /**
   * Draws a figure. Unreachable with anything but a proven reading, by type.
   *
   * Passing `this.value` here does not compile. That is the guarantee — not
   * the comment above it.
   */
  private renderFigure(figure: MeasuredFigure): TemplateResult {
    return html`<span class="value" part="value">${figure}</span>`;
  }

  private activateAction(actionLabel: string): void {
    this.dispatchEvent(
      new CustomEvent('aui-honest-state-action-activated', {
        detail: { actionLabel },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * What is being reported on, then the figure under it.
   *
   * A bar and a panel rather than three bars: the reading is one large number
   * over one small label, and a stack of equal lines would reserve the wrong
   * space for it.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    // Was non-null by construction when `renderReady` ran only for `ready`
    // (`stateKind` above sends an unrecognised status to `error`). Now the
    // arrival states call this first, as the reserved-box spacer
    // (`reservesReadyBox` below), before that contract is required to hold —
    // so an unrecognised status renders a blank note instead of throwing, the
    // same honesty `label`/`value` already default to.
    const status = this.statusKind;
    const reading = status === null ? undefined : this.takeReading(status);
    // The stable wrapper in `render` owns announcements across state changes;
    // keeping the reading itself role-free prevents nested live regions.
    return html`
      <div class="root" part="root" data-status=${status ?? nothing}>
        <span class="label" part="label">${this.label}</span>
        ${reading === undefined
          ? nothing
          : reading.kind === 'figure'
            ? this.renderFigure(reading.figure)
            : html`<span class="note" part="note">${reading.note}</span>`}
        ${this.actionLabel
          ? html`<button
              class="action"
              part="action"
              type="button"
              aria-busy=${this.stateKind === 'streaming' ? 'true' : nothing}
              @click=${() => {
                // Not while the reading is still arriving: `reservesReadyBox`
                // keeps this button in the tree and focusable under
                // `streaming`, and a press on a reading "not final" is
                // dropped the same way a busy control's is. The state
                // block's OWN action (Retry, Reconnect) is a different
                // button and goes through `emitStateAction` unguarded.
                if (this.stateKind === 'ready') this.activateAction(this.actionLabel);
              }}
            >
              ${this.actionLabel}
            </button>`
          : nothing}
      </div>
    `;
  }

  /**
   * This component had already made its state action a real button, and it
   * reports on its own event. The shared block gives it the glyph, the tone
   * and the skeleton; overriding `emitStateAction` keeps both events firing,
   * so a host listening for `aui-honest-state-action-activated` since 0.3 is
   * not broken by the arrival of the shared one.
   */
  protected override emitStateAction(state: SurfaceState, action: string): void {
    super.emitStateAction(state, action);
    this.activateAction(action);
  }

  /**
   * `keepsReading` is what the block is standing next to, not decoration: it
   * chooses between the two offline sentences so the words and the screen
   * agree in both cases. See `OFFLINE_WITHOUT_READING`.
   */
  private renderHonestState(kind: SurfaceState, keepsReading: boolean): TemplateResult {
    const copy = HonestState.stateCopy[kind];
    const detail = kind === 'offline' && !keepsReading ? OFFLINE_WITHOUT_READING : copy.detail;
    return html`
      <div class="state" part="state" data-kind=${kind}>
        ${this.renderStateBody(kind, copy.title, detail, copy.action)}
      </div>
    `;
  }

  /**
   * Its box is the label over the figure (or note), and neither arrival
   * state should move it — but this component overrides `render()` wholesale
   * for the `offline`-keeps-a-measured-reading composition above, so it
   * cannot pick up the base class's routing through `renderStateView`. The
   * getter still names the intent, and `render()` below reads it directly
   * and composes `renderArrivingLayout` itself for `loading`/`streaming`,
   * the same free function the base class calls
   * (`docs/components/states.md`, "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    const status = this.statusKind;
    // The wrapper announces the HONEST STATUS — measured, empty, unavailable,
    // unwired — which is this component's own reading about a source, not a
    // surface state transition. Only `unavailable` interrupts, because only it
    // means something broke; `measured` is silent, because a number on a
    // screen is not news.
    //
    // Surface states are somebody else's job: the two channels
    // `renderSurface()` mounts announce those, so this wrapper goes silent for
    // every non-ready state rather than saying the same words a second time
    // (#96).
    const silent = kind !== 'ready' || status === 'measured';
    const assertive = kind === 'ready' && status === 'unavailable';
    // The one state that keeps the reading, and only for a MEASURED one: a
    // figure a source really gave, with a warning that the line to that
    // source has dropped, is the honest answer — an emptied tile reads as
    // zero, which is the single defect this component exists to prevent.
    //
    // The other three statuses are replaced instead, because each of them is
    // a claim about a read that just stopped being true. "Nothing is here
    // yet" is a SUCCESSFUL read of an empty source; leaving it up while the
    // line is down is the empty-versus-unavailable confusion in note form,
    // which is the same defect wearing words instead of a zero.
    //
    // `readingIsRenderable` still gates it, so a `measured` status with no
    // figure in it stays the `error` it already is. Asked of the SAME rules
    // the ready path uses, not a second copy of them: `this.value` has
    // exactly two readers in this file, and a third here would be a third
    // place the figure could escape its measured check.
    const keepsReading =
      kind === 'offline' && this.statusKind === 'measured' && this.readingIsRenderable;
    // `loading`/`streaming` keep the ready box under the reserved-size
    // contract (`reservesReadyBox` above): `renderArrivingLayout` lays the
    // notice over `renderReady()` rather than beside or under it, so neither
    // arrival state moves the label/figure pair. `empty`/`error`/`offline`
    // are destinations, not placeholders, and keep their own composition —
    // `offline` alone may also keep the reading, only when it was measured.
    const arriving = kind === 'loading' || kind === 'streaming';
    return this.renderSurface(html`<div
      class="announcement"
      role=${silent ? nothing : assertive ? 'alert' : 'status'}
      aria-live=${silent ? 'off' : assertive ? 'assertive' : 'polite'}
      aria-atomic="true"
    >
      ${kind === 'ready'
        ? this.renderReady()
        : arriving
          ? renderArrivingLayout(kind, this.renderReady(), this.renderHonestState(kind, false), true)
          : // ONE template for every non-ready state, with the kept reading as a
            // binding inside it rather than a second template beside it: Lit
            // reuses DOM per template identity, so a two-branch conditional here
            // would rebuild the state block — and the focus on its action — on
            // every error-to-offline move.
            html`<div class="surface-offline-root" style="display: contents"
              >${keepsReading ? this.renderReady() : nothing}${this.renderHonestState(kind, keepsReading)}</div
            >`}
    </div>`);
  }
}

export const HonestStateEntry = defineComponent({
  name: 'HonestState',
  tagName: 'aui-honest-state',
  // Already the canonical A2UI-selectable entry: scripts/snapshot-a2ui.mts
  // and tools/protocol-acceptance/a2ui-golden-fixtures.test.ts hand-pick this
  // one (with ToolCallCard) as the real, tested A2UI runtime surface. This
  // field records what was already true rather than changing anything.
  a2uiEligibility: 'a2ui-eligible',
  description:
    'Report one reading, and say the honest thing when there is no reading to report. Set ' +
    'status to "measured" ONLY when a source actually answered with this figure — that is the ' +
    'only status that draws a number, and a zero shown for any other reason is the defect this ' +
    'component exists to prevent. Use "empty" when the source answered and held nothing, ' +
    '"unavailable" when the source exists and could not be read, and "unwired" when nothing is ' +
    'connected to this reading yet. They are four different facts and they read differently: ' +
    'only "unavailable" interrupts, because only it means something broke.',
  props: z.object({
    status: z
      .enum(HONEST_STATUSES)
      .describe(
        'Which of the four answers the source gave. "measured" is the only one that draws a ' +
          'figure; never use it to mean "the read finished".',
      ),
    value: limitedText()
      .max(TEXT_LIMITS.value)
      .optional()
      .describe(
        'The reading, already formatted, e.g. "12" or "3.4 GB". Ignored unless status is ' +
          '"measured", and required when it is.',
      ),
    label: limitedText()
      .max(TEXT_LIMITS.label)
      .describe('What is being reported on, e.g. "Files waiting in intake".'),
    emptyCopy: limitedText()
      .max(TEXT_LIMITS.copy)
      .optional()
      .describe(
        'What to say when the source answered and held nothing, e.g. "Nothing is waiting in ' +
          'intake." Omit it to take the built-in wording.',
      ),
    unavailableCopy: limitedText()
      .max(TEXT_LIMITS.copy)
      .optional()
      .describe(
        'What to say when the source could not be read, e.g. "We could not check the intake ' +
          'folder just now." Say what was not read; never imply it was empty.',
      ),
    unwiredCopy: limitedText()
      .max(TEXT_LIMITS.copy)
      .optional()
      .describe(
        'What to say when nothing is connected to this reading yet. Never an error — nothing ' +
          'has failed, it simply is not built or connected here.',
      ),
    actionLabel: limitedText()
      .max(TEXT_LIMITS.actionLabel)
      .optional()
      .describe(
        'The words on the one control that changes this, e.g. "Open the intake folder". Omit ' +
          'it when there is genuinely nothing a person can do from here.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to show the reading itself.'),
  }),
  elementProperties: [
    { name: 'status', kind: 'string' },
    { name: 'value', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'emptyCopy', kind: 'string' },
    { name: 'unavailableCopy', kind: 'string' },
    { name: 'unwiredCopy', kind: 'string' },
    { name: 'actionLabel', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ActionActivated: {
      browserName: 'aui-honest-state-action-activated',
      description: 'Report that a person pressed the one control this reading offered.',
      detail: z.object({
        actionLabel: limitedText()
          .max(TEXT_LIMITS.actionLabel)
          .describe('The label of the control that was pressed.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'value', 'label', 'note', 'action', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      status: 'unavailable',
      value: '12',
      label: 'Files waiting in intake',
      emptyCopy: 'Nothing is waiting in intake.',
      unavailableCopy:
        'We could not check your intake folder just now, so nothing was counted.',
      unwiredCopy: 'Once your workspace is connected, what is waiting shows up here.',
      actionLabel: 'Open the intake folder',
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-honest-state
      status=${String(props.status ?? 'unwired')}
      value=${String(props.value ?? '')}
      label=${String(props.label ?? '')}
      empty-copy=${String(props.emptyCopy ?? '')}
      unavailable-copy=${String(props.unavailableCopy ?? '')}
      unwired-copy=${String(props.unwiredCopy ?? '')}
      action-label=${String(props.actionLabel ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-honest-state-action-activated=${(event: Event) =>
        dispatch?.((event as CustomEvent).detail)}
    ></aui-honest-state>
  `,
});

registerComponent(HonestStateEntry);
