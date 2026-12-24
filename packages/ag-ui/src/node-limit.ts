/** What an own key holds, without running a getter. */
export function held(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
}

/**
 * Whether a value holds more than `limit` values, however they are nested. It
 * runs no getter, because the reader takes each value once.
 */
export function exceedsNodeLimit(input: unknown, limit: number): boolean {
  const pending: unknown[] = [input];
  const seen = new WeakSet<object>();
  let nodes = 1;
  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value !== 'object' || value === null || seen.has(value)) continue;
    seen.add(value);
    const length = Array.isArray(value) ? value.length : 0;
    if (length > limit) return true;
    const keys = Object.keys(value);
    nodes += Math.max(length, keys.length);
    if (nodes > limit) return true;
    for (const key of keys) pending.push(held(value, key));
  }
  return false;
}
