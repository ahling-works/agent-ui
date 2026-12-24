/** Where a dragged part would land. Pure geometry, so it can be tested without a page. */

export type Rect = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };

/** One region of one container. A container with named regions has a zone for each. */
export type DropZone = {
  readonly parentId: string;
  readonly slot?: string;
  readonly rect: Rect;
  readonly depth: number;
  /** The parts in this region, each with its place among all of the parent's children. */
  readonly children: readonly { readonly index: number; readonly rect: Rect }[];
  /** Where a part goes in the parent when this region is empty. */
  readonly end: number;
};

export type DropTarget = {
  readonly parentId: string;
  readonly slot?: string;
  /** Counts the parent's children without the part being dragged. */
  readonly index: number;
  /** The line to draw, or the whole box when the parent is empty. */
  readonly marker: Rect;
  readonly shape: 'horizontal' | 'vertical' | 'box';
};

type Point = { readonly x: number; readonly y: number };

/** Close to a container's edge means "beside it", so a part can always be placed next to a full-width group. */
const EDGE = 7;
const LINE_GAP = 4;

function inside({ x, y }: Point, rect: Rect, inset = 0): boolean {
  return x >= rect.left + inset && x <= rect.right - inset && y >= rect.top + inset && y <= rect.bottom - inset;
}

function distance({ x, y }: Point, rect: Rect): number {
  const dx = Math.max(rect.left - x, 0, x - rect.right);
  const dy = Math.max(rect.top - y, 0, y - rect.bottom);
  return Math.hypot(dx, dy);
}

function overlaps(startA: number, endA: number, startB: number, endB: number): boolean {
  const shared = Math.min(endA, endB) - Math.max(startA, startB);
  return shared > Math.min(endA - startA, endB - startB) / 2;
}

/** Read from where the children actually are, so any layout component works without being listed. */
function flowsSideways(zone: DropZone, index: number): boolean {
  const current = zone.children[index]!.rect;
  const beside = zone.children[index + 1] ?? zone.children[index - 1];
  return beside !== undefined && overlaps(current.top, current.bottom, beside.rect.top, beside.rect.bottom);
}

function markerFor(zone: DropZone, child: Rect, sideways: boolean, after: boolean): Pick<DropTarget, 'marker' | 'shape'> {
  if (sideways) {
    const x = after ? child.right + LINE_GAP : child.left - LINE_GAP;
    return { shape: 'vertical', marker: { left: x, right: x, top: child.top, bottom: child.bottom } };
  }
  const y = after ? child.bottom + LINE_GAP : child.top - LINE_GAP;
  return { shape: 'horizontal', marker: { left: Math.max(child.left, zone.rect.left), right: Math.min(child.right, zone.rect.right), top: y, bottom: y } };
}

function deepestZone(point: Point, zones: readonly DropZone[]): DropZone | undefined {
  const root = zones.find((zone) => zone.depth === 0);
  const hits = zones.filter((zone) => zone.depth > 0 && inside(point, zone.rect, EDGE));
  return hits.reduce<DropZone | undefined>((best, zone) => (!best || zone.depth >= best.depth ? zone : best), undefined) ?? root;
}

export function findDropTarget(point: Point, zones: readonly DropZone[]): DropTarget | undefined {
  const zone = deepestZone(point, zones);
  if (!zone) return undefined;
  const place = { parentId: zone.parentId, ...(zone.slot ? { slot: zone.slot } : {}) };
  if (zone.children.length === 0) return { ...place, index: zone.end, marker: zone.rect, shape: 'box' };
  const nearest = zone.children.reduce((best, child, position) => {
    const away = distance(point, child.rect);
    return away < best.away ? { position, away } : best;
  }, { position: 0, away: Number.POSITIVE_INFINITY }).position;
  const { rect: child, index } = zone.children[nearest]!;
  const sideways = flowsSideways(zone, nearest);
  const after = sideways ? point.x > (child.left + child.right) / 2 : point.y > (child.top + child.bottom) / 2;
  return { ...place, index: index + (after ? 1 : 0), ...markerFor(zone, child, sideways, after) };
}

/** The same target with its marker kept inside the scrolling area, so it is never drawn over what surrounds it. */
export function clipMarker(target: DropTarget, bounds: Rect): DropTarget {
  const { marker } = target;
  const across = (x: number) => Math.min(Math.max(x, bounds.left), bounds.right);
  const down = (y: number) => Math.min(Math.max(y, bounds.top), bounds.bottom);
  return { ...target, marker: { left: across(marker.left), right: across(marker.right), top: down(marker.top), bottom: down(marker.bottom) } };
}
