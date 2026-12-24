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
    const children: readonly unknown[] = Array.isArray(next) ? next : Object.values(next);
    values += children.length;
    if (values > limit) return true;
    for (const child of children) pending.push(child);
  }
  return false;
}
