import { describe, expect, it } from 'vitest';
import { neighbour, squarify } from './squarify.js';

const area = ({ width, height }: { width: number; height: number }) => width * height;

describe('squarify', () => {
  it('gives each value its share of the box, inside it, with no two tiles overlapping', () => {
    const values = [60, 60, 40, 30, 20, 10, 1, 0.5];
    const total = values.reduce((sum, value) => sum + value, 0);
    const rects = squarify(values, 3, 2);
    expect(rects).toHaveLength(values.length);
    rects.forEach((rect, index) => {
      expect(area(rect)).toBeCloseTo((values[index]! / total) * 6, 8);
      expect(Math.min(rect.x, rect.y)).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(3 + 1e-9);
      expect(rect.y + rect.height).toBeLessThanOrEqual(2 + 1e-9);
      for (const other of rects.slice(index + 1)) {
        const across = Math.min(rect.x + rect.width, other.x + other.width) - Math.max(rect.x, other.x);
        const down = Math.min(rect.y + rect.height, other.y + other.height) - Math.max(rect.y, other.y);
        expect(Math.min(across, down)).toBeLessThan(1e-9);
      }
    });
  });

  it('lays out the worked example of the published algorithm', () => {
    const rects = squarify([6, 6, 4, 3, 2, 2, 1], 6, 4);
    expect(rects.slice(0, 3).map((rect) => [rect.x, rect.y, rect.width, rect.height].map((n) => Number(n.toFixed(2))))).toEqual([
      [0, 0, 3, 2], [0, 2, 3, 2], [3, 0, 1.71, 2.33],
    ]);
  });

  it('stays far squarer than slices would', () => {
    const rects = squarify(Array.from({ length: 30 }, () => 1), 16, 9);
    expect(Math.max(...rects.map((r) => Math.max(r.width / r.height, r.height / r.width)))).toBeLessThan(3);
  });

  it('returns nothing it cannot place, and survives extreme values', () => {
    expect([squarify([], 1, 1), squarify([1], 0, 1), squarify([0], 1, 1)]).toEqual([[], [], []]);
    const rects = squarify([Number.MAX_SAFE_INTEGER, 1, 1, 0.0001], 16, 9);
    expect(rects.flatMap((rect) => Object.values(rect)).every(Number.isFinite)).toBe(true);
  });

  it('does not slow down with the square of the input', () => {
    // Each value is read a bounded number of times, so count reads rather than time.
    const reads = (count: number) => {
      let seen = 0;
      const values = new Proxy(Array.from({ length: count }, (_, index) => count - index), {
        get: (target, key, receiver) => { if (typeof key === 'string' && /^\d+$/.test(key)) seen += 1; return Reflect.get(target, key, receiver); },
      });
      squarify(values, 16, 9);
      return seen;
    };
    expect(reads(4_000) / reads(1_000)).toBeLessThan(5);
  });
});

describe('neighbour', () => {
  const grid = [
    { x: 0, y: 0, width: 1, height: 1 }, { x: 1, y: 0, width: 1, height: 1 },
    { x: 0, y: 1, width: 1, height: 1 }, { x: 1, y: 1, width: 1, height: 1 },
  ];

  it('goes to the tile that lies that way, and nowhere past the edge', () => {
    expect([neighbour(grid, 0, 1, 0), neighbour(grid, 0, 0, 1), neighbour(grid, 3, -1, 0), neighbour(grid, 3, 0, -1)]).toEqual([1, 2, 2, 1]);
    expect([neighbour(grid, 0, -1, 0), neighbour(grid, 1, 1, 0), neighbour(grid, 9, 1, 0)]).toEqual([undefined, undefined, undefined]);
  });

  it('can reach every tile from the first by arrows alone', () => {
    const rects = squarify([50, 40, 30, 20, 12, 9, 7, 5, 3, 2, 1, 0.2], 16, 9);
    const reached = new Set([0]);
    for (const from of reached) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const to = neighbour(rects, from, dx, dy);
        if (to !== undefined) reached.add(to);
      }
    }
    expect(reached.size).toBe(rects.length);
  });
});
