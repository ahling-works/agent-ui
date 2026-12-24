import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { instant, limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, stateMark, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { horizontalArrowStep } from '../../keyboard-navigation.js';
import '@ahling_dev/agent-ui-core/components/avatar';
import { ScrollRegionController, scrollRegionStyles } from '../../controllers/scroll-region-controller.js';
import styles from './schedule-grid.css?inline';

const STATE_COPY = {
  loading: { title: 'Checking everyone\'s calendars' },
  streaming: { title: 'More calendars are arriving', detail: 'Rows fill in as each person\'s free/busy arrives.' },
  empty: { title: 'Nobody to schedule', detail: 'Add attendees to compare their calendars.', action: 'Add attendees' },
  error: { title: 'Could not show this schedule', detail: 'The free/busy data is incomplete or its rows do not line up.', action: 'Retry' },
  offline: { title: 'Free/busy may be out of date', detail: 'Reconnect before choosing a time.', action: 'Reconnect' },
  ready: { title: 'Schedule' },
} as const satisfies SurfaceStateCopy;

export const SLOT_AVAILABILITY = ['free', 'busy', 'tentative', 'oof', 'unknown'] as const;
export type SlotAvailability = (typeof SLOT_AVAILABILITY)[number];
const AVAILABILITY_COPY = { free: 'Free', busy: 'Busy', tentative: 'Tentative', oof: 'Out of office', unknown: 'Unknown' } as const;

const MAX_SLOTS = 336;

const attendeeSchema = z.object({
  id: limitedText().trim().min(1).max(128).describe('Stable attendee id.'),
  name: limitedText().trim().min(1).max(160).describe('Display name; also the avatar initials and row header.'),
  imageUrl: limitedText().max(2048).optional().describe('Optional picture; remote pictures follow aui-avatar host approval.'),
  availability: z.array(z.enum(SLOT_AVAILABILITY)).min(1).max(MAX_SLOTS).describe('One value per slot from start: free, busy, tentative, oof, or unknown. Every row has the same length.'),
  workingHours: z.object({
    startMinute: wholeNumber().min(0).max(1_439).describe('Start of the working day in minutes after midnight in timeZone, e.g. 540 for 09:00.'),
    endMinute: wholeNumber().min(1).max(1_440).describe('End of the working day in minutes after midnight in timeZone, e.g. 1020 for 17:00.'),
  }).optional().describe('Working hours in the grid time zone. Slots outside them are shaded. An end before the start is an overnight shift.'),
});

const suggestionSchema = z.object({
  id: limitedText().trim().min(1).max(128).describe('Stable suggestion id.'),
  start: instant('Suggested start as an ISO 8601 instant with an offset.'),
  end: instant('Suggested end as an ISO 8601 instant with an offset.'),
  conflictCount: wholeNumber().min(0).max(1_000).describe('How many attendees are not free for this time.'),
  confidence: z.number().min(0).max(1).optional().describe('Host confidence from 0 to 1 that everyone can attend.'),
  statusDetail: limitedText().trim().max(240).optional().describe('Short explanation, e.g. "Sam is tentative".'),
});

export const scheduleSchema = z.object({
  timeZone: limitedText().trim().min(1).max(100).describe('IANA time zone for every time shown, e.g. Europe/London.'),
  start: instant('Start of the first slot as an ISO 8601 instant with an offset.'),
  slotMinutes: z.union([z.literal(15), z.literal(30), z.literal(60)]).describe('Length of one slot: 15, 30 or 60 minutes.'),
  durationMinutes: wholeNumber().min(5).max(480).describe('Meeting length used when a person picks a slot in the grid.'),
  attendees: z.array(attendeeSchema).max(50).describe('People to compare, one row each.'),
  suggestions: z.array(suggestionSchema).max(12).describe('Host-ranked suggested times, best first.'),
  selectedSuggestionId: limitedText().max(128).optional().describe('The suggestion the host has recorded as chosen.'),
}).superRefine((schedule, context) => {
  const lengths = new Set(schedule.attendees.map((attendee) => attendee.availability.length));
  if (lengths.size > 1) context.addIssue({ code: z.ZodIssueCode.custom, path: ['attendees'], message: 'Every availability row must have the same length.' });
  for (const key of ['attendees', 'suggestions'] as const) {
    if (new Set(schedule[key].map((item) => item.id)).size !== schedule[key].length) context.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: 'ids must be unique.' });
  }
  if (schedule.suggestions.some((suggestion) => Date.parse(suggestion.end) <= Date.parse(suggestion.start))) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['suggestions'], message: 'A suggestion must end after it starts.' });
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: schedule.timeZone }).format(0);
  } catch {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['timeZone'], message: 'Time zone must be supported by Intl.DateTimeFormat.' });
  }
});

export type Schedule = z.infer<typeof scheduleSchema>;

const day = (hours: number, statuses: string) => [...statuses].map((c) => (({ f: 'free', b: 'busy', t: 'tentative', o: 'oof', u: 'unknown' }) as const)[c as 'f']).slice(0, hours);

export const SAMPLE_SCHEDULE: Schedule = {
  timeZone: 'America/Los_Angeles',
  start: '2026-09-18T15:00:00Z',
  slotMinutes: 30,
  durationMinutes: 30,
  attendees: [
    { id: 'p1', name: 'Avery Chen', availability: day(20, 'ffbbffffttffffbbffff'), workingHours: { startMinute: 540, endMinute: 1_020 } },
    { id: 'p2', name: 'Jordan Patel', availability: day(20, 'bbffffbbffffffffoooo'), workingHours: { startMinute: 480, endMinute: 960 } },
    { id: 'p3', name: 'Sam Rivera', availability: day(20, 'uuuuffffffttffffffff') },
  ],
  suggestions: [
    { id: 's1', start: '2026-09-18T17:00:00Z', end: '2026-09-18T17:30:00Z', conflictCount: 0, confidence: 0.9 },
    { id: 's2', start: '2026-09-18T18:00:00Z', end: '2026-09-18T18:30:00Z', conflictCount: 1, confidence: 0.6, statusDetail: 'Avery is tentative' },
  ],
};

/** Minutes past local midnight, in `timeZone`, for each slot start. */
function localMinutes(schedule: Schedule, count: number): number[] {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: schedule.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const origin = Date.parse(schedule.start);
  return Array.from({ length: count }, (_, index) => {
    const [hours, minutes] = format.format(origin + index * schedule.slotMinutes * 60_000).split(':').map(Number);
    return hours! * 60 + minutes!;
  });
}

/**
 * Free/busy for several people side by side, with the host's suggested times
 * above it. Rows are attendees, columns are slots from `start`.
 *
 * ### Why not extend `aui-availability-picker`
 *
 * The picker is a compact chat card: at most twelve proposed times for one
 * meeting, paged four at a time, with no attendee axis. This is a two-axis
 * grid with its own keyboard model and up to 336 slots per row; folding it in
 * would push the picker past its budget and change a shipped contract its
 * consumers depend on. Suggestions here keep the picker's slot vocabulary
 * (`id`, `start`, `end`, `statusDetail`) so a host can map one type to both.
 *
 * ### Reading it without colour
 *
 * Every cell names the person, time and status in its accessible name; busy,
 * tentative, out-of-office and unknown differ in fill pattern as well as hue,
 * and a legend spells them out. Out-of-hours slots are shaded, not hidden.
 *
 * Nothing here books anything: picking a cell or a suggestion emits
 * `aui-schedule-grid-slot-select-requested`, and the host decides.
 */
@customElement('aui-schedule-grid')
export class ScheduleGrid extends SurfaceElement {
  static override styles = [stateStyles, scrollRegionStyles, css`${unsafeCSS(styles)}`];

  private readonly scrollRegion = new ScrollRegionController(this, '.scroller');
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name, e.g. "Availability for Friday". */
  @property({ type: String }) accessor label = '';

  /** The complete host-calculated free/busy and suggestions. */
  @property({ attribute: false }) accessor schedule: Schedule | undefined;

  /** Make every selection control inert. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  @state() private accessor row = 0;
  @state() private accessor column = 0;

  private valid: Schedule | undefined;
  private minutes: number[] = [];

  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has('schedule')) return;
    const parsed = scheduleSchema.safeParse(this.schedule);
    this.valid = parsed.success ? parsed.data : undefined;
    const slots = this.valid?.attendees[0]?.availability.length ?? 0;
    this.minutes = this.valid ? localMinutes(this.valid, slots) : [];
    const timeZone = this.valid?.timeZone;
    const { locale } = getLocaleContext(this);
    const clock = { timeZone, hour: 'numeric', minute: '2-digit' } as const;
    this.formats = this.valid ? {
      short: new Intl.DateTimeFormat(locale, clock),
      day: new Intl.DateTimeFormat(locale, { ...clock, weekday: 'short', month: 'short', day: 'numeric' }),
      weekday: new Intl.DateTimeFormat(locale, { timeZone, weekday: 'short' }),
    } : undefined;
    this.row = Math.min(this.row, Math.max((this.valid?.attendees.length ?? 1) - 1, 0));
    this.column = Math.min(this.column, Math.max(slots - 1, 0));
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (this.schedule === undefined) return supplied === 'ready' ? 'empty' : supplied;
    if (!this.valid) return 'error';
    if (supplied !== 'ready') return supplied;
    if (this.label.trim() === '') return 'error';
    return this.valid.attendees.length === 0 ? 'empty' : supplied;
  }

  private t(key: string, fallback: string, values?: Record<string, string | number>): string {
    return formatMessage(getLocaleContext(this), `scheduleGrid.${key}`, fallback, values);
  }

  private get blocked(): boolean {
    return this.disabled || this.stateKind !== 'ready';
  }

  private slotStart(column: number): number {
    return Date.parse(this.valid!.start) + column * this.valid!.slotMinutes * 60_000;
  }

  /** Formatters are built once per validated schedule, not once per cell. */
  private formats: Record<'short' | 'day' | 'weekday', Intl.DateTimeFormat> | undefined;

  private time(at: number, withDay = false): string {
    return this.formats![withDay ? 'day' : 'short'].format(at);
  }

  private request(start: number, end: number, suggestionId?: string): void {
    if (this.blocked) return;
    this.dispatchEvent(new CustomEvent('aui-schedule-grid-slot-select-requested', {
      detail: { start: new Date(start).toISOString(), end: new Date(end).toISOString(), ...(suggestionId ? { suggestionId } : {}) },
      bubbles: true, composed: true,
    }));
  }

  private pickCell(column: number): void {
    const start = this.slotStart(column);
    this.request(start, start + this.valid!.durationMinutes * 60_000);
  }

  private onKey(event: KeyboardEvent): void {
    const rows = this.valid!.attendees.length;
    const columns = this.minutes.length;
    const perHour = Math.max(1, 60 / this.valid!.slotMinutes);
    let { row, column } = this;
    const horizontal = horizontalArrowStep(event.currentTarget as Element, event.key);
    if (horizontal !== null) column += horizontal;
    else if (event.key === 'ArrowDown') row += 1;
    else if (event.key === 'ArrowUp') row -= 1;
    else if (event.key === 'PageDown') column += perHour;
    else if (event.key === 'PageUp') column -= perHour;
    else if (event.key === 'Home') { column = 0; if (event.ctrlKey) row = 0; }
    else if (event.key === 'End') { column = columns - 1; if (event.ctrlKey) row = rows - 1; }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.pickCell(column); return; }
    else return;
    event.preventDefault();
    this.row = Math.max(0, Math.min(rows - 1, row));
    this.column = Math.max(0, Math.min(columns - 1, column));
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`[data-cell="${this.row}-${this.column}"]`)?.focus());
  }

  private renderSuggestions(schedule: Schedule): TemplateResult {
    return html`<div class="suggestions" part="suggestions" role="group" aria-label=${this.t('suggested', 'Suggested times')}>
      ${schedule.suggestions.map((suggestion) => {
        const start = Date.parse(suggestion.start);
        const conflicts = suggestion.conflictCount === 0
          ? this.t('noConflicts', 'No conflicts')
          : suggestion.conflictCount === 1 ? this.t('oneConflict', '1 conflict') : this.t('conflicts', '{count} conflicts', { count: suggestion.conflictCount });
        const confidence = suggestion.confidence === undefined ? '' : this.t('confidence', '{percent}% likely', { percent: Math.round(suggestion.confidence * 100) });
        return html`<button type="button" class="chip" part="suggestion" data-conflicts=${suggestion.conflictCount > 0 ? 'some' : 'none'}
          aria-pressed=${String(schedule.selectedSuggestionId === suggestion.id)} ?disabled=${this.blocked}
          @click=${() => this.request(start, Date.parse(suggestion.end), suggestion.id)}>
          <strong>${this.formats!.day.formatRange(start, Date.parse(suggestion.end))}</strong>
          <span class="chip-meta">${[conflicts, confidence, suggestion.statusDetail].filter(Boolean).join(' · ')}</span>
        </button>`;
      })}
    </div>`;
  }

  private renderGrid(schedule: Schedule): TemplateResult {
    const selected = schedule.suggestions.find((suggestion) => suggestion.id === schedule.selectedSuggestionId);
    const inSelection = (column: number) => !!selected && this.slotStart(column) >= Date.parse(selected.start) && this.slotStart(column) < Date.parse(selected.end);
    let previousDay = '';
    return html`<div class="scroller" part="scroller">
      <div role="grid" class="grid" part="grid" aria-label=${this.label} aria-rowcount=${schedule.attendees.length + 1} aria-colcount=${this.minutes.length + 1}
        @keydown=${this.onKey}>
        <div role="row" class="row header">
          <span role="columnheader" class="corner">${this.t('attendee', 'Attendee')}</span>
          ${this.minutes.map((minutes, column) => {
            const at = this.slotStart(column);
            const dayLabel = this.formats!.weekday.format(at);
            const visible = dayLabel !== previousDay ? `${dayLabel} ${this.time(at)}` : minutes % 60 === 0 ? this.time(at) : '';
            previousDay = dayLabel;
            return html`<span role="columnheader" class="slot-head" part="slot-head"><span class="sr">${this.time(at, true)}</span><span aria-hidden="true">${visible}</span></span>`;
          })}
        </div>
        ${schedule.attendees.map((attendee, row) => {
          const hours = attendee.workingHours;
          return html`<div role="row" class="row" part="attendee-row">
            <span role="rowheader" class="person" part="attendee"><aui-avatar name=${attendee.name} image-url=${attendee.imageUrl ?? nothing} size="sm" state="ready"></aui-avatar><span class="name">${attendee.name}</span></span>
            ${attendee.availability.map((status, column) => {
              const local = this.minutes[column]!;
              // An end before the start is an overnight shift, e.g. 22:00-06:00.
              const working = !hours || (hours.startMinute <= hours.endMinute
                ? local >= hours.startMinute && local < hours.endMinute
                : local >= hours.startMinute || local < hours.endMinute);
              const statusWord = this.t(`availability.${status}`, AVAILABILITY_COPY[status]);
              return html`<span role="gridcell" class="cell" part="cell" data-cell=${`${row}-${column}`} data-status=${status}
                ?data-outside=${!working} ?data-selected=${inSelection(column)} tabindex=${row === this.row && column === this.column ? 0 : -1}
                aria-disabled=${this.blocked ? 'true' : nothing} aria-selected=${inSelection(column) ? 'true' : 'false'}
                aria-label=${`${attendee.name}, ${this.time(this.slotStart(column), true)}, ${statusWord}${working ? '' : `, ${this.t('outside', 'outside working hours')}`}`}
                @click=${() => { this.row = row; this.column = column; this.pickCell(column); }}></span>`;
            })}
          </div>`;
        })}
      </div>
    </div>`;
  }

  private renderSchedule(schedule: Schedule, kind: SurfaceState): TemplateResult {
    const notice = kind === 'offline' ? STATE_COPY.offline : undefined;
    return html`<section class="root" part="root" aria-label=${this.label} aria-busy=${kind === 'loading' || kind === 'streaming' ? 'true' : nothing}>
      <header class="summary" part="summary">
        <span class="timezone">${schedule.timeZone}</span>
        ${notice ? html`<span class="state notice" part="state" data-kind=${kind}>${stateMark(kind)}<span>${this.t(`state.${kind}.title`, notice.title)}</span></span>` : nothing}
      </header>
      ${schedule.suggestions.length ? this.renderSuggestions(schedule) : nothing}
      ${this.renderGrid(schedule)}
      <ul class="legend" part="legend" aria-label=${this.t('legend', 'Legend')}>
        ${SLOT_AVAILABILITY.map((status) => html`<li><span class="swatch cell" data-status=${status} aria-hidden="true"></span>${this.t(`availability.${status}`, AVAILABILITY_COPY[status])}</li>`)}
        <li><span class="swatch cell" data-status="free" data-outside aria-hidden="true"></span>${this.t('outsideLegend', 'Outside working hours')}</li>
      </ul>
    </section>`;
  }

  /** Attendee marks beside bars of slots. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-circle"></span><span class="sk-block"></span></span><span class="sk-row"><span class="sk-circle"></span><span class="sk-block"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.valid ? this.renderSchedule(this.valid, 'ready') : html`<div class="root" part="root"></div>`;
  }

  /**
   * Loading and streaming keep the ready layout's box and lay the state notice
   * over it, so arriving data never reflows the page. Offline keeps content
   * with an inline stale notice.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (kind === 'loading' || kind === 'streaming') return this.renderSurface(this.renderStateView(kind));
    return this.renderSurface(this.valid?.attendees.length && kind !== 'error' && kind !== 'empty'
      ? this.renderSchedule(this.valid, kind)
      : this.renderStateBlock(kind));
  }
}

export const ScheduleGridEntry = defineComponent({
  name: 'ScheduleGrid',
  tagName: 'aui-schedule-grid',
  description:
    'Show free/busy for several attendees across a day or range as a grid: one row per person, one column per slot, busy, tentative, out of office and unknown in words and patterns, with working hours shaded. ' +
    'Show host-ranked suggested times above as chips with conflict count and confidence. Picking a suggestion or a slot is a request only; the host checks and books. Every availability row must have the same length.',
  props: z.object({
    label: z.string().describe('Accessible name, e.g. "Availability for Friday".'),
    schedule: scheduleSchema.optional().describe('Host-calculated free/busy rows, slot layout and suggested times. Omit while loading or when there is nobody to compare.'),
    disabled: z.boolean().optional().describe('Make suggestion and slot selection inert while the host handles a request.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Loading and streaming keep the grid box under a state notice; offline keeps a known schedule visible but inert.'),
  }),
  elementProperties: [{ name: 'label', kind: 'string' }, { name: 'schedule', kind: 'json' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' }],
  events: {
    SlotSelectRequested: {
      browserName: 'aui-schedule-grid-slot-select-requested',
      description: 'Ask the host to use a time: a suggestion, or durationMinutes from the chosen slot. Nothing is booked.',
      detail: z.object({
        start: z.string().describe('Start as an ISO 8601 instant.'),
        end: z.string().describe('End as an ISO 8601 instant.'),
        suggestionId: z.string().optional().describe('Present when a suggested time was chosen.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'summary', 'suggestions', 'suggestion', 'scroller', 'grid', 'slot-head', 'attendee-row', 'attendee', 'cell', 'legend', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { label: 'Availability for Friday', schedule: SAMPLE_SCHEDULE, disabled: false, state: 'ready' } },
  render: ({ props, dispatch }) => html`<aui-schedule-grid label=${String(props.label ?? '')} .schedule=${props.schedule} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')}
    @aui-schedule-grid-slot-select-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-schedule-grid>`,
});

registerComponent(ScheduleGridEntry);
