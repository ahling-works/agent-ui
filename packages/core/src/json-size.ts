/**
 * The most values one document from outside may hold, counting every object,
 * array, string, number, boolean and null. The A2UI runtime and the AG-UI
 * reader stop at the same number.
 *
 * A schema reports every bad item in a list, so a small document of wrong
 * values can cost hundreds of times its own size. This is asked first.
 */
export const MAX_JSON_VALUES = 100_000;

export function exceedsJsonValues(value: unknown, limit: number = MAX_JSON_VALUES): boolean {
  const pending: unknown[] = [value];
  let values = 1;
  while (pending.length > 0) {
    const next = pending.pop();
    if (typeof next !== 'object' || next === null) continue;
    const length = Array.isArray(next) ? next.length : 0;
    if (length > limit) return true;
    const keys = Object.keys(next);
    values += Math.max(length, keys.length);
    if (values > limit) return true;
    // Read from the descriptor, so a getter counts as one value and is not run.
    for (const key of keys) pending.push(Object.getOwnPropertyDescriptor(next, key)?.value);
  }
  return false;
}
