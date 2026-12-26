import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import '@ahling_dev/agent-ui-core/components/work-item-card';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import { horizontalArrowStep } from '../../keyboard-navigation.js';
import { ScrollRegionController, scrollRegionStyles } from '../../controllers/scroll-region-controller.js';
import styles from './kanban.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the board' },
  streaming: {
    title: 'Cards are still arriving',
    detail: 'Moving cards is paused until the board settles.',
  },
  empty: {
    title: 'Nothing on this board yet',
    detail: 'The board has no columns to show.',
    action: 'Add the first column',
  },
  error: {
    title: 'Could not show this board',
    detail: 'Its columns or cards are incomplete, or an id is used twice.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the board as last received',
    detail: 'The connection dropped, so moving cards is paused.',
    action: 'Reconnect',
  },
  ready: { title: 'Board' },
} as const satisfies SurfaceStateCopy;

export const KANBAN_LIMITS = Object.freeze({
  id: 128,
  text: 512,
  columns: 20,
  cardsPerColumn: 200,
  facts: 6,
});

/** Pointer travel, in CSS pixels, before a press becomes a drag rather than a click. */
const DRAG_THRESHOLD = 4;

const factSchema = z.object({
  id: limitedText().trim().min(1).max(KANBAN_LIMITS.id).describe('Stable identity unique within the card.'),
  label: limitedText().trim().min(1).max(160).describe('What this fact is, such as Due or Assigned to.'),
  value: limitedText().trim().min(1).max(KANBAN_LIMITS.text).describe('The value in words a person can read.'),
});

const cardSchema = z.object({
  id: limitedText().trim().min(1).max(KANBAN_LIMITS.id).describe('Stable card identity, unique across the whole board.'),
  title: limitedText().trim().min(1).max(KANBAN_LIMITS.text).describe('What the card is, such as a task title.'),
  label: limitedText().max(128).optional().describe('Record kind shown above the title, such as "Task". Defaults to the column title.'),
  statusLabel: limitedText().max(128).optional().describe('Short status, such as "In progress (40%)".'),
  facts: z.array(factSchema).max(KANBAN_LIMITS.facts).optional().describe('A few facts to show on the card, in reading order.'),
  note: limitedText().max(1_024).optional().describe('Optional short note shown under the facts.'),
});

const columnSchema = z.object({
  id: limitedText().trim().min(1).max(KANBAN_LIMITS.id).describe('Stable column identity, unique on the board.'),
  title: limitedText().trim().min(1).max(160).describe('The column heading, such as a bucket or status name.'),
  cards: z.array(cardSchema).max(KANBAN_LIMITS.cardsPerColumn).describe('The cards in this column, top to bottom.'),
  wipLimit: wholeNumber().min(1).max(1_000).optional().describe('Work-in-progress limit. The column says so when it holds more.'),
  collapsed: z.boolean().optional().describe('Whether the column is folded to its heading. The host owns this; the toggle only asks.'),
  emptyLabel: limitedText().max(160).optional().describe('What an empty column says, inviting the next step.'),
});

/** One card on the board. */
export type KanbanCard = z.infer<typeof cardSchema>;
/** One column of cards. */
export type KanbanColumn = z.infer<typeof columnSchema>;

/** Where a picked-up card would land: a column and a final index within it. */
type DropTarget = { readonly column: string; readonly index: number };

type Grab = {
  readonly cardId: string;
  readonly from: string;
  readonly fromIndex: number;
  readonly via: 'keyboard' | 'pointer' | 'menu';
};

type PointerPress = {
  readonly cardId: string;
  readonly from: string;
  readonly fromIndex: number;
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
};

function boardIsValid(columns: unknown): columns is readonly KanbanColumn[] {
  if (!Array.isArray(columns) || columns.length > KANBAN_LIMITS.columns) return false;
  const columnIds = new Set<string>();
  const cardIds = new Set<string>();
  for (const column of columns) {
    if (!columnSchema.safeParse(column).success) return false;
    const { id, cards } = column as KanbanColumn;
    if (columnIds.has(id)) return false;
    columnIds.add(id);
    for (const card of cards) {
      if (cardIds.has(card.id)) return false;
      cardIds.add(card.id);
    }
  }
  return true;
}

/**
 * A board of columns holding cards, with keyboard-first moves.
 *
 * CONTROLLED. A move is reported as `aui-kanban-card-move-requested` and nothing on screen
 * changes until the host echoes new `columns` back — the board never reorders
 * its own data, so it can never disagree with the system that owns the work.
 * While a move is in progress only a drop indicator is drawn.
 *
 * Keyboard: every card has a move handle in the tab order. Space (or Enter)
 * picks the card up; the arrows move the drop indicator within a column and
 * between columns; Space or Enter drops; Escape puts it back. Before picking
 * up, the arrows move focus between cards. Every step is spoken through one
 * polite live region whose words are never the state copy. A pointer drag
 * uses the same drop path.
 *
 * Cards render through `aui-work-item-card`, with its live region delegated
 * so a board of fifty cards does not mount a hundred announcement channels.
 */
@customElement('aui-kanban')
export class Kanban extends SurfaceElement {
  static override styles = [stateStyles, scrollRegionStyles, css`${unsafeCSS(styles)}`];

  private readonly scrollRegion = new ScrollRegionController(this, '.columns');
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name of the board, such as "Launch plan". */
  @property({ type: String }) accessor label = '';

  /** The columns, left to right in reading order, each with its cards. */
  @property({ type: Array }) accessor columns: readonly KanbanColumn[] = [];

  @state() private accessor grab: Grab | null = null;
  @state() private accessor target: DropTarget | null = null;
  @state() private accessor announcement = '';

  private press: PointerPress | null = null;
  private focusAfterUpdate = '';
  /**
   * A real move is CONTROLLED: the card only changes column once the host
   * echoes new `columns`. Until then the handle keeps focus where it is, and
   * the refocus by id waits for that echo instead of firing on the same-tick
   * render that only cleared the grab.
   */
  private focusAfterColumns = false;

  private readonly onWindowPointerMove = (event: PointerEvent) => this.pointerMove(event);
  private readonly onWindowPointerUp = (event: PointerEvent) => this.pointerUp(event);
  private readonly onWindowPointerCancel = () => this.cancelPointer();
  /** Ends the press too, or the next pointer move would pick the card up again. On the window, because focus may be elsewhere during a drag. */
  private readonly onWindowKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || this.grab?.via !== 'pointer') return;
    event.preventDefault();
    event.stopPropagation();
    this.cancelPointer();
  };

  override disconnectedCallback(): void {
    this.cancelPointer();
    super.disconnectedCallback();
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.label !== 'string' || this.label.trim() === '' || !boardIsValid(this.columns)) return 'error';
    if (supplied === 'ready' && this.columns.length === 0) return 'empty';
    return supplied;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /** A board arriving keeps the box its columns will occupy; the silhouette lies over it. */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  private get movable(): boolean {
    return this.stateKind === 'ready';
  }

  protected override willUpdate(): void {
    if (!this.grab && !this.press) return;
    if (!this.movable) {
      this.removePointerListeners();
      this.press = null;
      this.grab = null;
      this.target = null;
      return;
    }
    if (!this.grab) return;
    const found = this.locate(this.grab.cardId);
    if (!found || found.column.id !== this.grab.from || found.index !== this.grab.fromIndex || !this.columns.some(column => column.id === this.target?.column)) this.cancel();
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    if (!this.focusAfterUpdate) return;
    if (this.focusAfterColumns && !changed.has('columns')) return;
    const id = this.focusAfterUpdate;
    this.focusAfterUpdate = '';
    this.focusAfterColumns = false;
    this.handleFor(id)?.focus({ preventScroll: false });
  }

  private handleFor(cardId: string): HTMLButtonElement | undefined {
    return [...this.renderRoot.querySelectorAll<HTMLButtonElement>('button.grab')].find(
      (button) => button.dataset.cardId === cardId,
    );
  }

  private locate(cardId: string): { column: KanbanColumn; columnIndex: number; index: number; card: KanbanCard } | null {
    for (const [columnIndex, column] of this.columns.entries()) {
      const index = column.cards.findIndex((card) => card.id === cardId);
      if (index >= 0) return { column, columnIndex, index, card: column.cards[index]! };
    }
    return null;
  }

  /** How many positions a column offers the card being moved: its cards, less the card itself. */
  private slotsIn(column: KanbanColumn, cardId: string): number {
    return column.cards.filter((card) => card.id !== cardId).length + 1;
  }

  private say(context: LocaleContext, id: string, fallback: string, values: Record<string, string | number>): void {
    this.announcement = formatMessage(context, `kanban.announce.${id}`, fallback, values);
  }

  private describeTarget(context: LocaleContext, cardId: string, target: DropTarget): void {
    const column = this.columns.find((candidate) => candidate.id === target.column)!;
    const card = this.locate(cardId)!.card;
    const total = this.slotsIn(column, cardId);
    const limit = column.wipLimit;
    const arriving = column.cards.some((candidate) => candidate.id === cardId) ? 0 : 1;
    const overLimit = limit !== undefined && column.cards.length + arriving > limit;
    this.say(
      context,
      overLimit ? 'targetOverLimit' : 'target',
      overLimit ? '{card}: {column}, position {position} of {total}. This puts {column} over its limit of {limit}.' : '{card}: {column}, position {position} of {total}.',
      { card: card.title, column: column.title, position: target.index + 1, total, limit: limit ?? 0 },
    );
  }

  private pickUp(cardId: string, via: Grab['via']): void {
    const found = this.locate(cardId);
    if (!found || !this.movable) return;
    this.grab = { cardId, from: found.column.id, fromIndex: found.index, via };
    this.target = { column: found.column.id, index: found.index };
    this.focusAfterUpdate = '';
    this.focusAfterColumns = false;
    if (via === 'keyboard') {
      const context = getLocaleContext(this);
      this.say(
        context,
        'grabbed',
        'Picked up {card} in {column}, position {position} of {total}. Use the arrow keys to move it, Space to drop it, Escape to cancel.',
        { card: found.card.title, column: found.column.title, position: found.index + 1, total: found.column.cards.length },
      );
    }
  }

  private cancel(): void {
    const grab = this.grab;
    this.grab = null;
    this.target = null;
    if (!grab) return;
    const found = this.locate(grab.cardId);
    if (grab.via !== 'pointer' && found) {
      this.say(getLocaleContext(this), 'cancelled', 'Move cancelled. {card} stays in {column}.', { card: found.card.title, column: found.column.title });
      this.focusAfterUpdate = grab.cardId;
    }
  }

  private drop(): void {
    const grab = this.grab;
    const target = this.target;
    this.grab = null;
    this.target = null;
    if (!grab || !target || !this.movable) return;
    const found = this.locate(grab.cardId);
    const column = this.columns.find((candidate) => candidate.id === target.column);
    if (!found || !column || found.column.id !== grab.from || found.index !== grab.fromIndex || target.index >= this.slotsIn(column, grab.cardId)) return;
    this.handleFor(grab.cardId)?.focus();
    this.focusAfterUpdate = grab.cardId;
    const context = getLocaleContext(this);
    if (target.column === grab.from && target.index === grab.fromIndex) {
      this.say(context, 'unchanged', '{card} stays in {column}.', { card: found.card.title, column: column.title });
      return;
    }
    this.focusAfterColumns = true;
    this.say(context, 'dropped', 'Requested move of {card} to {column}, position {position}.', {
      card: found.card.title,
      column: column.title,
      position: target.index + 1,
    });
    this.dispatchEvent(new CustomEvent('aui-kanban-card-move-requested', {
      detail: { cardId: grab.cardId, fromColumn: grab.from, toColumn: target.column, index: target.index },
      bubbles: true,
      composed: true,
    }));
  }

  private requestToggle(column: KanbanColumn): void {
    this.dispatchEvent(new CustomEvent('aui-kanban-column-toggle-requested', {
      detail: { columnId: column.id, collapsed: column.collapsed !== true },
      bubbles: true,
      composed: true,
    }));
  }

  private onHandleKey(event: KeyboardEvent, cardId: string): void {
    const found = this.locate(cardId);
    if (!found) return;
    const context = getLocaleContext(this);

    if (!this.grab) {
      if ((event.key === ' ' || event.key === 'Enter') && this.movable) {
        event.preventDefault();
        this.pickUp(cardId, 'keyboard');
        return;
      }
      const focusCard = (id: string | undefined) => {
        if (!id) return;
        event.preventDefault();
        this.handleFor(id)?.focus();
      };
      const cards = found.column.cards;
      if (event.key === 'ArrowDown') focusCard(cards[found.index + 1]?.id);
      else if (event.key === 'ArrowUp') focusCard(cards[found.index - 1]?.id);
      else if (event.key === 'Home') focusCard(cards[0]?.id);
      else if (event.key === 'End') focusCard(cards.at(-1)?.id);
      else {
        const step = horizontalArrowStep(event.currentTarget as Element, event.key);
        if (step === null) return;
        for (let next = found.columnIndex + step; next >= 0 && next < this.columns.length; next += step) {
          const column = this.columns[next]!;
          if (column.collapsed === true || column.cards.length === 0) continue;
          focusCard(column.cards[Math.min(found.index, column.cards.length - 1)]!.id);
          return;
        }
      }
      return;
    }

    if (this.grab.cardId !== cardId) return;
    const target = this.target!;
    const columnIndex = this.columns.findIndex((column) => column.id === target.column);
    const current = this.columns[columnIndex]!;
    let next: DropTarget | null = null;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.cancel();
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      this.drop();
      return;
    }
    if (event.key === 'Tab') {
      this.cancel();
      return;
    }
    if (event.key === 'ArrowDown') next = { column: current.id, index: Math.min(target.index + 1, this.slotsIn(current, cardId) - 1) };
    else if (event.key === 'ArrowUp') next = { column: current.id, index: Math.max(target.index - 1, 0) };
    else if (event.key === 'Home') next = { column: current.id, index: 0 };
    else if (event.key === 'End') next = { column: current.id, index: this.slotsIn(current, cardId) - 1 };
    else {
      const step = horizontalArrowStep(event.currentTarget as Element, event.key);
      if (step === null) return;
      const column = this.columns[columnIndex + step];
      if (!column) {
        event.preventDefault();
        return;
      }
      const slots = this.slotsIn(column, cardId);
      next = { column: column.id, index: column.collapsed === true ? slots - 1 : Math.min(target.index, slots - 1) };
    }
    event.preventDefault();
    this.target = next;
    this.describeTarget(context, cardId, next);
  }

  private onPointerDown(event: PointerEvent, cardId: string): void {
    if (event.button !== 0 || !this.movable || this.grab) return;
    const path = event.composedPath();
    const handle = event.currentTarget as Element;
    for (const node of path) {
      if (node === handle) break;
      if (node instanceof Element && node.matches('button:not(.grab), a, input, select, textarea')) return;
    }
    const found = this.locate(cardId);
    if (!found) return;
    this.press = { cardId, from: found.column.id, fromIndex: found.index, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('pointercancel', this.onWindowPointerCancel);
    window.addEventListener('keydown', this.onWindowKeyDown, true);
  }

  private pointerMove(event: PointerEvent): void {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    if (!this.grab) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_THRESHOLD) return;
      this.pickUp(press.cardId, 'pointer');
    }
    const target = this.targetAt(event.clientX, event.clientY, press.cardId);
    if (target && (target.column !== this.target?.column || target.index !== this.target.index)) this.target = target;
  }

  /** The column under the pointer (nearest by inline distance), and the gap between cards nearest its block position. */
  private targetAt(x: number, y: number, cardId: string): DropTarget | null {
    const columnElements = [...this.renderRoot.querySelectorAll<HTMLElement>('.column')];
    let best: { element: HTMLElement; distance: number } | null = null;
    for (const element of columnElements) {
      const rect = element.getBoundingClientRect();
      const distance = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0;
      if (!best || distance < best.distance) best = { element, distance };
    }
    const column = this.columns.find((candidate) => candidate.id === best?.element.dataset.columnId);
    if (!best || !column) return null;
    if (column.collapsed === true) return { column: column.id, index: this.slotsIn(column, cardId) - 1 };
    const cards = [...best.element.querySelectorAll<HTMLElement>('.card')].filter((card) => card.dataset.cardId !== cardId);
    const index = cards.filter((card) => {
      const rect = card.getBoundingClientRect();
      return rect.top + rect.height / 2 < y;
    }).length;
    return { column: column.id, index };
  }

  private pointerUp(event: PointerEvent): void {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    this.removePointerListeners();
    this.press = null;
    if (this.grab?.via === 'pointer') {
      const target = this.targetAt(event.clientX, event.clientY, press.cardId);
      if (target) this.target = target;
      this.drop();
    }
  }

  private cancelPointer(): void {
    this.removePointerListeners();
    this.press = null;
    if (this.grab?.via === 'pointer') this.cancel();
  }

  private removePointerListeners(): void {
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('pointercancel', this.onWindowPointerCancel);
    window.removeEventListener('keydown', this.onWindowKeyDown, true);
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-block"></span><span class="sk-block"></span><span class="sk-block"></span></span>`;
  }

  private renderCard(column: KanbanColumn, card: KanbanCard, context: LocaleContext): TemplateResult {
    const grabbed = this.grab?.cardId === card.id;
    return html`<li
      class="card"
      part="card"
      data-card-id=${card.id}
      ?data-grabbed=${grabbed}
      @pointerdown=${(event: PointerEvent) => this.onPointerDown(event, card.id)}
    >
      <button
        class="grab"
        part="grab"
        type="button"
        data-card-id=${card.id}
        aria-pressed=${grabbed ? 'true' : 'false'}
        aria-describedby="kanban-instructions"
        aria-disabled=${this.movable ? nothing : 'true'}
        @keydown=${(event: KeyboardEvent) => this.onHandleKey(event, card.id)}
        @blur=${() => {
          // A later host refresh must not reclaim focus after the person leaves.
          if (this.focusAfterColumns && this.focusAfterUpdate === card.id) {
            this.focusAfterColumns = false;
            this.focusAfterUpdate = '';
          }
        }}
      >
        <span class="grip" aria-hidden="true"></span>
        <span class="visually-hidden">${formatMessage(context, 'kanban.move', 'Move {card}', { card: card.title })}</span>
      </button>
      <button class="move-action" type="button" ?disabled=${!this.movable || this.grab !== null}
        aria-label=${formatMessage(context, 'kanban.move', 'Move {card}', { card: card.title })}
        @click=${async () => { this.pickUp(card.id, 'menu'); await this.updateComplete; this.renderRoot.querySelector<HTMLSelectElement>('.move-column')?.focus(); }}
      >${formatMessage(context, 'kanban.moveAction', 'Move')}</button>
      <aui-work-item-card
        class="work-item"
        live-region-mode="delegated"
        label=${card.label?.trim() || column.title}
        item-title=${card.title}
        status-label=${card.statusLabel ?? ''}
        .facts=${card.facts ?? []}
        note=${card.note ?? ''}
      ></aui-work-item-card>
    </li>`;
  }

  private renderColumn(column: KanbanColumn, columnIndex: number, context: LocaleContext): TemplateResult {
    const collapsed = column.collapsed === true;
    const count = column.cards.length;
    const limit = column.wipLimit;
    const load = limit === undefined ? undefined : count > limit ? 'over' : count === limit ? 'at' : 'under';
    const isTarget = this.grab !== null && this.target?.column === column.id;
    const indicatorAt = isTarget && !collapsed ? this.target!.index : -1;
    const headingId = `column-${columnIndex}`;
    const title = column.title;

    // Keyed by card id, and the picked-up card stays where it was until the
    // host echoes a move: its handle holds focus for the whole gesture, and a
    // re-created or recycled node would drop that focus onto another card.
    // The indicator is placed in "without the moving card" positions, which
    // is what `index` in the move event means.
    const entries: Array<{ key: string; template: TemplateResult }> = [];
    const indicator = (key: string) => ({ key, template: html`<li class="drop-indicator" aria-hidden="true"></li>` });
    let position = 0;
    for (const card of column.cards) {
      const moving = card.id === this.grab?.cardId;
      if (!moving && position === indicatorAt) entries.push(indicator('drop-indicator'));
      entries.push({ key: `card:${card.id}`, template: this.renderCard(column, card, context) });
      if (!moving) position += 1;
    }
    if (indicatorAt === position) entries.push(indicator('drop-indicator'));

    return html`<li
      class="column"
      part="column"
      data-column-id=${column.id}
      ?data-collapsed=${collapsed}
      ?data-drop-target=${isTarget}
      data-load=${load ?? nothing}
    >
      <div class="column-head" part="column-header">
        <h3 class="column-title" part="column-title" id=${headingId}>${title}</h3>
        <span class="count" part="column-count">${limit === undefined
          ? formatMessage(context, count === 1 ? 'kanban.count.one' : 'kanban.count.other', count === 1 ? '{count} card' : '{count} cards', { count })
          : formatMessage(context, 'kanban.countOfLimit', '{count} of {limit}', { count, limit })}</span>
        ${load === 'over'
          ? html`<span class="limit" part="column-limit">${formatMessage(context, 'kanban.overLimit', 'Over limit')}</span>`
          : nothing}
        <button
          class="toggle"
          part="column-toggle"
          type="button"
          aria-expanded=${collapsed ? 'false' : 'true'}
          @click=${() => this.requestToggle(column)}
        >
          <span class="chevron" aria-hidden="true"></span>
          <span class="visually-hidden">${collapsed
            ? formatMessage(context, 'kanban.expand', 'Expand {column}', { column: title })
            : formatMessage(context, 'kanban.collapse', 'Collapse {column}', { column: title })}</span>
        </button>
      </div>
      ${collapsed
        ? html`<div class="collapsed-note" part="column-collapsed" ?data-drop-target=${isTarget}></div>`
        : html`<ul class="cards" part="cards" aria-labelledby=${headingId}>
            ${column.cards.length === 0 && !isTarget
              ? html`<li class="empty" part="empty">${column.emptyLabel?.trim() || formatMessage(context, 'kanban.emptyColumn', 'No cards here yet. Move one in to start.')}</li>`
              : nothing}
            ${repeat(entries, (entry) => entry.key, (entry) => entry.template)}
          </ul>`}
    </li>`;
  }

  private renderMoveControls(context: LocaleContext): TemplateResult | typeof nothing {
    const grab = this.grab;
    const target = this.target;
    if (grab?.via !== 'menu' || !target) return nothing;
    const found = this.locate(grab.cardId);
    const destination = this.columns.find(column => column.id === target.column);
    if (!found || !destination) return nothing;
    const cards = destination.cards.filter(card => card.id !== grab.cardId);
    return html`<div class="move-controls" role="group"
      aria-label=${formatMessage(context, 'kanban.move', 'Move {card}', { card: found.card.title })}
      @keydown=${(event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.cancel(); } }}>
      <strong>${formatMessage(context, 'kanban.move', 'Move {card}', { card: found.card.title })}</strong>
      <label>${formatMessage(context, 'kanban.destination', 'Destination')}
        <select class="move-column" .value=${target.column} @change=${(event: Event) => {
          const column = this.columns.find(item => item.id === (event.target as HTMLSelectElement).value)!;
          this.target = { column: column.id, index: this.slotsIn(column, grab.cardId) - 1 };
          this.describeTarget(context, grab.cardId, this.target);
        }}>${this.columns.map(column => html`<option value=${column.id} ?selected=${column.id === target.column}>${column.title}</option>`)}</select>
      </label>
      <label>${formatMessage(context, 'kanban.position', 'Position')}
        <select .value=${String(target.index)} @change=${(event: Event) => {
          this.target = { column: target.column, index: Number((event.target as HTMLSelectElement).value) };
          this.describeTarget(context, grab.cardId, this.target);
        }}>${Array.from({ length: cards.length + 1 }, (_, index) => html`<option value=${index} ?selected=${index === target.index}>${index < cards.length
          ? formatMessage(context, 'kanban.before', 'Before {card}', { card: cards[index]!.title })
          : formatMessage(context, 'kanban.atEnd', 'At end')}</option>`)}</select>
      </label>
      <button type="button" @click=${this.drop}>${formatMessage(context, 'kanban.confirmMove', 'Move card')}</button>
      <button type="button" @click=${this.cancel}>${formatMessage(context, 'kanban.cancelMove', 'Cancel')}</button>
    </div>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const columns = boardIsValid(this.columns) ? this.columns : [];
    return html`<section class="root" part="root" aria-label=${this.label}>
      <p class="visually-hidden" id="kanban-instructions">${formatMessage(
        context,
        'kanban.instructions',
        'Press Space to pick up a card. Use the arrow keys to move it, Space to drop it, and Escape to cancel.',
      )}</p>
      ${this.renderMoveControls(context)}
      <ol class="columns" part="columns">
        ${columns.map((column, index) => this.renderColumn(column, index, context))}
      </ol>
      <p class="visually-hidden" part="announcer" aria-live="polite" aria-atomic="true">${this.announcement}</p>
    </section>`;
  }

}

export const KanbanEntry = defineComponent({
  name: 'Kanban',
  tagName: 'aui-kanban',
  description:
    'Show work as columns of cards, such as tasks grouped by bucket or status, and let a person move ' +
    'cards by keyboard or pointer. It is controlled: a move is reported as CardMove and the board does ' +
    'not change until the host sends the updated columns back. Give columns a wipLimit to flag overload.',
  whenToUse:
    'Use it when items move through stages or buckets and a person rearranges them, such as a task board.',
  doNotUse:
    'Do not use it for a read-only list of items with no stages — use RecordList or TaskList — or for one item — use WorkItemCard.',
  alternatives: ['TaskList', 'RecordList', 'WorkItemCard', 'DataGrid'],
  props: z.object({
    label: limitedText().trim().min(1).max(160).describe('Accessible name of the board, such as "Launch plan".'),
    columns: z.array(columnSchema).max(KANBAN_LIMITS.columns).describe('Columns in reading order, each with its cards. Card ids must be unique across the board.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Moves are only offered while ready.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'columns', kind: 'json' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    CardMove: {
      browserName: 'aui-kanban-card-move-requested',
      description: 'Report that a person moved a card. The board does not change until the host echoes new columns.',
      detail: z.object({
        cardId: z.string().describe('The id of the card moved.'),
        fromColumn: z.string().describe('The id of the column it came from.'),
        toColumn: z.string().describe('The id of the column it was dropped in.'),
        index: wholeNumber().describe('Its zero-based position in the destination column once moved.'),
      }),
    },
    ColumnToggleRequested: {
      browserName: 'aui-kanban-column-toggle-requested',
      description: 'Ask the host to collapse or expand a column. Nothing folds until the host updates columns.',
      detail: z.object({
        columnId: z.string().describe('The id of the column.'),
        collapsed: z.boolean().describe('Whether the column is asked to become collapsed.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'columns', 'column', 'column-header', 'column-title', 'column-count', 'column-limit', 'column-toggle',
    'column-collapsed', 'cards', 'card', 'grab', 'empty', 'announcer',
    'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Launch plan',
      state: 'ready',
      columns: [
        { id: 'todo', title: 'To do', cards: [
          { id: 't1', title: 'Draft the launch brief', label: 'Task', facts: [{ id: 'due', label: 'Due', value: 'Friday' }] },
          { id: 't2', title: 'Book the review', label: 'Task' },
        ] },
        { id: 'doing', title: 'In progress', wipLimit: 1, cards: [
          { id: 't3', title: 'Settle the rollout order', label: 'Task', statusLabel: 'In progress (40%)' },
          { id: 't4', title: 'Update the pricing page', label: 'Task' },
        ] },
        { id: 'blocked', title: 'Blocked', collapsed: true, cards: [{ id: 't5', title: 'Legal review', label: 'Task' }] },
        { id: 'done', title: 'Done', cards: [] },
      ],
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-kanban
      label=${String(props.label ?? '')}
      .columns=${(props.columns as KanbanColumn[]) ?? []}
      state=${String(props.state ?? 'ready')}
      @aui-kanban-card-move-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-kanban-column-toggle-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-kanban>
  `,
});

registerComponent(KanbanEntry);
