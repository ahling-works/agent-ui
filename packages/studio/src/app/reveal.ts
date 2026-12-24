import type { Rect } from './drop-target.js';
import { prefersLessMotion } from './motion.js';

/** Room for the name above a selected part. */
const ABOVE = 40;
const BELOW = 20;

/** Scrolls a part into the visible share of the canvas, and only when it is not there already. */
export function reveal(scroller: HTMLElement, rect: Rect, covered: number): void {
  const box = scroller.getBoundingClientRect();
  const top = box.top + ABOVE;
  const bottom = box.bottom - covered - BELOW;
  if (rect.top >= top && rect.bottom <= bottom) return;
  const middle = (top + bottom) / 2;
  const tall = rect.bottom - rect.top > bottom - top;
  // A part taller than the space stays put while it fills the middle, and otherwise shows its start.
  if (tall && rect.top < middle && rect.bottom > middle) return;
  const by = tall || rect.top < top ? rect.top - top : rect.bottom - bottom;
  scroller.scrollBy({ top: by, behavior: prefersLessMotion() ? 'auto' : 'smooth' });
}
