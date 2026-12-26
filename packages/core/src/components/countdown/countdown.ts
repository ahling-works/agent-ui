import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { instant, limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { formatDate, formatMessage, formatNumber, getLocaleContext, type LocaleContext } from '../../localization.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './countdown.css?inline';

const STATE_COPY = {
  loading: { title: 'Checking the time left' },
  streaming: { title: 'The end time is still being worked out', detail: 'The time shown may change.' },
  empty: {
    title: 'No end time set',
    detail: 'There is nothing to count down to.',
    action: 'Set an end time',
  },
  error: {
    title: 'Could not work out the time left',
    detail: 'The end time is missing or is not a date and time with an offset.',
    action: 'Retry',
  },
  offline: {
    title: 'Counting to the last known end time',
    detail: 'The connection dropped, so a change to it would not show here.',
    action: 'Reconnect',
  },
  ready: { title: 'Time left' },
} as const satisfies SurfaceStateCopy;

export const COUNTDOWN_LIMITS = Object.freeze({ label: 160, elapsedLabel: 160 });

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
/** The time left at which it is said aloud. Between these, a screen reader is left alone. */
const SPOKEN_AT = [10 * MINUTE, MINUTE, 0] as const;

const UNITS = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
  ['second', 1],
] as const;

type Unit = (typeof UNITS)[number][0];

/** What the elapsed event carries. */
export type CountdownElapsedDetail = {
  readonly target: string;
  readonly alreadyPassed: boolean;
};

const propsSchema = z.object({
  label: limitedText().trim().min(1).max(COUNTDOWN_LIMITS.label).describe('What happens at the end, such as "Voting closes".'),
  target: instant('The instant to count down to: an ISO 8601 date and time with an offset, such as "2026-05-01T09:00:00Z".'),
  elapsedLabel: limitedText()
    .max(COUNTDOWN_LIMITS.elapsedLabel)
    .optional()
    .describe('What to show in place of the time once it has run out, such as "Voting has closed". Defaults to "Time is up".'),
  variant: z
    .enum(['stacked', 'inline'])
    .optional()
    .describe('"stacked" puts the time left on its own large line, the default. "inline" keeps everything on one line of body text.'),
  state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Use "ready" once the end time is known.'),
});

/** `+0200` is accepted by the schema and by not every browser's parser. */
function instantMs(value: string): number {
  return Date.parse(value.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
}

/** Whole seconds left, rounded up, so it reads zero only when the time has come. */
const secondsLeft = (ms: number): number => Math.max(0, Math.ceil(ms / SECOND));

/** The largest unit that fits and the one below it. */
function twoUnits(seconds: number): (readonly [Unit, number])[] {
  const found = UNITS.findIndex(([, size]) => seconds >= size);
  const at = found < 0 ? UNITS.length - 1 : found;
  let rest = seconds;
  return UNITS.slice(at, at + 2).map(([unit, size]) => {
    const amount = Math.floor(rest / size);
    rest -= amount * size;
    return [unit, amount] as const;
  });
}

function formatUnits(units: readonly (readonly [Unit, number])[], context: LocaleContext, unitDisplay: 'short' | 'long'): string {
  const parts = units.map(([unit, amount]) => formatNumber(amount, context, { style: 'unit', unit, unitDisplay }));
  return new Intl.ListFormat(context.locale, { type: 'unit', style: 'narrow' }).format(parts);
}

/**
 * The time left until an instant.
 *
 * Every tick reads the clock again rather than counting ticks, so a tab that
 * slept shows the right time as soon as it wakes. The end is reported once for
 * each target, however often the host renders it again.
 */
@customElement('aui-countdown')
export class Countdown extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What happens at the end. */
  @property({ type: String }) accessor label = '';
  /** The instant to count down to, with an offset. */
  @property({ type: String }) accessor target = '';
  @property({ type: String, attribute: 'elapsed-label' }) accessor elapsedLabel = '';
  @property({ type: String, reflect: true }) accessor variant: 'stacked' | 'inline' = 'stacked';

  @state() private accessor announcement = '';

  private valid = false;
  private targetMs = Number.NaN;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waking: AbortController | undefined;
  /** The seconds on screen, so a tick that changes nothing renders nothing. */
  private drawnSeconds = -1;
  /** Time left at the last look at this target, or undefined before the first. */
  private lastLeft: number | undefined;
  /** Targets whose end has been reported. */
  private readonly reported = new Set<number>();

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready' && supplied !== 'streaming' && supplied !== 'offline') return supplied;
    return this.valid ? supplied : 'error';
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /** The end time does not depend on the connection, so the count goes on. */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  private get counting(): boolean {
    const kind = this.stateKind;
    return this.isConnected && (kind === 'ready' || kind === 'offline' || kind === 'streaming');
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // A sleeping tab's timers run late or not at all. Look again on waking.
    this.waking = new AbortController();
    this.ownerDocument.addEventListener('visibilitychange', this.look, { signal: this.waking.signal });
    if (this.hasUpdated) this.look();
  }

  override disconnectedCallback(): void {
    clearTimeout(this.timer);
    this.waking?.abort();
    this.waking = undefined;
    super.disconnectedCallback();
  }

  protected override willUpdate(): void {
    const { label, target, variant } = this;
    const accepted = propsSchema.safeParse({ label, target, variant, elapsedLabel: this.elapsedLabel || undefined, state: 'ready' }).success;
    const next = accepted ? instantMs(target) : Number.NaN;
    // The schema reads the shape of an instant; `+99:00` has the shape and is no time.
    this.valid = Number.isFinite(next);
    // The same instant written another way is the same target.
    if (!this.valid || next === this.targetMs) return;
    this.targetMs = next;
    this.lastLeft = undefined;
    this.announcement = '';
  }

  protected override updated(): void {
    this.look();
  }

  /** Read the clock, then draw, say and report whatever has become true. */
  private readonly look = (): void => {
    clearTimeout(this.timer);
    if (!this.counting) return;
    const left = this.targetMs - Date.now();
    const before = this.lastLeft;
    // Wake when the drawn second changes, not a second after whenever this ran.
    if (left > 0) this.timer = setTimeout(this.look, left % SECOND || SECOND);
    if (secondsLeft(left) !== this.drawnSeconds) this.requestUpdate();
    // The target may still change, so its end is not yet something to say or report.
    if (this.stateKind === 'streaming') {
      this.lastLeft ??= left;
      return;
    }
    this.lastLeft = left;
    if (before !== undefined && SPOKEN_AT.some((mark) => before > mark && left <= mark)) this.announcement = this.spoken(left);
    if (left > 0 || this.reported.has(this.targetMs)) return;
    this.reported.add(this.targetMs);
    this.dispatchEvent(
      new CustomEvent<CountdownElapsedDetail>('aui-countdown-elapsed', {
        detail: { target: this.target, alreadyPassed: before === undefined || before <= 0 },
        bubbles: true,
        composed: true,
      }),
    );
  };

  private endText(context: LocaleContext): string {
    return this.elapsedLabel.trim() || formatMessage(context, 'countdown.elapsed', 'Time is up');
  }

  /** Whole minutes while there are any: nobody needs the seconds read out. */
  private spoken(left: number): string {
    const context = getLocaleContext(this);
    const seconds = secondsLeft(left);
    if (seconds === 0) {
      return formatMessage(context, 'countdown.announce.elapsed', '{label}: {end}', { label: this.label, end: this.endText(context) });
    }
    const unit = seconds < 60 ? (['second', seconds] as const) : (['minute', Math.round(seconds / 60)] as const);
    return formatMessage(context, 'countdown.announce.left', '{label}: {time} left', {
      label: this.label,
      time: formatUnits([unit], context, 'long'),
    });
  }

  /** The end in the reader's locale and time zone, with the year only when it is not this one. */
  private absolute(context: LocaleContext): string {
    const year = (at: number) => formatDate(at, context, { year: 'numeric' });
    return formatDate(this.targetMs, context, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
      ...(year(this.targetMs) === year(Date.now()) ? {} : { year: 'numeric' }),
      ...(this.targetMs % MINUTE === 0 ? {} : { second: '2-digit' }),
    });
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    // Under `loading` this is a hidden spacer, drawn before there is a target.
    const known = Number.isFinite(this.targetMs);
    const seconds = known ? secondsLeft(this.targetMs - Date.now()) : 0;
    this.drawnSeconds = seconds;
    const elapsed = known && seconds === 0;
    return html`<div class="root" part="root" ?data-elapsed=${elapsed}>
      <span class="label" part="label" id="label" dir="auto">${this.label}</span>
      <span class="remaining" part="remaining" role="timer" aria-labelledby="label" dir="auto"
        >${elapsed ? this.endText(context) : known ? formatUnits(twoUnits(seconds), context, 'short') : '\u00a0'}</span
      >
      <time class="target" part="target" datetime=${known ? new Date(this.targetMs).toISOString() : nothing} dir="auto"
        >${known ? this.absolute(context) : '\u00a0'}</time
      >
      ${this.announcesStateTransitions
        ? html`<span class="visually-hidden" part="announcer" aria-live="polite" aria-atomic="true">${this.announcement}</span>`
        : nothing}
    </div>`;
  }

  protected override renderLoading(): TemplateResult {
    return this.variant === 'inline'
      ? html`<span class="sk-line"></span>`
      : html`<span class="sk-line"></span><span class="sk-block"></span><span class="sk-line"></span>`;
  }
}

export const CountdownEntry = defineComponent({
  name: 'Countdown',
  tagName: 'aui-countdown',
  description:
    'Show how long is left until a known instant, with the date and time it falls on, and report once when it ' +
    'arrives. Pass target as a date and time with an offset. The element keeps its own time from the clock of ' +
    'the device, so do not send a new target every second. It shows the time left; the host decides what ' +
    'happens at the end and must enforce any deadline itself.',
  whenToUse: 'Use it when a person is waiting for, or working against, a moment that is known exactly.',
  doNotUse:
    'Do not use it for work whose end is a guess (Progress or ActivityLine), for a past or planned event with no ' +
    'need to watch the clock (Timeline or Text), or to choose a date or length of time (DateDurationInput).',
  alternatives: ['Progress', 'ActivityLine', 'Timeline', 'DateDurationInput'],
  props: propsSchema,
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'target', kind: 'string' },
    { name: 'elapsedLabel', kind: 'string' },
    { name: 'variant', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Elapsed: {
      browserName: 'aui-countdown-elapsed',
      description: 'Report, once for each target, that the time has run out.',
      detail: z.object({
        target: z.string().describe('The target that was reached, as the host passed it.'),
        alreadyPassed: z.boolean().describe('Whether the target was already in the past when this element first saw it.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'remaining', 'target', 'announcer', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Voting has ended',
      // Past on purpose: a preview is compared between runs, and a count that
      // is still running never draws the same thing twice.
      target: '2026-01-15T17:00:00Z',
      elapsedLabel: 'The poll is closed',
      variant: 'stacked',
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-countdown
      label=${String(props.label ?? '')}
      target=${String(props.target ?? '')}
      elapsed-label=${String(props.elapsedLabel ?? '')}
      variant=${String(props.variant ?? 'stacked')}
      state=${String(props.state ?? 'ready')}
      @aui-countdown-elapsed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-countdown>
  `,
});

registerComponent(CountdownEntry);
