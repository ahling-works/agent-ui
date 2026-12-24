import { clipMarker, findDropTarget, type DropTarget, type DropZone } from './drop-target.js';

/** Dragging with a mouse, pen or finger. The same drag carries a new part or one already in the recipe. */

export type DragSource =
  | { readonly kind: 'new'; readonly component: string; readonly label: string }
  | { readonly kind: 'existing'; readonly id: string; readonly label: string };

export type DropArea = {
  readonly scroller: HTMLElement;
  readonly zones: (source: DragSource) => readonly DropZone[];
};

export type DragHooks = {
  readonly signal: AbortSignal;
  /** The part under the pointer, or undefined when this press starts no drag. */
  readonly sourceFor: (event: PointerEvent) => DragSource | undefined;
  /** The place under the pointer that takes drops. Letting go anywhere else cancels. */
  readonly areaAt: (x: number, y: number) => DropArea | undefined;
  readonly onStart: (source: DragSource, x: number, y: number) => void;
  readonly onMove: (x: number, y: number, target: DropTarget | undefined) => void;
  readonly onEnd: (source: DragSource, target: DropTarget | undefined) => void;
};

const START_DISTANCE = 4;
/** A finger has to rest first, so that swiping still scrolls the parts. */
const TOUCH_HOLD_MS = 220;
/** Moving further than this before the hold ends means a swipe. */
const TOUCH_SLIP = 8;
const SCROLL_EDGE = 36;
const SCROLL_STEP = 10;

type Session = { readonly source: DragSource; readonly pointerId: number; readonly x: number; readonly y: number; readonly touch: boolean; hold: number; active: boolean };

export function installDrag(root: HTMLElement, hooks: DragHooks): void {
  let session: Session | undefined;
  let area: DropArea | undefined;
  let zones: readonly DropZone[] = [];
  let point = { x: 0, y: 0 };
  let target: DropTarget | undefined;
  let frame = 0;
  const { signal } = hooks;

  function finish(landed: boolean): void {
    const ended = session;
    session = undefined;
    cancelAnimationFrame(frame);
    window.clearTimeout(ended?.hold);
    if (ended?.active) {
      // The browser presses whatever is under a finished drag; see the click listener.
      root.dataset['dragged'] = 'true';
      window.setTimeout(() => { delete root.dataset['dragged']; });
      hooks.onEnd(ended.source, landed ? target : undefined);
    }
    target = undefined;
  }

  function begin(current: Session): void {
    current.active = true;
    area = undefined;
    root.setPointerCapture(current.pointerId);
    hooks.onStart(current.source, point.x, point.y);
    frame = requestAnimationFrame(track);
  }

  function scrollAtEdge({ scroller }: DropArea): boolean {
    const box = scroller.getBoundingClientRect();
    const before = scroller.scrollTop;
    if (point.y < box.top + SCROLL_EDGE) scroller.scrollTop -= SCROLL_STEP;
    else if (point.y > box.bottom - SCROLL_EDGE) scroller.scrollTop += SCROLL_STEP;
    return scroller.scrollTop !== before;
  }

  function track(): void {
    if (!session?.active) return;
    const next = hooks.areaAt(point.x, point.y);
    const moved = next !== undefined && scrollAtEdge(next);
    // Measuring every part is the slow step, and nothing moves during a drag
    // except by scrolling.
    if (next?.scroller !== area?.scroller || moved) zones = next?.zones(session.source) ?? [];
    area = next;
    const found = next && findDropTarget(point, zones);
    target = found && clipMarker(found, next.scroller.getBoundingClientRect());
    hooks.onMove(point.x, point.y, target);
    frame = requestAnimationFrame(track);
  }

  function follow(current: Session, event: PointerEvent): void {
    const moved = Math.hypot(event.clientX - current.x, event.clientY - current.y);
    if (current.touch && moved > TOUCH_SLIP) finish(false);
    else if (!current.touch && moved >= START_DISTANCE) begin(current);
  }

  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || session) return;
    const source = hooks.sourceFor(event);
    if (!source) return;
    point = { x: event.clientX, y: event.clientY };
    const touch = event.pointerType === 'touch';
    const next: Session = { source, pointerId: event.pointerId, ...point, touch, hold: 0, active: false };
    if (touch) next.hold = window.setTimeout(() => begin(next), TOUCH_HOLD_MS);
    session = next;
  }, { signal });

  root.addEventListener('pointermove', (event) => {
    if (!session || event.pointerId !== session.pointerId) return;
    point = { x: event.clientX, y: event.clientY };
    if (!session.active) follow(session, event);
  }, { signal });

  // A second finger can come and go without ending the drag.
  const release = (event: PointerEvent, landed: boolean) => { if (event.pointerId === session?.pointerId) finish(landed); };
  root.addEventListener('pointerup', (event) => release(event, true), { signal });
  root.addEventListener('pointercancel', (event) => release(event, false), { signal });
  signal.addEventListener('abort', () => finish(false), { once: true });
  root.ownerDocument.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !session?.active) return;
    event.preventDefault();
    event.stopPropagation();
    finish(false);
  }, { signal, capture: true });
  // Without this a touch drag would also scroll the page under it.
  root.addEventListener('touchmove', (event) => { if (session?.active) event.preventDefault(); }, { signal, passive: false });
  // A drag that ends over a button must not also press it.
  root.addEventListener('click', (event) => {
    if (root.dataset['dragged'] !== 'true') return;
    event.preventDefault();
    event.stopPropagation();
  }, { signal, capture: true });
}
