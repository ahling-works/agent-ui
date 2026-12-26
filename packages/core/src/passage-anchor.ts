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
  | { readonly status: 'ambiguous' | 'missing' };

export const PASSAGE_CONTEXT = 60;

/** A passage this long is its own proof. A shorter one is a word or two that may well stand elsewhere. */
const DISTINCTIVE = 32;
/** How much of the text on one side is enough to know a passage by, when the other side changed. */
const NEARBY = 16;

/** Describe a passage so it can be found again. */
export function anchorPassage(text: string, { start, end }: PassageRange): AnchoredPassage {
  return {
    quote: text.slice(start, end),
    start,
    prefix: text.slice(Math.max(0, start - PASSAGE_CONTEXT), start),
    suffix: text.slice(end, end + PASSAGE_CONTEXT),
  };
}

/** For each position, how much of the needle's head also ends there. */
function borders(needle: string): Int32Array {
  const table = new Int32Array(needle.length);
  let matched = 0;
  for (let at = 1; at < needle.length; at += 1) {
    while (matched > 0 && needle.charCodeAt(at) !== needle.charCodeAt(matched)) matched = table[matched - 1]!;
    if (needle.charCodeAt(at) === needle.charCodeAt(matched)) matched += 1;
    table[at] = matched;
  }
  return table;
}

/**
 * The first two places `needle` occurs, overlapping ones included.
 *
 * Knuth-Morris-Pratt rather than `indexOf`, whose time on repetitive text grows
 * with the text and the needle multiplied together.
 */
export function firstTwo(text: string, needle: string): readonly number[] {
  if (needle === '' || needle.length > text.length) return [];
  const table = borders(needle);
  const found: number[] = [];
  let matched = 0;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    while (matched > 0 && code !== needle.charCodeAt(matched)) matched = table[matched - 1]!;
    if (code === needle.charCodeAt(matched)) matched += 1;
    if (matched < needle.length) continue;
    found.push(at - needle.length + 1);
    if (found.length === 2) break;
    matched = table[matched - 1]!;
  }
  return found;
}

export function locatePassage(text: string, { quote, start = -1, prefix = '', suffix = '' }: PassageAnchor): PassageMatch {
  const at = (from: number): PassageMatch => ({ status: 'found', range: { start: from, end: from + quote.length } });
  const contexts = [[prefix, suffix], [prefix.slice(-NEARBY), ''], ['', suffix.slice(0, NEARBY)]].filter((pair) => pair.join('') !== '');
  // A place alone cannot tell equal passages apart, so it counts only with the words around it.
  if (contexts.length > 0 && start >= prefix.length && text.startsWith(prefix + quote + suffix, start - prefix.length)) return at(start);
  for (const [before = '', after = ''] of contexts) {
    const places = firstTwo(text, before + quote + after);
    if (places.length === 1) return at(places[0]! + before.length);
  }
  const places = firstTwo(text, quote);
  if (places.length === 1 && (contexts.length === 0 || quote.length >= DISTINCTIVE)) return at(places[0]!);
  return { status: places.length > 1 ? 'ambiguous' : 'missing' };
}
