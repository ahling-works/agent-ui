/**
 * Calendar arithmetic on plain year/month/day integers.
 *
 * Nothing here builds a local-time `Date`: `new Date('2026-03-08')` and
 * `new Date(2026, 2, 8)` disagree about which day that is depending on the
 * machine's offset, and a month grid that shifts by one column west of UTC is
 * the bug this file exists not to have. Days are counted from 1970-01-01 in the
 * proleptic Gregorian calendar, so a week never has a daylight-saving hour in it.
 */
export type CalendarDate = { readonly year: number; readonly month: number; readonly day: number };
export type CalendarMonth = { readonly year: number; readonly month: number };

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH = /^(\d{4})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** A real calendar day from `YYYY-MM-DD`, or undefined. Year 0000 and 02-30 are refused. */
export function parseIsoDate(value: unknown): CalendarDate | undefined {
  const match = typeof value === 'string' ? ISO_DATE.exec(value) : null;
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return undefined;
  return { year, month, day };
}

export function parseIsoMonth(value: unknown): CalendarMonth | undefined {
  const match = typeof value === 'string' ? ISO_MONTH.exec(value) : null;
  if (!match) return undefined;
  const [year, month] = [Number(match[1]), Number(match[2])];
  return year < 1 || month < 1 || month > 12 ? undefined : { year, month };
}

const pad = (value: number, width: number) => String(value).padStart(width, '0');

export function isoMonth({ year, month }: CalendarMonth): string {
  return `${pad(year, 4)}-${pad(month, 2)}`;
}

/** Zero-padded, so two ISO dates compare correctly as plain strings. */
export function isoDate(date: CalendarDate): string {
  return `${isoMonth(date)}-${pad(date.day, 2)}`;
}

/** Days since 1970-01-01 (Howard Hinnant's `days_from_civil`). */
export function dayNumber({ year, month, day }: CalendarDate): number {
  const shifted = month <= 2 ? year - 1 : year;
  const era = Math.floor(shifted / 400);
  const yearOfEra = shifted - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra - 719_468;
}

/** The inverse of `dayNumber`. */
export function dateFromDayNumber(days: number): CalendarDate {
  const shifted = days + 719_468;
  const era = Math.floor(shifted / 146_097);
  const dayOfEra = shifted - era * 146_097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1_460) + Math.floor(dayOfEra / 36_524) - Math.floor(dayOfEra / 146_096)) / 365,
  );
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthIndex = Math.floor((5 * dayOfYear + 2) / 153);
  const month = monthIndex < 10 ? monthIndex + 3 : monthIndex - 9;
  return {
    year: yearOfEra + era * 400 + (month <= 2 ? 1 : 0),
    month,
    day: dayOfYear - Math.floor((153 * monthIndex + 2) / 5) + 1,
  };
}

/** 0 is Sunday. 1970-01-01 was a Thursday. */
export function dayOfWeek(date: CalendarDate): number {
  return (((dayNumber(date) + 4) % 7) + 7) % 7;
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  return dateFromDayNumber(dayNumber(date) + days);
}

export function addMonths({ year, month }: CalendarMonth, months: number): CalendarMonth {
  const index = year * 12 + (month - 1) + months;
  return { year: Math.floor(index / 12), month: (((index % 12) + 12) % 12) + 1 };
}

/** The same day `months` later, pulled back to the month's last day: 31 January plus one month is 28 or 29 February. */
export function addMonthsToDate(date: CalendarDate, months: number): CalendarDate {
  const target = addMonths(date, months);
  return { ...target, day: Math.min(date.day, daysInMonth(target.year, target.month)) };
}

export function sameMonth(left: CalendarMonth, right: CalendarMonth): boolean {
  return left.year === right.year && left.month === right.month;
}

/** How many columns the first of the month sits in from the week's first day. */
export function leadingBlanks(month: CalendarMonth, weekStartsOn: number): number {
  return (dayOfWeek({ ...month, day: 1 }) - weekStartsOn + 7) % 7;
}

/** The month as rows of seven: a day number, or null outside the month. Four to six rows. */
export function monthWeeks(month: CalendarMonth, weekStartsOn: number): (number | null)[][] {
  const blanks = leadingBlanks(month, weekStartsOn);
  const days = daysInMonth(month.year, month.month);
  const weeks: (number | null)[][] = [];
  for (let start = 1 - blanks; start <= days; start += 7) {
    weeks.push(Array.from({ length: 7 }, (_, column) => {
      const day = start + column;
      return day >= 1 && day <= days ? day : null;
    }));
  }
  return weeks;
}

/**
 * The locale's first day of the week, 0 (Sunday) to 6.
 *
 * `Intl.Locale` week data where the runtime has it, as a method or as the
 * older accessor. Without it: Sunday for the kit's own default locale, and
 * ISO 8601's Monday for everything else.
 */
export function localeWeekStart(locale: string): number {
  try {
    const intl = new Intl.Locale(locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay?: number };
      weekInfo?: { firstDay?: number };
    };
    const firstDay = (intl.getWeekInfo?.() ?? intl.weekInfo)?.firstDay;
    if (typeof firstDay === 'number' && firstDay >= 1 && firstDay <= 7) return firstDay % 7;
  } catch {
    // An unparseable tag falls through to the same answer as a runtime with no week data.
  }
  return locale === 'en-US' ? 0 : 1;
}
