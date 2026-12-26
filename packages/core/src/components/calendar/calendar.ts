import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { html as staticHtml } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { focusIsNowhere, whenPersonMoves } from '../../controllers/person-moved.js';
import { DEFAULT_HEADING_LEVEL, HEADING_LEVELS, headingTag, type HeadingLevel } from '../../heading-level.js';
import { horizontalArrowStep } from '../../keyboard-navigation.js';
import { LocaleController } from '../../locale-controller.js';
import { formatMessage, formatNumber } from '../../localization.js';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import { SURFACE_STATES, type SurfaceState } from '../../states.js';
import {
  addDays, addMonths, addMonthsToDate, dayOfWeek, daysInMonth, isoDate, isoMonth, localeWeekStart, monthWeeks,
  parseIsoDate, parseIsoMonth, sameMonth, type CalendarDate, type CalendarMonth,
} from './calendar-dates.js';
import styles from './calendar.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the calendar' },
  streaming: { title: 'Dates are still arriving', detail: 'Marks and unavailable days fill in as they arrive.' },
  empty: { title: 'No month to show', detail: 'The calendar was given no month, selected date or today to open on.', action: 'Choose a month' },
  error: { title: 'Could not show this calendar', detail: 'A date is not a real calendar day, or the earliest date is after the latest.', action: 'Retry' },
  offline: { title: 'Availability may be out of date', detail: 'Reconnect before choosing a date.', action: 'Reconnect' },
  ready: { title: 'Calendar' },
} as const satisfies SurfaceStateCopy;

const SELECT_EVENT = 'aui-calendar-date-select-requested';
const MONTH_EVENT = 'aui-calendar-month-change-requested';

/** A year of single days is the most either list can usefully say. */
const MAX_DATES = 366;
const MIN_DATE: CalendarDate = { year: 1, month: 1, day: 1 };
const MAX_DATE: CalendarDate = { year: 9999, month: 12, day: 31 };

// Each text names its shape as a pattern too, so a JSON Schema reader sees it; the refinement then
// rejects what a pattern cannot, such as 2026-02-30.
const isoDateText = () => limitedText().max(10).regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => parseIsoDate(value) !== undefined, {
  message: 'Use a real calendar day as YYYY-MM-DD.',
});
/** The month to show: YYYY-MM, or any day in it. */
function parseShownMonth(value: unknown): CalendarMonth | undefined {
  const month = parseIsoMonth(value) ?? parseIsoDate(value);
  return month && { year: month.year, month: month.month };
}
const isoMonthText = limitedText().max(10).regex(/^\d{4}-\d{2}(-\d{2})?$/).refine((value) => parseShownMonth(value) !== undefined, {
  message: 'Use a month as YYYY-MM, or a real day in it as YYYY-MM-DD.',
});
const selectedDateText = limitedText().max(10).regex(/^(\d{4}-\d{2}-\d{2})?$/).refine((value) => value === '' || parseIsoDate(value) !== undefined, {
  message: 'Use a real calendar day as YYYY-MM-DD, or an empty string for no selection.',
});

const unavailableDateSchema = z.object({
  date: isoDateText().describe('The day that cannot be chosen, as YYYY-MM-DD.'),
  reason: limitedText().trim().min(1).max(120).optional().describe('Why, in a few words, e.g. "Office closed". Read out with the day.'),
});
const markedDateSchema = z.object({
  date: isoDateText().describe('The day to mark, as YYYY-MM-DD.'),
  label: limitedText().trim().min(1).max(80).describe('What the dot stands for, e.g. "2 meetings". Read out with the day.'),
});

export type CalendarUnavailableDate = z.infer<typeof unavailableDateSchema>;
export type CalendarMarkedDate = z.infer<typeof markedDateSchema>;

const dataProps = {
  value: selectedDateText.optional(),
  month: isoMonthText.optional(),
  today: isoDateText().optional(),
  min: isoDateText().optional(),
  max: isoDateText().optional(),
  unavailableDates: z.array(unavailableDateSchema).max(MAX_DATES).optional(),
  markedDates: z.array(markedDateSchema).max(MAX_DATES).optional(),
  weekStartsOn: wholeNumber().min(0).max(6).optional(),
};
const dataSchema = z.object(dataProps);

type Model = {
  readonly view: CalendarMonth | undefined;
  readonly value: string | undefined;
  readonly today: string | undefined;
  readonly min: string | undefined;
  readonly max: string | undefined;
  readonly weekStartsOn: number | undefined;
  readonly unavailable: ReadonlyMap<string, string | undefined>;
  readonly marked: ReadonlyMap<string, string>;
};

type Formats = Record<'heading' | 'day' | 'note' | 'weekday' | 'weekdayLong', Intl.DateTimeFormat> & { locale: string };

/** A `Date` for FORMATTING only, built in UTC so the authored day survives every offset and every year. */
function utcDate({ year, month, day }: CalendarDate): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

const blank = (value: string | null | undefined) => (value == null || value === '' ? undefined : value);

/**
 * One month as a grid of days, for choosing a single date.
 *
 * The WAI-ARIA Authoring Practices date-picker grid without its dialog: a
 * labelled grid with one tab stop, arrow keys by day and week, Home and End to
 * the ends of the week, Page Up and Page Down by month, with Shift by year.
 *
 * ### Requests, not decisions
 *
 * `value` and `month` belong to the host. Pressing a day asks for it with
 * `aui-calendar-date-select-requested`; the buttons, and any key that leaves
 * the month shown, ask for another with `aui-calendar-month-change-requested`.
 * Neither changes what is drawn until the host passes the new prop back. Only
 * which day holds the tab stop is kept here, and a key that crossed into
 * another month lands its focus there once the host shows that month.
 *
 * ### Why `today` is a prop
 *
 * Reading the clock would make the same props draw differently tomorrow, and
 * differently on a machine west of UTC tonight. The host knows whose today it
 * is; without one, no day is marked as today.
 */
@customElement('aui-calendar')
export class Calendar extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name of the calendar, e.g. "Start date". */
  @property({ type: String }) accessor label = '';

  /** The selected day as YYYY-MM-DD, or empty. Host-controlled. */
  @property({ type: String }) accessor value: string | null = '';

  /** The month shown as YYYY-MM; a day in it is accepted too. Falls back to the month of `value`, then of `today`. */
  @property({ type: String }) accessor month: string | null = '';

  /** The host's current day as YYYY-MM-DD. The calendar never reads the clock. */
  @property({ type: String }) accessor today: string | null = '';

  /** The earliest day that can be chosen. */
  @property({ type: String }) accessor min: string | null = '';

  /** The latest day that can be chosen. */
  @property({ type: String }) accessor max: string | null = '';

  /** Days that cannot be chosen, each with an optional reason. */
  @property({ attribute: false }) accessor unavailableDates: readonly CalendarUnavailableDate[] | undefined;

  /** Days drawn with a dot, each with the words the dot stands for. */
  @property({ attribute: false }) accessor markedDates: readonly CalendarMarkedDate[] | undefined;

  /** First column of the week, 0 (Sunday) to 6. The locale decides when omitted. */
  @property({ type: Number, attribute: 'week-starts-on' }) accessor weekStartsOn: number | null | undefined;

  /** Which heading tag the month and year are rendered as. */
  @property({ type: String, attribute: 'heading-level' }) accessor headingLevel: HeadingLevel = DEFAULT_HEADING_LEVEL;

  /** Make the days and the month buttons inert. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** The day holding the tab stop. Interface state only: never the selection. */
  @state() private accessor focusDate: CalendarDate | undefined;
  @state() private accessor hoverDate: string | undefined;

  private readonly locale = new LocaleController(this);
  private model: Model | undefined;
  private formats: Formats | undefined;
  /** Where focus lands if the host shows the month a key asked for. */
  private pendingFocus: CalendarDate | undefined;
  /** The month on screen when that key was pressed; any third month is the host's own choice. */
  private requestedFrom: CalendarMonth | undefined;
  /** Set while focus, dropped by days going inert, still belongs to the day that key was pressed on. */
  private stopAwaiting: (() => void) | undefined;
  private refocus = false;

  protected override willUpdate(): void {
    this.model = this.readModel();
    const view = this.model?.view;
    // A month that changes under a still pointer sends no leave event.
    if (this.hoverDate && view && !this.hoverDate.startsWith(isoMonth(view))) this.hoverDate = undefined;
    if (!this.pendingFocus) return;
    if (view && sameMonth(this.pendingFocus, view)) {
      // The days are inert while loading and cannot take focus yet.
      if (this.stateKind === 'loading') return;
      this.holdFocus(this.pendingFocus);
      this.refocus = this.dayFocused || (this.stopAwaiting !== undefined && focusIsNowhere(this.ownerDocument));
      this.forgetRequest();
    } else if (!view || !sameMonth(view, this.requestedFrom ?? view)) {
      this.forgetRequest();
    }
  }

  override disconnectedCallback(): void {
    this.forgetRequest();
    super.disconnectedCallback();
  }

  private forgetRequest(): void {
    this.pendingFocus = undefined;
    this.stopAwaiting?.();
    this.stopAwaiting = undefined;
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (!this.refocus) return;
    this.refocus = false;
    this.focusDay();
  }

  private get dayFocused(): boolean {
    return this.renderRoot instanceof ShadowRoot && this.renderRoot.activeElement?.matches('[role="gridcell"]') === true;
  }

  private readModel(): Model | undefined {
    const parsed = dataSchema.safeParse({
      value: this.value ?? '', month: blank(this.month), today: blank(this.today), min: blank(this.min), max: blank(this.max),
      unavailableDates: this.unavailableDates ?? undefined, markedDates: this.markedDates ?? undefined,
      weekStartsOn: this.weekStartsOn ?? undefined,
    });
    if (!parsed.success) return undefined;
    const { min, max, today, month, unavailableDates = [], markedDates = [] } = parsed.data;
    if (min && max && min > max) return undefined;
    const value = blank(parsed.data.value);
    const marked = new Map<string, string>();
    for (const { date, label } of markedDates) marked.set(date, marked.has(date) ? `${marked.get(date)}, ${label}` : label);
    return {
      view: parseShownMonth(month) ?? parseIsoDate(value) ?? parseIsoDate(today),
      value, today, min, max, weekStartsOn: parsed.data.weekStartsOn,
      unavailable: new Map(unavailableDates.map(({ date, reason }) => [date, reason])),
      marked,
    };
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error' || !this.model) return 'error';
    if (supplied !== 'ready') return supplied;
    if (this.label.trim() === '') return 'error';
    return this.model.view ? 'ready' : 'empty';
  }

  /** Loading and streaming keep the month's box, so arriving dates never move the page. */
  protected override get reservesReadyBox(): boolean { return true; }

  /** The last known month stays readable under the warning; its days are inert. */
  protected override get keepsContentWhenOffline(): boolean { return this.model?.view !== undefined; }

  /** The heading row over the block of weeks. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span
      ><span class="sk-circle"></span></span><span class="sk-block"></span>`;
  }

  override focus(options?: FocusOptions): void {
    this.renderRoot.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')?.focus(options);
  }

  private t(key: string, fallback: string, values?: Record<string, string | number>): string {
    return formatMessage(this.locale.context, `calendar.${key}`, fallback, values);
  }

  private get blocked(): boolean {
    return this.disabled || this.stateKind !== 'ready';
  }

  private get weekStart(): number {
    return this.model?.weekStartsOn ?? localeWeekStart(this.locale.context.locale);
  }

  private get formatters(): Formats {
    const { locale } = this.locale.context;
    if (this.formats?.locale === locale) return this.formats;
    // Gregorian whatever the locale prefers: the grid's days are, and a heading in another calendar would contradict them.
    const utc = { timeZone: 'UTC', calendar: 'gregory' } as const;
    this.formats = {
      locale,
      heading: new Intl.DateTimeFormat(locale, { ...utc, month: 'long', year: 'numeric' }),
      day: new Intl.DateTimeFormat(locale, { ...utc, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
      note: new Intl.DateTimeFormat(locale, { ...utc, month: 'short', day: 'numeric' }),
      weekday: new Intl.DateTimeFormat(locale, { ...utc, weekday: 'short' }),
      weekdayLong: new Intl.DateTimeFormat(locale, { ...utc, weekday: 'long' }),
    };
    return this.formats;
  }

  /** The one day in the tab order: the last one focused, else the selection, else today, else the first. */
  private rovingDate(view: CalendarMonth): CalendarDate {
    const candidates = [this.focusDate, parseIsoDate(this.model?.value), parseIsoDate(this.model?.today)];
    return candidates.find((date) => date && sameMonth(date, view)) ?? { ...view, day: 1 };
  }

  /** Why this day cannot be chosen, in words, or undefined when it can. */
  private refusal(iso: string): string | undefined {
    const model = this.model!;
    if (model.min && iso < model.min) return this.t('beforeMin', 'Before the earliest date allowed');
    if (model.max && iso > model.max) return this.t('afterMax', 'After the latest date allowed');
    if (!model.unavailable.has(iso)) return undefined;
    return model.unavailable.get(iso) ?? this.t('unavailable', 'Unavailable');
  }

  private monthAllowed(month: CalendarMonth): boolean {
    if (month.year < MIN_DATE.year || month.year > MAX_DATE.year) return false;
    const { min, max } = this.model!;
    const first = isoDate({ ...month, day: 1 });
    const last = isoDate({ ...month, day: daysInMonth(month.year, month.month) });
    return !(min && last < min) && !(max && first > max);
  }

  private requestMonth(month: CalendarMonth, focus?: CalendarDate): void {
    if (this.blocked || !this.model?.view || !this.monthAllowed(month)) return;
    this.forgetRequest();
    this.pendingFocus = focus;
    this.requestedFrom = this.model.view;
    if (focus && this.dayFocused) this.stopAwaiting = whenPersonMoves(this.ownerDocument, () => { this.stopAwaiting = undefined; });
    this.dispatchEvent(new CustomEvent(MONTH_EVENT, { detail: { month: isoMonth(month) }, bubbles: true, composed: true }));
  }

  private requestDate(date: CalendarDate): void {
    const iso = isoDate(date);
    this.holdFocus(date);
    if (this.blocked || this.refusal(iso) !== undefined) return;
    this.dispatchEvent(new CustomEvent(SELECT_EVENT, { detail: { date: iso }, bubbles: true, composed: true }));
  }

  /** Keeps a key inside the dates the host allows, so focus cannot walk off into months of disabled days. */
  private clamp(date: CalendarDate): CalendarDate {
    const { min, max } = this.model!;
    const low = parseIsoDate(min) ?? MIN_DATE;
    const high = parseIsoDate(max) ?? MAX_DATE;
    const iso = date.year < 1 ? '' : date.year > 9999 ? '~' : isoDate(date);
    if (iso < isoDate(low)) return low;
    return iso > isoDate(high) ? high : date;
  }

  private moveFocus(view: CalendarMonth, from: CalendarDate, target: CalendarDate): void {
    const next = this.clamp(target);
    if (isoDate(next) === isoDate(from)) return;
    if (!sameMonth(next, view)) {
      this.requestMonth(next, next);
      return;
    }
    this.holdFocus(next);
    this.refocus = true;
  }

  /** Moves the tab stop, without a render when it is already there. */
  private holdFocus(date: CalendarDate): void {
    if (!this.focusDate || isoDate(this.focusDate) !== isoDate(date)) this.focusDate = date;
  }

  private focusDay(): void {
    this.renderRoot.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')?.focus();
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    const view = this.model?.view;
    if (!view || event.altKey || event.metaKey || event.ctrlKey) return;
    const from = this.rovingDate(view);
    const column = (dayOfWeek(from) - this.weekStart + 7) % 7;
    const horizontal = event.shiftKey ? null : horizontalArrowStep(this, event.key);
    let target: CalendarDate;
    if (horizontal !== null) target = addDays(from, horizontal);
    else if (event.key === 'PageDown' || event.key === 'PageUp') {
      target = addMonthsToDate(from, (event.key === 'PageDown' ? 1 : -1) * (event.shiftKey ? 12 : 1));
    } else if (event.shiftKey) return;
    else if (event.key === 'ArrowDown') target = addDays(from, 7);
    else if (event.key === 'ArrowUp') target = addDays(from, -7);
    else if (event.key === 'Home') target = addDays(from, -column);
    else if (event.key === 'End') target = addDays(from, 6 - column);
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.requestDate(from);
      return;
    } else return;
    event.preventDefault();
    this.moveFocus(view, from, target);
  };

  private renderDay(view: CalendarMonth, day: number, roving: string): TemplateResult {
    const model = this.model!;
    const date = { ...view, day };
    const iso = isoDate(date);
    const refusal = this.refusal(iso);
    const mark = model.marked.get(iso);
    const isToday = iso === model.today;
    const name = [
      this.formatters.day.format(utcDate(date)),
      isToday ? this.t('today', 'Today') : undefined, mark, refusal,
    ].filter(Boolean).join(', ');
    return html`<span role="gridcell" class="day" part="day" data-date=${iso} tabindex=${iso === roving ? 0 : -1}
      aria-label=${name} aria-selected=${String(iso === model.value)} aria-current=${isToday ? 'date' : nothing}
      aria-disabled=${this.blocked || refusal !== undefined ? 'true' : nothing}
      ?data-today=${isToday} ?data-selected=${iso === model.value} ?data-refused=${refusal !== undefined}
      ?data-unavailable=${model.unavailable.has(iso)}
      @click=${() => { this.requestDate(date); }} @focus=${() => { this.holdFocus(date); }}
      @pointerenter=${() => { this.hoverDate = iso; }} @pointerleave=${() => { this.hoverDate = undefined; }}
    ><span class="number" aria-hidden="true">${formatNumber(day, this.locale.context, { useGrouping: false })}</span
      >${mark === undefined ? nothing : html`<span class="dot" part="dot" aria-hidden="true"></span>`}</span>`;
  }

  /** The words behind the day under the pointer or the tab stop: a dot and a strike-through say nothing by themselves. */
  private dayNote(iso: string): string {
    const date = parseIsoDate(iso);
    const words = [this.model!.marked.get(iso), this.refusal(iso)].filter(Boolean).join(' · ');
    if (!date || words === '') return '';
    return `${this.formatters.note.format(utcDate(date))}: ${words}`;
  }

  private renderWeekdays(): TemplateResult {
    const { weekday, weekdayLong } = this.formatters;
    // 2023-01-01 was a Sunday, so day `1 + n` of that month is weekday `n`.
    return html`<div role="row" class="week weekdays">${Array.from({ length: 7 }, (_, column) => {
      const date = utcDate({ year: 2023, month: 1, day: 1 + ((this.weekStart + column) % 7) });
      return html`<span role="columnheader" class="weekday" part="weekday"
        ><span class="sr">${weekdayLong.format(date)}</span><span aria-hidden="true">${weekday.format(date)}</span></span>`;
    })}</div>`;
  }

  protected override renderReady(): TemplateResult {
    const view = this.model?.view;
    const blocked = this.blocked;
    const tag = headingTag(this.headingLevel);
    const roving = view ? isoDate(this.rovingDate(view)) : '';
    const previous = view ? addMonths(view, -1) : undefined;
    const next = view ? addMonths(view, 1) : undefined;
    const title = view ? this.formatters.heading.format(utcDate({ ...view, day: 1 })) : '';
    // An empty heading would still enter a reader's headings list, with nothing to read out.
    const heading = staticHtml`<${tag} id="heading" class="heading" part="heading" aria-live="polite"
      aria-hidden=${view ? nothing : 'true'}>${title}</${tag}>`;
    return html`<div class="root" part="root" role="group" aria-label=${this.label.trim() || nothing}>
      <div class="header" part="header">
        <button type="button" class="nav" part="previous" aria-label=${this.t('previousMonth', 'Previous month')}
          ?disabled=${blocked || !previous || !this.monthAllowed(previous)}
          @click=${() => { if (previous) this.requestMonth(previous); }}>${chevron}</button>
        ${heading}
        <button type="button" class="nav next" part="next" aria-label=${this.t('nextMonth', 'Next month')}
          ?disabled=${blocked || !next || !this.monthAllowed(next)}
          @click=${() => { if (next) this.requestMonth(next); }}>${chevron}</button>
      </div>
      <div role="grid" class="grid" part="grid" aria-labelledby="heading" @keydown=${this.onKey}>
        ${this.renderWeekdays()}
        ${view ? monthWeeks(view, this.weekStart).map((week) => html`<div role="row" class="week">
          ${week.map((day) => day === null
            ? html`<span role="gridcell" class="outside"></span>`
            : this.renderDay(view, day, roving))}
        </div>`) : nothing}
      </div>
      <p class="note" part="note" aria-hidden="true">${view ? this.dayNote(this.hoverDate ?? roving) : ''}</p>
    </div>`;
  }
}

const chevron = html`<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M10 3 5 8l5 5" fill="none"
  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const CalendarEntry = defineComponent({
  name: 'Calendar',
  tagName: 'aui-calendar',
  description:
    'Show one month as a grid of days so a person can choose a single date. Pass today as YYYY-MM-DD: the calendar never reads the clock. ' +
    'It is host-controlled: a pressed day arrives as a date-select request and a month change as a month-change request, and nothing moves until you pass value or month back. ' +
    'Days before min, after max or listed in unavailableDates cannot be chosen and say why; markedDates draw a dot with the words it stands for.',
  whenToUse: 'A person should see a whole month before choosing a day: a due date, a start date, a day to look at, with closed or busy days visible.',
  doNotUse: 'Do not use it for a time of day, a range, or a date the person already knows and can type. It chooses one day and books nothing.',
  alternatives: ['DateDurationInput', 'AvailabilityPicker', 'ScheduleGrid'],
  props: z.object({
    label: limitedText().trim().min(1).max(160).describe('Accessible name of the calendar, e.g. "Start date".'),
    value: dataProps.value.describe('The selected day as YYYY-MM-DD, or an empty string for none. Set it after you accept a date-select request.'),
    month: dataProps.month.describe('The month shown, as YYYY-MM (a YYYY-MM-DD day in it is accepted). Set it after a month-change request. Omit to show the month of value, else of today.'),
    today: dataProps.today.describe('The current day for this person as YYYY-MM-DD. It is outlined and named "Today". Omit and no day is marked.'),
    min: dataProps.min.describe('Earliest day that can be chosen, as YYYY-MM-DD. Earlier days are disabled and earlier months cannot be opened.'),
    max: dataProps.max.describe('Latest day that can be chosen, as YYYY-MM-DD. It must not be before min.'),
    unavailableDates: dataProps.unavailableDates.describe('Days inside the range that cannot be chosen, each with an optional short reason.'),
    markedDates: dataProps.markedDates.describe('Days to draw a dot on, each with a short label such as "2 meetings". A marked day can still be chosen.'),
    weekStartsOn: dataProps.weekStartsOn.describe('First column of the week: 0 is Sunday, 1 is Monday, up to 6. Omit to follow the locale.'),
    headingLevel: z.enum(HEADING_LEVELS).optional().describe('Heading tag for the month and year, "h1" to "h6". It sets the outline only. Defaults to "h2".'),
    disabled: z.boolean().optional().describe('Make the days and the month buttons inert while the host handles a request.'),
    state: z.enum(SURFACE_STATES).describe('Which designed state to render. Loading and streaming keep the month box; offline keeps the month visible but inert.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'value', kind: 'string' }, { name: 'month', kind: 'string' },
    { name: 'today', kind: 'string' }, { name: 'min', kind: 'string' }, { name: 'max', kind: 'string' },
    { name: 'unavailableDates', kind: 'json' }, { name: 'markedDates', kind: 'json' }, { name: 'weekStartsOn', kind: 'number' },
    { name: 'headingLevel', kind: 'string' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    DateSelectRequested: {
      browserName: SELECT_EVENT,
      description: 'Ask the host to select a day. Pass it back as value to show it selected.',
      detail: z.object({ date: z.string().describe('The requested day as YYYY-MM-DD.') }),
    },
    MonthChangeRequested: {
      browserName: MONTH_EVENT,
      description: 'Ask the host to show another month, from a month button or a key that left the month shown. Pass it back as month.',
      detail: z.object({ month: z.string().describe('The requested month as YYYY-MM.') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'header', 'previous', 'heading', 'next', 'grid', 'weekday', 'day', 'dot', 'note', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Start date', value: '2026-03-18', month: '2026-03', today: '2026-03-12', min: '2026-03-05', max: '2026-06-30',
      unavailableDates: [{ date: '2026-03-20', reason: 'Office closed' }, { date: '2026-03-27' }],
      markedDates: [{ date: '2026-03-16', label: '2 meetings' }, { date: '2026-03-24', label: 'Release day' }],
      weekStartsOn: 1, headingLevel: 'h2', disabled: false, state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`<aui-calendar
    label=${String(props.label ?? '')} value=${String(props.value ?? '')} month=${String(props.month ?? '')}
    today=${String(props.today ?? '')} min=${String(props.min ?? '')} max=${String(props.max ?? '')}
    .unavailableDates=${props.unavailableDates} .markedDates=${props.markedDates} .weekStartsOn=${props.weekStartsOn}
    heading-level=${String(props.headingLevel ?? DEFAULT_HEADING_LEVEL)} ?disabled=${props.disabled === true}
    state=${String(props.state ?? 'ready')}
    @aui-calendar-date-select-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    @aui-calendar-month-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
  ></aui-calendar>`,
});

registerComponent(CalendarEntry);
