import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext } from '../../localization.js';
import './relationship-map.js';
import {
  RELATIONSHIP_MAP_LIMITS, RelationshipMapEntry, type RelationshipMap, type RelationshipMapLink, type RelationshipMapRecord,
} from './relationship-map.js';

const RECORDS: RelationshipMapRecord[] = [
  { id: 'tank', title: 'North tank', kindLabel: 'Storage', summary: 'Holds a day of supply.' },
  { id: 'pump', title: 'Pump house' },
  { id: 'main', title: 'Upper main' },
  { id: 'lonely', title: 'Old well' },
];
const LINKS: RelationshipMapLink[] = [
  { fromId: 'pump', toId: 'tank', label: 'fills' },
  { fromId: 'tank', toId: 'main', label: 'supplies' },
  { fromId: 'tank', toId: 'main', label: 'is measured by' },
  { fromId: 'tank', toId: 'gone', label: 'was surveyed in' },
  { fromId: 'pump', toId: 'main', label: 'bypasses to' },
];
const many = (count: number) => ({
  records: [RECORDS[0]!, ...Array.from({ length: count }, (_, i) => ({ id: `n${i}`, title: `Record ${i}` }))],
  links: Array.from({ length: count }, (_, i) => ({ fromId: 'tank', toId: `n${i}`, label: 'feeds' })),
});

async function mount(props: Record<string, unknown> = {}): Promise<RelationshipMap> {
  const el = document.createElement('aui-relationship-map') as RelationshipMap;
  Object.assign(el, { label: 'Water links', centerId: 'tank', records: RECORDS, links: LINKS, ...props });
  document.body.append(el);
  await el.updateComplete;
  await el.updateComplete;
  return el;
}
async function set(el: RelationshipMap, props: Partial<RelationshipMap>): Promise<void> {
  Object.assign(el, props);
  await el.updateComplete;
  await el.updateComplete;
}

const $ = <T extends Element = HTMLElement>(el: RelationshipMap, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const $$ = <T extends Element = HTMLElement>(el: RelationshipMap, selector: string) => [...el.shadowRoot!.querySelectorAll<T>(selector)];
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const record = (el: RelationshipMap, id: string) => $<HTMLButtonElement>(el, `button.record[data-record-id="${id}"]`)!;
const stateKind = (el: RelationshipMap) => $(el, '[part~="state"]')?.getAttribute('data-kind') ?? null;
const focused = (el: RelationshipMap) => el.shadowRoot!.activeElement as HTMLElement | null;
const live = (el: RelationshipMap) => text($(el, '[aria-live="polite"].visually-hidden'));

function events(el: RelationshipMap, name: string): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener(`aui-relationship-map-${name}`, (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

beforeEach(() => {
  clearLocaleContext(document);
  document.body.innerHTML = '';
});

describe('RelationshipMap layout', () => {
  it('puts each link on the side its direction says, and leaves out links that miss the middle', async () => {
    const el = await mount();
    expect(text($(el, '.center-title'))).toBe('North tank');
    expect($$(el, '.incoming .neighbour').map(text)).toEqual(['fills Pump house']);
    expect($$(el, '.outgoing .neighbour').map(text)).toEqual([
      'supplies, is measured by Upper main',
      'was surveyed in gone Record not available',
    ]);
  });

  it('draws an exact repeat once', async () => {
    const el = await mount({ links: [LINKS[0], { ...LINKS[0] }] });
    expect(text($(el, '.incoming .neighbour'))).toBe('fills Pump house');
  });

  it('offers nothing to press for a missing record or for a record linked to itself', async () => {
    const el = await mount({ links: [{ fromId: 'tank', toId: 'tank', label: 'refills' }, { fromId: 'tank', toId: 'gone', label: 'x' }] });
    expect($$(el, 'button.record')).toEqual([]);
    expect($$(el, '.outgoing .neighbour').map(text)).toEqual(['refills North tank', 'x gone Record not available']);
  });

  it('says when a side has no links', async () => {
    const el = await mount({ centerId: 'lonely' });
    expect($$(el, '.none').map(text)).toEqual(['No links', 'No links']);
  });

  it('reads every link as a sentence in the list view', async () => {
    const el = await mount({ view: 'list' });
    expect($$(el, '.sentence').map(text)).toEqual([
      'Pump house fills North tank',
      'North tank supplies Upper main',
      'North tank is measured by Upper main',
      'North tank was surveyed in gone Record not available',
    ]);
    expect($$(el, 'button.record').map((node) => node.dataset.recordId)).toEqual(['pump', 'main', 'main']);
  });

  it('renders markup in text props as text', async () => {
    const el = await mount({ records: [{ id: 'tank', title: '<b>x</b>' }], links: [] });
    expect($(el, '.center-title')?.textContent).toBe('<b>x</b>');
  });
});

describe('RelationshipMap bad input', () => {
  it.each([
    ['an unknown middle record', { centerId: 'nobody' }],
    ['two records with one id', { records: [RECORDS[0], RECORDS[0]] }],
    ['a link with no label', { links: [{ fromId: 'tank', toId: 'main', label: ' ' }] }],
    ['a hole in the links', { links: [null] }],
    ['records that are not a list', { records: 'x' }],
    ['a view it does not have', { view: 'tree' }],
    ['no name', { label: '' }],
    ['too many links', { links: Array.from({ length: RELATIONSHIP_MAP_LIMITS.links + 1 }, () => LINKS[0]) }],
  ])('shows the error state for %s', async (_name, props) => {
    expect(stateKind(await mount(props))).toBe('error');
  });

  it('waits for a middle record that has not arrived', async () => {
    const el = await mount({ centerId: 'later', state: 'streaming' });
    expect(stateKind(el)).toBe('streaming');
    expect(el.shadowRoot!.querySelector('.waiting')).not.toBeNull();
    el.state = 'ready';
    await el.updateComplete;
    expect(stateKind(el)).toBe('error');
  });

  it('is empty with no records, and says nothing is wrong while they arrive', async () => {
    expect(stateKind(await mount({ records: [], links: [], centerId: '' }))).toBe('empty');
    expect(stateKind(await mount({ records: [], links: [], centerId: '', state: 'streaming' }))).toBe('streaming');
  });
});

describe('RelationshipMap moving', () => {
  it('asks for a neighbour, moves only when told, then puts focus on the new middle', async () => {
    const el = await mount();
    const asked = events(el, 'center-requested');
    record(el, 'main').focus();
    record(el, 'main').click();
    await el.updateComplete;
    expect(asked).toEqual([{ id: 'main' }]);
    expect(text($(el, '.center-title'))).toBe('North tank');
    await set(el, { centerId: 'main' });
    expect(text($(el, '.center-title'))).toBe('Upper main');
    expect(focused(el)).toBe($(el, '.center-title'));
    expect(live(el)).toBe('Upper main is in the middle. Points to it: 2. It points to: 0.');
  });

  it('leaves focus alone when the person moved on before the answer', async () => {
    const el = await mount();
    record(el, 'main').focus();
    record(el, 'main').click();
    const list = $<HTMLElement>(el, '[data-view="list"]')!;
    list.focus();
    await set(el, { centerId: 'main' });
    expect(focused(el)).toBe(list);
  });

  it('does not take focus back from another part of the page', async () => {
    const elsewhere = document.createElement('input');
    document.body.append(elsewhere);
    const el = await mount();
    record(el, 'main').focus();
    record(el, 'main').click();
    elsewhere.focus();
    await set(el, { centerId: 'main' });
    expect(document.activeElement).toBe(elsewhere);
  });

  it('ignores an answer to an earlier press', async () => {
    const el = await mount();
    record(el, 'main').focus();
    record(el, 'main').click();
    record(el, 'pump').focus();
    record(el, 'pump').click();
    await set(el, { centerId: 'main' });
    expect(focused(el)?.dataset.recordId).toBe('pump');
    await set(el, { centerId: 'pump' });
    expect(focused(el)).toBe($(el, '.center-title'));
  });

  it('keeps the pressed button and the owed focus through an equal re-render', async () => {
    const el = await mount();
    const button = record(el, 'main');
    button.focus();
    button.click();
    await set(el, { records: structuredClone(RECORDS), links: structuredClone(LINKS) });
    expect(focused(el)).toBe(button);
    expect(live(el)).toBe('');
    await set(el, { centerId: 'main' });
    expect(focused(el)).toBe($(el, '.center-title'));
  });

  it('does not drop focus when the focused neighbour is removed', async () => {
    const el = await mount();
    record(el, 'pump').focus();
    await set(el, { links: LINKS.slice(1) });
    expect(focused(el)).toBe($(el, '.center-title'));
  });

  it('moves no focus when the host changes the middle by itself', async () => {
    const el = await mount();
    await set(el, { centerId: 'pump' });
    expect(focused(el)).toBeNull();
    expect(live(el)).toContain('Pump house is in the middle');
  });

  it('keeps focus while the connection drops and returns', async () => {
    const el = await mount();
    const button = record(el, 'main');
    button.focus();
    await set(el, { state: 'offline' });
    await set(el, { state: 'ready' });
    expect(focused(el)).toBe(button);
  });

  it('ignores the repeats of a held key', async () => {
    const el = await mount();
    const event = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, composed: true, cancelable: true });
    record(el, 'main').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe('RelationshipMap many links', () => {
  it('holds back the rest of a side, then shows them and moves focus to the first new one', async () => {
    const el = await mount(many(9));
    expect($$(el, '.outgoing .neighbour')).toHaveLength(RELATIONSHIP_MAP_LIMITS.shownPerSide);
    const more = $<HTMLButtonElement>(el, '.more')!;
    expect(text(more)).toBe('Show all 9: This points to');
    more.focus();
    more.click();
    await el.updateComplete;
    expect($$(el, '.outgoing .neighbour')).toHaveLength(9);
    expect(focused(el)?.dataset.recordId).toBe('n6');
  });

  it('holds the next record back again', async () => {
    const el = await mount(many(9));
    $<HTMLButtonElement>(el, '.more')!.click();
    await el.updateComplete;
    await set(el, { centerId: 'n0' });
    await set(el, { centerId: 'tank' });
    expect($(el, '.more')).not.toBeNull();
  });

  it('takes the largest input it allows', async () => {
    const el = await mount({ ...many(RELATIONSHIP_MAP_LIMITS.records - 1) });
    expect(stateKind(el)).toBeNull();
    expect(text($(el, '.outgoing .count'))).toBe('499');
  });
});

describe('RelationshipMap view switch', () => {
  it('asks for the other view and says nothing when the current one is pressed', async () => {
    const el = await mount();
    const asked = events(el, 'view-requested');
    $<HTMLButtonElement>(el, '[data-view="map"]')!.click();
    $<HTMLButtonElement>(el, '[data-view="list"]')!.click();
    expect(asked).toEqual([{ view: 'list' }]);
    expect($(el, '.map')).not.toBeNull();
    await set(el, { view: 'list' });
    expect($(el, '[data-view="list"]')?.getAttribute('aria-pressed')).toBe('true');
    expect($(el, '.map')).toBeNull();
  });
});

describe('RelationshipMap contract', () => {
  it('declares copy for every state and renders each', async () => {
    assertStateCopy(RelationshipMapEntry.states);
    for (const state of REQUIRED_STATES) {
      expect(stateKind(await mount({ state })), state).toBe(state);
    }
  });

  it('accepts its own preview', async () => {
    expect(RelationshipMapEntry.props.safeParse(RelationshipMapEntry.preview?.props).success).toBe(true);
    expect(stateKind(await mount(RelationshipMapEntry.preview!.props))).toBeNull();
  });
});
