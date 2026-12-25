import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { canonicalTimeZone } from '@ahling_dev/agent-ui-core';

const minutes = 60_000;
const hours = 60 * minutes;

export const MAX_DURATION_MINUTES = 525_600;

function civilEpoch(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u.test(value) || value.startsWith('0000')) return Number.NaN;
  // Use a UTC coordinate for comparing wall-clock values, not as their actual instant.
  const epoch = Date.parse(value + ':00Z');
  return Number.isFinite(epoch) && new Date(epoch).toISOString().slice(0, 16) === value ? epoch : Number.NaN;
}

export const timeZoneSchema = limitedText().max(128).describe('IANA time zone name.')
  .refine(zone => !/^[+-]/u.test(zone) && canonicalTimeZone(zone) !== undefined);

export const dateDurationValueSchema = z.object({
  startLocal: z.union([z.literal(''), z.string().refine(value => Number.isFinite(civilEpoch(value)))])
    .describe('Start date and time in the selected zone, YYYY-MM-DDTHH:mm. Blank means no start was set.'),
  timeZone: timeZoneSchema.describe('IANA time zone used for the local start and displayed end.'),
  durationMinutes: wholeNumber().min(1).max(MAX_DURATION_MINUTES).describe('Elapsed duration in whole minutes.'),
  occurrence: z.enum(['earlier', 'later']).optional()
    .describe('Which occurrence to use when the selected wall time repeats as the clock changes.'),
}).strict();

export type DateDurationValue = z.infer<typeof dateDurationValueSchema>;
type Occurrences = { earlier: string; later: string };
export type DateDurationResolution =
  | { kind: 'missing' }
  | { kind: 'gap' }
  | { kind: 'fold'; occurrences: Occurrences }
  | { kind: 'ready'; start: string; end: string; occurrences?: Occurrences };

const offsetSamples = [-48, -36, -24, -12, 0, 12, 24, 36, 48];

function offsetAt(formatter: Intl.DateTimeFormat, at: number): number {
  const offset = formatter.formatToParts(at).find(part => part.type === 'timeZoneName')?.value;
  if (offset === 'GMT') return 0;
  const match = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/u.exec(offset ?? '');
  if (!match) return Number.NaN;
  const [, sign, wholeHours, wholeMinutes, seconds = '0'] = match;
  return (sign === '+' ? 1 : -1) * (Number(wholeHours) * hours + Number(wholeMinutes) * minutes + Number(seconds) * 1000);
}

export function resolveDateDuration(value: DateDurationValue): DateDurationResolution {
  const civil = civilEpoch(value.startLocal);
  if (!Number.isFinite(civil)) return { kind: 'missing' };

  const zone = new Intl.DateTimeFormat('en-US', { timeZone: value.timeZone, timeZoneName: 'longOffset' });
  // Look for offsets on both sides of the wall time. An offset only counts if
  // it is still in effect at the resulting instant, which rejects a skipped hour.
  const offsets = new Set(offsetSamples.map(hour => offsetAt(zone, civil + hour * hours)));
  const matches = [...offsets].filter(Number.isFinite)
    .map(offset => civil - offset)
    .filter(at => at + offsetAt(zone, at) === civil)
    .sort((left, right) => left - right);

  const earlier = matches[0];
  const later = matches.at(-1);
  if (earlier === undefined || later === undefined) return { kind: 'gap' };
  const occurrences = earlier === later ? undefined : {
    earlier: new Date(earlier).toISOString(), later: new Date(later).toISOString(),
  };
  if (occurrences && !value.occurrence) return { kind: 'fold', occurrences };
  const start = value.occurrence === 'later' ? later : earlier;
  return {
    kind: 'ready', start: new Date(start).toISOString(), end: new Date(start + value.durationMinutes * minutes).toISOString(),
    ...(occurrences && { occurrences }),
  };
}
