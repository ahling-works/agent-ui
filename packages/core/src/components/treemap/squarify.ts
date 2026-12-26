/** A tile's place, in the units of the box it was laid out in. */
export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** How far from square the worst tile of a strip is, 1 being square. `side` is the strip's length, `sum` its area. */
function worst(largest: number, smallest: number, sum: number, side: number): number {
  const stretch = (side * side) / (sum * sum);
  return Math.max(stretch * largest, 1 / (stretch * smallest));
}

/**
 * Squarified treemap layout (Bruls, Huizing and van Wijk).
 *
 * Fills a `width` by `height` box with one tile per value, each with an area
 * in proportion. Tiles go down in strips along the shorter side of the space
 * left, and a strip takes one more only while that keeps its worst tile at
 * least as square. `values` must be positive and sorted largest first, which
 * is what makes one pass enough: each value is tried at most twice.
 */
export function squarify(values: readonly number[], width: number, height: number): readonly Rect[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!(total > 0) || !(width > 0) || !(height > 0)) return [];
  const scale = (width / total) * height;
  const areas = values.map((value) => value * scale);
  const rects: Rect[] = [];
  let x = 0;
  let y = 0;
  let from = 0;
  while (from < areas.length) {
    const freeWidth = Math.max(0, width - x);
    const freeHeight = Math.max(0, height - y);
    const side = Math.min(freeWidth, freeHeight);
    const largest = areas[from]!;
    let sum = largest;
    let to = from + 1;
    while (to < areas.length) {
      const next = areas[to]!;
      if (worst(largest, next, sum + next, side) > worst(largest, areas[to - 1]!, sum, side)) break;
      sum += next;
      to += 1;
    }
    const down = freeWidth >= freeHeight;
    // The last strip takes what is left, so rounding never leaves a sliver.
    const thickness = to === areas.length ? (down ? freeWidth : freeHeight) : side > 0 ? sum / side : 0;
    let along = 0;
    for (let index = from; index < to; index += 1) {
      const length = (areas[index]! / sum) * side;
      rects.push(down
        ? { x, y: y + along, width: thickness, height: length }
        : { x: x + along, y, width: length, height: thickness });
      along += length;
    }
    if (down) x += thickness;
    else y += thickness;
    from = to;
  }
  return rects;
}

/**
 * The tile an arrow key reaches from `from`: the nearest one past that edge,
 * favouring those that share the most of it. `dx` and `dy` point along the box's own axes.
 */
export function neighbour(rects: readonly Rect[], from: number, dx: number, dy: number): number | undefined {
  const start = rects[from];
  if (!start) return undefined;
  const slack = 1e-6 * Math.max(...rects.map((rect) => Math.max(rect.x + rect.width, rect.y + rect.height)));
  const middle = (rect: Rect) => (dx === 0 ? rect.x + rect.width / 2 : rect.y + rect.height / 2);
  const gap = (rect: Rect) => {
    if (dx > 0) return rect.x - (start.x + start.width);
    if (dx < 0) return start.x - (rect.x + rect.width);
    return dy > 0 ? rect.y - (start.y + start.height) : start.y - (rect.y + rect.height);
  };
  let best: number | undefined;
  let bestCost = Infinity;
  for (const [index, rect] of rects.entries()) {
    const distance = gap(rect);
    if (index === from || distance < -slack) continue;
    // Straight ahead matters more than close by, so a row is walked in order.
    const cost = distance * 2 + Math.abs(middle(rect) - middle(start));
    if (cost < bestCost) {
      best = index;
      bestCost = cost;
    }
  }
  return best;
}
