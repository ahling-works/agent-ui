import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import '@ahling_dev/agent-ui-core/components/button';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { anchorPassage, locatePassage, type AnchoredPassage, type PassageAnchor, type PassageMatch, type PassageRange } from '../../passage-anchor.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { ignoreHeldPress } from '../../keyboard-navigation.js';
import { KeptFocus, renderSteadyContent } from '../../steady-surface.js';
import { readSelection, wordsIn, type Word } from './selection.js';
import styles from './anchored-comments.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the text' },
  streaming: {
    title: 'More of this text is arriving',
  },
  empty: {
    title: 'No text yet',
    action: 'Add text',
  },
  error: {
    title: 'Could not show this text',
    detail: 'A thread is incomplete or used twice, or the text is too long.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the text as last received',
    detail: 'New notes may not be saved until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Text with notes' },
} as const satisfies SurfaceStateCopy;

export const ANCHORED_COMMENTS_LIMITS = {
  label: 160,
  text: 100_000,
  id: 128,
  quote: 1_500,
  context: 200,
  threads: 200,
  notes: 50,
  body: 4_000,
  author: 120,
  timeLabel: 64,
  message: 300,
} as const;

const LIMITS = ANCHORED_COMMENTS_LIMITS;
const requiredText = (max: number) => limitedText().trim().min(1).max(max);

const anchorSchema = z.object({
  quote: requiredText(LIMITS.quote).describe('The exact words, copied from text.'),
  start: wholeNumber().min(0).optional().describe('Their string index in text.'),
  prefix: limitedText().max(LIMITS.context).optional().describe('The text just before, which tells repeated passages apart.'),
  suffix: limitedText().max(LIMITS.context).optional().describe('The text just after.'),
});

const noteSchema = z.object({
  id: requiredText(LIMITS.id).describe('Stable id.'),
  author: requiredText(LIMITS.author).describe('Who wrote it.'),
  body: requiredText(LIMITS.body).describe('What it says, as plain text.'),
  timeLabel: limitedText().max(LIMITS.timeLabel).optional().describe('When it was written, in words.'),
});

const resolvedSchema = z.boolean().describe('Whether the thread is settled.');

const threadSchema = z.object({
  id: requiredText(LIMITS.id).describe('Stable id, unique in the list.'),
  anchor: anchorSchema.describe('The passage, as NoteRequested reported it.'),
  notes: z.array(noteSchema).min(1).max(LIMITS.notes).describe('The notes, oldest first.'),
  resolved: resolvedSchema.optional(),
});

const saveSchema = z.object({
  requestId: requiredText(LIMITS.id).describe('Repeat it in save.'),
  status: z.enum(['saving', 'saved', 'refused']).describe('Only "saved" clears the field.'),
  message: limitedText().max(LIMITS.message).optional().describe('Why it was refused and what to do.'),
});

/** One thread of notes on one passage. */
export type AnchoredCommentsThread = z.infer<typeof threadSchema>;
/** The host's answer to a request to store a note. */
export type AnchoredCommentsSave = z.infer<typeof saveSchema>;

/** A note a person wants stored. The same unanswered note keeps its `requestId`. */
export type AnchoredCommentsNoteDetail = {
  readonly requestId: string;
  readonly anchor: AnchoredPassage;
  readonly body: string;
};
/** A thread a person wants settled or opened again. */
export type AnchoredCommentsResolutionDetail = { readonly id: string; readonly resolved: boolean };

const threadsSchema = z.array(threadSchema).max(LIMITS.threads);

function validThreads(threads: unknown): readonly AnchoredCommentsThread[] | undefined {
  if (!threadsSchema.safeParse(threads).success) return undefined;
  const list = threads as readonly AnchoredCommentsThread[];
  return new Set(list.map((thread) => thread.id)).size === list.length ? list : undefined;
}

type Draft = {
  readonly anchor: AnchoredPassage;
  /** Undefined once the text changed and the passage is gone from it. */
  readonly range: PassageRange | undefined;
  readonly body: string;
  /** The last request made with this draft, until the draft moves past it. */
  readonly sent?: { readonly id: string; readonly body: string } | undefined;
};
type PlacedThread = { readonly thread: AnchoredCommentsThread; readonly number: number; readonly match: PassageMatch };
type Mark = PassageRange & { readonly kind: string; readonly placed?: PlacedThread };
type Block = { readonly start: number; readonly end: number };

/** Paragraphs: runs of text between blank lines. */
function blocksOf(text: string): readonly Block[] {
  const blocks: Block[] = [];
  let start = 0;
  for (const gap of text.matchAll(/(?:\r?\n){2,}/gu)) {
    if (gap.index > start) blocks.push({ start, end: gap.index });
    start = gap.index + gap[0].length;
  }
  if (start < text.length) blocks.push({ start, end: text.length });
  return blocks;
}

/**
 * Notes on exact passages of a text.
 *
 * The text is drawn as plain characters, so a place in the element is a place
 * in the string. A thread is shown at its passage only while the words are
 * still there; otherwise it says they are gone, with the words it was about.
 * A person selects by pointer, by touch, or a word at a time from the keyboard.
 */
@customElement('aui-anchored-comments')
export class AnchoredComments extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;

  /** Accessible name of the text. */
  @property({ type: String }) accessor label = '';

  /** The text itself, as plain characters. A blank line starts a new paragraph. */
  @property({ type: String }) accessor text = '';

  /** The threads of notes on the text. */
  @property({ type: Array }) accessor threads: readonly AnchoredCommentsThread[] = [];

  /** The host's answer to the last note a person asked to save. */
  @property({ type: Object }) accessor save: AnchoredCommentsSave | undefined = undefined;

  /** Set true to show the notes without a way to add or resolve one. */
  @property({ type: Boolean, attribute: 'read-only' }) accessor readOnly = false;

  @state() private accessor draft: Draft | undefined;
  @state() private accessor selection: PassageRange | undefined;
  @state() private accessor announcement = '';

  private valid: readonly AnchoredCommentsThread[] | undefined = [];
  private placed: readonly PlacedThread[] = [];
  private blocks: readonly Block[] = [];
  private words: readonly Word[] | undefined;
  /** The text when it can be shown, and otherwise nothing, so that nothing is searched for in it. */
  private content = '';
  /** Where the keyboard is: the start of the word a pick began at, and of the word it moved to with its length. A selection without one was made with a pointer. */
  private cursor: { readonly from: number; readonly to: number; readonly size: number } | undefined;
  private asked: AnchoredCommentsResolutionDetail | undefined;
  private readonly focusing = new KeptFocus(this);

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    // A host without types may pass a name that is not text.
    if (!this.label?.trim?.() || !this.valid || this.text !== this.content) return 'error';
    return supplied === 'ready' && this.content.trim() === '' ? 'empty' : supplied;
  }

  protected override renderStateView(kind: SurfaceState): TemplateResult {
    if (kind === 'empty' || kind === 'error') return super.renderStateView(kind);
    return renderSteadyContent(kind, this.renderReady(), () => this.renderStateBlock(kind));
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.ownerDocument.addEventListener('selectionchange', this.onSelectionChange);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.ownerDocument.removeEventListener('selectionchange', this.onSelectionChange);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    const textChanged = changed.has('text');
    if (textChanged) this.readText();
    if (changed.has('threads')) {
      this.valid = validThreads(this.threads);
      this.reportResolution();
    }
    if (textChanged || changed.has('threads')) this.placeThreads();
    if (changed.has('save')) this.readSave();
  }

  private readText(): void {
    const { content, selection, cursor, draft } = this;
    this.content = typeof this.text === 'string' && this.text.length <= LIMITS.text ? this.text : '';
    this.blocks = blocksOf(this.content);
    this.words = undefined;
    const follow = (anchor: PassageAnchor) => {
      const match = locatePassage(this.content, anchor);
      return match.status === 'found' ? match.range : undefined;
    };
    if (draft) this.draft = { ...draft, range: follow(draft.anchor) };
    // With nothing selected, the word the keyboard is on is what moves with the text.
    const held = selection ?? (cursor && { start: cursor.to, end: cursor.to + cursor.size });
    if (!held) return;
    const moved = follow(anchorPassage(content, held));
    if (selection) this.selection = moved;
    if (!moved || !cursor) return;
    const by = moved.start - held.start;
    this.cursor = { from: cursor.from + by, to: cursor.to + by, size: cursor.size };
  }

  /** Threads in the order their passages are read, and those without a place last. */
  private placeThreads(): void {
    const at = (match: PassageMatch) => (match.status === 'found' ? match.range.start : Infinity);
    this.placed = (this.valid ?? [])
      .map((thread) => ({ thread, match: locatePassage(this.content, thread.anchor) }))
      .sort((a, b) => at(a.match) - at(b.match) || 0)
      .map((entry, index) => ({ ...entry, number: index + 1 }));
  }

  private reportResolution(): void {
    const asked = this.asked;
    const thread = asked && this.valid?.find((entry) => entry.id === asked.id);
    if (!asked || !thread || Boolean(thread.resolved) !== asked.resolved) return;
    this.asked = undefined;
    this.announce(asked.resolved ? this.say('resolved', 'Resolved') : this.say('reopened', 'Reopened'));
  }

  private readSave(): void {
    const { draft } = this;
    if (!draft?.sent || this.saveAnswer?.status !== 'saved') return;
    this.announce(this.say('didSave', 'Note saved'));
    // Words typed after the request went out were not in it, so they stay.
    this.draft = draft.body === draft.sent.body ? undefined : { ...draft, sent: undefined };
  }

  /** Words that are already there are not read out again, so the same ones a second time end in a space. */
  private announce(words: string): void {
    this.announcement = words === this.announcement ? `${words}\u00a0` : words;
  }

  /** While the host stores the note, another passage would not be part of it. */
  private get saving(): boolean {
    return this.saveAnswer?.status === 'saving';
  }

  private get saveAnswer(): AnchoredCommentsSave | undefined {
    return this.draft?.sent && this.save?.requestId === this.draft.sent.id ? this.save : undefined;
  }

  protected override update(changed: PropertyValues<this>): void {
    this.focusing.commit(() => super.update(changed));
  }

  protected override updated(): void {
    if (this.focusing.lost) void this.go(this.draft ? 'textarea' : '.text');
    const { selection } = this;
    if (!selection || this.cursor || this.readOnly) return;
    const drawn = this.pointed();
    if (drawn && drawn.start === selection.start && drawn.end === selection.end) return;
    // Drawing new text over a pointer selection cut it short. It is drawn like a pick from the keyboard instead.
    this.cursor = { from: selection.start, to: selection.start, size: 0 };
    this.selection = { ...selection };
    this.ownerDocument.getSelection()?.removeAllRanges();
  }

  /** Once drawn, focus the first match and bring it into view. A passage takes no focus. */
  private async go(selector: string): Promise<void> {
    await this.updateComplete;
    const target = this.renderRoot.querySelector<HTMLElement>(selector);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: 'nearest' });
  }

  /* ── Selecting ─────────────────────────────────────────────────────── */

  /** What the browser has selected in the text. */
  private pointed(): PassageRange | undefined {
    const region = this.renderRoot.querySelector<HTMLElement>('.text');
    return region ? readSelection(this.renderRoot as ShadowRoot, region, this.content) : undefined;
  }

  private readonly onSelectionChange = (): void => {
    const range = this.pointed();
    if (range) this.cursor = undefined;
    if (range || !this.cursor) this.selection = range;
  };

  private get usable(): PassageRange | undefined {
    const { selection } = this;
    return selection && selection.end - selection.start <= LIMITS.quote ? selection : undefined;
  }

  private get wordList(): readonly Word[] {
    this.words ??= wordsIn(this.content, this.blocks, getLocaleContext(this).locale);
    return this.words;
  }

  /** The first word that ends after this place, or the last word. */
  private wordAt(place: number): number {
    const index = this.wordList.findIndex((word) => word.end > place);
    return index < 0 ? this.wordList.length - 1 : index;
  }

  /** The word a key press moves to, or undefined for a key that moves nothing. */
  private wordAfterKey(key: string, from: number): number | undefined {
    const words = this.wordList;
    const { block } = words[from]!;
    const firstOf = (wanted: number) => this.wordAt(this.blocks[wanted]?.start ?? Infinity);
    const paragraph = this.renderRoot.querySelectorAll('.text p')[block]!;
    const step = getComputedStyle(paragraph).direction === 'rtl' ? -1 : 1;
    const home = firstOf(block);
    const moves: Record<string, number | undefined> = {
      ArrowRight: from + step,
      ArrowLeft: from - step,
      ArrowDown: firstOf(block + 1),
      ArrowUp: from === home ? firstOf(words[from - 1]?.block ?? 0) : home,
      Home: home,
      End: words.filter((word) => word.block <= block).length - 1,
    };
    return moves[key];
  }

  private readonly onTextKey = (event: KeyboardEvent): void => {
    if (event.target !== event.currentTarget || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) this.startNote();
      return;
    }
    if (event.key === 'Escape' && this.selection) {
      event.preventDefault();
      this.selection = undefined;
      this.announcement = '';
      return;
    }
    const { selection } = this;
    // A pointer selection has no cursor: the keyboard goes on from its ends.
    const words = this.wordList;
    const cursor = this.cursor ?? (selection && { from: selection.start, to: words.filter((word) => word.start < selection.end).at(-1)?.start ?? 0 });
    const last = words.length - 1;
    const wanted = last < 0 ? undefined : this.wordAfterKey(event.key, this.wordAt(cursor?.to ?? 0));
    if (wanted === undefined) return;
    event.preventDefault();
    // The first key lands on the first word instead of stepping past it.
    const to = cursor || event.key === 'End' ? Math.min(last, Math.max(0, wanted)) : 0;
    const from = event.shiftKey && cursor && selection ? this.wordAt(cursor.from) : to;
    const word = words[to]!;
    this.cursor = { from: words[from]!.start, to: word.start, size: word.end - word.start };
    const start = words[Math.min(from, to)]!.start;
    const end = words[Math.max(from, to)]!.end;
    this.selection = { start, end };
    this.ownerDocument.getSelection()?.removeAllRanges();
    void this.go('.moving');
    this.announce(this.usable
      ? this.say('selected', 'Selected: {quote}', { quote: this.shorten(this.content.slice(start, end)) })
      : this.tooLong());
  };

  /* ── Writing ───────────────────────────────────────────────────────── */

  private startNote(): void {
    const range = this.usable;
    if (!range || this.saving) return;
    // A passage chosen while a note is open replaces its passage and keeps its words. A request still
    // unanswered stays the note's own: forgetting it would store the same words a second time.
    this.draft = { body: '', ...this.draft, anchor: anchorPassage(this.content, range), range };
    this.selection = undefined;
    void this.go('textarea');
  }

  private discardNote(): void {
    this.draft = undefined;
    void this.go('.text');
  }

  private submitNote(): void {
    // The button is off without a place or words, and while an answer is on its way.
    const draft = this.draft!;
    // Pressing again before any answer repeats the same request, so a host can store it once.
    // Random, not a counter: an answer meant for an earlier copy of this element must never match.
    const again = draft.sent?.body === draft.body && this.saveAnswer?.status !== 'refused';
    const sent = again ? draft.sent! : { id: `${Math.random()}`, body: draft.body };
    const anchor = anchorPassage(this.content, draft.range!);
    this.draft = { ...draft, anchor, sent };
    this.emit<AnchoredCommentsNoteDetail>('note-requested', { requestId: sent.id, anchor, body: draft.body.trim() });
  }

  private emit<Detail>(name: string, detail: Detail): void {
    this.dispatchEvent(new CustomEvent<Detail>(`aui-anchored-comments-${name}`, { detail, bubbles: true, composed: true }));
  }

  private requestResolution(thread: AnchoredCommentsThread): void {
    this.asked = { id: thread.id, resolved: !thread.resolved };
    this.emit<AnchoredCommentsResolutionDetail>('resolution-requested', this.asked);
  }

  /* ── Drawing ───────────────────────────────────────────────────────── */

  private say(id: string, fallback: string, values?: Record<string, string | number>): string {
    return formatMessage(getLocaleContext(this), `anchoredComments.${id}`, fallback, values);
  }

  private button(part: string, label: string, press: () => void, { off, busy, name = '' }: { off?: boolean; busy?: boolean; name?: string } = {}): TemplateResult {
    return html`<aui-button
      part=${part}
      size="sm"
      variant="outline"
      .label=${label}
      .accessibleLabel=${name}
      ?disabled=${off}
      ?busy=${busy}
      @mousedown=${(event: MouseEvent) => event.preventDefault()}
      @aui-button-activated=${(event: Event) => {
        event.stopPropagation();
        press();
      }}
    ></aui-button>`;
  }

  private quoted(quote: string): TemplateResult {
    return html`<span class="quoted" dir="auto">${this.shorten(quote)}</span>`;
  }

  private shorten(quote: string): string {
    return quote.length > 120 ? `${quote.slice(0, 80)} … ${quote.slice(-40)}` : quote;
  }

  private tooLong(): string {
    return this.say('tooLong', 'That passage is too long. Select {count} characters or fewer.', { count: LIMITS.quote });
  }

  private get marks(): readonly Mark[] {
    const marks: Mark[] = [];
    for (const placed of this.placed) {
      if (placed.match.status !== 'found') continue;
      const { start } = placed.match.range;
      // A quote may end in the blank lines after a paragraph, where nothing is drawn.
      const end = start + placed.thread.anchor.quote.trimEnd().length;
      marks.push({ start, end, kind: placed.thread.resolved ? 'resolved' : 'open', placed });
    }
    for (const range of [this.draft?.range, this.byKeyboard]) if (range) marks.push({ ...range, kind: 'picked' });
    // A run of its own for the word the keyboard is on, so that it can be scrolled to.
    const { cursor } = this;
    if (cursor && this.selection) marks.push({ start: cursor.to, end: cursor.to + cursor.size, kind: 'moving' });
    return marks;
  }

  /** What was picked from the keyboard. The browser draws a pointer selection itself, and drawing under it would drop it. */
  private get byKeyboard(): PassageRange | undefined {
    return this.cursor && this.selection;
  }

  /** The runs of text in one paragraph between every point where a mark starts or ends. */
  private renderBlock(block: Block, marks: readonly Mark[]): TemplateResult {
    const inside = marks.filter((mark) => mark.start < block.end && mark.end > block.start);
    const points = [block, ...inside].flatMap(({ start, end }) => [Math.max(block.start, start), Math.min(block.end, end)]);
    const edges = [...new Set(points)].sort((a, b) => a - b);
    return html`<p dir="auto">${edges.slice(0, -1).map((start, index) => {
      const end = edges[index + 1]!;
      const kind = inside.filter((mark) => mark.start <= start && mark.end >= end).map((mark) => mark.kind).join(' ');
      const words = this.content.slice(start, end);
      return html`${kind
        ? html`<mark class=${kind} part="passage" data-start=${start} .textContent=${words}></mark>`
        : html`<span data-start=${start} .textContent=${words}></span>`}${inside.filter((mark) => mark.placed && mark.end === end).map((mark) => this.renderRef(mark.placed!.number, this.say('toThread', 'Go to thread'), 'ref', 'thread'))}`;
    })}</p>`;
  }

  /** The number of a thread, at its passage and on the thread. Each goes to the other. */
  private renderRef(number: number, name: string, from: 'ref' | 'at', to: string): TemplateResult {
    return html`<button class="ref" part="ref" type="button" id=${`${from}-${number}`} @click=${() => this.go(`#${to}-${number}`)}><span class="visually-hidden">${name} </span>${number}</button>`;
  }

  private renderText(): TemplateResult {
    return html`<div
      class="text"
      part="text"
      role="group"
      tabindex=${this.readOnly ? '-1' : '0'}
      aria-label=${this.label}
      aria-describedby="hint"
      @keydown=${this.readOnly ? nothing : this.onTextKey}
    >${guard(
      [this.content, this.placed, this.draft?.range, this.byKeyboard, getLocaleContext(this)],
      () => {
        const { marks } = this;
        return this.blocks.map((block) => this.renderBlock(block, marks));
      },
    )}</div>`;
  }

  private renderComposer(): TemplateResult | typeof nothing {
    if (this.readOnly) return nothing;
    const { selection, usable, draft } = this;
    const pick = html`<div class="pick">
      <span class="soft" id="hint">${usable
        ? this.quoted(this.content.slice(usable.start, usable.end))
        : selection ? this.tooLong() : this.say('hint', 'Select a passage to add a note. Arrow keys, Shift and Enter work too.')}</span>
      ${this.button(
        'add',
        draft ? this.say('repick', 'Use this passage instead') : this.say('add', 'Add a note'),
        () => this.startNote(),
        { off: !usable || this.saving },
      )}
    </div>`;
    return html`<div class="composer" part="composer">
      ${draft ? this.renderDraft(draft) : nothing}
      ${!draft || selection || !draft.range ? pick : nothing}
    </div>`;
  }

  private renderDraft(draft: Draft): TemplateResult {
    const answer = this.saveAnswer;
    return html`<div class="draft">
      <label for="note"><span class="soft">${this.say('noteOn', 'Your note on')}</span>
        ${this.quoted(draft.anchor.quote)}</label>
      ${draft.range
        ? nothing
        : html`<p class="warning" role="status">${this.say('uncertain', 'The text changed, or has these words more than once, so their place is not certain.')}</p>`}
      <textarea
        id="note"
        rows="3"
        dir="auto"
        maxlength=${LIMITS.body}
        .value=${draft.body}
        @input=${(event: Event) => {
          if (this.draft) this.draft = { ...this.draft, body: (event.target as HTMLTextAreaElement).value };
        }}
        @keydown=${(event: KeyboardEvent) => {
          // The key that opened this field may still be down. It must not type into it.
          if (event.key === 'Enter' && event.repeat) event.preventDefault();
        }}
      ></textarea>
      ${answer?.status === 'refused'
        ? html`<p class="warning" role="alert">${String(answer.message ?? '').trim().slice(0, LIMITS.message) || this.say('refused', 'The note was not saved.')}</p>`
        : nothing}
      <div class="draft-actions">
        ${this.button('', this.say('discard', 'Discard note'), () => this.discardNote())}
        ${this.button('', this.say('saveNote', 'Save note'), () => this.submitNote(), { off: !draft.range || draft.body.trim() === '', busy: this.saving })}
      </div>
    </div>`;
  }

  private renderThread({ thread, number, match }: PlacedThread): TemplateResult {
    const name = this.say('thread', 'Thread {number}', { number });
    const found = match.status === 'found';
    const label = thread.resolved ? this.say('reopen', 'Reopen') : this.say('resolve', 'Resolve');
    return html`<li>
      <article
        class="thread"
        id=${`thread-${number}`}
        part="thread"
        tabindex="-1"
        aria-label=${name}
        data-thread-id=${thread.id}
        ?data-resolved=${thread.resolved}
      >
        <div class="thread-head">
          ${found ? this.renderRef(number, this.say('toPassage', 'Show in the text, thread'), 'at', 'ref') : number}
          <span part="quote">${this.quoted(thread.anchor.quote)}</span>
        </div>
        ${found
          ? nothing
          : html`<p class="warning" part="lost">${match.status === 'missing'
              ? this.say('missing', 'The text changed, and this passage is no longer in it.')
              : this.say('uncertain', 'The text changed, or has these words more than once, so their place is not certain.')}</p>`}
        <ul class="notes" role="list">
          ${thread.notes.map((note) => html`<li class="note" part="note">
            <span class="soft"><strong dir="auto">${note.author}</strong> <span dir="auto">${note.timeLabel}</span></span>
            <p dir="auto">${note.body}</p>
          </li>`)}
        </ul>
        <div class="thread-foot">
          ${thread.resolved ? html`<span class="soft">${this.say('resolved', 'Resolved')}</span>` : nothing}
          ${this.readOnly
            ? nothing
            : this.button('resolve', label, () => this.requestResolution(thread), { name: `${label}, ${name}` })}
        </div>
      </article>
    </li>`;
  }

  protected override renderReady(): TemplateResult {
    return html`<section
      class="root"
      part="root"
      tabindex="-1"
      aria-label=${this.label}
      @keydown=${ignoreHeldPress}
    >
      <div class="reading">${this.renderText()}${this.renderComposer()}</div>
      <div class="threads" part="threads">
        <strong id="notes">${this.placed.length > 0 ? this.say('notes', 'Notes') : this.say('noNotes', 'No notes yet')}</strong>
        <ol class="thread-list" role="list" aria-labelledby="notes">
          ${repeat(this.placed, (placed) => placed.thread.id, (placed) => this.renderThread(placed))}
        </ol>
      </div>
      <span class="visually-hidden live" aria-live="polite" aria-atomic="true">${this.announcement}</span>
    </section>`;
  }

  /** Lines of text beside one thread. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-line"></span><span class="sk-line"></span><span class="sk-block"></span>`;
  }
}

export const AnchoredCommentsEntry = defineComponent({
  name: 'AnchoredComments',
  tagName: 'aui-anchored-comments',
  description:
    'Show plain text with threads of notes on exact passages, and let a person select one and write a note. ' +
    'On NoteRequested, store the anchor unchanged, add the thread to threads and answer in save. Nothing resolves ' +
    'until threads says so.',
  whenToUse:
    'Use it to review a draft with notes on particular words.',
  doNotUse:
    'Do not use it for a conversation (use MessageThread), changes between two versions (use DiffView), or editing the text (use DocumentBuilder).',
  alternatives: ['MessageThread', 'DiffView', 'DocumentBuilder', 'Markdown'],
  props: z.object({
    label: requiredText(LIMITS.label).describe('Name of the text, such as "Visitor policy, second draft".'),
    text: limitedText().max(LIMITS.text).describe('Plain characters, never Markdown or HTML. A blank line starts a paragraph.'),
    threads: threadsSchema.optional().describe('The threads, in any order.'),
    save: saveSchema.optional().describe('The answer to the last NoteRequested.'),
    readOnly: z.boolean().optional().describe('Set true to show the notes only.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'text', kind: 'string' },
    { name: 'threads', kind: 'json' },
    { name: 'save', kind: 'json' },
    { name: 'readOnly', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    NoteRequested: {
      browserName: 'aui-anchored-comments-note-requested',
      description: 'Report a note to save. Store one per requestId, at its last anchor.',
      detail: z.object({ requestId: saveSchema.shape.requestId, anchor: anchorSchema.required().describe('The passage.'), body: noteSchema.shape.body }),
    },
    ResolutionRequested: {
      browserName: 'aui-anchored-comments-resolution-requested',
      description: 'Report that a person asked to resolve or reopen a thread.',
      detail: z.object({ id: threadSchema.shape.id, resolved: resolvedSchema }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'text', 'passage', 'ref', 'composer', 'add', 'threads', 'thread', 'quote', 'lost', 'note', 'resolve',
    'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Visitor policy, second draft',
      state: 'ready',
      text:
        'Visitors sign in at the front desk and wear a badge until they leave.\n\nVisits end at five.',
      threads: [
        {
          id: 'badge',
          anchor: { quote: 'wear a badge until they leave' },
          notes: [
            { id: 'a', author: 'Ines', timeLabel: 'Monday', body: 'Do children need one too?' },
          ],
        },
        {
          id: 'dogs',
          anchor: { quote: 'Guide dogs may enter every room' },
          resolved: true,
          notes: [{ id: 'a', author: 'Ines', timeLabel: 'Monday', body: 'Please keep this.' }],
        },
      ],
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-anchored-comments
      label=${String(props.label ?? '')}
      .text=${String(props.text ?? '')}
      .threads=${(props.threads as AnchoredCommentsThread[]) ?? []}
      .save=${props.save as AnchoredCommentsSave | undefined}
      ?read-only=${Boolean(props.readOnly)}
      state=${String(props.state ?? 'ready')}
      @aui-anchored-comments-note-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-anchored-comments-resolution-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-anchored-comments>
  `,
});

registerComponent(AnchoredCommentsEntry);
