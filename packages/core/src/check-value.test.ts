import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { checkValue } from './check-value.js';
import { limitedText } from './prop-schemas.js';

const messages = (schema: z.ZodType, value: unknown) => {
  const result = checkValue(schema, value);
  return result.success ? [] : result.issues.map((issue) => issue.message);
};

describe('checkValue', () => {
  it('returns what the schema made of the value', () => {
    expect(checkValue(limitedText().trim(), ' a ')).toEqual({ success: true, data: 'a' });
  });

  it('names a wrong type once, without also measuring it', () => {
    expect(messages(limitedText().min(1), [])).toEqual(['Expected string, received array']);
    expect(messages(z.array(z.string()).min(1), '')).toEqual(['Expected array, received string']);
  });

  it('keeps the size of a value of the right type', () => {
    expect(messages(z.object({ a: z.number(), b: limitedText().min(1) }), { a: 'x', b: '' })).toEqual([
      'Expected number, received string',
      'String must contain at least 1 character(s)',
    ]);
  });

  it('refuses a value with more wrong than the engine can pass along', () => {
    // How many that is depends on the engine's stack, so the rule throws what Zod would.
    const overflowing = z.string().refine(() => { throw new RangeError('Maximum call stack size exceeded'); });
    expect(messages(overflowing, 'a')).toEqual(['Too much is wrong to list.']);
  });

  it('lets any other failure through', () => {
    const broken = z.string().refine(() => { throw new TypeError('a rule broke'); });
    expect(() => checkValue(broken, 'a')).toThrow('a rule broke');
    const badDate = z.string().refine((value) => new Date(value).toISOString() !== '');
    expect(() => checkValue(badDate, 'not a date')).toThrow(RangeError);
    const template = z.string().refine(() => { throw new TypeError('Too many arguments in the template'); });
    expect(() => checkValue(template, 'a')).toThrow(TypeError);
  });
});
