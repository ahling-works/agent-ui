import * as z from 'zod';
// From here rather than `z.core`, which would keep all of Zod's core in a browser bundle.
import { $constructor } from 'zod/v4/core';

type Broken = { readonly code: 'too_big'; readonly maximum: number } | { readonly code: 'too_small'; readonly minimum: number };
type LengthRule = z.core.$ZodCheckMinLength | z.core.$ZodCheckMaxLength | z.core.$ZodCheckLengthEquals;

const under = (minimum: number) => (length: number): Broken | undefined => (length < minimum ? { code: 'too_small', minimum } : undefined);
const over = (maximum: number) => (length: number): Broken | undefined => (length > maximum ? { code: 'too_big', maximum } : undefined);

/** Zod's own rule, so its limit stays readable on the schema, measuring by `String.length`. */
function byLength(rule: LengthRule, brokenBy: (length: number) => Broken | undefined): LengthRule {
  const { def } = rule._zod;
  rule._zod.check = (payload) => {
    const input = payload.value;
    const broken = typeof input === 'string' ? brokenBy(input.length) : undefined;
    if (!broken) return;
    payload.issues.push({ ...broken, origin: 'string', inclusive: true, exact: def.check === 'length_equals', input, inst: rule, continue: !def.abort });
  };
  return rule;
}

const LimitedText = $constructor<z.ZodString>('AuiLimitedText', (inst, def) => {
  z.ZodString.init(inst, def);
  inst.min = (minimum, params) => inst.check(byLength(z.minLength(minimum, params), under(minimum)));
  inst.max = (maximum, params) => inst.check(byLength(z.maxLength(maximum, params), over(maximum)));
  inst.length = (length, params) => inst.check(byLength(z.length(length, params), (actual) => under(length)(actual) ?? over(length)(actual)));
});

/**
 * `z.string()` for text with a length limit.
 *
 * Zod 4 counts characters, so an emoji is one. The kit's limits count what
 * `String.length` returns, where most emoji are two. That is what earlier
 * releases accepted, what an input's `maxlength` allows, and what the Python
 * SDK measures.
 */
export function limitedText(): z.ZodString {
  return new LimitedText({ type: 'string' });
}

/**
 * `z.number().int()`, for any whole number. Zod 4 stops at 2^53 - 1, and gives up on the
 * rest of a schema's rules once a number is not whole.
 */
export function wholeNumber(): z.ZodNumber {
  const rule = z.int();
  rule._zod.check = (payload) => {
    if (Number.isInteger(payload.value)) return;
    payload.issues.push({ code: 'invalid_type', expected: 'int', format: 'safeint', input: payload.value, inst: rule, continue: true });
  };
  return z.number().check(rule);
}

const DATE = String.raw`(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))`;
const TIME = String.raw`(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?`;

/**
 * Zod 4 requires seconds, and a colon in the offset. The kit also reads
 * `2026-01-05T09:00Z` and `+0200`, as earlier releases and the Python SDK do.
 */
const INSTANT = { offset: true, pattern: new RegExp(`^${DATE}T${TIME}(?:Z|[+-]\\d{2}:?\\d{2})$`) };

/** An ISO 8601 date and time with an offset. */
export function instant(description: string): z.ZodString {
  return z.string().datetime(INSTANT).describe(description);
}
