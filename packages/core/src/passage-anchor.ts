/**
 * Where a quoted passage sits in a text that may have changed since.
 *
 * An anchor is the quoted words, where they started, and a little of the text
 * on either side. The place is the fast answer and the words are the proof: a
 * place whose words no longer match is never believed. When the words are gone,
 * or fit more than one place, the answer says so instead of picking one.
 */
export type PassageAnchor = {
  readonly quote: string;
  readonly start?: number | undefined;
  readonly prefix?: string | undefined;
  readonly suffix?: string | undefined;
};

/** An anchor written by this kit, which always knows its place and its neighbours. */
export type AnchoredPassage = { readonly quote: string; readonly start: number; readonly prefix: string; readonly suffix: string };

export type PassageRange = { readonly start: number; readonly end: number };

export type PassageMatch =
  | { readonly status: 'found'; readonly range: PassageRange }
  /** `uncertain`: the words are in the text, but more than once, or no longer beside the text they stood by. */
  | { readonly status: 'uncertain' | 'missing' };

export const PASSAGE_CONTEXT = 60;

/**
 * This much text is proof of a place: a passage by itself, or the text on one
 * side of it when the other side changed. Less is a turn of phrase that may
 * well stand elsewhere.
 */
const DISTINCTIVE = 32;

/** Without half an emoji at an edge, which cannot be written as UTF-8. */
const whole = (cut: string) => cut.replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, '');

/** Describe a passage so it can be found again. */
export function anchorPassage(text: string, { start, end }: PassageRange): AnchoredPassage {
  return {
    quote: text.slice(start, end),
    start,
    prefix: whole(text.slice(Math.max(0, start - PASSAGE_CONTEXT), start)),
    suffix: whole(text.slice(end, end + PASSAGE_CONTEXT)),
  };
}

/**
 * The first two places `needle` occurs, overlapping ones included.
 *
 * Knuth-Morris-Pratt rather than `indexOf`, whose time on repetitive text grows
 * with the text and the needle multiplied together. One pass reads the needle
 * and then the text; while in the needle it notes, for each position, how much
 * of the needle's head also ends there.
 */
export function firstTwo(text: string, needle: string): readonly number[] {
  const { length } = needle;
  const found: number[] = [];
  if (length === 0) return found;
  const heads = new Int32Array(length);
  let matched = 0;
  for (let at = 1; at < length + text.length && found.length < 2; at += 1) {
    const inText = at - length;
    if (inText === 0) matched = 0;
    const code = inText < 0 ? needle.charCodeAt(at) : text.charCodeAt(inText);
    // Past a whole match there is no next character, so that one falls back too.
    while (matched > 0 && code !== needle.charCodeAt(matched)) matched = heads[matched - 1]!;
    if (code === needle.charCodeAt(matched)) matched += 1;
    if (inText < 0) heads[at] = matched;
    else if (matched === length) found.push(inText - length + 1);
  }
  return found;
}

export function locatePassage(text: string, { quote, start = -1, prefix = '', suffix = '' }: PassageAnchor): PassageMatch {
  const at = (from: number): PassageMatch => ({ status: 'found', range: { start: from, end: from + quote.length } });
  const contexts = [[prefix, suffix], [prefix.slice(-PASSAGE_CONTEXT), ''], ['', suffix.slice(0, PASSAGE_CONTEXT)]].filter(
    (pair, oneSided) => pair.join('').length >= (oneSided ? DISTINCTIVE : 1),
  );
  // A place alone cannot tell equal passages apart, so it counts only with the words around it.
  if (contexts.length > 0 && start >= prefix.length && text.startsWith(prefix + quote + suffix, start - prefix.length)) return at(start);
  for (const [before = '', after = ''] of contexts) {
    const places = firstTwo(text, before + quote + after);
    if (places.length === 1) return at(places[0]! + before.length);
  }
  const places = firstTwo(text, quote);
  if (places.length === 1 && (contexts.length === 0 || quote.length >= DISTINCTIVE)) return at(places[0]!);
  return { status: places.length > 0 ? 'uncertain' : 'missing' };
}
