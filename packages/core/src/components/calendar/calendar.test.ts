import { afterEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import { CalendarEntry, type Calendar } from './calendar.js';
import {
  addDays, addMonthsToDate, dateFromDayNumber, dayNumber, dayOfWeek, daysInMonth, isLeapYear, isoDate,
  localeWeekStart, monthWeeks, parseIsoDate, parseIsoMonth,
} from './calendar-dates.js';

const date = (iso: string) => parseIsoDate(iso)!;

async function mount(props: Partial<Calendar> & { dir?: string } = {}): Promise<Calendar> {
  const el = document.createElement('aui-calendar') as Calendar;
  Object.assign(el, { label: 'Start date', month: '2026-03', today: '2026-03-12', weekStartsOn: 1, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const $ = (el: Calendar, selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector);
const $$ = (el: Calendar, selector: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(selector)];
const day = (el: Calendar, iso: string) => $(el, `[data-date="${iso}"]`)!;
const stop = (el: Calendar) => $$(el, '[part="day"][tabindex="0"]').map((cell) => cell.dataset.date);
const stateOf = (el: Calendar) => $(el, '.state')?.getAttribute('data-kind') ?? 'ready';

async function press(el: Calendar, name: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true, ...init });
  $(el, '[part="day"][tabindex="0"]')!.dispatchEvent(event);
  await el.updateComplete;
  return event;
}

function record(el: Calendar): { dates: string[]; months: string[] } {
  const seen = { dates: [] as string[], months: [] as string[] };
  el.addEventListener('aui-calendar-date-select-requested', (event) => seen.dates.push((event as CustomEvent).detail.date));
  el.addEventListener('aui-calendar-month-change-requested', (event) => seen.months.push((event as CustomEvent).detail.month));
  return seen;
}

afterEach(() => {
  document.body.replaceChildren();
  clearLocaleContext(document);
});

describe('calendar dates', () => {
  it('knows the leap years, including the century rule', () => {
    expect([1900, 2000, 2023, 2024, 2100].map(isLeapYear)).toEqual([false, true, false, true, false]);
    expect([daysInMonth(2024, 2), daysInMonth(2026, 2), daysInMonth(2026, 4), daysInMonth(2026, 12)]).toEqual([29, 28, 30, 31]);
  });

  it('accepts only real calendar days and months', () => {
    expect(parseIsoDate('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 });
    for (const value of ['2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '0000-01-01', '2026-3-08', '2026-03-08T00:00:00Z', ' 2026-03-08', '', 20260308, null, undefined]) {
      expect(parseIsoDate(value), String(value)).toBeUndefined();
    }
    expect(parseIsoMonth('2026-12')).toEqual({ year: 2026, month: 12 });
    for (const value of ['2026-13', '2026-00', '2026-3', '2026-03-01', '', 202603]) expect(parseIsoMonth(value)).toBeUndefined();
  });

  it('counts days without a clock, forwards and back', () => {
    expect(dayNumber(date('1970-01-01'))).toBe(0);
    expect(dayNumber(date('2000-03-01'))).toBe(11_017);
    for (const iso of ['0001-01-01', '1899-12-31', '1900-02-28', '2000-02-29', '2024-12-31', '9999-12-31']) {
      expect(isoDate(dateFromDayNumber(dayNumber(date(iso))))).toBe(iso);
    }
    // 0 is Sunday.
    expect(['2026-03-01', '2024-02-29', '1970-01-01', '2000-01-01'].map((iso) => dayOfWeek(date(iso)))).toEqual([0, 4, 4, 6]);
  });

  it('steps over month ends, leap days and year ends', () => {
    const step = (iso: string, days: number) => isoDate(addDays(date(iso), days));
    expect(step('2026-01-31', 1)).toBe('2026-02-01');
    expect(step('2024-02-28', 1)).toBe('2024-02-29');
    expect(step('2023-02-28', 1)).toBe('2023-03-01');
    expect(step('2100-02-28', 1)).toBe('2100-03-01');
    expect(step('2025-12-31', 1)).toBe('2026-01-01');
    expect(step('2026-01-01', -1)).toBe('2025-12-31');
    expect(step('2024-03-01', -7)).toBe('2024-02-23');
  });

  it('pulls a month step back to the last day of a shorter month', () => {
    const step = (iso: string, months: number) => isoDate(addMonthsToDate(date(iso), months));
    expect(step('2026-01-31', 1)).toBe('2026-02-28');
    expect(step('2024-01-31', 1)).toBe('2024-02-29');
    expect(step('2024-02-29', 12)).toBe('2025-02-28');
    expect(step('2026-12-15', 1)).toBe('2027-01-15');
    expect(step('2026-01-15', -1)).toBe('2025-12-15');
    expect(step('2026-03-31', -1)).toBe('2026-02-28');
  });

  it('lays a month out from any first day of the week', () => {
    // February 2026 starts on a Sunday and has 28 days: exactly four rows from Sunday, five from Monday.
    expect(monthWeeks({ year: 2026, month: 2 }, 0)).toHaveLength(4);
    expect(monthWeeks({ year: 2026, month: 2 }, 1)).toHaveLength(5);
    // March 2026 from Monday: six blanks, then the 1st on Sunday, six rows.
    const march = monthWeeks({ year: 2026, month: 3 }, 1);
    expect(march[0]).toEqual([null, null, null, null, null, null, 1]);
    expect(march).toHaveLength(6);
    expect(march.at(-1)).toEqual([30, 31, null, null, null, null, null]);
    for (let start = 0; start < 7; start += 1) {
      const days = monthWeeks({ year: 2024, month: 2 }, start).flat().filter((cell) => cell !== null);
      expect(days).toEqual(Array.from({ length: 29 }, (_, index) => index + 1));
    }
  });

  it('takes the first day of the week from the locale, with a stated fallback', () => {
    expect(localeWeekStart('en-US')).toBe(0);
    expect(localeWeekStart('en-GB')).toBe(1);
    expect(localeWeekStart('not a locale')).toBe(1);
  });
});

describe('Calendar element', () => {
  it('draws the month as a labelled grid with one tab stop', async () => {
    const el = await mount({ value: '2026-03-18' });
    expect($(el, '[part="root"]')!.getAttribute('aria-label')).toBe('Start date');
    expect($(el, 'h2')!.textContent).toBe('March 2026');
    expect($(el, '[role="grid"]')!.getAttribute('aria-labelledby')).toBe($(el, 'h2')!.id);
    expect($$(el, '[part="weekday"]').map((head) => head.querySelector('.sr')?.textContent)).toEqual(
      ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    expect($$(el, '[part="day"]')).toHaveLength(31);
    expect($$(el, '[role="row"]').every((row) => row.children.length === 7)).toBe(true);
    expect(stop(el)).toEqual(['2026-03-18']);
    expect(day(el, '2026-03-18').getAttribute('aria-selected')).toBe('true');
    expect(day(el, '2026-03-12').getAttribute('aria-current')).toBe('date');
    expect(day(el, '2026-03-12').getAttribute('aria-label')).toBe('Thursday, March 12, 2026, Today');
  });

  it('shows the month of value, then of today, and asks for a month when it has neither', async () => {
    expect($(await mount({ month: '', value: '2027-11-05' }), 'h2')!.textContent).toBe('November 2027');
    expect($(await mount({ month: '', today: '2026-07-04' }), 'h2')!.textContent).toBe('July 2026');
    const bare = await mount({ month: '', today: '' });
    expect(stateOf(bare)).toBe('empty');
    expect($$(bare, '[aria-current]')).toHaveLength(0);
  });

  it('follows the locale for names, digits and the first day of the week', async () => {
    setLocaleContext(document, { locale: 'de-DE' });
    const el = await mount({ weekStartsOn: undefined });
    expect($(el, 'h2')!.textContent).toBe('März 2026');
    expect($$(el, '[part="weekday"] .sr')[0]!.textContent).toBe('Montag');
    setLocaleContext(document, { locale: 'en-US' });
    await el.updateComplete;
    expect($$(el, '[part="weekday"] .sr')[0]!.textContent).toBe('Sunday');
    setLocaleContext(document, { locale: 'ar-EG' });
    await el.updateComplete;
    expect(day(el, '2026-03-12').textContent!.trim()).toBe('١٢');
  });

  it('asks for a pressed day and draws nothing new until the host passes it back', async () => {
    const el = await mount({ value: '2026-03-18' });
    const seen = record(el);
    day(el, '2026-03-05').click();
    await el.updateComplete;
    expect(seen.dates).toEqual(['2026-03-05']);
    expect(el.value).toBe('2026-03-18');
    expect(day(el, '2026-03-05').getAttribute('aria-selected')).toBe('false');
    el.value = '2026-03-05';
    await el.updateComplete;
    expect($$(el, '[aria-selected="true"]').map((cell) => cell.dataset.date)).toEqual(['2026-03-05']);
  });

  it('asks for the next and previous month from the buttons, and stays put', async () => {
    const el = await mount();
    const seen = record(el);
    $(el, '[part="next"]')!.click();
    $(el, '[part="previous"]')!.click();
    await el.updateComplete;
    expect(seen.months).toEqual(['2026-04', '2026-02']);
    expect(el.month).toBe('2026-03');
    expect($(el, 'h2')!.textContent).toBe('March 2026');
    el.month = '2026-04';
    await el.updateComplete;
    expect($(el, 'h2')!.textContent).toBe('April 2026');
    expect($$(el, '[part="day"]')).toHaveLength(30);
  });

  it('moves the tab stop by day and week, and to the ends of the week', async () => {
    const el = await mount({ value: '2026-03-18' });
    const moved = await press(el, 'ArrowRight');
    expect(moved.defaultPrevented).toBe(true);
    expect(stop(el)).toEqual(['2026-03-19']);
    expect(el.shadowRoot!.activeElement).toBe(day(el, '2026-03-19'));
    await press(el, 'ArrowDown');
    expect(stop(el)).toEqual(['2026-03-26']);
    await press(el, 'ArrowLeft');
    await press(el, 'ArrowUp');
    expect(stop(el)).toEqual(['2026-03-18']);
    // The week runs Monday 16 to Sunday 22.
    await press(el, 'Home');
    expect(stop(el)).toEqual(['2026-03-16']);
    await press(el, 'End');
    expect(stop(el)).toEqual(['2026-03-22']);
    expect((await press(el, 'a')).defaultPrevented).toBe(false);
  });

  it('reverses the horizontal arrows in a right-to-left surface', async () => {
    const el = await mount({ value: '2026-03-18', dir: 'rtl' });
    await press(el, 'ArrowLeft');
    expect(stop(el)).toEqual(['2026-03-19']);
    await press(el, 'ArrowRight');
    await press(el, 'ArrowRight');
    expect(stop(el)).toEqual(['2026-03-17']);
  });

  it('asks for the neighbouring month when a key leaves this one, and lands there once the host shows it', async () => {
    const el = await mount({ value: '2026-03-31' });
    const seen = record(el);
    day(el, '2026-03-31').focus();
    await press(el, 'ArrowRight');
    expect(seen.months).toEqual(['2026-04']);
    expect(stop(el)).toEqual(['2026-03-31']);
    el.month = '2026-04';
    await el.updateComplete;
    expect(stop(el)).toEqual(['2026-04-01']);
    expect(el.shadowRoot!.activeElement).toBe(day(el, '2026-04-01'));
  });

  it('lands on the asked-for day after the host loads the month', async () => {
    const el = await mount({ value: '2026-03-31' });
    day(el, '2026-03-31').focus();
    await press(el, 'ArrowRight');
    el.state = 'loading';
    await el.updateComplete;
    // What a browser does to focus inside content that goes inert.
    (el.shadowRoot!.activeElement as HTMLElement | null)?.blur();
    el.month = '2026-04';
    await el.updateComplete;
    el.state = 'ready';
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement).toBe(day(el, '2026-04-01'));
  });

  it('leaves focus alone when the person pressed the empty page while waiting for the month', async () => {
    const el = await mount({ month: '2026-03' });
    day(el, '2026-03-31').focus();
    await press(el, 'ArrowRight');
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    (el.shadowRoot!.activeElement as HTMLElement | null)?.blur();
    el.month = '2026-04';
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement).toBeNull();
  });

  it('follows a held key to the new month, but not past a control that took focus meanwhile', async () => {
    const el = await mount({ month: '2026-03' });
    day(el, '2026-03-31').focus();
    await press(el, 'ArrowRight');
    day(el, '2026-03-31').blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true, bubbles: true }));
    el.month = '2026-04';
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement).toBe(day(el, '2026-04-01'));

    day(el, '2026-04-30').focus();
    await press(el, 'ArrowRight');
    const next = el.shadowRoot!.querySelectorAll<HTMLElement>('button')[1]!;
    next.focus();
    el.month = '2026-05';
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.matches('[role="gridcell"]')).toBe(false);
  });

  it('drops the note of a day under a still pointer when the month changes', async () => {
    const el = await mount({ unavailableDates: [{ date: '2026-03-20', reason: 'Closed' }] });
    day(el, '2026-03-20').dispatchEvent(new Event('pointerenter'));
    await el.updateComplete;
    expect($(el, '[part="note"]')!.textContent).toContain('Closed');
    el.month = '2026-04';
    await el.updateComplete;
    expect($(el, '[part="note"]')!.textContent).toBe('');
  });

  it('reads out every mark given for one day', async () => {
    const el = await mount({ markedDates: [{ date: '2026-03-16', label: '2 meetings' }, { date: '2026-03-16', label: 'Release day' }] });
    expect(day(el, '2026-03-16').getAttribute('aria-label')).toContain('2 meetings, Release day');
  });

  it('names Gregorian days in a locale that prefers another calendar', async () => {
    for (const locale of ['fa-IR', 'th-TH']) {
      setLocaleContext(document, { locale });
      const el = await mount();
      const named = (options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(locale, { calendar: 'gregory', timeZone: 'UTC', ...options }).format(Date.UTC(2026, 2, 18));
      expect($(el, 'h2')!.textContent).toBe(named({ month: 'long', year: 'numeric' }));
      expect(day(el, '2026-03-18').getAttribute('aria-label')).toBe(
        named({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
      );
      el.remove();
    }
  });

  it('forgets the pending day when the host shows some other month', async () => {
    const el = await mount({ value: '2026-03-31' });
    await press(el, 'ArrowRight');
    el.month = '2026-09';
    await el.updateComplete;
    el.month = '2026-04';
    await el.updateComplete;
    expect(stop(el)).toEqual(['2026-04-01']);
    expect(el.shadowRoot!.activeElement).not.toBe(day(el, '2026-04-01'));
  });

  it('pages by month and, with Shift, by year, keeping the day where the month has it', async () => {
    const el = await mount({ month: '2024-01', value: '2024-01-31' });
    const seen = record(el);
    await press(el, 'PageDown');
    el.month = '2024-02';
    await el.updateComplete;
    expect(stop(el)).toEqual(['2024-02-29']);
    await press(el, 'PageDown', { shiftKey: true });
    await press(el, 'PageUp');
    await press(el, 'PageUp', { shiftKey: true });
    expect(seen.months).toEqual(['2024-02', '2025-02', '2024-01', '2023-02']);
    el.month = '2025-02';
    await el.updateComplete;
    expect($(el, 'h2')!.textContent).toBe('February 2025');
  });

  it('selects with Enter and Space', async () => {
    const el = await mount({ value: '2026-03-18' });
    const seen = record(el);
    await press(el, 'ArrowRight');
    expect((await press(el, 'Enter')).defaultPrevented).toBe(true);
    await press(el, ' ');
    expect(seen.dates).toEqual(['2026-03-19', '2026-03-19']);
  });

  it('disables days outside the range and unavailable days, and says why', async () => {
    const el = await mount({
      min: '2026-03-05', max: '2026-03-25',
      unavailableDates: [{ date: '2026-03-20', reason: 'Office closed' }, { date: '2026-03-23' }],
      markedDates: [{ date: '2026-03-16', label: '2 meetings' }],
    });
    const seen = record(el);
    const named = (iso: string) => day(el, iso).getAttribute('aria-label');
    expect(named('2026-03-04')).toBe('Wednesday, March 4, 2026, Before the earliest date allowed');
    expect(named('2026-03-26')).toBe('Thursday, March 26, 2026, After the latest date allowed');
    expect(named('2026-03-20')).toBe('Friday, March 20, 2026, Office closed');
    expect(named('2026-03-23')).toBe('Monday, March 23, 2026, Unavailable');
    expect(named('2026-03-16')).toBe('Monday, March 16, 2026, 2 meetings');
    expect($$(el, '[part="dot"]')).toHaveLength(1);
    for (const iso of ['2026-03-04', '2026-03-26', '2026-03-20', '2026-03-23']) {
      expect(day(el, iso).getAttribute('aria-disabled')).toBe('true');
      day(el, iso).click();
    }
    day(el, '2026-03-16').click();
    expect(seen.dates).toEqual(['2026-03-16']);
    // A disabled day still takes the tab stop, so its reason can be read; Enter on it asks for nothing.
    await el.updateComplete;
    await press(el, 'ArrowDown');
    expect(stop(el)).toEqual(['2026-03-23']);
    await press(el, 'Enter');
    expect(seen.dates).toEqual(['2026-03-16']);
    expect($(el, '[part="note"]')!.textContent).toBe('Mar 23: Unavailable');
  });

  it('keeps keys and month buttons inside min and max', async () => {
    const el = await mount({ min: '2026-03-05', max: '2026-04-10', value: '2026-03-06' });
    const seen = record(el);
    expect(($(el, '[part="previous"]') as HTMLButtonElement).disabled).toBe(true);
    expect(($(el, '[part="next"]') as HTMLButtonElement).disabled).toBe(false);
    await press(el, 'ArrowUp');
    expect(stop(el)).toEqual(['2026-03-05']);
    await press(el, 'PageUp');
    expect(seen.months).toEqual([]);
    await press(el, 'PageDown', { shiftKey: true });
    expect(seen.months).toEqual(['2026-04']);
    el.month = '2026-04';
    await el.updateComplete;
    expect(stop(el)).toEqual(['2026-04-10']);
    expect(($(el, '[part="next"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('falls to the error state for dates that are not real, a reversed range, or hostile values', async () => {
    const hostile: Partial<Calendar>[] = [
      { value: '2026-02-30' }, { month: '2026-13' }, { today: 'today' }, { min: '2026-04-01', max: '2026-03-01' },
      { weekStartsOn: 7 }, { weekStartsOn: 1.5 }, { label: '   ' },
      { unavailableDates: [{ date: '2026-02-29' }] },
      { markedDates: [{ date: '2026-03-16', label: '' }] },
      { markedDates: 'everything' as never }, { value: 20260318 as never }, { unavailableDates: [null] as never },
      { state: 'pending' as never },
    ];
    for (const props of hostile) expect(stateOf(await mount(props)), JSON.stringify(props)).toBe('error');
    expect(stateOf(await mount({ min: '2026-03-12', max: '2026-03-12' }))).toBe('ready');
  });

  it('bounds every list and text in the catalog schema', () => {
    const base = { label: 'Start date', state: 'ready' };
    const many = Array.from({ length: 367 }, () => ({ date: '2026-03-16', label: 'Busy' }));
    expect(CalendarEntry.props.safeParse({ ...base, markedDates: many }).success).toBe(false);
    expect(CalendarEntry.props.safeParse({ ...base, unavailableDates: many }).success).toBe(false);
    expect(CalendarEntry.props.safeParse({ ...base, markedDates: [{ date: '2026-03-16', label: 'x'.repeat(81) }] }).success).toBe(false);
    expect(CalendarEntry.props.safeParse({ ...base, label: 'x'.repeat(161) }).success).toBe(false);
    expect(CalendarEntry.props.safeParse({ ...base, value: '' }).success).toBe(true);
    expect(CalendarEntry.props.safeParse({ ...base, value: '2026-02-30' }).success).toBe(false);
    expect(CalendarEntry.props.safeParse({ ...base, weekStartsOn: 7 }).success).toBe(false);
  });

  it('asks for nothing while disabled, streaming or offline, and keeps the month readable', async () => {
    for (const props of [{ disabled: true }, { state: 'streaming' }, { state: 'offline' }] as Partial<Calendar>[]) {
      const el = await mount({ value: '2026-03-18', ...props });
      const seen = record(el);
      day(el, '2026-03-10').click();
      $(el, '[part="next"]')!.click();
      await press(el, 'Enter');
      await press(el, 'PageDown');
      expect(seen, JSON.stringify(props)).toEqual({ dates: [], months: [] });
      expect(day(el, '2026-03-10').getAttribute('aria-disabled')).toBe('true');
      expect($(el, 'h2')!.textContent).toBe('March 2026');
    }
  });

  it('keeps the month box under loading, hidden from a reader', async () => {
    const el = await mount({ state: 'loading' });
    expect(stateOf(el)).toBe('loading');
    expect($(el, '.state-keep-content')!.hasAttribute('inert')).toBe(true);
    expect($$(el, '[part="day"]')).toHaveLength(31);
    const bare = await mount({ state: 'loading', month: '', today: '' });
    expect($(bare, '[role="grid"]')).not.toBeNull();
  });

  it('shows the month of a day passed as month, and refuses a day that does not exist', async () => {
    const el = await mount({ month: '2026-05-17' });
    expect($(el, 'h2')!.textContent).toBe('May 2026');
    expect($$(el, '[part="day"]')).toHaveLength(31);
    expect(stateOf(await mount({ month: '2026-02-30' }))).toBe('error');
  });

  it('renders the heading at the level the host names', async () => {
    const el = await mount({ headingLevel: 'h4' });
    expect($(el, 'h4')!.textContent).toBe('March 2026');
    expect($(el, 'h2')).toBeNull();
  });
});

describe('Calendar catalog entry', () => {
  it('declares states, described props and both events', () => {
    for (const state of REQUIRED_STATES) expect(CalendarEntry.states[state]).toBeDefined();
    for (const schema of Object.values(CalendarEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(CalendarEntry.events.DateSelectRequested.browserName).toBe('aui-calendar-date-select-requested');
    expect(CalendarEntry.events.MonthChangeRequested.browserName).toBe('aui-calendar-month-change-requested');
    expect(CalendarEntry.props.safeParse(CalendarEntry.preview!.props).success).toBe(true);
  });
});
