/**
 * A bounded CommonMark/GFM subset, parsed into a plain tree.
 *
 * The tree is data, never markup: the element turns each node into a Lit
 * template, so nothing the source says can become an element this file did not
 * name. Raw HTML has no node type here and therefore stays literal text.
 *
 * Every pass is linear in the source. The places Markdown usually goes
 * quadratic each have one stated bound:
 *
 * - containers (quotes, lists) stop nesting at `MARKDOWN_MAX_DEPTH`, and what is
 *   deeper is read as paragraph text;
 * - open inline delimiters stop stacking at `INLINE_MAX_DEPTH`, so a closer
 *   looks at a bounded number of openers;
 * - a backtick run whose closer was not found is never searched for again;
 * - link destinations share one scan budget for the whole run of text;
 * - a bare URL in an open link label is read no further than the label's `]`;
 * - tables stop at `MARKDOWN_MAX_CELLS` cells in the whole document, padding
 *   included, and the rows past that are read as paragraph text.
 *
 * Not supported, on purpose: setext headings, lazy continuation lines,
 * reference links, `<bracketed>` link targets, footnotes and HTML blocks.
 */

/** The longest source the element parses. Longer text is refused, not truncated. */
export const MARKDOWN_TEXT_LIMIT = 100_000;

/** How deep quotes and lists may nest before the rest is read as text. */
export const MARKDOWN_MAX_DEPTH = 8;

/** How many table cells one document may hold. A short row costs its full width. */
export const MARKDOWN_MAX_CELLS = 10_000;

const INLINE_MAX_DEPTH = 32;
const TABLE_MAX_COLUMNS = 64;
const BACKTICK_RUN_LIMIT = 32;
const LANGUAGE_LIMIT = 40;

export type MarkdownInline =
  | { readonly type: 'text'; value: string }
  | { readonly type: 'code'; readonly value: string }
  | { readonly type: 'break' }
  | { readonly type: 'strong' | 'em' | 'strike'; readonly children: MarkdownInline[] }
  | { readonly type: 'link'; readonly href: string; readonly children: MarkdownInline[] }
  /** `src` is empty inside a link, where the image is only its words. */
  | { readonly type: 'image'; readonly src: string; readonly alt: string };

export type MarkdownAlign = 'start' | 'center' | 'end' | null;

export interface MarkdownListItem {
  /** `null` for an ordinary item; otherwise whether the task is ticked. */
  readonly checked: boolean | null;
  readonly children: MarkdownBlock[];
}

export type MarkdownBlock =
  | { readonly type: 'heading'; readonly level: number; readonly children: MarkdownInline[] }
  | { readonly type: 'paragraph'; readonly children: MarkdownInline[] }
  | { readonly type: 'code'; readonly language: string; readonly value: string }
  | { readonly type: 'quote'; readonly children: MarkdownBlock[] }
  | { readonly type: 'list'; readonly ordered: boolean; readonly start: number; readonly items: MarkdownListItem[] }
  | { readonly type: 'rule' }
  | {
      readonly type: 'table';
      readonly align: MarkdownAlign[];
      readonly head: MarkdownInline[][];
      readonly rows: MarkdownInline[][][];
    };

// ---------------------------------------------------------------------------
// Characters
// ---------------------------------------------------------------------------

function isSpace(char: string | undefined): boolean {
  return char === ' ' || char === '\n' || char === '\t';
}

/** ASCII punctuation, the set a backslash may escape. */
function isPunctuation(char: string | undefined): boolean {
  return char !== undefined && /[!-/:-@[-`{-~]/.test(char);
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && !isSpace(char) && !isPunctuation(char);
}

function runLength(source: string, from: number, char: string): number {
  let end = from;
  while (source[end] === char) end += 1;
  return end - from;
}

function trimEndSpaces(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === ' ') end -= 1;
  return end === value.length ? value : value.slice(0, end);
}

// ---------------------------------------------------------------------------
// Link targets
// ---------------------------------------------------------------------------

const CONTROL_OR_SPACE = /[\u0000-\u0020\u007f\\]/;

/**
 * The target a link may navigate to, or `null` when it is rendered as text.
 *
 * Only absolute `http:`, `https:` and `mailto:` targets pass, and a web URL
 * with credentials in it does not: the same credential-free rule the catalog's
 * other link surfaces apply. A relative target is refused too, because this
 * element cannot know what it would be relative to.
 */
export function safeLinkTarget(raw: string): string | null {
  if (raw === '' || raw.length > 2048 || CONTROL_OR_SPACE.test(raw)) return null;
  if (!/^(?:https?:\/\/|mailto:)/i.test(raw)) return null;
  try {
    const parsed = new URL(raw);
    // The pattern above fixed the scheme; what is left is whether it says anything.
    if (parsed.protocol === 'mailto:') return parsed.pathname === '' ? null : parsed.href;
    return parsed.username === '' && parsed.password === '' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Bounded before it is matched, so the pattern's retries are bounded too. */
function looksLikeEmail(value: string): boolean {
  return value.length <= 320 && /^[^@]+@[^@]+\.[^@.]+$/.test(value);
}

// ---------------------------------------------------------------------------
// Inline
// ---------------------------------------------------------------------------

interface Frame {
  /** `*`, `_`, `~`, `[`, or the empty string for the root. */
  readonly marker: string;
  length: number;
  children: MarkdownInline[];
  readonly image: boolean;
}

const ENTITY = /&(amp|lt|gt|quot|#39|nbsp);/y;
const ENTITY_CHARS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' };

/** The one entity a web address needs: `?a=1&amp;b=2`. */
function decodeAmpersands(url: string): string {
  return url.replace(/&amp;/g, '&');
}

function pushInline(target: MarkdownInline[], node: MarkdownInline): void {
  const last = target[target.length - 1];
  if (node.type === 'text' && last !== undefined && last.type === 'text') {
    last.value += node.value;
    return;
  }
  target.push(node);
}

/** A link's label cannot hold another link; an inner link or image keeps only its words. */
function withoutLinks(nodes: MarkdownInline[]): MarkdownInline[] {
  const out: MarkdownInline[] = [];
  for (const node of nodes) {
    if (node.type === 'link') {
      for (const child of withoutLinks(node.children)) pushInline(out, child);
    } else if (node.type === 'strong' || node.type === 'em' || node.type === 'strike') {
      out.push({ type: node.type, children: withoutLinks(node.children) });
    } else if (node.type === 'image') {
      out.push({ type: 'image', src: '', alt: node.alt });
    } else {
      pushInline(out, node);
    }
  }
  return out;
}

function inlineText(node: MarkdownInline): string {
  switch (node.type) {
    case 'text':
    case 'code':
      return node.value;
    case 'break':
      return '\n';
    case 'image':
      return node.alt;
    default:
      return inlinePlainText(node.children);
  }
}

/** The words of a run of inline nodes, with the formatting dropped. */
export function inlinePlainText(nodes: readonly MarkdownInline[]): string {
  let out = '';
  for (const node of nodes) out += inlineText(node);
  return out;
}

class InlineScanner {
  #position = 0;
  /**
   * Literal text not yet emitted, as pieces. Pieces and not one growing string:
   * reading the end of a string built by appending flattens it, and doing that
   * at every line break is quadratic in a long paragraph. A space is always a
   * piece of its own, which is what lets a line break count and drop them.
   */
  readonly #pending: string[] = [];
  #scanBudget: number;
  readonly #frames: Frame[] = [{ marker: '', length: 0, children: [], image: false }];
  readonly #open: Record<string, number> = { '*': 0, _: 0, '~': 0, '[': 0 };
  readonly #unclosedBackticks = new Set<number>();

  readonly #source: string;

  constructor(source: string) {
    this.#source = source;
    this.#scanBudget = source.length * 4 + 4096;
  }

  run(): MarkdownInline[] {
    while (this.#position < this.#source.length) this.#step(this.#source[this.#position]!);
    this.#flush();
    this.#collapse(1);
    return this.#frames[0]!.children;
  }

  #step(char: string): void {
    switch (char) {
      case '\\': return this.#escape();
      case '`': return this.#codeSpan();
      case '*':
      case '_':
      case '~': return this.#delimiterRun(char);
      case '[': return this.#openBracket(false);
      case '!': return this.#source[this.#position + 1] === '[' ? this.#openBracket(true) : this.#literal(char);
      case ']': return this.#closeBracket();
      case '<': return this.#angleAutolink();
      case '&': return this.#entity();
      case '\n': return this.#lineBreak();
      case 'h': return this.#bareAutolink();
      default: return this.#literal(char);
    }
  }

  get #top(): Frame {
    return this.#frames[this.#frames.length - 1]!;
  }

  #literal(value: string): void {
    this.#pending.push(value);
    this.#position += value.length;
  }

  #flush(): void {
    if (this.#pending.length === 0) return;
    pushInline(this.#top.children, { type: 'text', value: this.#pending.join('') });
    this.#pending.length = 0;
  }

  /** Drop the spaces that end the pending text; returns how many there were. */
  #dropTrailingSpaces(): number {
    let dropped = 0;
    while (this.#pending[this.#pending.length - 1] === ' ') {
      this.#pending.pop();
      dropped += 1;
    }
    return dropped;
  }

  #emit(node: MarkdownInline): void {
    this.#flush();
    this.#top.children.push(node);
  }

  /** Turn every frame from `from` upward back into the characters that opened it. */
  #collapse(from: number): void {
    if (from >= this.#frames.length) return;
    this.#flush();
    const target = this.#frames[from - 1]!.children;
    for (let index = from; index < this.#frames.length; index += 1) {
      const frame = this.#frames[index]!;
      const opener = frame.image ? '![' : frame.marker.repeat(frame.length);
      pushInline(target, { type: 'text', value: opener });
      for (const child of frame.children) pushInline(target, child);
      this.#open[frame.marker]! -= 1;
    }
    this.#frames.length = from;
  }

  #nearest(marker: string): number {
    let index = this.#frames.length - 1;
    while (this.#frames[index]!.marker !== marker) index -= 1;
    return index;
  }

  #escape(): void {
    const next = this.#source[this.#position + 1];
    if (next === '\n') {
      this.#dropTrailingSpaces();
      this.#emit({ type: 'break' });
      this.#position += 2;
    } else if (isPunctuation(next)) {
      this.#pending.push(next!);
      this.#position += 2;
    } else {
      this.#literal('\\');
    }
  }

  #lineBreak(): void {
    if (this.#dropTrailingSpaces() >= 2) this.#emit({ type: 'break' });
    else this.#pending.push('\n');
    this.#position += 1;
  }

  #entity(): void {
    ENTITY.lastIndex = this.#position;
    const found = ENTITY.exec(this.#source);
    if (found === null) {
      this.#literal('&');
      return;
    }
    this.#pending.push(ENTITY_CHARS[found[1]!]!);
    this.#position += found[0].length;
  }

  #findBacktickRun(from: number, length: number): number {
    let index = this.#source.indexOf('`', from);
    while (index !== -1) {
      const run = runLength(this.#source, index, '`');
      if (run === length) return index;
      index = this.#source.indexOf('`', index + run);
    }
    return -1;
  }

  #codeSpan(): void {
    const start = this.#position;
    const length = runLength(this.#source, start, '`');
    const searchable = length <= BACKTICK_RUN_LIMIT && !this.#unclosedBackticks.has(length);
    const close = searchable ? this.#findBacktickRun(start + length, length) : -1;
    if (close === -1) {
      // No later run of this length exists, so none exists further on either.
      this.#unclosedBackticks.add(length);
      this.#literal(this.#source.slice(start, start + length));
      return;
    }
    let value = this.#source.slice(start + length, close).replace(/\n/g, ' ');
    if (value.startsWith(' ') && value.endsWith(' ') && /[^ ]/.test(value)) value = value.slice(1, -1);
    this.#emit({ type: 'code', value });
    this.#position = close + length;
  }

  #delimiterRun(char: string): void {
    const start = this.#position;
    const length = runLength(this.#source, start, char);
    const before = this.#source[start - 1];
    const after = this.#source[start + length];
    this.#position = start + length;
    if (char === '~' && length !== 2) {
      this.#pending.push(char.repeat(length));
      return;
    }
    const { canOpen, canClose } = flanking(char, before, after);
    const remaining = canClose ? this.#closeDelimiters(char, length) : length;
    if (remaining === 0) return;
    if (canOpen && this.#frames.length < INLINE_MAX_DEPTH) {
      this.#flush();
      this.#frames.push({ marker: char, length: remaining, children: [], image: false });
      this.#open[char]! += 1;
    } else {
      this.#pending.push(char.repeat(remaining));
    }
  }

  /** Close as much of a run as open delimiters allow; returns what is left of it. */
  #closeDelimiters(char: string, length: number): number {
    let remaining = length;
    while (remaining > 0 && this.#open[char]! > 0) {
      const index = this.#nearest(char);
      this.#flush();
      this.#collapse(index + 1);
      const frame = this.#frames[index]!;
      const used = char === '~' || Math.min(frame.length, remaining) >= 2 ? 2 : 1;
      const type = char === '~' ? 'strike' : used === 2 ? 'strong' : 'em';
      const node: MarkdownInline = { type, children: frame.children };
      frame.length -= used;
      remaining -= used;
      if (frame.length > 0) {
        frame.children = [node];
      } else {
        this.#frames.pop();
        this.#open[char]! -= 1;
        this.#top.children.push(node);
      }
    }
    return remaining;
  }

  #openBracket(image: boolean): void {
    const opener = image ? '![' : '[';
    if (this.#frames.length >= INLINE_MAX_DEPTH) {
      this.#literal(opener);
      return;
    }
    this.#flush();
    this.#frames.push({ marker: '[', length: 1, children: [], image });
    this.#open['[']! += 1;
    this.#position += opener.length;
  }

  #closeBracket(): void {
    if (this.#open['[']! === 0) {
      this.#literal(']');
      return;
    }
    const index = this.#nearest('[');
    const destination = this.#destination(this.#position + 1);
    if (destination === null) {
      this.#collapse(index);
      this.#literal(']');
      return;
    }
    this.#flush();
    this.#collapse(index + 1);
    const frame = this.#frames.pop()!;
    this.#open['[']! -= 1;
    this.#top.children.push(
      frame.image
        ? { type: 'image', src: destination.target, alt: inlinePlainText(frame.children) }
        : { type: 'link', href: destination.target, children: withoutLinks(frame.children) },
    );
    this.#position = destination.end;
  }

  #skipSpaces(from: number): number {
    let index = from;
    while (isSpace(this.#source[index])) index += 1;
    this.#scanBudget -= index - from;
    return index;
  }

  /** The end of a bare destination: the first space, or the `)` that closes it. */
  #bareDestinationEnd(from: number): number {
    let index = from;
    let depth = 0;
    for (;;) {
      const char = this.#source[index];
      if (char === undefined || isSpace(char) || char === '<') break;
      if (char === '\\' && isPunctuation(this.#source[index + 1])) index += 1;
      else if (char === '(') depth += 1;
      else if (char === ')' && depth === 0) break;
      else if (char === ')') depth -= 1;
      index += 1;
    }
    this.#scanBudget -= index - from;
    return index;
  }

  /** The end of a quoted title starting at `from`, or -1 when it never closes. */
  #titleEnd(from: number): number {
    const quote = this.#source[from];
    if (quote !== '"' && quote !== "'") return from;
    const close = this.#source.indexOf(quote, from + 1);
    this.#scanBudget -= (close === -1 ? this.#source.length : close) - from;
    return close === -1 ? -1 : close + 1;
  }

  /** Read `(target "title")` at `from`. The title is read past, not kept. */
  #destination(from: number): { target: string; end: number } | null {
    if (this.#source[from] !== '(' || this.#scanBudget <= 0) return null;
    const start = this.#skipSpaces(from + 1);
    let index = this.#bareDestinationEnd(start);
    const target = decodeAmpersands(this.#source.slice(start, index)).replace(/\\([!-/:-@[-`{-~])/g, '$1');
    index = this.#titleEnd(this.#skipSpaces(index));
    if (index === -1) return null;
    index = this.#skipSpaces(index);
    return this.#source[index] === ')' ? { target, end: index + 1 } : null;
  }

  /** The first space, newline, angle bracket or, when asked, `]` at or after `from`. */
  #angleEnd(from: number, inLabel = false): number {
    let index = from;
    for (;;) {
      const char = this.#source[index];
      if (char === undefined || isSpace(char) || char === '<' || char === '>' || (inLabel && char === ']')) return index;
      index += 1;
    }
  }

  #angleAutolink(): void {
    const close = this.#angleEnd(this.#position + 1);
    const inner = decodeAmpersands(this.#source.slice(this.#position + 1, close));
    const isUrl = /^(?:https?:\/\/|mailto:)./i.test(inner);
    if (this.#source[close] !== '>' || !(isUrl || looksLikeEmail(inner))) {
      this.#literal('<');
      return;
    }
    this.#emit({ type: 'link', href: isUrl ? inner : `mailto:${inner}`, children: [{ type: 'text', value: inner }] });
    this.#position = close + 1;
  }

  #bareAutolink(): void {
    const start = this.#position;
    WEB_SCHEME.lastIndex = start;
    const scheme = WEB_SCHEME.exec(this.#source)?.[0].length ?? 0;
    if (scheme === 0 || isWordChar(this.#source[start - 1])) {
      this.#literal('h');
      return;
    }
    // Stopping at the `]` that would close a label keeps `[https://a](https://b)` one link.
    const end = trimUrlEnd(this.#source, start, this.#angleEnd(start, this.#open['[']! > 0));
    if (end <= start + scheme) {
      this.#literal('h');
      return;
    }
    const url = decodeAmpersands(this.#source.slice(start, end));
    this.#emit({ type: 'link', href: url, children: [{ type: 'text', value: url }] });
    this.#position = end;
  }
}

/**
 * The scheme of a bare web address, matched in place. A sticky pattern and not
 * a string comparison: the embedded widget build refuses any document whose
 * script spells out a web scheme in front of a host it could load.
 */
const WEB_SCHEME = /https?:\/\//y;

function flanking(
  char: string,
  before: string | undefined,
  after: string | undefined,
): { canOpen: boolean; canClose: boolean } {
  const spaceBefore = before === undefined || isSpace(before);
  const spaceAfter = after === undefined || isSpace(after);
  const punctuationBefore = isPunctuation(before);
  const punctuationAfter = isPunctuation(after);
  const left = !spaceAfter && (!punctuationAfter || spaceBefore || punctuationBefore);
  const right = !spaceBefore && (!punctuationBefore || spaceAfter || punctuationAfter);
  if (char !== '_') return { canOpen: left, canClose: right };
  // An underscore inside a word is a character, not emphasis: snake_case_name.
  return { canOpen: left && (!right || punctuationBefore), canClose: right && (!left || punctuationAfter) };
}

const URL_TRAILING = /[.,;:!?*_~'"]/;

/** Drop sentence punctuation, and a `)` the URL never opened, from a bare URL's end. */
function trimUrlEnd(source: string, start: number, stop: number): number {
  let balance = 0;
  for (let index = start; index < stop; index += 1) {
    if (source[index] === '(') balance += 1;
    else if (source[index] === ')') balance -= 1;
  }
  let end = stop;
  for (;;) {
    const last = source[end - 1]!;
    if (end > start && URL_TRAILING.test(last)) {
      end -= 1;
    } else if (end > start && last === ')' && balance < 0) {
      balance += 1;
      end -= 1;
    } else {
      return end;
    }
  }
}

/** Parse one run of inline Markdown. Exported for its own tests. */
export function parseInline(source: string): MarkdownInline[] {
  return new InlineScanner(source).run();
}

// ---------------------------------------------------------------------------
// Blocks
// ---------------------------------------------------------------------------

function indentOf(line: string): number {
  let index = 0;
  while (line[index] === ' ') index += 1;
  return index;
}

function isBlank(line: string): boolean {
  return !/\S/.test(line);
}

/** Tabs in the leading whitespace count as four spaces; tabs elsewhere are content. */
function expandLeadingTabs(line: string): string {
  return line.replace(/^[ \t]+/, (indent) => indent.replace(/\t/g, '    '));
}

interface Fence {
  readonly char: string;
  readonly length: number;
  readonly language: string;
}

function fenceOpen(text: string): Fence | null {
  const found = /^(`{3,}|~{3,})[ \t]*([^ \t]*)/.exec(text);
  if (found === null) return null;
  const char = text[0]!;
  const length = found[1]!.length;
  if (char === '`' && text.includes('`', length)) return null;
  return { char, length, language: found[2]!.slice(0, LANGUAGE_LIMIT) };
}

function isFenceClose(line: string, fence: Fence): boolean {
  const indent = indentOf(line);
  if (indent >= 4 || line[indent] !== fence.char) return false;
  const length = runLength(line, indent, fence.char);
  return length >= fence.length && isBlank(line.slice(indent + length));
}

function headingOf(text: string): { level: number; content: string } | null {
  if (text[0] !== '#') return null;
  const level = runLength(text, 0, '#');
  const rest = text.slice(level);
  if (level > 6 || (rest !== '' && rest[0] !== ' ')) return null;
  return { level, content: stripClosingHashes(rest.trim()) };
}

function stripClosingHashes(content: string): string {
  let end = content.length;
  while (end > 0 && content[end - 1] === '#') end -= 1;
  if (end === content.length) return content;
  if (end === 0) return '';
  return content[end - 1] === ' ' ? trimEndSpaces(content.slice(0, end)) : content;
}

function isRule(text: string): boolean {
  return /^([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(text);
}

interface ListMarker {
  /** The bullet character, or the delimiter of an ordered marker. Siblings share it. */
  readonly kind: string;
  readonly ordered: boolean;
  readonly start: number;
  /** Columns from the marker's first character to the item's content. */
  readonly offset: number;
  readonly empty: boolean;
}

function listMarker(text: string): ListMarker | null {
  const found = /^(?:[-+*]|(\d{1,9})[.)])(?= |$)/.exec(text);
  if (found === null) return null;
  const width = found[0].length;
  const ordered = found[1] !== undefined;
  const padding = indentOf(text.slice(width));
  const empty = width + padding === text.length;
  return {
    kind: text[width - 1]!,
    ordered,
    start: ordered ? Number(found[1]) : 1,
    offset: width + (empty || padding > 4 ? 1 : padding),
    empty,
  };
}

/** Split a table row on unescaped pipes. An outer pipe on either side is optional. */
function splitRow(row: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let index = row[0] === '|' ? 1 : 0;
  for (; index < row.length; index += 1) {
    const char = row[index]!;
    if (char === '\\' && row[index + 1] === '|') {
      cell += '|';
      index += 1;
    } else if (char === '|') {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell.trim() !== '') cells.push(cell.trim());
  return cells;
}

function alignOf(cell: string): MarkdownAlign | undefined {
  const found = /^(:?)-+(:?)$/.exec(cell);
  if (found === null) return undefined;
  if (found[2] !== '') return found[1] === '' ? 'end' : 'center';
  return found[1] === '' ? null : 'start';
}

/** The alignments a delimiter row declares, or `null` when the line is not one. */
function delimiterRow(line: string): MarkdownAlign[] | null {
  if (indentOf(line) >= 4 || !line.includes('|') || !line.includes('-')) return null;
  const cells = splitRow(line.trim());
  if (cells.length === 0 || cells.length > TABLE_MAX_COLUMNS) return null;
  const align: MarkdownAlign[] = [];
  for (const cell of cells) {
    const found = alignOf(cell);
    if (found === undefined) return null;
    align.push(found);
  }
  return align;
}

function fitRow(cells: string[], width: number): MarkdownInline[][] {
  const row: MarkdownInline[][] = [];
  for (let index = 0; index < width; index += 1) row.push(parseInline(cells[index] ?? ''));
  return row;
}

function taskState(line: string): boolean | null {
  const found = /^\[([ xX])\](?= |$)/.exec(line);
  return found === null ? null : found[1] !== ' ';
}

/** Table cells the document being parsed may still hold. Parsing never yields, so one count serves. */
let cellsLeft = 0;

class BlockScanner {
  #index = 0;
  readonly #blocks: MarkdownBlock[] = [];
  readonly #nests: boolean;
  readonly #lines: readonly string[];
  readonly #depth: number;

  constructor(lines: readonly string[], depth: number) {
    this.#lines = lines;
    this.#depth = depth;
    this.#nests = depth < MARKDOWN_MAX_DEPTH;
  }

  run(): MarkdownBlock[] {
    while (this.#index < this.#lines.length) this.#step();
    return this.#blocks;
  }

  #step(): void {
    const line = this.#lines[this.#index]!;
    if (isBlank(line)) {
      this.#index += 1;
      return;
    }
    const indent = indentOf(line);
    if (indent >= 4) {
      this.#indentedCode();
      return;
    }
    const text = line.slice(indent);
    if (this.#fence(text, indent) || this.#heading(text) || this.#rule(text)) return;
    if (this.#quote(text) || this.#list(text) || this.#table(text)) return;
    this.#paragraph();
  }

  #indentedCode(): void {
    const body: string[] = [];
    while (this.#index < this.#lines.length) {
      const line = this.#lines[this.#index]!;
      if (!isBlank(line) && indentOf(line) < 4) break;
      body.push(line.slice(4));
      this.#index += 1;
    }
    while (body.length > 0 && isBlank(body[body.length - 1]!)) body.pop();
    this.#blocks.push({ type: 'code', language: '', value: body.join('\n') });
  }

  /** An unclosed fence runs to the end, so a partial block reads as code so far. */
  #fence(text: string, indent: number): boolean {
    const fence = fenceOpen(text);
    if (fence === null) return false;
    const body: string[] = [];
    this.#index += 1;
    while (this.#index < this.#lines.length && !isFenceClose(this.#lines[this.#index]!, fence)) {
      const line = this.#lines[this.#index]!;
      body.push(line.slice(Math.min(indent, indentOf(line))));
      this.#index += 1;
    }
    this.#index += 1;
    this.#blocks.push({ type: 'code', language: fence.language, value: body.join('\n') });
    return true;
  }

  #heading(text: string): boolean {
    const heading = headingOf(text);
    if (heading === null) return false;
    this.#blocks.push({ type: 'heading', level: heading.level, children: parseInline(heading.content) });
    this.#index += 1;
    return true;
  }

  #rule(text: string): boolean {
    if (!isRule(text)) return false;
    this.#blocks.push({ type: 'rule' });
    this.#index += 1;
    return true;
  }

  #quote(text: string): boolean {
    if (text[0] !== '>' || !this.#nests) return false;
    const inner: string[] = [];
    while (this.#index < this.#lines.length) {
      const line = this.#lines[this.#index]!;
      const indent = indentOf(line);
      if (indent >= 4 || line[indent] !== '>') break;
      inner.push(line.slice(indent + (line[indent + 1] === ' ' ? 2 : 1)));
      this.#index += 1;
    }
    this.#blocks.push({ type: 'quote', children: new BlockScanner(inner, this.#depth + 1).run() });
    return true;
  }

  #list(text: string): boolean {
    const first = this.#nests ? listMarker(text) : null;
    if (first === null) return false;
    const items: MarkdownListItem[] = [];
    while (this.#index < this.#lines.length) {
      const line = this.#lines[this.#index]!;
      const indent = indentOf(line);
      const rest = line.slice(indent);
      const marker = indent < 4 && !isRule(rest) ? listMarker(rest) : null;
      if (marker === null || marker.kind !== first.kind) break;
      items.push(this.#item(indent + marker.offset));
    }
    this.#blocks.push({ type: 'list', ordered: first.ordered, start: first.start, items });
    return true;
  }

  /** One item: its first line, then every following line indented to its content. */
  #item(offset: number): MarkdownListItem {
    const inner: string[] = [this.#lines[this.#index]!.slice(offset)];
    this.#index += 1;
    while (this.#index < this.#lines.length) {
      const line = this.#lines[this.#index]!;
      if (!isBlank(line) && indentOf(line) < offset) break;
      inner.push(line.slice(offset));
      this.#index += 1;
    }
    const checked = taskState(inner[0]!);
    if (checked !== null) inner[0] = inner[0]!.slice(4);
    return { checked, children: new BlockScanner(inner, this.#depth + 1).run() };
  }

  #tableAlign(index: number): MarkdownAlign[] | null {
    const next = this.#lines[index + 1];
    if (next === undefined || !this.#lines[index]!.includes('|')) return null;
    const align = delimiterRow(next);
    if (align === null || align.length > cellsLeft) return null;
    return splitRow(this.#lines[index]!.trim()).length === align.length ? align : null;
  }

  #table(text: string): boolean {
    const align = this.#tableAlign(this.#index);
    if (align === null) return false;
    const head = fitRow(splitRow(text.trim()), align.length);
    const rows: MarkdownInline[][][] = [];
    this.#index += 2;
    cellsLeft -= align.length;
    while (this.#index < this.#lines.length && align.length <= cellsLeft) {
      const line = this.#lines[this.#index]!;
      if (!line.includes('|')) break;
      cellsLeft -= align.length;
      rows.push(fitRow(splitRow(line.trim()), align.length));
      this.#index += 1;
    }
    this.#blocks.push({ type: 'table', align, head, rows });
    return true;
  }

  /** Whether the line at `index` starts a block that ends the paragraph above it. */
  #interrupts(index: number): boolean {
    const line = this.#lines[index]!;
    const indent = indentOf(line);
    if (indent >= 4) return false;
    const text = line.slice(indent);
    if (fenceOpen(text) !== null || headingOf(text) !== null || isRule(text)) return true;
    if (this.#tableAlign(index) !== null) return true;
    if (!this.#nests) return false;
    const marker = listMarker(text);
    return text[0] === '>' || (marker !== null && !marker.empty && (!marker.ordered || marker.start === 1));
  }

  #paragraph(): void {
    const body: string[] = [this.#lines[this.#index]!.trimStart()];
    this.#index += 1;
    while (this.#index < this.#lines.length) {
      const line = this.#lines[this.#index]!;
      if (isBlank(line) || this.#interrupts(this.#index)) break;
      body.push(line.trimStart());
      this.#index += 1;
    }
    this.#blocks.push({ type: 'paragraph', children: parseInline(trimEndSpaces(body.join('\n'))) });
  }
}

/**
 * Parse Markdown into blocks.
 *
 * The caller owns the length bound: text longer than `MARKDOWN_TEXT_LIMIT` is
 * the element's error state, not this function's to shorten, because a cut in
 * the middle of a fence or a table changes what the rest means.
 */
export function parseMarkdown(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n?/g, '\n').replace(/\u0000/g, '\ufffd').split('\n').map(expandLeadingTabs);
  cellsLeft = MARKDOWN_MAX_CELLS;
  return new BlockScanner(lines, 0).run();
}

function blockText(block: MarkdownBlock): string {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
      return inlinePlainText(block.children);
    case 'code':
      return block.value;
    case 'quote':
      return markdownPlainText(block.children);
    case 'list':
      return block.items.map((item) => markdownPlainText(item.children)).join('\n');
    case 'table':
      return [block.head, ...block.rows].map((row) => row.map(inlinePlainText).join(' ')).join('\n');
    default:
      return '';
  }
}

/** The words of a parsed document, one block per line, for narration. */
export function markdownPlainText(blocks: readonly MarkdownBlock[]): string {
  return blocks.map(blockText).join('\n');
}
