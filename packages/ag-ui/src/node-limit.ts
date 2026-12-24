/** What an own key holds, without running a getter. */
export function held(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
}

/** Marks where the walk has read everything inside the innermost open container. */
const LEAVE = Symbol('leave');

/**
 * Whether a value holds more than `limit` values, however they are nested. It
 * runs no getter, because the reader takes each value once. A value used in
 * several places counts in each, as it does for the reader. One that holds
 * itself is left for the reader to name.
 */
export function exceedsNodeLimit(input: unknown, limit: number): boolean {
  const pending: unknown[] = [input];
  const path: object[] = [];
  const onPath = new Set<object>();
  let nodes = 1;
  while (pending.length > 0) {
    const value = pending.pop();
    if (value === LEAVE) {
      onPath.delete(path.pop()!);
      continue;
    }
    if (typeof value !== 'object' || value === null || onPath.has(value)) continue;
    const length = Array.isArray(value) ? value.length : 0;
    if (length > limit) return true;
    const keys = Object.keys(value);
    nodes += Math.max(length, keys.length);
    if (nodes > limit) return true;
    onPath.add(value);
    path.push(value);
    pending.push(LEAVE);
    for (const key of keys) pending.push(held(value, key));
  }
  return false;
}
