import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUIRED_STATES, assertStateCopy, disableDevWarnings, enableDevWarnings } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext } from '../../localization.js';
import './attention-list.js';
import { ATTENTION_LIST_LIMITS, AttentionListEntry, type AttentionList, type AttentionListItem } from './attention-list.js';

const item = (id: string, extra: Partial<AttentionListItem> = {}): AttentionListItem =>
  ({ id, title: `Problem ${id}`, nextStep: `Fix ${id}.`, ...extra });
const ITEMS = [
  item('a', { actionLabel: 'Try again', hideable: true }),
  item('b', { hideable: true }),
  item('c', { actionLabel: 'Open logs' }),
  item('d'),
];

async function mount(props: Partial<AttentionList> = {}): Promise<AttentionList> {
  const el = document.createElement('aui-attention-list') as AttentionList;
  Object.assign(el, { items: ITEMS, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

async function set(el: AttentionList, props: Partial<AttentionList>): Promise<void> {
  Object.assign(el, props);
  await el.updateComplete;
}

const $ = <T extends Element = HTMLElement>(el: AttentionList, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const $$ = (el: AttentionList, selector: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(selector)];
const key = (el: AttentionList, name: string) => $(el, `[data-focus-key="${name}"]`)!;
const focused = (el: AttentionList) => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset.focusKey;
const titles = (el: AttentionList) => $$(el, '[part="title"]').map((node) => node.textContent);
const stateKind = (el: AttentionList) => $(el, '[part~="state"]')?.getAttribute('data-kind') ?? null;
const said = (el: AttentionList) => $(el, '[part="announcer"]')!.textContent;

function events(el: AttentionList, name: string): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener(`aui-attention-list-${name}`, (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

beforeEach(() => {
  clearLocaleContext(document);
  document.body.innerHTML = '';
});

describe('AttentionList', () => {
  it('shows the first two with their next step, and folds the rest', async () => {
    const el = await mount();
    expect(titles(el)).toEqual(['Problem a', 'Problem b']);
    expect($(el, '[part="next-step"]')!.textContent).toBe('Fix a.');
    expect($(el, '[part="count"]')!.textContent).toBe('4');
    expect(key(el, 'fold').textContent).toBe('And 2 more');
    expect(key(el, 'fold').getAttribute('aria-expanded')).toBe('false');
    key(el, 'fold').click();
    await el.updateComplete;
    expect(titles(el)).toHaveLength(4);
    expect(key(el, 'fold').textContent).toBe('Show fewer');
  });

  it('has no fold when everything fits, and falls back from a visible count it cannot use', async () => {
    const el = await mount({ visibleCount: 4 });
    expect(key(el, 'fold')).toBeNull();
    for (const visibleCount of [0, -1, 1.5, Number.NaN, 99]) {
      await set(el, { visibleCount });
      expect(titles(el)).toHaveLength(2);
    }
  });

  it('draws nothing when there is nothing, and can come back', async () => {
    const el = await mount({ items: [] });
    expect($(el, 'section')).toBeNull();
    expect(stateKind(el)).toBeNull();
    expect(el.shadowRoot!.textContent!.trim()).toBe('');
    await set(el, { items: ITEMS });
    expect($(el, 'section')).not.toBeNull();
  });

  it('puts the heading at the level the page asks for, and at 2 for one it does not know', async () => {
    const el = await mount({ headingLevel: 'h4', label: 'House' });
    expect(key(el, 'heading').getAttribute('aria-level')).toBe('4');
    expect(key(el, 'heading').textContent).toContain('House');
    await set(el, { headingLevel: 'h9' as never });
    expect(key(el, 'heading').getAttribute('aria-level')).toBe('2');
  });

  it('says that hiding fixes nothing, only where a notice can be hidden', async () => {
    const el = await mount();
    expect($(el, '#hide-note')!.textContent).toBe('Hiding a notice does not fix what caused it.');
    expect(key(el, 'hide:a').getAttribute('aria-describedby')).toBe('hide-note');
    await set(el, { items: [item('d')] });
    expect($(el, '#hide-note')).toBeNull();
  });
});

describe('AttentionList requests', () => {
  it('reports the item and leaves it on screen', async () => {
    const el = await mount();
    const acted = events(el, 'action-requested');
    const hidden = events(el, 'hide-requested');
    key(el, 'act:a').click();
    key(el, 'hide:b').click();
    await el.updateComplete;
    expect([acted, hidden]).toEqual([[{ id: 'a' }], [{ id: 'b' }]]);
    expect(titles(el)).toEqual(['Problem a', 'Problem b']);
  });

  it('pauses an action that is still running without dropping focus', async () => {
    const el = await mount();
    const acted = events(el, 'action-requested');
    key(el, 'act:a').focus();
    await set(el, { items: [{ ...ITEMS[0]!, pending: true }, ...ITEMS.slice(1)] });
    key(el, 'act:a').click();
    expect(acted).toEqual([]);
    expect(focused(el)).toBe('act:a');
    expect($(el, '[part="pending"]')!.textContent).toBe('Asked, waiting for an answer');
  });

  it('ignores a held key on every button', async () => {
    const el = await mount();
    for (const name of ['act:a', 'hide:a', 'fold']) {
      const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, cancelable: true });
      key(el, name).dispatchEvent(held);
      expect(held.defaultPrevented).toBe(true);
    }
  });

  it('reads out a notice the person hid, and nothing that comes or goes by itself', async () => {
    const el = await mount();
    await set(el, { items: ITEMS.slice(1) });
    expect(said(el)).toBe('');
    key(el, 'hide:b').click();
    await set(el, { items: ITEMS.slice(2) });
    expect(said(el)).toBe('Problem b is no longer listed.');
  });
});

describe('AttentionList refused hide', () => {
  it('waits through equal lists, and says only that the notice went', async () => {
    const el = await mount();
    key(el, 'hide:b').click();
    await set(el, { items: structuredClone(ITEMS) });
    expect(said(el)).toBe('');
    await set(el, { items: ITEMS.filter(({ id }) => id !== 'b') });
    expect(said(el)).toBe('Problem b is no longer listed.');
  });

  it('says nothing about a notice missing only while the list loads', async () => {
    const el = await mount();
    key(el, 'hide:b').click();
    await set(el, { items: [], state: 'loading' });
    await set(el, { items: ITEMS, state: 'ready' });
    expect(said(el)).toBe('');
  });
});

describe('AttentionList focus', () => {
  it('goes to the fold, never to another item, when new items push the focused one out of sight', async () => {
    const el = await mount({ items: [item('backup', { actionLabel: 'Try again', hideable: true }), item('cert', { actionLabel: 'Open certificates', hideable: true })] });
    const seen = events(el, 'action-requested');
    key(el, 'act:cert').focus();
    await set(el, { items: [item('new', { actionLabel: 'Look' }), ...el.items] });
    expect(focused(el)).toBe('fold');
    (el.shadowRoot!.activeElement as HTMLElement).click();
    await el.updateComplete;
    expect(seen).toEqual([]);
    expect(titles(el)).toContain('Problem cert');
  });

  it('stays on the item when only its focused control goes', async () => {
    const el = await mount({ items: [item('a', { actionLabel: 'Try again' }), item('b', { actionLabel: 'Open logs' })] });
    key(el, 'act:a').focus();
    await set(el, { items: [item('a'), item('b', { actionLabel: 'Open logs' })] });
    expect(focused(el)).toBe('heading');
  });

  it('does not pull the page back when a notice arrives long after the last one left', async () => {
    const el = await mount({ items: ITEMS.slice(0, 1) });
    key(el, 'hide:a').focus();
    await set(el, { items: [] });
    await set(el, { items: ITEMS.slice(1) });
    expect(focused(el)).toBeUndefined();
  });

  it('moves to the same control of the next item when the focused one leaves', async () => {
    const el = await mount();
    key(el, 'hide:a').focus();
    key(el, 'hide:a').click();
    await set(el, { items: ITEMS.slice(1) });
    expect(focused(el)).toBe('hide:b');
  });

  it('uses the other control, the previous item, the fold, then the heading', async () => {
    const el = await mount({ visibleCount: 4 });
    key(el, 'hide:b').focus();
    await set(el, { items: [ITEMS[0]!, ITEMS[2]!] });
    expect(focused(el)).toBe('act:c');
    await set(el, { items: [ITEMS[0]!] });
    expect(focused(el)).toBe('act:a');
    await set(el, { items: [ITEMS[3]!] });
    expect(focused(el)).toBe('heading');
  });

  it('keeps focus when the fold it was on is no longer needed', async () => {
    const el = await mount();
    key(el, 'fold').focus();
    await set(el, { items: ITEMS.slice(0, 2) });
    expect(focused(el)).toBe('heading');
  });

  it('keeps focus through an equal new array', async () => {
    const el = await mount();
    const before = key(el, 'hide:a');
    before.focus();
    await set(el, { items: structuredClone(ITEMS) });
    expect(el.shadowRoot!.activeElement).toBe(before);
  });

  it('does not take focus back from somewhere else on the page', async () => {
    const el = await mount();
    const other = document.createElement('button');
    document.body.append(other);
    key(el, 'hide:a').focus();
    key(el, 'hide:a').click();
    other.focus();
    await set(el, { items: ITEMS.slice(1) });
    expect(document.activeElement).toBe(other);
  });
});

describe('AttentionList is not an approval gate', () => {
  afterEach(() => {
    disableDevWarnings();
    vi.restoreAllMocks();
  });

  it.each(['Approve', ' deny access', 'Confirm order', 'Authorise', "Don't run it", 'Go ahead'])('does not draw %j', async (actionLabel) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    enableDevWarnings();
    const el = await mount({ items: [item('a', { actionLabel })] });
    await Promise.resolve();
    expect($(el, '[part="action"]')).toBeNull();
    expect(titles(el)).toEqual(['Problem a']);
    expect(String(warn.mock.calls[0]?.[0])).toContain('consent-action');
  });

  it('still draws an action that only mentions such a word', async () => {
    const el = await mount({ items: [item('a', { actionLabel: 'Open the building permit' })] });
    expect($(el, '[part="action"]')!.textContent).toBe('Open the building permit');
  });
});

describe('AttentionList states', () => {
  it('renders every designed state', async () => {
    assertStateCopy(AttentionListEntry.states);
    for (const state of REQUIRED_STATES) {
      expect(stateKind(await mount({ state }))).toBe(state === 'ready' ? null : state);
    }
  });

  it.each([
    ['not a list', 'x'], ['null', null], ['a repeated id', [item('a'), item('a')]], ['no next step', [{ id: 'a', title: 'A' }]],
    ['too many', Array.from({ length: ATTENTION_LIST_LIMITS.items + 1 }, (_, n) => item(String(n)))],
  ])('shows the error state for %s', async (_name, items) => {
    expect(stateKind(await mount({ items: items as never }))).toBe('error');
  });

  it('keeps items readable while offline and refuses their buttons', async () => {
    const el = await mount({ state: 'offline' });
    const seen = [events(el, 'action-requested'), events(el, 'hide-requested')];
    key(el, 'act:a').click();
    key(el, 'hide:a').click();
    expect(seen).toEqual([[], []]);
    expect(titles(el)).toHaveLength(2);
  });

  it('returns focus after the state leaves ready for a moment', async () => {
    const el = await mount();
    key(el, 'hide:b').focus();
    await set(el, { state: 'loading' });
    await set(el, { state: 'ready' });
    expect(focused(el)).toBe('hide:b');
  });

  it('takes focus() before it is connected without throwing', () => {
    expect(() => (document.createElement('aui-attention-list') as AttentionList).focus()).not.toThrow();
  });

  it('renders text as text', async () => {
    const el = await mount({ items: [item('a', { title: '<img src=x>', nextStep: '<b>now</b>' })] });
    expect($(el, 'img, b')).toBeNull();
  });
});

describe('AttentionList entry', () => {
  it('accepts its preview and bounds its input', () => {
    const { props } = AttentionListEntry;
    expect(props.safeParse(AttentionListEntry.preview!.props).success).toBe(true);
    const parse = (extra: object) => props.safeParse({ items: ITEMS, state: 'ready', ...extra }).success;
    expect(parse({})).toBe(true);
    expect(parse({ visibleCount: ATTENTION_LIST_LIMITS.visible + 1 })).toBe(false);
    expect(parse({ items: Array.from({ length: ATTENTION_LIST_LIMITS.items + 1 }, (_, n) => item(String(n))) })).toBe(false);
    expect(parse({ items: [item('a', { title: 'x'.repeat(ATTENTION_LIST_LIMITS.title + 1) })] })).toBe(false);
  });
});
