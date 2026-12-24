import { describe, expect, it } from 'vitest';
import { exceedsJsonValues, MAX_JSON_VALUES } from './json-size.js';

describe('exceedsJsonValues', () => {
  it('counts every value, containers included', () => {
    const value = { a: [1, 2], b: { c: null } };
    expect(exceedsJsonValues(value, 6)).toBe(false);
    expect(exceedsJsonValues(value, 5)).toBe(true);
  });

  it('counts keys a list carries besides its items', () => {
    expect(exceedsJsonValues(Object.assign([], { a: 1, b: 2 }), 2)).toBe(true);
  });

  it('allows exactly the limit', () => {
    expect(exceedsJsonValues(Array(MAX_JSON_VALUES - 1).fill(0))).toBe(false);
    expect(exceedsJsonValues(Array(MAX_JSON_VALUES).fill(0))).toBe(true);
  });

  it('counts a getter as one value without running it', () => {
    const get = () => { throw new Error('ran the getter'); };
    const fields = Object.defineProperty({ a: 1 }, 'b', { enumerable: true, get });
    const list = Object.defineProperty([1, 2], 0, { enumerable: true, get });
    expect([exceedsJsonValues(fields, 3), exceedsJsonValues(fields, 2)]).toEqual([false, true]);
    expect([exceedsJsonValues(list, 3), exceedsJsonValues(list, 2)]).toEqual([false, true]);
  });

  it('stops counting a value that refers to itself', () => {
    const loop: unknown[] = [];
    loop.push(loop);
    expect(exceedsJsonValues(loop, 10)).toBe(true);
  });
});
