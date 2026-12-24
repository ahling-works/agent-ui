import { describe, expect, it } from 'vitest';
import { instant, limitedText, wholeNumber } from './prop-schemas.js';

const passes = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown) => schema.safeParse(value).success;

describe('limitedText', () => {
  it('counts what String.length counts, so an emoji is two', () => {
    expect(passes(limitedText().max(4), '🙂🙂')).toBe(true);
    expect(passes(limitedText().max(3), '🙂🙂')).toBe(false);
    expect(passes(limitedText().min(2), '🙂')).toBe(true);
    expect(passes(limitedText().length(2), '🙂')).toBe(true);
    expect(passes(limitedText().length(1), '🙂')).toBe(false);
  });

  it('measures after a trim, and keeps the message and the limits', () => {
    const schema = limitedText().trim().min(1, 'Say something.').max(5);
    expect(passes(schema, '  ab   ')).toBe(true);
    expect(schema.safeParse('   ').error?.issues.map((issue) => issue.message)).toEqual(['Say something.']);
    expect([schema.minLength, schema.maxLength]).toEqual([1, 5]);
  });
});

describe('wholeNumber', () => {
  it('takes any whole number, past 2^53 too', () => {
    expect(passes(wholeNumber(), 2 ** 60)).toBe(true);
    expect(passes(wholeNumber(), 1.5)).toBe(false);
    expect(passes(wholeNumber(), '1')).toBe(false);
  });

  it('still checks its other rules when the number is not whole', () => {
    expect(wholeNumber().max(1).safeParse(2.5).error?.issues.map((issue) => issue.code)).toEqual(['invalid_type', 'too_big']);
  });
});

describe('instant', () => {
  it.each(['2026-01-05T09:00:00Z', '2026-01-05T09:00Z', '2026-01-05T09:00:00.123+02:00', '2026-01-05T09:00+0200', '2024-02-29T00:00Z'])('reads %s', (text) => {
    expect(passes(instant('When.'), text)).toBe(true);
  });

  it.each(['2026-01-05', '2026-01-05T09:00', '2026-02-29T09:00Z', '2026-01-05T24:00Z', 'soon'])('refuses %s', (text) => {
    expect(passes(instant('When.'), text)).toBe(false);
  });
});
