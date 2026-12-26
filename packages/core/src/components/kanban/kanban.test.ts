import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext } from '../../localization.js';
import './kanban.js';
import { KanbanEntry, type Kanban, type KanbanColumn } from './kanban.js';

const COLUMNS: KanbanColumn[] = [
  { id: 'todo', title: 'To do', cards: [{ id: 'a', title: 'Alpha' }, { id: 'b', title: 'Bravo' }] },
  { id: 'doing', title: 'Doing', wipLimit: 1, cards: [{ id: 'c', title: 'Charlie' }] },
  { id: 'done', title: 'Done', cards: [] },
];

type Move = { cardId: string; fromColumn: string; toColumn: string; index: number };

async function mount(props: Partial<Kanban> = {}): Promise<Kanban> {
  const el = document.createElement('aui-kanban') as Kanban;
  Object.assign(el, { label: 'Launch plan', columns: COLUMNS, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const $ = <T extends Element = HTMLElement>(el: Kanban, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const $$ = <T extends Element = HTMLElement>(el: Kanban, selector: string) => [...el.shadowRoot!.querySelectorAll<T>(selector)];
const handle = (el: Kanban, cardId: string) => $<HTMLButtonElement>(el, `button.grab[data-card-id="${cardId}"]`)!;

async function press(el: Kanban, cardId: string, key: string): Promise<void> {
  handle(el, cardId).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  await el.updateComplete;
}

function moves(el: Kanban): Move[] {
  const seen: Move[] = [];
  el.addEventListener('aui-kanban-card-move-requested', (event) => seen.push((event as CustomEvent<Move>).detail));
  return seen;
}

const announcer = (el: Kanban) => $(el, '[part="announcer"]')!.textContent;
const indicatorPlace = (el: Kanban) => {
  const indicator = $(el, '.drop-indicator');
  if (!indicator) return null;
  const column = indicator.closest<HTMLElement>('.column')!.dataset.columnId;
  const before = [...indicator.parentElement!.children]
    .slice(0, [...indicator.parentElement!.children].indexOf(indicator))
    .filter((node) => node.matches('.card:not([data-grabbed])')).length;
  return { column, before };
};

describe('Kanban board', () => {
  beforeEach(() => {
    clearLocaleContext(document);
    document.body.innerHTML = '';
  });

  it('renders columns, cards through work-item-card, counts, and a named board', async () => {
    const el = await mount();
    expect($(el, 'section')?.getAttribute('aria-label')).toBe('Launch plan');
    expect($$(el, '.column-title').map((title) => title.textContent)).toEqual(['To do', 'Doing', 'Done']);
    const cards = $$(el, 'aui-work-item-card');
    expect(cards.map((card) => card.getAttribute('item-title'))).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(cards.every((card) => card.getAttribute('live-region-mode') === 'delegated')).toBe(true);
    expect(cards[0]?.getAttribute('label')).toBe('To do');
    expect($$(el, '.count').map((count) => count.textContent)).toEqual(['2 cards', '1 of 1', '0 cards']);
  });

  it('says in words when a column is over its limit, and marks at-limit', async () => {
    const el = await mount({ columns: [{ id: 'x', title: 'Doing', wipLimit: 1, cards: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] }] });
    expect($(el, '.column')?.getAttribute('data-load')).toBe('over');
    expect($(el, '.limit')?.textContent).toBe('Over limit');
    const at = await mount({ columns: COLUMNS.map((column) => ({ ...column, id: `${column.id}-2`, cards: column.cards.map((card) => ({ ...card, id: `${card.id}-2` })) })) });
    expect(at.shadowRoot!.querySelectorAll('.column')[1]?.getAttribute('data-load')).toBe('at');
  });

  it('shows an empty column inviting a move, with host copy when given', async () => {
    const el = await mount();
    expect($(el, '[data-column-id="done"] .empty')?.textContent).toBe('No cards here yet. Move one in to start.');
    const custom = await mount({ columns: [{ id: 'z', title: 'Z', cards: [], emptyLabel: 'Drop finished work here' }] });
    expect($(custom, '.empty')?.textContent).toBe('Drop finished work here');
  });

  it('asks the host to collapse a column and draws collapsed columns without cards', async () => {
    const el = await mount();
    const toggles: unknown[] = [];
    el.addEventListener('aui-kanban-column-toggle-requested', (event) => toggles.push((event as CustomEvent).detail));
    $<HTMLButtonElement>(el, '[data-column-id="todo"] .toggle')!.click();
    expect(toggles).toEqual([{ columnId: 'todo', collapsed: true }]);
    expect($$(el, 'aui-work-item-card')).toHaveLength(3);
    el.columns = COLUMNS.map((column) => (column.id === 'todo' ? { ...column, collapsed: true } : column));
    await el.updateComplete;
    expect($(el, '[data-column-id="todo"] .cards')).toBeNull();
    expect($(el, '[data-column-id="todo"] .toggle')?.getAttribute('aria-expanded')).toBe('false');
    expect($(el, '[data-column-id="todo"] .count')?.textContent).toBe('2 cards');
  });

  it('gives every handle and toggle a name, and every handle the instructions', async () => {
    const el = await mount();
    expect(handle(el, 'b').textContent?.trim()).toBe('Move Bravo');
    expect(handle(el, 'b').getAttribute('aria-describedby')).toBe('kanban-instructions');
    expect($(el, '#kanban-instructions')?.textContent).toContain('Space');
    expect($(el, '.toggle')?.textContent?.trim()).toBe('Collapse To do');
  });
});

describe('Kanban keyboard moves', () => {
  beforeEach(() => {
    clearLocaleContext(document);
    document.body.innerHTML = '';
  });

  it('picks up with Space, moves within the column, and drops with Space', async () => {
    const el = await mount();
    const seen = moves(el);
    handle(el, 'a').focus();
    await press(el, 'a', ' ');
    expect(handle(el, 'a').getAttribute('aria-pressed')).toBe('true');
    expect(announcer(el)).toContain('Picked up Alpha in To do, position 1 of 2');
    await press(el, 'a', 'ArrowDown');
    expect(indicatorPlace(el)).toEqual({ column: 'todo', before: 1 });
    expect(announcer(el)).toBe('Alpha: To do, position 2 of 2.');
    await press(el, 'a', 'ArrowDown');
    expect(indicatorPlace(el)).toEqual({ column: 'todo', before: 1 });
    await press(el, 'a', ' ');
    expect(seen).toEqual([{ cardId: 'a', fromColumn: 'todo', toColumn: 'todo', index: 1 }]);
    expect(announcer(el)).toBe('Requested move of Alpha to To do, position 2.');
  });

  it('does not change its own data: nothing moves until the host echoes columns', async () => {
    const el = await mount();
    moves(el);
    await press(el, 'a', ' ');
    await press(el, 'a', 'ArrowRight');
    await press(el, 'a', 'Enter');
    expect($$(el, '[data-column-id="todo"] aui-work-item-card')).toHaveLength(2);
    expect(el.columns).toBe(COLUMNS);
    expect($(el, '.drop-indicator')).toBeNull();
  });

  it('moves between columns with the arrows, clamps the index, and warns about the limit', async () => {
    const el = await mount();
    const seen = moves(el);
    await press(el, 'b', ' ');
    await press(el, 'b', 'ArrowRight');
    expect(indicatorPlace(el)).toEqual({ column: 'doing', before: 1 });
    expect(announcer(el)).toBe('Bravo: Doing, position 2 of 2. This puts Doing over its limit of 1.');
    await press(el, 'b', 'ArrowRight');
    expect(indicatorPlace(el)).toEqual({ column: 'done', before: 0 });
    await press(el, 'b', 'ArrowRight');
    await press(el, 'b', 'Enter');
    expect(seen).toEqual([{ cardId: 'b', fromColumn: 'todo', toColumn: 'done', index: 0 }]);
  });

  it('cancels with Escape, reporting no move and saying so', async () => {
    const el = await mount();
    const seen = moves(el);
    await press(el, 'a', ' ');
    await press(el, 'a', 'ArrowRight');
    await press(el, 'a', 'Escape');
    expect(seen).toHaveLength(0);
    expect(handle(el, 'a').getAttribute('aria-pressed')).toBe('false');
    expect($(el, '.drop-indicator')).toBeNull();
    expect(announcer(el)).toBe('Move cancelled. Alpha stays in To do.');
  });

  it('reports nothing when a card is dropped back where it started', async () => {
    const el = await mount();
    const seen = moves(el);
    await press(el, 'b', ' ');
    await press(el, 'b', 'ArrowUp');
    await press(el, 'b', 'ArrowDown');
    await press(el, 'b', ' ');
    expect(seen).toHaveLength(0);
    expect(announcer(el)).toBe('Bravo stays in To do.');
  });

  it('keeps focus on the handle until the host echoes columns, then follows the card', async () => {
    const el = await mount();
    const before = handle(el, 'a');
    before.focus();
    await press(el, 'a', ' ');
    await press(el, 'a', 'ArrowRight');
    await press(el, 'a', 'Enter');
    expect(el.shadowRoot!.activeElement).toBe(before);
    el.columns = [
      { ...COLUMNS[0]!, cards: [COLUMNS[0]!.cards[1]!] },
      { ...COLUMNS[1]!, cards: [COLUMNS[0]!.cards[0]!, ...COLUMNS[1]!.cards] },
      COLUMNS[2]!,
    ];
    await el.updateComplete;
    const after = handle(el, 'a');
    expect(after.closest('[data-column-id]')?.getAttribute('data-column-id')).toBe('doing');
    expect(el.shadowRoot!.activeElement).toBe(after);
  });

  it('keeps the moving card and its focused handle in place during the gesture', async () => {
    const el = await mount();
    const before = handle(el, 'a');
    before.focus();
    await press(el, 'a', ' ');
    await press(el, 'a', 'ArrowDown');
    expect(handle(el, 'a')).toBe(before);
    expect(el.shadowRoot!.activeElement).toBe(before);
  });

  it('moves focus between cards with the arrows before anything is picked up', async () => {
    const el = await mount();
    handle(el, 'a').focus();
    await press(el, 'a', 'ArrowDown');
    expect(el.shadowRoot!.activeElement).toBe(handle(el, 'b'));
    await press(el, 'b', 'ArrowRight');
    expect(el.shadowRoot!.activeElement).toBe(handle(el, 'c'));
    await press(el, 'c', 'ArrowRight');
    expect(el.shadowRoot!.activeElement).toBe(handle(el, 'c'));
  });

  it('offers no move while streaming or offline', async () => {
    for (const state of ['streaming', 'offline'] as const) {
      const el = await mount({ state });
      const seen = moves(el);
      expect(handle(el, 'a').getAttribute('aria-disabled')).toBe('true');
      await press(el, 'a', ' ');
      await press(el, 'a', 'ArrowRight');
      await press(el, 'a', ' ');
      expect(seen).toHaveLength(0);
      el.remove();
    }
  });
});

describe('Kanban pointer moves', () => {
  beforeEach(() => {
    clearLocaleContext(document);
    document.body.innerHTML = '';
  });

  function layout(el: Kanban): void {
    $$(el, '.column').forEach((column, index) => {
      const left = index * 300;
      column.getBoundingClientRect = () => ({ left, right: left + 280, top: 0, bottom: 600, width: 280, height: 600, x: left, y: 0, toJSON: () => ({}) });
      [...column.querySelectorAll<HTMLElement>('.card')].forEach((card, cardIndex) => {
        const top = 40 + cardIndex * 100;
        card.getBoundingClientRect = () => ({ left, right: left + 280, top, bottom: top + 80, width: 280, height: 80, x: left, y: top, toJSON: () => ({}) });
      });
    });
  }

  function pointer(type: string, x: number, y: number): PointerEvent {
    return new PointerEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 1, button: 0 });
  }

  it('drags a card into another column at the gap under the pointer', async () => {
    const el = await mount();
    const seen = moves(el);
    layout(el);
    $(el, '[data-card-id="a"].card')!.dispatchEvent(pointer('pointerdown', 50, 60));
    window.dispatchEvent(pointer('pointermove', 350, 30));
    await el.updateComplete;
    expect(indicatorPlace(el)).toEqual({ column: 'doing', before: 0 });
    window.dispatchEvent(pointer('pointerup', 350, 200));
    await el.updateComplete;
    expect(seen).toEqual([{ cardId: 'a', fromColumn: 'todo', toColumn: 'doing', index: 1 }]);
    expect($(el, '.drop-indicator')).toBeNull();
  });

  it('treats a press that barely moves as no drag at all', async () => {
    const el = await mount();
    const seen = moves(el);
    layout(el);
    $(el, '[data-card-id="a"].card')!.dispatchEvent(pointer('pointerdown', 50, 60));
    window.dispatchEvent(pointer('pointermove', 52, 61));
    window.dispatchEvent(pointer('pointerup', 52, 61));
    await el.updateComplete;
    expect(seen).toHaveLength(0);
  });

  it('abandons a drag on Escape, even though the pointer keeps moving', async () => {
    const el = await mount();
    const seen = moves(el);
    layout(el);
    $(el, '[data-card-id="a"].card')!.dispatchEvent(pointer('pointerdown', 50, 60));
    window.dispatchEvent(pointer('pointermove', 350, 30));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    window.dispatchEvent(pointer('pointermove', 350, 60));
    window.dispatchEvent(pointer('pointerup', 350, 60));
    await el.updateComplete;
    expect(seen).toHaveLength(0);
    expect($(el, '.drop-indicator')).toBeNull();
  });

  it('abandons a drag the platform cancels', async () => {
    const el = await mount();
    const seen = moves(el);
    layout(el);
    $(el, '[data-card-id="a"].card')!.dispatchEvent(pointer('pointerdown', 50, 60));
    window.dispatchEvent(pointer('pointermove', 650, 60));
    window.dispatchEvent(pointer('pointercancel', 650, 60));
    window.dispatchEvent(pointer('pointerup', 650, 60));
    await el.updateComplete;
    expect(seen).toHaveLength(0);
    expect($(el, '.drop-indicator')).toBeNull();
  });
});

describe('Kanban states and entry', () => {
  beforeEach(() => {
    clearLocaleContext(document);
    document.body.innerHTML = '';
  });

  it('is empty with no columns, and an error for duplicate ids or no name', async () => {
    expect($(await mount({ columns: [] }), '[part~="state"]')?.getAttribute('data-kind')).toBe('empty');
    const duplicate = [{ id: 'x', title: 'X', cards: [{ id: 'a', title: 'A' }] }, { id: 'y', title: 'Y', cards: [{ id: 'a', title: 'A again' }] }];
    expect($(await mount({ columns: duplicate }), '[part~="state"]')?.getAttribute('data-kind')).toBe('error');
    expect($(await mount({ label: '' }), '[part~="state"]')?.getAttribute('data-kind')).toBe('error');
  });

  it('keeps the board on screen while streaming and offline', async () => {
    for (const state of ['streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect($$(el, 'aui-work-item-card')).toHaveLength(3);
      expect($(el, `[part~="state"][data-kind="${state}"]`)).not.toBeNull();
      el.remove();
    }
  });

  it('declares states, described props, events and parts', () => {
    for (const state of REQUIRED_STATES) expect(KanbanEntry.states[state]).toBeDefined();
    expect(() => assertStateCopy(KanbanEntry.states)).not.toThrow();
    for (const [name, schema] of Object.entries(KanbanEntry.props.shape)) expect(schema.description, name).toBeTruthy();
    expect(KanbanEntry.events.CardMove.browserName).toBe('aui-kanban-card-move-requested');
    expect(KanbanEntry.parts).toEqual(expect.arrayContaining(['column', 'card', 'grab', 'empty', 'column-collapsed']));
  });
});
