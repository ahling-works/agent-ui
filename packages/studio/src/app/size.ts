/**
 * How much room the builder has, measured on itself rather than the window,
 * because the app around it decides how wide it is.
 */

export type Size = 'narrow' | 'medium' | 'wide';

/** Below this a panel beside the recipe would squeeze one of them, so panels slide over it instead. */
const MEDIUM = 620;
/** From here the settings have a column of their own. */
const WIDE = 900;

export function sizeFor(width: number): Size {
  if (width >= WIDE) return 'wide';
  return width >= MEDIUM ? 'medium' : 'narrow';
}
