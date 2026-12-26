import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './treemap.js';
import { TREEMAP_LIMITS, TreemapEntry, type Treemap, type TreemapItem } from './treemap.js';

const ITEMS: TreemapItem[] = [
  { id: 'b', label: 'Bravo', value: 30, hasParts: true },
  { id: 'a', label: 'Alpha', value: 50, hasParts: true, detail: 'The big one' },
  { id: 'c', label: 'Charlie', value: 10 },
  { id: 'z', label: 'Zulu', value: 0 },
];
const PATH = [{ id: 'top', label: 'Top' }, { id: 'mid', label: 'Middle' }];
const many = (count: number) => Array.from({ length: count }, (_, index) => ({ id: String(index), label: `Part ${index}`, value: index + 1 }));

async function mount(props: Partial<Treemap> = {}): Promise<Treemap> {
  const el = document.createElement('aui-treemap') as Treemap;
  Object.assign(el, { label: 'Hours by team', items: ITEMS, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

async function set(el: Treemap, props: Partial<Treemap>): Promise<void> {
  Object.assign(el, props);
  await el.updateComplete;
  await el.updateComplete;
}

const $ = <T extends Element = HTMLElement>(el: Treemap, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const $$ = (el: Treemap, selector: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(selector)];
const key = (el: Treemap, name: string) => $(el, `[data-focus-key="${name}"]`)!;
const tiles = (el: Treemap) => $$(el, '.tile').map((tile) => tile.getAttribute('aria-label')!.replace(/\s/g, ' '));
const focused = (el: Treemap) => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset.focusKey;
const readout = (el: Treemap) => $(el, '[part="readout"]')!.textContent!.replace(/\s+/g, ' ').trim();
const stateKind = (el: Treemap) => $(el, '[part~="state"]')?.getAttribute('data-kind') ?? null;
const rows = (el: Treemap) => $$(el, 'tr[data-key]').map((row) => [...row.children].map((cell) => cell.textContent!.trim()));

async function press(el: Treemap, name: string): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  el.shadowRoot!.activeElement!.dispatchEvent(event);
  await el.updateComplete;
  return event;
}

function events(el: Treemap, name: string): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener(`aui-treemap-${name}`, (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

beforeEach(() => {
  clearLocaleContext(document);
  document.body.innerHTML = '';
  document.documentElement.dir = '';
});

describe('Treemap', () => {
  it('draws the parts largest first, with size and share in each name', async () => {
    const el = await mount({ unit: 'hours' });
    expect(tiles(el)).toEqual(['Open Alpha, 50 hours, 55.6%', 'Open Bravo, 30 hours, 33.3%', 'Charlie, 10 hours, 11.1%']);
    expect(readout(el)).toBe('90 hours in total');
  });

  it('gives each tile its share of the area', async () => {
    const el = await mount();
    const areas = $$(el, '.tile').map(({ style }) =>
      Number.parseFloat(style.getPropertyValue('inline-size')) * Number.parseFloat(style.getPropertyValue('block-size')) / 10_000);
    [50, 30, 10].forEach((value, index) => expect(areas[index]).toBeCloseTo(value / 90, 3));
  });

  it('draws what the total holds beyond the parts as Other, in its place by size', async () => {
    const el = await mount({ total: 130 });
    expect(tiles(el)[1]).toBe('Other, 40, 30.8%');
    expect(key(el, 'other').getAttribute('aria-disabled')).toBe('true');
    await set(el, { total: 90 });
    expect(key(el, 'other')).toBeNull();
  });

  it('does not take rounding in a sum for a remainder or an error', async () => {
    const el = await mount({ items: [{ id: 'a', label: 'A', value: 0.1 }, { id: 'b', label: 'B', value: 0.2 }], total: 0.3 });
    expect(tiles(el)).toHaveLength(2);
  });

  it('gathers the smallest parts into Other on the map and keeps each in the table', async () => {
    const el = await mount({ items: many(200) });
    expect(tiles(el)).toHaveLength(TREEMAP_LIMITS.tiles);
    expect(tiles(el).some((name) => name.startsWith('Other, with 161 smaller parts'))).toBe(true);
    key(el, 'view').click();
    await el.updateComplete;
    expect(rows(el)).toHaveLength(201);
  });

  it('writes bytes in the unit that fits, in the host locale', async () => {
    setLocaleContext(document, { locale: 'de-DE' });
    const el = await mount({ format: 'bytes', items: [{ id: 'a', label: 'A', value: 1_500_000_000 }, { id: 'b', label: 'B', value: 12 }] });
    expect(tiles(el)[0]).toContain('1,5 GB');
    expect(tiles(el)[1]).toMatch(/12 Byte.*Under 0,1/);
  });

  it('moves to the next byte unit when rounding would write a thousand', async () => {
    const el = await mount({ format: 'bytes' });
    const written = async (value: number) => {
      await set(el, { items: [{ id: 'a', label: 'A', value }] });
      return $(el, '[part="tile-size"]')!.textContent!.replace(/\s/g, ' ');
    };
    expect(await written(999)).toBe('999 byte');
    expect(await written(999.6)).toBe('1 kB');
    expect(await written(999_940)).toBe('999.9 kB');
    expect(await written(999_960)).toBe('1 MB');
    expect(await written(999_999_999)).toBe('1 GB');
    expect(await written(Number.MAX_SAFE_INTEGER)).toBe('9 PB');
  });

  it('reads out the tile focused or pointed at, then the total again', async () => {
    const el = await mount();
    key(el, 'tile:a').focus();
    await el.updateComplete;
    expect(readout(el)).toBe('Alpha 50 55.6% The big one');
    key(el, 'tile:c').dispatchEvent(new Event('pointerenter'));
    await el.updateComplete;
    expect(readout(el)).toBe('Charlie 10 11.1%');
    $(el, '.map')!.dispatchEvent(new Event('pointerleave'));
    key(el, 'tile:a').blur();
    await el.updateComplete;
    expect(readout(el)).toBe('90 in total');
  });
});

describe('Treemap keyboard', () => {
  it('has one tab stop, which follows focus', async () => {
    const el = await mount();
    const stops = () => $$(el, '.tile[tabindex="0"]').map((tile) => tile.dataset.focusKey);
    expect(stops()).toEqual(['tile:a']);
    key(el, 'tile:a').focus();
    await press(el, 'End');
    expect([focused(el), stops()]).toEqual(['tile:c', ['tile:c']]);
    await press(el, 'Home');
    expect(focused(el)).toBe('tile:a');
  });

  it('moves the way the arrow points, mirrored right to left', async () => {
    const el = await mount();
    key(el, 'tile:a').focus();
    expect((await press(el, 'ArrowRight')).defaultPrevented).toBe(true);
    expect(focused(el)).toBe('tile:b');
    await press(el, 'ArrowLeft');
    expect(focused(el)).toBe('tile:a');
    document.documentElement.dir = 'rtl';
    await press(el, 'ArrowRight');
    expect(focused(el)).toBe('tile:a');
    await press(el, 'ArrowLeft');
    expect(focused(el)).toBe('tile:b');
  });

  it('leaves other keys and browser shortcuts alone, and ignores a held Enter', async () => {
    const el = await mount();
    key(el, 'tile:a').focus();
    expect((await press(el, 'Tab')).defaultPrevented).toBe(false);
    const back = new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true });
    key(el, 'tile:a').dispatchEvent(back);
    const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
    key(el, 'tile:a').dispatchEvent(held);
    expect([back.defaultPrevented, held.defaultPrevented]).toEqual([false, true]);
  });
});

describe('Treemap levels', () => {
  it('asks to open a part that has parts and stays as it is', async () => {
    const el = await mount();
    const seen = events(el, 'open-requested');
    key(el, 'tile:a').click();
    key(el, 'tile:c').click();
    await el.updateComplete;
    expect(seen).toEqual([{ id: 'a' }]);
    expect(tiles(el)).toHaveLength(3);
  });

  it('offers the way up only below the top, by button and by breadcrumb', async () => {
    const el = await mount();
    expect(key(el, 'up')).toBeNull();
    await set(el, { path: PATH });
    const seen = events(el, 'level-requested');
    expect(key(el, 'up').getAttribute('aria-label')).toBe('Up to Top');
    key(el, 'up').click();
    let leaked = 0;
    document.body.addEventListener('aui-breadcrumb-item-activated', () => { leaked += 1; });
    $(el, 'aui-breadcrumb')!.dispatchEvent(new CustomEvent('aui-breadcrumb-item-activated', { detail: { id: 'top' }, bubbles: true, composed: true }));
    expect(seen).toEqual([{ id: 'top' }, { id: 'top' }]);
    expect(leaked).toBe(0);
  });

  it.each(['loading', 'streaming', 'empty', 'error', 'offline'] as const)('keeps the way up while %s', async (state) => {
    const el = await mount({ path: PATH, state });
    const seen = events(el, 'level-requested');
    key(el, 'up').click();
    expect(seen).toEqual([{ id: 'top' }]);
  });

  it('puts focus on the largest part of the level opened, through a slow load', async () => {
    const el = await mount();
    key(el, 'tile:b').focus();
    key(el, 'tile:b').click();
    await set(el, { state: 'loading' });
    await set(el, { state: 'ready', items: [{ id: 'x', label: 'X', value: 1 }, { id: 'y', label: 'Y', value: 5 }], path: [PATH[0]!, { id: 'b', label: 'Bravo' }] });
    expect(focused(el)).toBe('tile:y');
  });

  it('puts focus on the part just left when the Up button goes with the level', async () => {
    const el = await mount({ items: many(3), path: [PATH[0]!, { id: 'b', label: 'Bravo' }] });
    key(el, 'up').focus();
    await set(el, { items: ITEMS, path: [PATH[0]!] });
    expect(focused(el)).toBe('tile:b');
  });

  it.each([
    ['the top', 0, false], ['the top, after loading', 0, true], ['a middle level', 1, false], ['a middle level, after loading', 1, true],
  ])('moves focus from the breadcrumb to the part just left on the way to %s', async (_name, to, loads) => {
    const path = [PATH[0]!, { id: 'b', label: 'Bravo' }, { id: 'deep', label: 'Deep' }];
    const el = await mount({ items: many(3), path });
    const crumbs = $<HTMLElement & { updateComplete: Promise<boolean> }>(el, 'aui-breadcrumb')!;
    await crumbs.updateComplete;
    const crumb = crumbs.shadowRoot!.querySelectorAll<HTMLElement>('a, button')[to]!;
    crumb.focus();
    crumb.click();
    const items = to === 0 ? ITEMS : [{ id: 'big', label: 'Big', value: 9 }, { id: 'deep', label: 'Deep', value: 1, hasParts: true }];
    if (loads) await set(el, { state: 'loading', path: path.slice(0, to + 1) });
    await set(el, { state: 'ready', items, path: path.slice(0, to + 1) });
    expect(focused(el)).toBe(to === 0 ? 'tile:b' : 'tile:deep');
  });

  it('leaves focus on a breadcrumb long after Up was pressed', async () => {
    const path = [PATH[0]!, { id: 'b', label: 'Bravo' }, { id: 'deep', label: 'Deep' }];
    const el = await mount({ items: many(3), path });
    key(el, 'up').click();
    await set(el, { path: path.slice(0, 2) });
    const crumbs = $<HTMLElement & { updateComplete: Promise<boolean> }>(el, 'aui-breadcrumb')!;
    await crumbs.updateComplete;
    crumbs.shadowRoot!.querySelector<HTMLElement>('a, button')!.focus();
    await set(el, { items: many(4) });
    expect(el.shadowRoot!.activeElement).toBe(crumbs);
  });

  it('moves focus on when the host itself goes up to the level under it', async () => {
    const path = [PATH[0]!, { id: 'b', label: 'Bravo' }, { id: 'deep', label: 'Deep' }];
    const el = await mount({ items: many(3), path });
    const crumbs = $<HTMLElement & { updateComplete: Promise<boolean> }>(el, 'aui-breadcrumb')!;
    await crumbs.updateComplete;
    [...crumbs.shadowRoot!.querySelectorAll<HTMLElement>('button')].at(-1)!.focus();
    await set(el, { path: path.slice(0, 2) });
    await set(el, {});
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset.focusKey).toMatch(/^tile:/);
  });

  it('leaves focus on a breadcrumb nobody pressed while parts and levels arrive', async () => {
    const path = [PATH[0]!, { id: 'b', label: 'Bravo' }];
    const el = await mount({ items: many(3), path, state: 'streaming' });
    const crumbs = $<HTMLElement & { updateComplete: Promise<boolean> }>(el, 'aui-breadcrumb')!;
    await crumbs.updateComplete;
    crumbs.shadowRoot!.querySelector<HTMLElement>('a, button')!.focus();
    await set(el, { items: many(4) });
    expect(el.shadowRoot!.activeElement).toBe(crumbs);
    await set(el, { state: 'ready', items: many(5), path: [...path, { id: 'deep', label: 'Deep' }] });
    expect(el.shadowRoot!.activeElement).toBe(crumbs);
  });

  it('leaves focus where the person went while a level loaded', async () => {
    const el = await mount();
    const other = document.createElement('button');
    document.body.append(other);
    key(el, 'tile:a').focus();
    key(el, 'tile:a').click();
    await set(el, { state: 'loading' });
    other.focus();
    await set(el, { state: 'ready', items: many(3) });
    expect(document.activeElement).toBe(other);
  });

  it('keeps the same tile focused through an equal new array', async () => {
    const el = await mount();
    const tile = key(el, 'tile:b');
    tile.focus();
    await set(el, { items: structuredClone(ITEMS) });
    expect(el.shadowRoot!.activeElement).toBe(tile);
  });
});

describe('Treemap table', () => {
  it('holds every part, the remainder and the total', async () => {
    const el = await mount({ preferTable: true, total: 100 });
    expect(rows(el)).toEqual([
      ['Alpha', '50', '50%'], ['Bravo', '30', '30%'], ['Charlie', '10', '10%'], ['Zulu', '0', '0%'], ['Other', '10', '10%'], ['Total', '100', '100%'],
    ]);
    expect($(el, 'caption')!.textContent).toBe('Hours by team');
  });

  it('opens parts from the table too', async () => {
    const el = await mount({ preferTable: true });
    const seen = events(el, 'open-requested');
    key(el, 'row:b').click();
    expect(seen).toEqual([{ id: 'b' }]);
    expect(key(el, 'row:c')).toBeNull();
  });

  it('keeps the person\'s choice through new data, and focus on the button', async () => {
    const el = await mount();
    key(el, 'view').focus();
    key(el, 'view').click();
    await set(el, { items: structuredClone(ITEMS) });
    expect($(el, 'table')).not.toBeNull();
    expect(focused(el)).toBe('view');
    expect(key(el, 'view').textContent!.trim()).toBe('Show map');
  });
});

describe('Treemap states', () => {
  it('renders every designed state', async () => {
    assertStateCopy(TreemapEntry.states);
    for (const state of REQUIRED_STATES) {
      expect(stateKind(await mount({ state }))).toBe(state === 'ready' ? null : state);
    }
  });

  it.each([
    ['no name', { label: '' }], ['a negative size', { items: [{ id: 'a', label: 'A', value: -1 }] }],
    ['a size that is not a number', { items: [{ id: 'a', label: 'A', value: Number.NaN }] }],
    ['a repeated id', { items: [ITEMS[0], ITEMS[0]] }], ['too many parts', { items: many(TREEMAP_LIMITS.items + 1) }],
    ['a total below its parts', { total: 10 }], ['a path that is not a list', { path: 'home' }], ['an unknown format', { format: 'miles' }],
  ])('shows the error state for %s', async (_name, props) => {
    expect(stateKind(await mount(props as Partial<Treemap>))).toBe('error');
  });

  it('says there is nothing to measure when every size is zero', async () => {
    expect(stateKind(await mount({ items: [ITEMS[3]!] }))).toBe('empty');
    expect(stateKind(await mount({ items: [] }))).toBe('empty');
  });

  it('refuses to open parts while offline', async () => {
    const el = await mount({ state: 'offline' });
    const seen = events(el, 'open-requested');
    key(el, 'tile:a').click();
    expect(seen).toEqual([]);
  });

  it('takes focus() before it is connected without throwing', () => {
    expect(() => (document.createElement('aui-treemap') as Treemap).focus()).not.toThrow();
  });
});

describe('Treemap entry', () => {
  it('accepts its preview and bounds its input', () => {
    const { props } = TreemapEntry;
    expect(props.safeParse(TreemapEntry.preview!.props).success).toBe(true);
    const parse = (extra: object) => props.safeParse({ label: 'Hours', items: ITEMS, state: 'ready', ...extra }).success;
    expect(parse({})).toBe(true);
    expect(parse({ items: many(TREEMAP_LIMITS.items + 1) })).toBe(false);
    expect(parse({ items: [{ id: 'a', label: 'A', value: -1 }] })).toBe(false);
    expect(parse({ path: many(TREEMAP_LIMITS.path + 1) })).toBe(false);
  });
});
