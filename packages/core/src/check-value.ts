import { validationMessage } from './validation-messages.js';

type Issue = { readonly path: readonly PropertyKey[]; readonly message: string; readonly code?: string; readonly origin?: string };
type Result = { readonly success: true } | { readonly success: false; readonly error: { readonly issues: readonly Issue[] } };
type Schema = { readonly safeParse: (value: unknown, options?: { readonly error: typeof validationMessage }) => Result };

export type Refused = { readonly success: false; readonly issues: readonly Issue[] };

const MEASURED: ReadonlySet<string | undefined> = new Set(['string', 'array']);

/**
 * Zod also measures a value of the wrong type, so `[]` given for a text is
 * "not a string" and then "too short". Only the first says what is wrong.
 */
function withoutEchoes(issues: readonly Issue[]): readonly Issue[] {
  const wrongType = new Set<string>();
  return issues.filter(({ code, origin, path }) => {
    const place = path.map(String).join('\u0000');
    if (code === 'invalid_type') wrongType.add(place);
    const measured = (code === 'too_big' || code === 'too_small') && MEASURED.has(origin);
    return !measured || !wrongType.has(place);
  });
}

/**
 * What the engines say when a call has no room left on the stack, or for its
 * arguments: V8 and JavaScriptCore, then SpiderMonkey's two.
 */
const OUT_OF_ROOM = /^(?:Maximum call stack size exceeded\.?|too much recursion|too many arguments provided for a function call)$/;

function isOutOfRoom(error: unknown): boolean {
  return error instanceof Error && ['RangeError', 'InternalError'].includes(error.name) && OUT_OF_ROOM.test(error.message);
}

/**
 * Zod passes the problems of a nested list along as function arguments, and
 * the engine throws once there are more than fit on its stack. Anything else a
 * rule throws is a fault in that rule, so it goes through.
 */
function safely<Good extends Result>(parse: () => Good): Good | Result {
  try {
    return parse();
  } catch (error) {
    if (!isOutOfRoom(error)) throw error;
    return { success: false, error: { issues: [{ path: [], message: 'Too much is wrong to list.' }] } };
  }
}

/** Checks a value and says what is wrong with it in the kit's own words. */
export function checkValue<Checked extends Schema>(
  schema: Checked,
  value: unknown,
): Extract<ReturnType<Checked['safeParse']>, { readonly success: true }> | Refused {
  const result = safely(() => schema.safeParse(value, { error: validationMessage }));
  if (!result.success) return { success: false, issues: withoutEchoes(result.error.issues) };
  return result as Extract<ReturnType<Checked['safeParse']>, { readonly success: true }>;
}
