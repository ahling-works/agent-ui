import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext } from '../../localization.js';
import './sortable-list.js';
import {
  SORTABLE_LIST_LIMITS,
  SortableListEntry,
  type SortableList,
  type SortableListItem,
  type SortableListReorderDetail,
} from './sortable-list.js';

const ITEMS: SortableListItem[] = [
  { id: 'a', title: 'Alpha', detail: 'First thing', statusLabel: 'Done' },
  { id: 'b', title: 'Bravo' },
  { id: 'c', title: 'Charlie', locked: true, lockedReason: 'Already shipped.' },
  { id: 'd', title: 'Delta' },
  { id: 'e', title: 'Echo' },
];

async function mount(props: Partial<SortableList> = {}): Promise<SortableList> {
  const el = document.createElement('aui-sortable-list') as SortableList;
  Object.assign(el, { label: 'Launch priorities', items: ITEMS, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const $ = <T extends Element = HTMLElement>(el: SortableList, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const $$ = <T extends Element = HTMLElement>(el: SortableList, selector: string) => [...el.shadowRoot!.querySelectorAll<T>(selector)];
const handle = (el: SortableList, id: string) => $<HTMLButtonElement>(el, `button.grab[data-item-id="${id}"]`)!;
const stepButton = (el: SortableList, id: string, direction: 'up' | 'down') =>
  $<HTMLButtonElement>(el, `button.step[data-item-id="${id}"][data-direction="${direction}"]`)!;

async function press(el: SortableList, id: string, key: string): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  handle(el, id).dispatchEvent(event);
  await el.updateComplete;
  return event;
}

function reorders(el: SortableList): SortableListReorderDetail[] {
  const seen: SortableListReorderDetail[] = [];
  el.addEventListener('aui-sortable-list-reorder-requested', (event) => seen.push((event as CustomEvent<SortableListReorderDetail>).detail));
  return seen;
}

/** What a host does with the event: remove the item, then insert it at `toIndex`. */
function apply(items: readonly SortableListItem[], detail: SortableListReorderDetail): SortableListItem[] {
  const next = items.filter((item) => item.id !== detail.id);
  next.splice(detail.toIndex, 0, items[detail.fromIndex]!);
  return next;
}

const announcer = (el: SortableList) => $(el, '[part="announcer"]')!.textContent;
const titles = (el: SortableList) => $$(el, '.title').map((title) => title.textContent);
/** How many resting items sit before the drop indicator, or null when none is drawn. */
const indicatorPlace = (el: SortableList) => {
  const indicator = $(el, '.drop-indicator');
  if (!indicator) return null;
  const siblings = [...indicator.parentElement!.children];
  return siblings.slice(0, siblings.indexOf(indicator)).filter((node) => node.matches('.item:not([data-grabbed])')).length;
};
const stateKind = (el: SortableList) => $(el, '[part~="state"]')?.getAttribute('data-kind') ?? null;

beforeEach(() => {
  clearLocaleContext(document);
  document.body.innerHTML = '';
});

describe('SortableList', () => {
  it('renders a named list of items in the order given, with detail and status', async () => {
    const el = await mount();
    expect($(el, 'section')?.getAttribute('aria-label')).toBe('Launch priorities');
    expect($(el, 'ol')?.getAttribute('role')).toBe('list');
    expect(titles(el)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']);
    expect($(el, '[data-item-id="a"] .detail')?.textContent).toBe('First thing');
    expect($(el, '[data-item-id="a"] .status')?.textContent).toBe('Done');
    expect($(el, '[data-item-id="b"] .status')).toBeNull();
  });

  it('shows position numbers only when numbered, and keeps them out of the accessible tree', async () => {
    expect($$(await mount(), '.position')).toHaveLength(0);
    const el = await mount({ numbered: true });
    expect($$(el, '.position').map((position) => position.textContent)).toEqual(['1', '2', '3', '4', '5']);
    expect($$(el, '.position').every((position) => position.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('gives every handle and step button a name, and every handle the instructions', async () => {
    const el = await mount();
    expect(handle(el, 'b').textContent?.trim()).toBe('Move Bravo');
    expect(handle(el, 'b').getAttribute('aria-describedby')).toBe('sortable-instructions');
    expect($(el, '#sortable-instructions')?.textContent).toContain('Space');
    expect(stepButton(el, 'b', 'up').getAttribute('aria-label')).toBe('Move Bravo up');
    expect(stepButton(el, 'b', 'down').getAttribute('aria-label')).toBe('Move Bravo down');
  });
});

describe('SortableList keyboard moves', () => {
  it('picks up with Space, announces each position, and drops with Space', async () => {
    const el = await mount();
    const seen = reorders(el);
    handle(el, 'a').focus();
    await press(el, 'a', ' ');
    expect(handle(el, 'a').getAttribute('aria-pressed')).toBe('true');
    expect(announcer(el)).toBe('Picked up Alpha, position 1 of 5. Use the arrow keys to move it, Space to drop it, Escape to cancel.');
    await press(el, 'a', 'ArrowDown');
    expect(indicatorPlace(el)).toBe(1);
    expect(announcer(el)).toBe('Alpha: position 2 of 5.');
    await press(el, 'a', 'ArrowDown');
    expect(announcer(el)).toBe('Alpha: position 3 of 5.');
    await press(el, 'a', ' ');
    expect(seen).toEqual([{ id: 'a', fromIndex: 0, toIndex: 2 }]);
    expect(announcer(el)).toBe('Requested move of Alpha to position 3 of 5.');
  });

  it('picks up and drops with Enter, and clamps at both ends', async () => {
    const el = await mount();
    const seen = reorders(el);
    await press(el, 'd', 'Enter');
    await press(el, 'd', 'ArrowDown');
    await press(el, 'd', 'ArrowDown');
    await press(el, 'd', 'ArrowDown');
    expect(indicatorPlace(el)).toBe(4);
    expect(announcer(el)).toBe('Delta: position 5 of 5.');
    await press(el, 'd', 'Enter');
    expect(seen).toEqual([{ id: 'd', fromIndex: 3, toIndex: 4 }]);
  });

  it('sends the item to the ends with Home and End', async () => {
    const el = await mount();
    const seen = reorders(el);
    await press(el, 'd', ' ');
    await press(el, 'd', 'Home');
    expect(indicatorPlace(el)).toBe(0);
    expect(announcer(el)).toBe('Delta: position 1 of 5.');
    await press(el, 'd', ' ');
    await press(el, 'b', ' ');
    await press(el, 'b', 'End');
    expect(announcer(el)).toBe('Bravo: position 5 of 5.');
    await press(el, 'b', ' ');
    expect(seen).toEqual([{ id: 'd', fromIndex: 3, toIndex: 0 }, { id: 'b', fromIndex: 1, toIndex: 4 }]);
  });

  it('reports an index a host can apply by removing the item and inserting it there', async () => {
    const el = await mount();
    const seen = reorders(el);
    await press(el, 'b', ' ');
    await press(el, 'b', 'ArrowDown');
    await press(el, 'b', 'ArrowDown');
    await press(el, 'b', ' ');
    expect(apply(ITEMS, seen[0]!).map((item) => item.id)).toEqual(['a', 'c', 'd', 'b', 'e']);
  });

  it('does not change its own data: nothing moves until the host echoes items', async () => {
    const el = await mount();
    const seen = reorders(el);
    await press(el, 'a', ' ');
    await press(el, 'a', 'End');
    await press(el, 'a', ' ');
    expect(el.items).toBe(ITEMS);
    expect(titles(el)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']);
    expect($(el, '.drop-indicator')).toBeNull();
    el.items = apply(ITEMS, seen[0]!);
    await el.updateComplete;
    expect(titles(el)).toEqual(['Bravo', 'Charlie', 'Delta', 'Echo', 'Alpha']);
  });

  it('cancels with Escape, restoring the order, reporting nothing and saying so', async () => {
    const el = await mount();
    const seen = reorders(el);
    await press(el, 'b', ' ');
    await press(el, 'b', 'End');
    const escape = await press(el, 'b', 'Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(seen).toHaveLength(0);
    expect(handle(el, 'b').getAttribute('aria-pressed')).toBe('false');
    expect($(el, '.drop-indicator')).toBeNull();
    expect(titles(el)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']);
    expect(announcer(el)).toBe('Move cancelled. Bravo stays at position 2.');
  });

  it('leaves Escape alone when nothing is picked up, so a dialog around it still closes', async () => {
    const el = await mount();
    expect((await press(el, 'b', 'Escape')).defaultPrevented).toBe(false);
  });

  it('reports nothing when an item is dropped back where it started', async () => {
    const el = await mount();
    const seen = reorders(el);
    await press(el, 'b', ' ');
    await press(el, 'b', 'ArrowDown');
    await press(el, 'b', 'ArrowUp');
    await press(el, 'b', ' ');
    expect(seen).toHaveLength(0);
    expect(announcer(el)).toBe('Bravo stays at position 2.');
  });

  it('keeps the moving item and its focused handle in place during the gesture', async () => {
    const el = await mount();
    const before = handle(el, 'a');
    before.focus();
    await press(el, 'a', ' ');
    await press(el, 'a', 'ArrowDown');
    expect(handle(el, 'a')).toBe(before);
    expect(el.shadowRoot!.activeElement).toBe(before);
  });

  it('keeps focus on the handle until the host echoes items, then follows the item', async () => {
    const el = await mount();
    const seen = reorders(el);
    const before = handle(el, 'a');
    before.focus();
    await press(el, 'a', ' ');
    await press(el, 'a', 'ArrowDown');
    await press(el, 'a', ' ');
    expect(el.shadowRoot!.activeElement).toBe(before);
    el.items = apply(ITEMS, seen[0]!);
    await el.updateComplete;
    expect(titles(el)[1]).toBe('Alpha');
    expect(el.shadowRoot!.activeElement).toBe(handle(el, 'a'));
  });

  it('does not reclaim focus on a later refresh once the person has left', async () => {
    const el = await mount();
    const seen = reorders(el);
    handle(el, 'a').focus();
    await press(el, 'a', ' ');
    await press(el, 'a', 'ArrowDown');
    await press(el, 'a', ' ');
    handle(el, 'a').blur();
    el.items = apply(ITEMS, seen[0]!);
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement).toBeNull();
  });

  it('moves focus between handles with the arrows, Home and End before anything is picked up', async () => {
    const el = await mount();
    handle(el, 'a').focus();
    await press(el, 'a', 'ArrowDown');
    expect(el.shadowRoot!.activeElement).toBe(handle(el, 'b'));
    await press(el, 'b', 'End');
    expect(el.shadowRoot!.activeElement).toBe(handle(el, 'e'));
    await press(el, 'e', 'ArrowDown');
    expect(el.shadowRoot!.activeElement).toBe(handle(el, 'e'));
    await press(el, 'e', 'Home');
    expect(el.shadowRoot!.activeElement).toBe(handle(el, 'a'));
  });

  it('abandons a move when the host changes the order underneath it', async () => {
    const el = await mount();
    const seen = reorders(el);
    await press(el, 'b', ' ');
    await press(el, 'b', 'ArrowDown');
    el.items = [ITEMS[1]!, ITEMS[0]!, ...ITEMS.slice(2)];
    await el.updateComplete;
    expect($(el, '.drop-indicator')).toBeNull();
    await press(el, 'b', ' ');
    await press(el, 'b', 'Escape');
    expect(seen).toHaveLength(0);
  });
});

describe('SortableList move buttons', () => {
  it('puts a picked-up item back when focus leaves its handle', async () => {
    const el = await mount();
    const seen = reorders(el);
    handle(el, 'a').focus();
    await press(el, 'a', ' ');
    await press(el, 'a', 'ArrowDown');
    handle(el, 'd').focus();
    await el.updateComplete;
    expect($(el, '.drop-indicator')).toBeNull();
    expect(announcer(el)).toBe('Move cancelled. Alpha stays at position 1.');
    expect(el.shadowRoot!.activeElement).toBe(handle(el, 'd'));
    expect(stepButton(el, 'd', 'up').disabled).toBe(false);
    expect(seen).toHaveLength(0);
  });

  it('abandons a move when items arrive around the one picked up', async () => {
    const el = await mount();
    const seen = reorders(el);
    await press(el, 'a', ' ');
    await press(el, 'a', 'ArrowDown');
    el.items = [ITEMS[0]!, { id: 'n', title: 'New' }, ...ITEMS.slice(1)];
    await el.updateComplete;
    expect($(el, '.drop-indicator')).toBeNull();
    await press(el, 'a', 'Escape');
    expect(seen).toHaveLength(0);
  });

  it('keeps a move going when the host passes the same order back', async () => {
    const el = await mount();
    await press(el, 'a', ' ');
    await press(el, 'a', 'ArrowDown');
    el.items = [...ITEMS];
    await el.updateComplete;
    expect(indicatorPlace(el)).toBe(1);
  });

  it('follows the item to its new place even when the old order is passed back first', async () => {
    const el = await mount();
    const seen = reorders(el);
    stepButton(el, 'a', 'down').focus();
    stepButton(el, 'a', 'down').click();
    el.items = [...ITEMS];
    await el.updateComplete;
    // The test DOM keeps focus on a node that moves and a browser drops it, so watch for the call.
    let refocused = 0;
    stepButton(el, 'a', 'down').focus = () => { refocused += 1; };
    el.items = apply(ITEMS, seen[0]!);
    await el.updateComplete;
    expect(refocused).toBe(1);
  });

  it('requests one position per press and changes nothing itself', async () => {
    const el = await mount();
    const seen = reorders(el);
    stepButton(el, 'b', 'up').click();
    stepButton(el, 'b', 'down').click();
    await el.updateComplete;
    expect(seen).toEqual([{ id: 'b', fromIndex: 1, toIndex: 0 }, { id: 'b', fromIndex: 1, toIndex: 2 }]);
    expect(titles(el)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']);
    expect(announcer(el)).toBe('Requested move of Bravo to position 3 of 5.');
  });

  it('disables the button that has nowhere to go', async () => {
    const el = await mount();
    expect(stepButton(el, 'a', 'up').disabled).toBe(true);
    expect(stepButton(el, 'a', 'down').disabled).toBe(false);
    expect(stepButton(el, 'e', 'down').disabled).toBe(true);
    expect(stepButton(el, 'e', 'up').disabled).toBe(false);
  });

  it('keeps focus on the pressed button after the echo, or its opposite once the item reaches an end', async () => {
    const el = await mount();
    const seen = reorders(el);
    stepButton(el, 'd', 'down').focus();
    stepButton(el, 'd', 'down').click();
    el.items = apply(ITEMS, seen[0]!);
    await el.updateComplete;
    expect(stepButton(el, 'd', 'down').disabled).toBe(true);
    expect(el.shadowRoot!.activeElement).toBe(stepButton(el, 'd', 'up'));

    stepButton(el, 'b', 'down').focus();
    stepButton(el, 'b', 'down').click();
    el.items = apply(el.items, seen[1]!);
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement).toBe(stepButton(el, 'b', 'down'));
  });

  it('is switched off while another item is picked up', async () => {
    const el = await mount();
    await press(el, 'a', ' ');
    expect(stepButton(el, 'b', 'down').disabled).toBe(true);
  });
});

describe('SortableList locked items and disabled lists', () => {
  it('says why a locked item cannot move, on the item and from its handle', async () => {
    const el = await mount();
    const seen = reorders(el);
    const reason = $(el, '[data-item-id="c"] .locked-reason')!;
    expect(reason.textContent).toBe('Locked. Already shipped.');
    expect(handle(el, 'c').getAttribute('aria-disabled')).toBe('true');
    expect(handle(el, 'c').getAttribute('aria-describedby')).toBe(reason.id);
    expect(stepButton(el, 'c', 'up').disabled).toBe(true);
    expect(stepButton(el, 'c', 'down').disabled).toBe(true);
    await press(el, 'c', ' ');
    expect(handle(el, 'c').getAttribute('aria-pressed')).toBe('false');
    expect(announcer(el)).toBe('Charlie cannot be moved. Already shipped.');
    await press(el, 'c', 'ArrowDown');
    await press(el, 'c', ' ');
    expect(seen).toHaveLength(0);
  });

  it('gives a locked item with no reason a default one', async () => {
    const el = await mount({ items: [{ id: 'x', title: 'X', locked: true }, { id: 'y', title: 'Y' }] });
    expect($(el, '.locked-reason')?.textContent).toBe('Locked. Its place in the order is fixed.');
  });

  it('lets other items move past a locked one', async () => {
    const el = await mount();
    const seen = reorders(el);
    await press(el, 'b', ' ');
    await press(el, 'b', 'ArrowDown');
    await press(el, 'b', ' ');
    expect(seen).toEqual([{ id: 'b', fromIndex: 1, toIndex: 2 }]);
  });

  it('offers no move when disabled, while streaming or offline', async () => {
    for (const props of [{ disabled: true }, { state: 'streaming' }, { state: 'offline' }] as Partial<SortableList>[]) {
      const el = await mount(props);
      const seen = reorders(el);
      expect(handle(el, 'a').getAttribute('aria-disabled')).toBe('true');
      expect(stepButton(el, 'a', 'down').disabled).toBe(true);
      await press(el, 'a', ' ');
      await press(el, 'a', 'ArrowDown');
      await press(el, 'a', ' ');
      stepButton(el, 'a', 'down').click();
      expect(seen).toHaveLength(0);
      expect(titles(el)).toHaveLength(5);
      el.remove();
    }
  });
});

describe('SortableList pointer moves', () => {
  function layout(el: SortableList): void {
    $$(el, '.item').forEach((row, index) => {
      const top = index * 60;
      row.getBoundingClientRect = () => ({ left: 0, right: 300, top, bottom: top + 50, width: 300, height: 50, x: 0, y: top, toJSON: () => ({}) });
    });
  }

  function pointer(type: string, x: number, y: number): PointerEvent {
    return new PointerEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 1, button: 0 });
  }

  it('drags an item to the gap under the pointer and reports the same event', async () => {
    const el = await mount();
    const seen = reorders(el);
    layout(el);
    $(el, '.item[data-item-id="a"]')!.dispatchEvent(pointer('pointerdown', 20, 25));
    window.dispatchEvent(pointer('pointermove', 20, 200));
    await el.updateComplete;
    expect(indicatorPlace(el)).toBe(2);
    expect($(el, '.root')?.hasAttribute('data-dragging')).toBe(true);
    window.dispatchEvent(pointer('pointerup', 20, 290));
    await el.updateComplete;
    expect(seen).toEqual([{ id: 'a', fromIndex: 0, toIndex: 4 }]);
    expect($(el, '.drop-indicator')).toBeNull();
    expect(titles(el)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']);
  });

  it('treats a press that barely moves as no drag at all', async () => {
    const el = await mount();
    const seen = reorders(el);
    layout(el);
    $(el, '.item[data-item-id="a"]')!.dispatchEvent(pointer('pointerdown', 20, 25));
    window.dispatchEvent(pointer('pointermove', 22, 26));
    window.dispatchEvent(pointer('pointerup', 22, 26));
    await el.updateComplete;
    expect(seen).toHaveLength(0);
  });

  it('abandons a drag the platform cancels', async () => {
    const el = await mount();
    const seen = reorders(el);
    layout(el);
    $(el, '.item[data-item-id="a"]')!.dispatchEvent(pointer('pointerdown', 20, 25));
    window.dispatchEvent(pointer('pointermove', 20, 200));
    window.dispatchEvent(pointer('pointercancel', 20, 200));
    window.dispatchEvent(pointer('pointerup', 20, 200));
    await el.updateComplete;
    expect(seen).toHaveLength(0);
    expect($(el, '.drop-indicator')).toBeNull();
  });

  it('abandons a drag on Escape, even though the pointer keeps moving', async () => {
    const el = await mount();
    const seen = reorders(el);
    layout(el);
    $(el, '.item[data-item-id="a"]')!.dispatchEvent(pointer('pointerdown', 20, 25));
    window.dispatchEvent(pointer('pointermove', 20, 200));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    window.dispatchEvent(pointer('pointermove', 20, 210));
    window.dispatchEvent(pointer('pointerup', 20, 210));
    await el.updateComplete;
    expect(seen).toHaveLength(0);
    expect($(el, '.drop-indicator')).toBeNull();
  });

  it('does not start a drag from a locked item or from a move button', async () => {
    const el = await mount();
    const seen = reorders(el);
    layout(el);
    $(el, '.item[data-item-id="c"]')!.dispatchEvent(pointer('pointerdown', 20, 145));
    window.dispatchEvent(pointer('pointermove', 20, 10));
    window.dispatchEvent(pointer('pointerup', 20, 10));
    stepButton(el, 'd', 'up').dispatchEvent(pointer('pointerdown', 280, 205));
    window.dispatchEvent(pointer('pointermove', 280, 10));
    window.dispatchEvent(pointer('pointerup', 280, 10));
    await el.updateComplete;
    expect(seen).toHaveLength(0);
  });
});

describe('SortableList states and entry', () => {
  it('is empty with no items', async () => {
    expect(stateKind(await mount({ items: [] }))).toBe('empty');
  });

  it('falls to the error state for duplicate ids, an oversized list, bad items or no name', async () => {
    const duplicate = [{ id: 'a', title: 'A' }, { id: 'a', title: 'A again' }];
    const oversized = Array.from({ length: SORTABLE_LIST_LIMITS.items + 1 }, (_, index) => ({ id: `i${index}`, title: `Item ${index}` }));
    const hostile = [
      duplicate,
      oversized,
      [{ id: 'a' }],
      [{ id: '   ', title: 'Blank id' }],
      [{ id: 'a', title: 'x'.repeat(SORTABLE_LIST_LIMITS.title + 1) }],
      [{ id: 'a', title: 'A', locked: 'yes' }],
      [null],
      'not a list',
    ];
    for (const items of hostile) {
      const el = await mount({ items: items as unknown as SortableListItem[] });
      expect(stateKind(el), JSON.stringify(items).slice(0, 60)).toBe('error');
      expect($$(el, '.item')).toHaveLength(0);
    }
    expect(stateKind(await mount({ label: '  ' }))).toBe('error');
    expect(stateKind(await mount({ state: 'pending' as never }))).toBe('error');
  });

  it('accepts a list at the limit', async () => {
    const items = Array.from({ length: SORTABLE_LIST_LIMITS.items }, (_, index) => ({ id: `i${index}`, title: `Item ${index}` }));
    const el = await mount({ items });
    expect(stateKind(el)).toBeNull();
    expect($$(el, '.item')).toHaveLength(SORTABLE_LIST_LIMITS.items);
  });

  it('keeps the list on screen while streaming and offline', async () => {
    for (const state of ['streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect($$(el, '.item')).toHaveLength(5);
      expect($(el, `[part~="state"][data-kind="${state}"]`)).not.toBeNull();
      el.remove();
    }
  });

  it('reports the state action and does nothing else', async () => {
    const el = await mount({ items: [] });
    const actions: unknown[] = [];
    el.addEventListener('aui-state-action', (event) => actions.push((event as CustomEvent).detail));
    $<HTMLButtonElement>(el, '[part="state-action"]')!.click();
    expect(actions).toEqual([{ state: 'empty', action: 'Add the first item' }]);
  });

  it('declares states, described props, the event and its parts', () => {
    for (const state of REQUIRED_STATES) expect(SortableListEntry.states[state]).toBeDefined();
    expect(() => assertStateCopy(SortableListEntry.states)).not.toThrow();
    for (const [name, schema] of Object.entries(SortableListEntry.props.shape)) expect(schema.description, name).toBeTruthy();
    expect(SortableListEntry.events.ReorderRequested.browserName).toBe('aui-sortable-list-reorder-requested');
    expect(SortableListEntry.parts).toEqual(expect.arrayContaining(['item', 'grab', 'step', 'locked-reason', 'announcer']));
    expect(SortableListEntry.props.safeParse(SortableListEntry.preview!.props).success).toBe(true);
  });
});
