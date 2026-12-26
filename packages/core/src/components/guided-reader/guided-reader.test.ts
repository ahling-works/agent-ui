import { beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import type { Markdown } from '@ahling_dev/agent-ui-core/components/markdown';
import { clearLocaleContext } from '../../localization.js';
import './guided-reader.js';
import { GUIDED_READER_LIMITS, GuidedReaderEntry, type GuidedReader, type GuidedReaderStop } from './guided-reader.js';

const STOPS: GuidedReaderStop[] = [
  { id: 'one', title: 'Arrive', body: 'First text.', read: true },
  { id: 'two', title: 'Light the ovens', body: 'Second text.' },
  { id: 'three', title: 'Shape the batch', body: 'Third text.' },
  { id: 'four', title: 'Open the till', locked: true, lockedReason: 'Opens after your training.' },
  { id: 'five', title: 'Close', body: 'Last text.' },
];

async function mount(props: Record<string, unknown> = {}): Promise<GuidedReader> {
  const el = document.createElement('aui-guided-reader') as GuidedReader;
  Object.assign(el, { label: 'Opening the bakery', stops: STOPS, currentId: 'two', ...props });
  document.body.append(el);
  await el.updateComplete;
  await el.updateComplete;
  return el;
}
async function set(el: GuidedReader, props: Partial<GuidedReader>): Promise<void> {
  Object.assign(el, props);
  await el.updateComplete;
  await el.updateComplete;
}

const $ = <T extends Element = HTMLElement>(el: GuidedReader, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const $$ = <T extends Element = HTMLElement>(el: GuidedReader, selector: string) => [...el.shadowRoot!.querySelectorAll<T>(selector)];
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const stop = (el: GuidedReader, id: string) => $<HTMLButtonElement>(el, `[data-stop-id="${id}"]`)!;
const step = (el: GuidedReader, via: 'previous' | 'next') => $<HTMLButtonElement>(el, `[data-step="${via}"]`)!;
const heading = (el: GuidedReader) => $(el, '.stop-title')!;
const stateKind = (el: GuidedReader) => $(el, '[part~="state"]')?.getAttribute('data-kind') ?? null;
const focused = (el: GuidedReader) => el.shadowRoot!.activeElement as HTMLElement | null;
const live = (el: GuidedReader) => text($(el, '.visually-hidden[aria-live="polite"]'));
const press = (button: HTMLElement) => {
  button.focus();
  button.click();
};

function requests(el: GuidedReader): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener('aui-guided-reader-stop-requested', (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

beforeEach(() => {
  clearLocaleContext(document);
  document.body.innerHTML = '';
});

describe('GuidedReader page', () => {
  it('shows one stop with its place, heading and text', async () => {
    const el = await mount();
    expect(text($(el, '.position'))).toBe('Stop 2 of 5');
    expect(text(heading(el))).toBe('Light the ovens');
    expect($<Markdown>(el, 'aui-markdown')?.text).toBe('Second text.');
    expect($$(el, '[aria-current="step"]').map((node) => node.dataset.stopId)).toEqual(['two']);
  });

  it('opens on the first stop when none is named', async () => {
    const el = await mount({ currentId: '' });
    expect(text($(el, '.position'))).toBe('Stop 1 of 5');
    expect(text(step(el, 'previous'))).toBe('Previous This is the first stop');
    expect(step(el, 'previous').getAttribute('aria-disabled')).toBe('true');
  });

  it('puts the title at the level asked for and the text one level below', async () => {
    const el = await mount({ headingLevel: 'h4' });
    expect(heading(el).localName).toBe('h4');
    expect($(el, 'aui-markdown')?.getAttribute('heading-level')).toBe('h5');
    await set(el, { headingLevel: 'h6' });
    expect($(el, 'aui-markdown')?.getAttribute('heading-level')).toBe('h6');
    await set(el, { headingLevel: 'nonsense' as never });
    expect(heading(el).localName).toBe('h2');
    expect($(el, 'aui-markdown')?.getAttribute('heading-level')).toBe('h3');
  });

  it('says so when a stop has no text', async () => {
    expect(text($(await mount({ currentId: 'four' }), '.none'))).toBe('Nothing is written for this stop yet.');
  });

  it('marks what has been read and why a stop is locked', async () => {
    const el = await mount();
    expect(text(stop(el, 'one'))).toBe('1 Arrive Read');
    expect(text(stop(el, 'four'))).toBe('4 Open the till Opens after your training.');
    expect(stop(el, 'four').getAttribute('aria-disabled')).toBe('true');
  });
});

describe('GuidedReader turning pages', () => {
  it('asks for a stop from each control and turns nothing by itself', async () => {
    const el = await mount();
    const seen = requests(el);
    step(el, 'next').click();
    step(el, 'previous').click();
    stop(el, 'five').click();
    expect(seen).toEqual([{ id: 'three', via: 'next' }, { id: 'one', via: 'previous' }, { id: 'five', via: 'list' }]);
    await el.updateComplete;
    expect(text(heading(el))).toBe('Light the ovens');
  });

  it('asks for nothing from the current stop, a locked stop, or past either end', async () => {
    const el = await mount({ currentId: 'three' });
    const seen = requests(el);
    stop(el, 'three').click();
    stop(el, 'four').click();
    step(el, 'next').click();
    expect(text(step(el, 'next'))).toBe('Next Open the till Opens after your training.');
    await set(el, { currentId: 'five' });
    step(el, 'next').click();
    await set(el, { currentId: 'one' });
    step(el, 'previous').click();
    expect(seen).toEqual([]);
  });

  it('moves focus to the new heading when the reader asked, and to the top of it', async () => {
    const el = await mount();
    const scroll = vi.fn();
    heading(el).scrollIntoView = scroll;
    press(step(el, 'next'));
    await set(el, { currentId: 'three' });
    expect(focused(el)).toBe(heading(el));
    expect(text(heading(el))).toBe('Shape the batch');
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(live(el)).toBe('');
  });

  it('announces a turn the reader did not ask for and leaves focus where it is', async () => {
    const el = await mount();
    stop(el, 'one').focus();
    await set(el, { currentId: 'three' });
    expect(focused(el)).toBe(stop(el, 'one'));
    expect(live(el)).toBe('Stop 3 of 5: Shape the batch');
  });

  it('leaves focus alone when the reader moved on before the answer', async () => {
    const elsewhere = document.createElement('input');
    document.body.append(elsewhere);
    const el = await mount();
    press(step(el, 'next'));
    elsewhere.focus();
    await set(el, { currentId: 'three' });
    expect(document.activeElement).toBe(elsewhere);
  });

  it('ignores a late answer to an earlier press', async () => {
    const el = await mount();
    press(step(el, 'next'));
    press(stop(el, 'five'));
    await set(el, { currentId: 'three' });
    expect(focused(el)).toBe(stop(el, 'five'));
    await set(el, { currentId: 'five' });
    expect(focused(el)).toBe(heading(el));
  });

  it('still owes the reader the heading after an equal re-render', async () => {
    const el = await mount();
    press(step(el, 'next'));
    await set(el, { stops: structuredClone(STOPS) });
    expect(focused(el)).toBe(step(el, 'next'));
    await set(el, { currentId: 'three' });
    expect(focused(el)).toBe(heading(el));
  });

  it('still owes the reader the heading when loading comes between', async () => {
    const el = await mount();
    const button = step(el, 'next');
    press(button);
    await set(el, { state: 'loading' });
    // What a browser does when the content under the focused button turns inert.
    button.blur();
    await set(el, { currentId: 'three' });
    expect(focused(el)).toBeNull();
    await set(el, { state: 'ready' });
    expect(focused(el)).toBe(heading(el));
  });

  it('gives focus back to the control that loading took it from, unless the reader is elsewhere', async () => {
    const elsewhere = document.createElement('input');
    document.body.append(elsewhere);
    const el = await mount();
    const button = stop(el, 'three');
    for (const moveOn of [false, true]) {
      button.focus();
      await set(el, { state: 'loading' });
      button.blur();
      if (moveOn) elsewhere.focus();
      await set(el, { state: 'ready' });
      expect(document.activeElement).toBe(moveOn ? elsewhere : el);
    }
  });

  it('ignores the repeats of a held key', async () => {
    const el = await mount();
    const event = new KeyboardEvent('keydown', { key: ' ', repeat: true, bubbles: true, composed: true, cancelable: true });
    step(el, 'next').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('does not drop focus when the focused stop is removed', async () => {
    const el = await mount();
    stop(el, 'five').focus();
    await set(el, { stops: STOPS.slice(0, 4) });
    expect(focused(el)).toBe(heading(el));
  });

  it('keeps the text on screen, and its nodes, while the connection drops', async () => {
    const el = await mount();
    const before = heading(el);
    before.focus();
    await set(el, { state: 'offline' });
    expect(heading(el)).toBe(before);
    expect(focused(el)).toBe(before);
  });
});

describe('GuidedReader bad input', () => {
  it.each([
    ['a current stop that is not listed', { currentId: 'nobody' }],
    ['two stops with one id', { stops: [STOPS[0], STOPS[0]] }],
    ['a stop with no title', { stops: [{ id: 'one', title: ' ' }], currentId: '' }],
    ['a hole in the list', { stops: [null], currentId: '' }],
    ['something that is not a list', { stops: 7 }],
    ['no name', { label: ' ' }],
    ['a text that is too long', { stops: [{ id: 'one', title: 'x', body: 'x'.repeat(GUIDED_READER_LIMITS.body + 1) }], currentId: '' }],
  ])('shows the error state for %s', async (_name, props) => {
    expect(stateKind(await mount(props))).toBe('error');
  });

  it('waits for a current stop that has not arrived, and moves focus on to it', async () => {
    const el = await mount({ state: 'streaming' });
    heading(el).focus();
    await set(el, { currentId: 'later' });
    expect(stateKind(el)).toBe('streaming');
    expect(focused(el)).toBe($(el, '.waiting'));
    await set(el, { stops: [...STOPS, { id: 'later', title: 'Lock up' }] });
    expect(text(focused(el))).toBe('Lock up');
    await set(el, { currentId: 'nobody', state: 'ready' });
    expect(stateKind(el)).toBe('error');
  });

  it('is empty with no stops', async () => {
    expect(stateKind(await mount({ stops: [], currentId: '' }))).toBe('empty');
  });

  it('renders markup in a title as text', async () => {
    const el = await mount({ stops: [{ id: 'one', title: '<i>x</i>' }], currentId: '' });
    expect(heading(el).textContent).toBe('<i>x</i>');
  });
});

describe('GuidedReader contract', () => {
  it('declares copy for every state and renders each', async () => {
    assertStateCopy(GuidedReaderEntry.states);
    for (const state of REQUIRED_STATES) {
      expect(stateKind(await mount({ state })), state).toBe(state);
    }
  });

  it('accepts its own preview', async () => {
    expect(GuidedReaderEntry.props.safeParse(GuidedReaderEntry.preview?.props).success).toBe(true);
    expect(stateKind(await mount(GuidedReaderEntry.preview!.props))).toBeNull();
  });
});
