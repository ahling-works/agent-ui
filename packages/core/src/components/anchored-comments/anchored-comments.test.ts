import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext } from '../../localization.js';
import type { Button } from '../button/button.js';
import './anchored-comments.js';
import {
  ANCHORED_COMMENTS_LIMITS, AnchoredCommentsEntry,
  type AnchoredComments, type AnchoredCommentsNoteDetail, type AnchoredCommentsThread,
} from './anchored-comments.js';

const TEXT = 'Visitors sign in at the desk.\n\nPhotographs are allowed. Ask the lead first.\n\nVisits end at five.';
const thread = (id: string, quote: string, over: Partial<AnchoredCommentsThread> = {}): AnchoredCommentsThread => ({
  id, anchor: { quote }, notes: [{ id: 'n1', author: 'Ines', body: `About ${quote}` }], ...over,
});
const THREADS = [thread('late', 'end at five'), thread('early', 'sign in')];

async function settle(el: AnchoredComments): Promise<void> {
  for (let turn = 0; turn < 3; turn += 1) await el.updateComplete;
  await Promise.all([...el.shadowRoot!.querySelectorAll<Button>('aui-button')].map((node) => node.updateComplete));
}
async function mount(props: Record<string, unknown> = {}): Promise<AnchoredComments> {
  const el = document.createElement('aui-anchored-comments') as AnchoredComments;
  Object.assign(el, { label: 'Visitor policy', text: TEXT, threads: THREADS, ...props });
  document.body.append(el);
  await settle(el);
  return el;
}
async function set(el: AnchoredComments, props: Partial<AnchoredComments>): Promise<void> {
  Object.assign(el, props);
  await settle(el);
}

const $ = <T extends Element = HTMLElement>(el: AnchoredComments, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const $$ = <T extends Element = HTMLElement>(el: AnchoredComments, selector: string) => [...el.shadowRoot!.querySelectorAll<T>(selector)];
const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const region = (el: AnchoredComments) => $(el, '.text')!;
const field = (el: AnchoredComments) => $<HTMLTextAreaElement>(el, 'textarea');
const card = (el: AnchoredComments, id: string) => $(el, `.thread[data-thread-id="${id}"]`)!;
const button = (el: AnchoredComments, name: string) => $$<Button>(el, 'aui-button').find((node) => node.label === name)!;
const inner = (host: Element) => host.shadowRoot!.querySelector<HTMLButtonElement>('button')!;
const picked = (el: AnchoredComments) => $$(el, '.picked').map((node) => node.textContent).join('');
const stateKind = (el: AnchoredComments) => $(el, '[part~="state"]')?.getAttribute('data-kind') ?? null;
const focused = (el: AnchoredComments) => el.shadowRoot!.activeElement as HTMLElement | null;
const live = (el: AnchoredComments) => words($(el, '.live'));

async function key(el: AnchoredComments, name: string, over: KeyboardEventInit = {}, target: HTMLElement = region(el)): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true, ...over });
  target.dispatchEvent(event);
  await settle(el);
  return event;
}
async function type(el: AnchoredComments, body: string): Promise<void> {
  const area = field(el)!;
  area.value = body;
  area.dispatchEvent(new Event('input', { bubbles: true }));
  await settle(el);
}
async function press(el: AnchoredComments, name: string): Promise<void> {
  const target = inner(button(el, name));
  target.focus();
  target.click();
  await settle(el);
}
/** Open a note on "Visitors sign" from the keyboard and write in it. */
async function drafted(props: Record<string, unknown> = {}, body = 'Which desk?') {
  const el = await mount(props);
  const requests: AnchoredCommentsNoteDetail[] = [];
  el.addEventListener('aui-anchored-comments-note-requested', (event) => requests.push((event as CustomEvent<AnchoredCommentsNoteDetail>).detail));
  region(el).focus();
  await key(el, 'Home');
  await key(el, 'ArrowRight', { shiftKey: true });
  await key(el, 'Enter');
  await type(el, body);
  return { el, requests };
}
/** Stand in for the browser's selection, which happy-dom does not keep across a shadow root. */
function select(el: AnchoredComments, start: [Node, number], end: [Node, number]): void {
  const range = { startContainer: start[0], startOffset: start[1], endContainer: end[0], endOffset: end[1], collapsed: false };
  vi.spyOn(document, 'getSelection').mockReturnValue({
    rangeCount: 1, getComposedRanges: () => [range], removeAllRanges: () => vi.mocked(document.getSelection).mockReturnValue(null),
  } as unknown as Selection);
  document.dispatchEvent(new Event('selectionchange'));
}
const run = (el: AnchoredComments, part: string) => {
  const span = $$(el, '[data-start]').find((node) => node.textContent?.includes(part))!;
  return [span.firstChild!, span.textContent!.indexOf(part)] as [Node, number];
};

beforeEach(() => {
  clearLocaleContext(document);
  document.body.innerHTML = '';
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('AnchoredComments text', () => {
  it('draws the text as characters and marks each passage in reading order', async () => {
    const el = await mount({ text: `${TEXT} <b>x</b> **y**` });
    expect($$(el, '[data-start]').map((node) => node.textContent).join('')).toBe(`${TEXT} <b>x</b> **y**`.replace(/\n\n/g, ''));
    expect($$(el, 'mark').map((node) => node.textContent)).toEqual(['sign in', 'end at five']);
    expect($$(el, '.text .ref').map(words)).toEqual(['Go to thread 1', 'Go to thread 2']);
    expect($$(el, '.thread').map((node) => node.dataset.threadId)).toEqual(['early', 'late']);
  });

  it('puts every run at its true place, through overlaps and Windows line ends', async () => {
    const text = 'One two three.\r\n\r\nFour five six seven.';
    const el = await mount({ text, threads: [thread('a', 'five six'), thread('b', 'six seven'), thread('c', 'three.\r\n\r\nFour')] });
    for (const node of $$(el, '[data-start]')) {
      const start = Number(node.dataset.start);
      expect(text.slice(start, start + node.textContent!.length)).toBe(node.textContent);
    }
    expect($$(el, 'mark').map((node) => node.textContent)).toEqual(['three.', 'Four', 'five ', 'six', ' seven']);
  });

  it('says a passage is gone, or in more than one place, and keeps its words', async () => {
    const el = await mount({ threads: [thread('gone', 'Dogs may enter'), thread('twice', 'Visit'), THREADS[0]] });
    expect($$(el, '.thread').map((node) => node.dataset.threadId)).toEqual(['late', 'gone', 'twice']);
    expect(words(card(el, 'gone').querySelector('.warning'))).toContain('no longer in it');
    expect(words(card(el, 'gone').querySelector('.quoted'))).toBe('Dogs may enter');
    expect(card(el, 'gone').querySelector('.ref')).toBeNull();
    expect(words(card(el, 'twice').querySelector('.warning'))).toContain('more than once');
    expect($$(el, 'mark')).toHaveLength(1);
  });

  it('follows a passage when the text moves, and lets it go when the words change', async () => {
    const el = await mount();
    await set(el, { text: `A new opening line.\n\n${TEXT}` });
    expect($$(el, 'mark').map((node) => node.textContent)).toEqual(['sign in', 'end at five']);
    await set(el, { text: TEXT.replace('sign in', 'report') });
    expect($$(el, 'mark').map((node) => node.textContent)).toEqual(['end at five']);
    expect(card(el, 'early').querySelector('.warning')).not.toBeNull();
  });

  it('says a place is not certain when the words are still there but the text around them changed', async () => {
    const at = TEXT.indexOf('sign in');
    const anchor = { quote: 'sign in', start: at, prefix: TEXT.slice(0, at), suffix: TEXT.slice(at + 7, at + 67) };
    const el = await mount({ threads: [{ ...THREADS[1]!, anchor }] });
    expect($$(el, 'mark')).toHaveLength(1);
    await set(el, { text: 'Guests may sign in online.' });
    expect($$(el, 'mark')).toHaveLength(0);
    expect(words(card(el, 'early').querySelector('.warning'))).toContain('not certain');
  });

  it('numbers a passage that ends in the blank line after a paragraph', async () => {
    const el = await mount({ threads: [thread('a', 'at the desk.\n\n')] });
    expect($$(el, '.text .ref')).toHaveLength(1);
    card(el, 'a').querySelector<HTMLButtonElement>('.ref')!.click();
    await settle(el);
    expect(focused(el)).toBe($(el, '.text .ref'));
  });

  it('goes from a passage to its thread and back', async () => {
    const el = await mount();
    $$(el, '.ref')[1]!.click();
    await settle(el);
    expect(focused(el)).toBe(card(el, 'late'));
    card(el, 'late').querySelector<HTMLButtonElement>('.ref')!.click();
    await settle(el);
    expect(focused(el)).toBe($$(el, '.text .ref')[1]);
  });
});

describe('AnchoredComments keyboard selection', () => {
  it('picks a word, extends it, moves by paragraph and says what is picked', async () => {
    const el = await mount();
    region(el).focus();
    await key(el, 'ArrowRight');
    expect(picked(el)).toBe('Visitors');
    await key(el, 'ArrowRight');
    await key(el, 'ArrowRight', { shiftKey: true });
    expect(picked(el)).toBe('sign in');
    expect(live(el)).toBe('Selected: sign in');
    await key(el, 'ArrowDown');
    expect(picked(el)).toBe('Photographs');
    await key(el, 'End', { shiftKey: true });
    expect(picked(el)).toBe('Photographs are allowed. Ask the lead first');
    await key(el, 'ArrowUp');
    expect(picked(el)).toBe('Photographs');
    await key(el, 'ArrowUp');
    expect(picked(el)).toBe('Visitors');
    await key(el, 'ArrowDown');
    await key(el, 'ArrowDown');
    await key(el, 'End');
    expect(picked(el)).toBe('five');
    await key(el, 'ArrowRight');
    expect(picked(el)).toBe('five');
  });

  it('clears on Escape and leaves the key alone when there is nothing to clear', async () => {
    const el = await mount();
    await key(el, 'ArrowRight');
    expect((await key(el, 'Escape')).defaultPrevented).toBe(true);
    expect(picked(el)).toBe('');
    expect((await key(el, 'Escape')).defaultPrevented).toBe(false);
  });

  it('gets past a paragraph that has no words, both ways', async () => {
    const el = await mount({ text: 'First one.\n\n---\n\nSecond one.', threads: [] });
    await key(el, 'ArrowDown');
    await key(el, 'ArrowDown');
    expect(picked(el)).toBe('Second');
    await key(el, 'ArrowUp');
    expect(picked(el)).toBe('First');
  });

  it('leaves key combinations to the browser', async () => {
    const el = await mount();
    for (const over of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect((await key(el, 'Home', over)).defaultPrevented).toBe(false);
    }
    expect(picked(el)).toBe('');
  });

  it('scrolls to the word it moved to, with a note open and when extending', async () => {
    const { el } = await drafted({ threads: [] });
    const seen: (string | null)[] = [];
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement) {
      seen.push(this.textContent);
    });
    await key(el, 'ArrowDown');
    expect(seen.at(-1)).toBe('Photographs');
    await key(el, 'ArrowDown', { shiftKey: true });
    expect(seen.at(-1)).toBe('Visits');
    await key(el, 'ArrowUp', { shiftKey: true });
    await key(el, 'ArrowUp', { shiftKey: true });
    expect(seen.at(-1)).toBe('Visitors');
  });

  it('keeps the pick and the place when the text changes elsewhere', async () => {
    const el = await mount({ state: 'streaming', threads: [] });
    await key(el, 'ArrowDown');
    await key(el, 'ArrowDown');
    await key(el, 'ArrowRight', { shiftKey: true });
    await set(el, { text: `New.\n\n${TEXT} More arrives.` });
    expect(picked(el)).toBe('Photographs are');
    await key(el, 'ArrowRight', { shiftKey: true });
    expect(picked(el)).toBe('Photographs are allowed');
    await key(el, 'ArrowLeft');
    expect(picked(el)).toBe('are');
  });

  it('goes on from the last passage after a note is saved', async () => {
    const { el, requests } = await drafted();
    await press(el, 'Save note');
    await set(el, { save: { requestId: requests[0]!.requestId, status: 'saved' } });
    await key(el, 'ArrowRight');
    expect(picked(el)).toBe('in');
  });

  it('follows reading direction in a right-to-left paragraph', async () => {
    const el = await mount({ threads: [] });
    vi.spyOn(globalThis, 'getComputedStyle').mockReturnValue({ direction: 'rtl' } as CSSStyleDeclaration);
    await key(el, 'Home');
    await key(el, 'ArrowLeft');
    expect(picked(el)).toBe('sign');
  });

  it('will not start a note on a passage that is too long, and says so', async () => {
    const el = await mount({ text: 'word '.repeat(400), threads: [] });
    await key(el, 'Home');
    await key(el, 'End', { shiftKey: true });
    expect(live(el)).toContain('too long');
    expect(button(el, 'Add a note').disabled).toBe(true);
    await key(el, 'Enter');
    expect(field(el)).toBeNull();
  });

  it('offers no selecting when read only', async () => {
    const el = await mount({ readOnly: true });
    await key(el, 'ArrowRight');
    expect(picked(el)).toBe('');
    expect($(el, '.composer')).toBeNull();
    expect(region(el).tabIndex).toBe(-1);
  });
});

describe('AnchoredComments pointer selection', () => {
  it('starts a note on what the browser has selected, without its outer blanks', async () => {
    const el = await mount({ threads: [] });
    const requests: AnchoredCommentsNoteDetail[] = [];
    el.addEventListener('aui-anchored-comments-note-requested', (event) => requests.push((event as CustomEvent).detail));
    const [node, at] = run(el, ' Ask the lead');
    select(el, [node, at], [node, at + ' Ask the lead '.length]);
    await settle(el);
    expect(words($(el, '#hint'))).toBe('Ask the lead');
    expect(picked(el)).toBe('');
    await press(el, 'Add a note');
    await type(el, 'Who?');
    await press(el, 'Save note');
    expect(requests[0]?.anchor.quote).toBe('Ask the lead');
    expect(requests[0]?.anchor.start).toBe(TEXT.indexOf('Ask the lead'));
    expect(requests[0]?.anchor.prefix.endsWith('allowed. ')).toBe(true);
  });

  it('reads a whole paragraph whose selection ends at the start of the next', async () => {
    const el = await mount({ threads: [] });
    const paragraphs = $$(el, '.text p');
    select(el, [paragraphs[0]!, 0], [paragraphs[1]!, 0]);
    await settle(el);
    expect(words($(el, '#hint'))).toBe('Visitors sign in at the desk.');
  });

  it('reads a selection that runs out past the end of the text', async () => {
    const el = await mount({ threads: [] });
    select(el, run(el, 'end at five'), [$(el, '#notes')!, 0]);
    await settle(el);
    expect(words($(el, '#hint'))).toBe('end at five.');
  });

  it('ignores a selection elsewhere on the page and drops its own when that is cleared', async () => {
    const el = await mount({ threads: [] });
    const [node, at] = run(el, 'sign');
    select(el, [node, at], [node, at + 4]);
    await settle(el);
    expect(button(el, 'Add a note').disabled).toBe(false);
    const outside = document.body.appendChild(document.createElement('p'));
    outside.textContent = 'outside';
    select(el, [outside.firstChild!, 0], [outside.firstChild!, 3]);
    await settle(el);
    expect(button(el, 'Add a note').disabled).toBe(true);
  });

  it('keeps the selection when text arrives, and draws it when the browser lost it', async () => {
    const el = await mount({ threads: [], state: 'streaming' });
    const requests: AnchoredCommentsNoteDetail[] = [];
    el.addEventListener('aui-anchored-comments-note-requested', (event) => requests.push((event as CustomEvent).detail));
    const [node, at] = run(el, 'sign in');
    select(el, [node, at], [node, at + 7]);
    await set(el, { text: `${TEXT} More.` });
    expect(words($(el, '#hint'))).toBe('sign in');
    expect(picked(el)).toBe('');
    // The browser drops a selection whose characters are drawn again.
    vi.mocked(document.getSelection).mockReturnValue(null);
    await set(el, { text: `New.\n\n${TEXT} More.` });
    document.dispatchEvent(new Event('selectionchange'));
    await settle(el);
    expect(picked(el)).toBe('sign in');
    await press(el, 'Add a note');
    await type(el, 'Where?');
    await press(el, 'Save note');
    expect(requests[0]?.anchor).toMatchObject({ quote: 'sign in', start: 6 + TEXT.indexOf('sign in') });
  });

  it('reads the selection from a browser that takes the roots themselves', async () => {
    const el = await mount({ threads: [] });
    const [node, at] = run(el, 'sign in');
    const range = { startContainer: node, startOffset: at, endContainer: node, endOffset: at + 7, collapsed: false };
    vi.spyOn(document, 'getSelection').mockReturnValue({
      rangeCount: 0,
      getComposedRanges: (root: unknown) => {
        if (root !== el.shadowRoot) throw new TypeError('not a ShadowRoot');
        return [range];
      },
    } as unknown as Selection);
    document.dispatchEvent(new Event('selectionchange'));
    await settle(el);
    expect(words($(el, '#hint'))).toBe('sign in');
  });

  it('stops listening to the page once it is removed', async () => {
    const el = await mount();
    const removed = vi.spyOn(document, 'removeEventListener');
    el.remove();
    const read = vi.spyOn(document, 'getSelection');
    document.dispatchEvent(new Event('selectionchange'));
    expect(read).not.toHaveBeenCalled();
    expect(removed).toHaveBeenCalledWith('selectionchange', expect.any(Function));
  });
});

describe('AnchoredComments keyboard after pointer', () => {
  it('goes on from the ends of a pointer selection, and lets the browser drop it', async () => {
    const el = await mount();
    select(el, run(el, 'allowed'), [run(el, 'allowed')[0], run(el, 'allowed')[1] + 7]);
    await settle(el);
    await key(el, 'ArrowRight', { shiftKey: true });
    expect(picked(el)).toBe('allowed. Ask');
    expect(document.getSelection()).toBeNull();
  });

  it('counts from the last word when the selection ends in punctuation', async () => {
    const el = await mount({ threads: [] });
    const [node, from] = run(el, 'Visitors sign in at the desk.');
    select(el, [node, from], [node, from + 29]);
    await settle(el);
    await key(el, 'ArrowRight');
    expect(picked(el)).toBe('Photographs');
  });
});

describe('AnchoredComments writing', () => {
  it('opens a note from the keyboard, focuses it, and asks to save it with its passage', async () => {
    const { el, requests } = await drafted();
    expect(focused(el)).toBe(field(el));
    expect(picked(el)).toBe('Visitors sign');
    await press(el, 'Save note');
    expect(requests).toEqual([{
      requestId: expect.any(String), body: 'Which desk?',
      anchor: { quote: 'Visitors sign', start: 0, prefix: '', suffix: TEXT.slice(13, 73) },
    }]);
    expect(field(el)?.value).toBe('Which desk?');
  });

  it('does not let the held key that opened the note type into it', async () => {
    const { el } = await drafted({}, '');
    expect((await key(el, 'Enter', { repeat: true }, field(el)!)).defaultPrevented).toBe(true);
    expect((await key(el, 'Enter', {}, field(el)!)).defaultPrevented).toBe(false);
  });

  it('will not save a blank note', async () => {
    const { el, requests } = await drafted({}, '  ');
    await press(el, 'Save note');
    expect(requests).toEqual([]);
  });

  it('keeps one id for one unanswered note, and waits while it is being saved', async () => {
    const { el, requests } = await drafted();
    await press(el, 'Save note');
    await press(el, 'Save note');
    expect(new Set(requests.map((request) => request.requestId)).size).toBe(1);
    await set(el, { save: { requestId: requests[0]!.requestId, status: 'saving' } });
    await press(el, 'Save note');
    expect(requests).toHaveLength(2);
  });

  it('keeps the words when a save is refused, says why, and asks again as a new request', async () => {
    const { el, requests } = await drafted();
    await press(el, 'Save note');
    await set(el, { save: { requestId: requests[0]!.requestId, status: 'refused', message: 'You are signed out.' } });
    expect(field(el)?.value).toBe('Which desk?');
    expect(words($(el, '.draft [role="alert"]'))).toBe('You are signed out.');
    await press(el, 'Save note');
    expect(requests).toHaveLength(2);
    expect(requests[1]!.requestId).not.toBe(requests[0]!.requestId);
    expect($(el, '.draft [role="alert"]')).toBeNull();
  });

  it('clears the note once it is saved and puts focus back on the text', async () => {
    const { el, requests } = await drafted();
    await press(el, 'Save note');
    await set(el, { save: { requestId: requests[0]!.requestId, status: 'saved' }, threads: [...THREADS, thread('new', 'Visitors sign')] });
    expect(field(el)).toBeNull();
    expect(live(el)).toBe('Note saved');
    expect(focused(el)).toBe(region(el));
  });

  it('keeps words typed after the request went out', async () => {
    const { el, requests } = await drafted();
    await press(el, 'Save note');
    await type(el, 'Which desk? The front one?');
    await set(el, { save: { requestId: requests[0]!.requestId, status: 'saved' } });
    expect(field(el)?.value).toBe('Which desk? The front one?');
    await press(el, 'Save note');
    expect(requests[1]!.requestId).not.toBe(requests[0]!.requestId);
  });

  it('stores a note once when its passage is replaced while it is being saved', async () => {
    const { el, requests } = await drafted();
    await press(el, 'Save note');
    await key(el, 'ArrowDown');
    await press(el, 'Use this passage instead');
    await press(el, 'Save note');
    expect(requests.map((request) => request.anchor.quote)).toEqual(['Visitors sign', 'Photographs']);
    expect(requests[1]!.requestId).toBe(requests[0]!.requestId);
    await set(el, { save: { requestId: requests[0]!.requestId, status: 'saving' } });
    await key(el, 'ArrowDown');
    expect(button(el, 'Use this passage instead').disabled).toBe(true);
    await key(el, 'Enter');
    expect(requests).toHaveLength(2);
    expect(words($(el, '.draft .quoted'))).toBe('Photographs');
    await set(el, { save: { requestId: requests[0]!.requestId, status: 'saved' } });
    expect(field(el)).toBeNull();
    expect(live(el)).toBe('Note saved');
  });

  it.each([
    ['a reason that is too long', { status: 'refused', message: 'x'.repeat(301) }, 'x'.repeat(300)],
    ['a reason that is not text', { status: 'refused', message: 7 }, '7'],
    ['a status it does not know', { status: 'maybe' }, undefined],
  ])('keeps the note in view for %s', async (_name, answer, shown) => {
    const { el, requests } = await drafted();
    await press(el, 'Save note');
    await set(el, { save: { requestId: requests[0]!.requestId, ...answer } as never });
    expect(stateKind(el)).toBeNull();
    expect(field(el)?.value).toBe('Which desk?');
    expect(words($(el, '.draft [role="alert"]'))).toBe(shown);
  });

  it('ignores an answer to an earlier note', async () => {
    const { el, requests } = await drafted();
    await press(el, 'Save note');
    await press(el, 'Discard note');
    await key(el, 'End');
    await key(el, 'Enter');
    await type(el, 'A second note');
    await set(el, { save: { requestId: requests[0]!.requestId, status: 'saved' } });
    expect(field(el)?.value).toBe('A second note');
    await press(el, 'Save note');
    await set(el, { save: { requestId: requests[0]!.requestId, status: 'refused' } });
    expect($(el, '.draft [role="alert"]')).toBeNull();
  });

  it('does not reuse ids across copies of the element', async () => {
    const first = await drafted();
    await press(first.el, 'Save note');
    first.el.remove();
    const second = await drafted();
    await press(second.el, 'Save note');
    expect(second.requests[0]!.requestId).not.toBe(first.requests[0]!.requestId);
  });

  it('moves the note with its passage when the text changes', async () => {
    const { el, requests } = await drafted();
    await set(el, { text: `New.\n\n${TEXT}` });
    expect(picked(el)).toBe('Visitors sign');
    await press(el, 'Save note');
    expect(requests[0]!.anchor.start).toBe(6);
  });

  it('keeps the note when its passage goes, blocks saving, and takes another passage', async () => {
    const { el, requests } = await drafted();
    await set(el, { text: TEXT.replace('Visitors sign in', 'Guests report') });
    expect(field(el)?.value).toBe('Which desk?');
    expect(words($(el, '.draft .warning'))).toContain('place is not certain');
    await press(el, 'Save note');
    expect(requests).toEqual([]);
    await key(el, 'Home');
    await press(el, 'Use this passage instead');
    expect(field(el)?.value).toBe('Which desk?');
    expect(focused(el)).toBe(field(el));
    await press(el, 'Save note');
    expect(requests[0]!.anchor.quote).toBe('Guests');
  });

  it('discards the note only when asked, and puts focus back on the text', async () => {
    const { el } = await drafted();
    await key(el, 'Escape', {}, field(el)!);
    expect(field(el)?.value).toBe('Which desk?');
    await press(el, 'Discard note');
    expect(field(el)).toBeNull();
    expect(focused(el)).toBe(region(el));
  });

  it('keeps the field, its words and focus through an equal re-render and a dropped connection', async () => {
    const { el } = await drafted();
    const before = field(el);
    await set(el, { threads: structuredClone(THREADS) });
    await set(el, { state: 'offline' });
    await set(el, { state: 'ready' });
    expect(field(el)).toBe(before);
    expect(focused(el)).toBe(before);
  });

  it('gives focus back after loading, and the words after a state with no content', async () => {
    const { el } = await drafted();
    const before = field(el);
    await set(el, { state: 'loading' });
    before!.blur();
    await set(el, { state: 'ready' });
    expect(focused(el)).toBe(before);
    await set(el, { state: 'error' });
    expect(field(el)).toBeNull();
    await set(el, { state: 'ready' });
    expect(field(el)?.value).toBe('Which desk?');
  });
});

describe('AnchoredComments resolving', () => {
  it('asks, keeps the button focused, and reports the change only when it happens', async () => {
    const el = await mount();
    const asked: unknown[] = [];
    el.addEventListener('aui-anchored-comments-resolution-requested', (event) => asked.push((event as CustomEvent).detail));
    const resolve = card(el, 'early').querySelector<Button>('[part="resolve"]')!;
    inner(resolve).focus();
    inner(resolve).click();
    await settle(el);
    expect(asked).toEqual([{ id: 'early', resolved: true }]);
    expect(inner(resolve).getAttribute('aria-label')).toBe('Resolve, Thread 1');
    await set(el, { threads: structuredClone(THREADS) });
    expect(live(el)).toBe('');
    await set(el, { threads: [THREADS[0]!, { ...THREADS[1]!, resolved: true }] });
    expect(live(el)).toBe('Resolved');
    expect(focused(el)).toBe(resolve);
    expect(resolve.label).toBe('Reopen');
    expect($$(el, 'mark.resolved').map((node) => node.textContent)).toEqual(['sign in']);
  });

  it('says so again when the same thing happens a second time', async () => {
    const el = await mount();
    for (const id of ['early', 'late']) {
      inner(card(el, id).querySelector('[part="resolve"]')!).click();
      await settle(el);
      const before = $(el, '.live')!.textContent;
      await set(el, { threads: el.threads.map((entry) => (entry.id === id ? { ...entry, resolved: true } : entry)) });
      expect(live(el)).toBe('Resolved');
      expect($(el, '.live')!.textContent).not.toBe(before);
    }
  });

  it('draws 200 threads on one paragraph without a part for each thread at each place', async () => {
    const text = Array.from({ length: 200 }, (_, index) => `word${index}`).join(' ');
    const el = await mount({ text, threads: Array.from({ length: 200 }, (_, index) => thread(`t${index}`, `word${index}`, { anchor: { quote: `word${index}`, start: text.indexOf(`word${index}`), suffix: index < 199 ? ' ' : '' , prefix: index > 0 ? ' ' : '' } })) });
    expect($$(el, '.text .ref').length).toBeGreaterThan(150);
    const comments = document.createTreeWalker(region(el), NodeFilter.SHOW_COMMENT);
    let count = 0;
    while (comments.nextNode()) count += 1;
    expect(count).toBeLessThan(5_000);
  });

  it('keeps the place of the keyboard when text arrives above and nothing is selected', async () => {
    const el = await mount();
    for (const name of ['ArrowRight', 'ArrowRight', 'Escape']) await key(el, name);
    await set(el, { text: `One more line.\n\n${TEXT}` });
    await key(el, 'ArrowRight');
    expect(picked(el)).toBe('in');
  });

  it('offers no way to resolve when read only', async () => {
    const el = await mount({ readOnly: true });
    expect($(el, '[part="resolve"]')).toBeNull();
  });

  it('does not drop focus when the focused thread is removed', async () => {
    const el = await mount();
    card(el, 'late').focus();
    await set(el, { threads: [THREADS[1]!] });
    expect(focused(el)).toBe(region(el));
  });

  it('ignores the repeats of a held key', async () => {
    const el = await mount();
    const resolve = inner(card(el, 'early').querySelector('[part="resolve"]')!);
    expect((await key(el, 'Enter', { repeat: true }, resolve)).defaultPrevented).toBe(true);
  });
});

describe('AnchoredComments bad input', () => {
  it.each([
    ['a thread with no notes', { threads: [thread('a', 'sign in', { notes: [] })] }],
    ['a thread with no quote', { threads: [thread('a', '')] }],
    ['two threads with one id', { threads: [THREADS[0], THREADS[0]] }],
    ['a hole in the threads', { threads: [null] }],
    ['a text that is not text', { text: 7 }],
    ['a text that is too long', { text: 'x'.repeat(ANCHORED_COMMENTS_LIMITS.text + 1) }],
    ['no name', { label: '' }],
  ])('shows the error state for %s', async (_name, props) => {
    expect(stateKind(await mount(props))).toBe('error');
  });

  it('searches nothing in a text that is too long', async () => {
    const read = vi.spyOn(String.prototype, 'charCodeAt');
    await mount({ text: 'The pump. '.repeat(20_000) });
    expect(read.mock.calls.length).toBeLessThan(1_000);
  });

  it('is empty with no text', async () => {
    expect(stateKind(await mount({ text: ' \n ', threads: [] }))).toBe('empty');
  });

  it('renders markup in a note as text', async () => {
    const el = await mount({ threads: [thread('a', 'sign in', { notes: [{ id: 'n', author: '<i>A</i>', body: '<img src=x>' }] })] });
    expect($(el, '.note p')?.textContent).toBe('<img src=x>');
    expect($(el, '.note img')).toBeNull();
  });
});

describe('AnchoredComments contract', () => {
  it('declares copy for every state and renders each', async () => {
    assertStateCopy(AnchoredCommentsEntry.states);
    for (const state of REQUIRED_STATES) {
      expect(stateKind(await mount({ state })), state).toBe(state);
    }
  });

  it('accepts its own preview', async () => {
    expect(AnchoredCommentsEntry.props.safeParse(AnchoredCommentsEntry.preview?.props).success).toBe(true);
    const el = await mount(AnchoredCommentsEntry.preview!.props);
    expect(stateKind(el)).toBeNull();
    expect($$(el, 'mark').map((node) => node.textContent)).toEqual(['wear a badge until they leave']);
  });
});
