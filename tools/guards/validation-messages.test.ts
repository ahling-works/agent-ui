import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { validationMessage } from '../../packages/core/src/validation-messages.js';
import { REPO_ROOT } from './source-scan.js';

const source = (name: string) => readFileSync(join(REPO_ROOT, 'packages', name, 'src/validation-messages.ts'), 'utf8');

const words = (schema: z.ZodType, value: unknown) => {
  const result = schema.safeParse(value, { error: validationMessage });
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

// People and models already read these, and the Python SDK says the same.
const WORDING: readonly (readonly [z.ZodType, unknown, string])[] = [
  [z.string(), undefined, 'Required'],
  [z.string(), 3, 'Expected string, received number'],
  [z.string(), null, 'Expected string, received null'],
  [z.object({}), [], 'Expected object, received array'],
  [z.record(z.string(), z.string()), 'x', 'Expected object, received string'],
  [z.number(), Number.NaN, 'Expected number, received nan'],
  [z.number(), Infinity, 'Number must be finite'],
  [z.number().int(), 1.5, 'Expected integer, received float'],
  [z.literal('a'), 'b', 'Invalid literal value, expected "a"'],
  [z.enum(['a', 'b']), 'c', "Invalid enum value. Expected 'a' | 'b', received 'c'"],
  [z.enum(['a', 'b']), 3, "Expected 'a' | 'b', received number"],
  [z.literal(['4', '2']), '3', "Invalid enum value. Expected '4' | '2', received '3'"],
  [z.string().min(2), 'a', 'String must contain at least 2 character(s)'],
  [z.string().length(2), 'a', 'String must contain exactly 2 character(s)'],
  [z.array(z.string()).max(1), ['a', 'b'], 'Array must contain at most 1 element(s)'],
  [z.number().min(1), 0, 'Number must be greater than or equal to 1'],
  [z.number().lt(1), 1, 'Number must be less than 1'],
  [z.number().multipleOf(5), 3, 'Number must be a multiple of 5'],
  [z.string().regex(/^a$/), 'b', 'Invalid'],
  [z.string().datetime(), 'b', 'Invalid datetime'],
  [z.object({}).strict(), { a: 1, b: 2 }, "Unrecognized key(s) in object: 'a', 'b'"],
  [z.union([z.string(), z.number()]), true, 'Invalid input'],
  [z.discriminatedUnion('op', [z.object({ op: z.literal('a') }), z.object({ op: z.literal('b') })]), { op: 'c' }, "Invalid discriminator value. Expected 'a' | 'b'"],
];

describe('the words for a value a schema refuses', () => {
  it('are the same file in both packages that carry it', () => {
    expect(source('ag-ui')).toBe(source('core'));
  });

  it.each(WORDING.map(([schema, value, message]) => ({ schema, value, message })))('$message', ({ schema, value, message }) => {
    expect(words(schema, value)).toEqual([message]);
  });

  it('give way to a message written on the schema', () => {
    expect(words(z.string().regex(/^a$/, 'must be a'), 'b')).toEqual(['must be a']);
  });
});
