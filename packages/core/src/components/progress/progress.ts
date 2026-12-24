import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import styles from './progress.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this measure ready' },
  streaming: {
    title: 'How far along this is is still arriving',
    detail: 'The first reading has not landed yet.',
  },
  empty: {
    title: 'Nothing is being measured',
    detail: 'No work on this surface reports how far along it is.',
    action: 'Start the work',
  },
  error: {
    title: 'Could not show this measure',
    detail: 'It arrived with nothing to say what is being measured.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while measuring',
    detail: 'The last reading received may already be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Progress' },
} as const satisfies SurfaceStateCopy;

/** The shared small/medium/large ladder, as one recipe axis. */
export const PROGRESS_SIZES = ['sm', 'md', 'lg'] as const;

export type ProgressSize = (typeof PROGRESS_SIZES)[number];

/** Which colour role the measure speaks in. */
export const PROGRESS_TONES = ['neutral', 'primary', 'success', 'warning', 'danger'] as const;

export type ProgressTone = (typeof PROGRESS_TONES)[number];

/** Long enough for a specific measure, bounded so malformed payloads cannot fill the DOM. */
export const PROGRESS_LABEL_LIMIT = 160;

function isBoundedLabel(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= PROGRESS_LABEL_LIMIT;
}

/** What a bar reports when it is running but cannot say how far along it is. */
/**
 * How far along one piece of work is — or that it is running and nobody knows.
 *
 * ### Indeterminate is a value this component holds, not one it is missing
 *
 * Measured 2026-08-18 in `wagonworks-installer`: seven divergent renderings of
 * one journey, and the recurring defect was not the geometry — it was that
 * every one of them still claimed a number when it had none. A
 * `role="progressbar"` carrying `aria-valuenow="0"` while it means "unknown"
 * is a lie a screen reader repeats every time focus passes it, and the person
 * hears a job stuck at nothing.
 *
 * So `value` is nullable, and when it is null this element does not render
 * `aria-valuenow` **at all** — the ARIA-defined spelling of an indeterminate
 * progressbar. Omission on its own is silent, though: a reader that finds no
 * value simply says nothing about progress. `aria-valuetext` carries the words
 * instead ("Still working, how much is left is unknown"), so the honest
 * reading is spoken rather than merely not-lied-about.
 *
 * ### Why `label` is required
 *
 * The same rule `aui-spinner` and `aui-button` apply. `progressbar` takes
 * its accessible name from the author only — never from its contents — so a
 * bar with no label has no name at all, and a reader announces a bare
 * percentage attached to nothing. An empty label is therefore the `error`
 * state, not a smaller feature.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). It reports nothing and owns no control: it states how far
 * along something is, it is not a place to stop it.
 */
@customElement('aui-progress')
export class Progress extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What is being measured. The bar's accessible name, and shown above it. */
  @property({ type: String }) accessor label = '';

  /**
   * How far along the work is, or `null` when that is genuinely not known.
   *
   * Nullable on purpose — see the class comment. Anything that is not a finite
   * number (null, undefined, NaN) is read as indeterminate rather than as
   * zero: a bar that cannot compute its own position has not thereby
   * discovered that it is at the start.
   */
  @property({ type: Number }) accessor value: number | null = null;

  /** What counts as finished. */
  @property({ type: Number }) accessor max = 100;

  /** How thick the bar is, on the shared small/medium/large ladder. */
  @property({ type: String, reflect: true }) accessor size: ProgressSize = 'md';

  /** Which colour role the measure speaks in. */
  @property({ type: String, reflect: true }) accessor tone: ProgressTone = 'neutral';

  /** Whether to print the percentage beside the label. */
  @property({ type: Boolean }) accessor showValue = false;

  /**
   * The ceiling actually used.
   *
   * A max of zero, a negative one, or one that is not a number at all would
   * make every percentage below `Infinity` or `NaN`, so the bar falls back to
   * the conventional 100 rather than drawing a fill of undefined width.
   * `aria-valuemax` reports this same number, never the raw prop, so the
   * picture and the announcement cannot disagree about what finished means.
   */
  private get ceiling(): number {
    return Number.isFinite(this.max) && this.max > 0 ? this.max : 100;
  }

  /**
   * Whether this bar has a position at all.
   *
   * `null`, `undefined` and `NaN` all mean the same thing here — nobody knows
   * — and collapsing them into one predicate is what keeps a single `if` from
   * drifting into three different renderings of the same unknown.
   */
  private get indeterminate(): boolean {
    return this.value === null || this.value === undefined || !Number.isFinite(this.value);
  }

  /** The value clamped into the track, so a stray number cannot overdraw it. */
  private get clamped(): number {
    return Math.min(Math.max(this.value as number, 0), this.ceiling);
  }

  private get percent(): number {
    return Math.round((this.clamped / this.ceiling) * 100);
  }

  protected override willUpdate(): void {
    // An unrecognised size matches no `:host([size='...'])` rule and leaves the
    // track at zero height — a bar that announces correctly and cannot be
    // seen. Fixed here rather than in render so the reflected attribute a
    // consumer's own `::part(track)` rules see is the size actually drawn. Lit
    // allows a reactive property to be changed in `willUpdate` without
    // scheduling a further update.
    if (!PROGRESS_SIZES.includes(this.size)) this.size = 'md';
    if (!PROGRESS_TONES.includes(this.tone)) this.tone = 'neutral';
    // `data-palette` rather than one `:host([tone='...'])` rule per tone:
    // root.css maps the attribute to the eight --aui-palette-* roles and
    // custom properties inherit through every shadow boundary, so this
    // stylesheet is authored once and never learns which palette it got.
    this.setAttribute('data-palette', this.tone);
    // The one piece of state the stylesheet cannot read off a prop, because
    // "indeterminate" is three different prop values meaning one thing.
    this.toggleAttribute('data-indeterminate', this.indeterminate);
  }

  /**
   * A measure with no words is a measure nobody can name.
   *
   * `progressbar` has `nameFrom: author` — its contents are never its name —
   * so an empty label leaves a widget a reader can only call "progress bar",
   * with a percentage attached to nothing.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && !isBoundedLabel(this.label) ? 'error' : kind;
  }

  /** The shape of its own label row and its track, stacked the same way. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-line"></span>`;
  }

  /**
   * A measure that grew 52px the moment it started loading would move the
   * thing it measures. The arrival states keep the bar's own box
   * (`docs/components/states.md`, "Reserved size"): `renderReady` draws an
   * indeterminate bar from a blank label, which is the honest shape of a
   * reading that has not landed.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const indeterminate = this.indeterminate;
    const context = this.locale.context;
    // The three ARIA decisions sit together so they cannot drift apart:
    //
    //  - `aria-valuenow` is OMITTED when indeterminate (`nothing` removes the
    //    attribute rather than writing "undefined"), the ARIA-defined way to
    //    say the position is unknown.
    //  - `aria-valuetext` then says so in words, because omission alone is
    //    silence — a reader with no value announces no progress at all.
    //  - `aria-labelledby` points at the visible label rather than duplicating
    //    it into an `aria-label`, so the words a sighted person reads and the
    //    words a reader hears are literally the same node.
    // The bar is drawn for `ready` and, as the spacer under the reserved
    // arrival states, for `loading` and `streaming`. It is NOT kept under
    // `offline` (`keepsContentWhenOffline` stays false), so offline shows the
    // designed notice ALONE: the last percent this bar was given is not
    // surfaced, and the copy is written for that. An earlier commit message
    // described this component as already promising the last reading it
    // received; it does not, and never has. Keeping the figure under offline
    // would be a design decision to take deliberately here, not something to
    // infer from that message.
    return html`
      <div class="root" part="root">
        <div class="head">
          <span class="label" part="label" id="progress-label" dir="auto">${isBoundedLabel(this.label) ? this.label : ''}</span>
          ${this.showValue && !indeterminate
            ? html`<span class="value" part="value">${formatMessage(
                context,
                'progress.percent',
                '{percent}%',
                { percent: this.percent },
              )}</span>`
            : nothing}
        </div>
        <div
          class="track"
          part="track"
          role="progressbar"
          aria-labelledby="progress-label"
          aria-valuemin="0"
          aria-valuemax=${this.ceiling}
          aria-valuenow=${indeterminate ? nothing : this.clamped}
          aria-valuetext=${indeterminate
            ? formatMessage(
                context,
                'progress.unknownExtent',
                'Still working, how much is left is unknown',
              )
            : nothing}
        >
          <div
            class="indicator"
            part="indicator"
            style=${indeterminate ? nothing : `inline-size:${this.percent}%`}
          ></div>
        </div>
      </div>
    `;
  }
}

export const ProgressEntry = defineComponent({
  name: 'Progress',
  tagName: 'aui-progress',
  description:
    'Say how far along one piece of work is, and name the work. Set value to the amount ' +
    'done and max to what counts as finished; leave value null when the work is running but ' +
    'nobody can say how much is left — the bar then reports itself as indeterminate instead ' +
    'of claiming zero, which is the most common way a progress bar lies. Always give it a ' +
    'label describing the work — "Copying your SharePoint files", not "Loading" — because a ' +
    'progress bar takes its name only from that label. Turn showValue on when the exact ' +
    'figure matters, and use tone "warning" or "danger" when the number itself is bad news. ' +
    'If nothing is being counted at all, use a Spinner instead.',
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(PROGRESS_LABEL_LIMIT)
      .describe(
        'What is being measured, e.g. "Copying your SharePoint files". Shown above the bar ' +
          `and read aloud as its name. Maximum ${PROGRESS_LABEL_LIMIT} characters.`,
      ),
    value: z
      .number()
      .finite()
      .nullable()
      .optional()
      .describe(
        'How much of the work is done, on the same scale as max. Pass null (or leave it ' +
          'out) when that is genuinely unknown: the bar then announces itself as ' +
          'indeterminate rather than reporting zero. Defaults to null.',
      ),
    max: z
      .number()
      .finite()
      .positive()
      .optional()
      .describe(
        'What counts as finished, e.g. 100 for a percentage or 12 for a file count. ' +
          'Must be finite and greater than zero. Defaults to 100.',
      ),
    size: z
      .enum(PROGRESS_SIZES)
      .optional()
      .describe(
        'How thick the bar is: "sm" inside dense chrome, "md" inside a card, "lg" for a ' +
          'whole surface. Defaults to "md".',
      ),
    tone: z
      .enum(PROGRESS_TONES)
      .optional()
      .describe(
        'Which colour role the measure speaks in. Use "danger" when the figure itself is ' +
          'bad news, e.g. storage running out. Defaults to "neutral".',
      ),
    showValue: z
      .boolean()
      .optional()
      .describe(
        'Whether to print the percentage beside the label. It is hidden while the bar is ' +
          'indeterminate, because there is no figure to print. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" while the work is running.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'value', kind: 'number' },
    { name: 'max', kind: 'number' },
    { name: 'size', kind: 'string' },
    { name: 'tone', kind: 'string' },
    { name: 'showValue', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'label', 'track', 'indicator', 'value', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Copying your SharePoint files',
      value: 43,
      max: 100,
      size: 'md',
      tone: 'primary',
      showValue: true,
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-progress
      label=${String(props.label ?? '')}
      .value=${typeof props.value === 'number' ? props.value : null}
      .max=${Number(props.max ?? 100)}
      size=${String(props.size ?? 'md')}
      tone=${String(props.tone ?? 'neutral')}
      ?showValue=${props.showValue === true}
      state=${String(props.state ?? 'ready')}
    ></aui-progress>
  `,
});

registerComponent(ProgressEntry);
