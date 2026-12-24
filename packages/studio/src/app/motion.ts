import type { CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import type { Rect } from './drop-target.js';

/** Movement in the canvas. It shows where a part came from and where it went, and is skipped when the person asked for less. */

type Moving = {
  readonly rectOf: (id: string) => Rect | undefined;
  readonly elementOf: (id: string) => HTMLElement | undefined;
};

type Offset = { readonly x: number; readonly y: number };

const GLIDE = { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' } as const;
const ARRIVE = { duration: 220, easing: 'cubic-bezier(0, 0, 0, 1)' } as const;
const PART = { duration: 160, easing: 'cubic-bezier(0.2, 0, 0, 1)' } as const;
/** How far neighbours step aside. Less than half the usual gap, so nothing overlaps. */
const STEP = 7;
const STILL: Offset = { x: 0, y: 0 };

export function prefersLessMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Which parts there are and in what order. Editing a setting leaves it unchanged. */
export function structureOf(node: CompositionNode): string {
  return `${node.id}/${node.slot ?? ''}(${(node.children ?? []).map(structureOf).join()})`;
}

/** Moves parts from where they were to where a change put them. */
export class Glide {
  readonly #canvas: Moving;
  readonly #onFrame: () => void;
  #running: Animation[] = [];
  #frame = 0;

  constructor(canvas: Moving, onFrame: () => void) {
    this.#canvas = canvas;
    this.#onFrame = onFrame;
  }

  /** Where every part is now, including halfway through an earlier move. */
  capture(root: CompositionNode): ReadonlyMap<string, Rect> {
    const places = new Map<string, Rect>();
    const visit = (node: CompositionNode): void => {
      const rect = this.#canvas.rectOf(node.id);
      if (rect) places.set(node.id, rect);
      node.children?.forEach(visit);
    };
    visit(root);
    return places;
  }

  play(root: CompositionNode, before: ReadonlyMap<string, Rect>): void {
    this.stop();
    if (prefersLessMotion()) return;
    // Everything is measured before anything moves, or the first move would shift the rest.
    const after = this.capture(root);
    const visit = (node: CompositionNode, carried: Offset): void => {
      const element = this.#canvas.elementOf(node.id);
      const was = before.get(node.id);
      const now = after.get(node.id);
      if (!element || !now) return;
      if (!was) return this.#run(element, [{ opacity: 0, scale: '0.97' }, { opacity: 1, scale: '1' }], ARRIVE);
      const moved = { x: was.left - now.left, y: was.top - now.top };
      // A part inside a moving part is already carried along by it.
      const x = moved.x - carried.x;
      const y = moved.y - carried.y;
      if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5) this.#run(element, [{ translate: `${x}px ${y}px` }, { translate: '0px 0px' }], GLIDE);
      node.children?.forEach((child) => visit(child, moved));
    };
    visit(root, STILL);
    this.#follow();
  }

  stop(): void {
    cancelAnimationFrame(this.#frame);
    this.#running.forEach((animation) => animation.cancel());
    this.#running = [];
  }

  #run(element: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions): void {
    this.#running.push(element.animate(frames, timing));
  }

  /** Keeps the outline around the selected part on the part while it moves. */
  #follow(): void {
    this.#running = this.#running.filter((animation) => animation.playState === 'running');
    this.#onFrame();
    if (this.#running.length > 0) this.#frame = requestAnimationFrame(() => this.#follow());
  }
}

export type Opening = { readonly before: readonly HTMLElement[]; readonly after: readonly HTMLElement[]; readonly sideways: boolean };

/** Opens a small gap where a dragged part would land. */
export class Parting {
  #shifts = new Map<HTMLElement, { readonly to: string; readonly animation: Animation }>();

  show({ before, after, sideways }: Opening): void {
    if (prefersLessMotion()) return;
    const by = (distance: number) => (sideways ? `${distance}px 0px` : `0px ${distance}px`);
    const wanted = new Map([...before.map((element) => [element, by(-STEP)] as const), ...after.map((element) => [element, by(STEP)] as const)]);
    for (const element of [...this.#shifts.keys()]) if (!wanted.has(element)) this.#release(element);
    wanted.forEach((to, element) => this.#shift(element, to));
  }

  /** Lets everything slide back. */
  close(): void {
    for (const element of [...this.#shifts.keys()]) this.#release(element);
  }

  /** Puts everything back at once, for measuring. */
  reset(): void {
    this.#shifts.forEach(({ animation }) => animation.cancel());
    this.#shifts.clear();
  }

  #shift(element: HTMLElement, to: string): void {
    const current = this.#shifts.get(element);
    if (current?.to === to) return;
    const from = getComputedStyle(element).translate;
    current?.animation.cancel();
    this.#shifts.set(element, { to, animation: element.animate({ translate: [from === 'none' ? '0px 0px' : from, to] }, { ...PART, fill: 'forwards' }) });
  }

  #release(element: HTMLElement): void {
    const from = getComputedStyle(element).translate;
    this.#shifts.get(element)?.animation.cancel();
    this.#shifts.delete(element);
    if (from !== 'none') element.animate({ translate: [from, '0px 0px'] }, PART);
  }
}
