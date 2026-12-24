import { literal, type StaticValue } from 'lit/static-html.js';

/** The heading levels a host may put this title at. */
export const HEADING_LEVELS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;

export type HeadingLevel = (typeof HEADING_LEVELS)[number];

/**
 * The six heading tags, as Lit static values.
 *
 * A closed map of `literal` tags rather than `unsafeStatic(this.headingLevel)`:
 * the level arrives as a prop, a prop on this surface can arrive from a model,
 * and `unsafeStatic` parses whatever it is handed straight into HTML. A map
 * cannot produce a tag nobody wrote here, so an unrecognised level is a missing
 * key — which falls back to the default below — rather than markup.
 */
const HEADING_TAGS: Record<HeadingLevel, StaticValue> = {
  h1: literal`h1`,
  h2: literal`h2`,
  h3: literal`h3`,
  h4: literal`h4`,
  h5: literal`h5`,
  h6: literal`h6`,
};

/**
 * The level used when the host says nothing, and when it says something this
 * component does not recognise.
 *
 * `h2`, never `h1`. Exactly one `h1` per document is the host's call and the
 * host is the only party that can make it: this component has no way to know
 * whether the page around it already has one, and a component that hardcoded
 * `h1` would silently break the outline of every page that did.
 */
export const DEFAULT_HEADING_LEVEL: HeadingLevel = 'h2';

export function headingTag(level: HeadingLevel): StaticValue {
  return HEADING_TAGS[Object.hasOwn(HEADING_TAGS, level) ? level : DEFAULT_HEADING_LEVEL];
}
