import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import styles from './sortable-list.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the list' },
  streaming: {
    title: 'Items are still arriving',
    detail: 'Reordering is paused until the list settles.',
  },
  empty: {
    title: 'Nothing to put in order yet',
    detail: 'The list has no items to show.',
    action: 'Add the first item',
  },
  error: {
    title: 'Could not show this list',
    detail: 'Its items are incomplete, there are too many, or an id is used twice.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the order as last received',
    detail: 'The connection dropped, so reordering is paused.',
    action: 'Reconnect',
  },
  ready: { title: 'Ordered list' },
} as const satisfies SurfaceStateCopy;

export const SORTABLE_LIST_LIMITS = Object.freeze({
  id: 128,
  title: 512,
  detail: 1_024,
  statusLabel: 128,
  lockedReason: 512,
  items: 200,
});

/** Pointer travel, in CSS pixels, before a press becomes a drag rather than a click. */
const DRAG_THRESHOLD = 4;

const itemSchema = z.object({
  id: limitedText().trim().min(1).max(SORTABLE_LIST_LIMITS.id).describe('Stable item identity, unique in the list.'),
  title: limitedText().trim().min(1).max(SORTABLE_LIST_LIMITS.title).describe('What the item is, such as a step or a priority.'),
  detail: limitedText().max(SORTABLE_LIST_LIMITS.detail).optional().describe('Optional short line under the title.'),
  statusLabel: limitedText().max(SORTABLE_LIST_LIMITS.statusLabel).optional().describe('Short status in words, such as "In progress".'),
  locked: z.boolean().optional().describe('Whether a person may not pick this item up. Other items can still move past it.'),
  lockedReason: limitedText().max(SORTABLE_LIST_LIMITS.lockedReason).optional().describe('Why the item is locked, in a sentence. Shown on the item.'),
});

/** One item in the ordered list. */
export type SortableListItem = z.infer<typeof itemSchema>;

/** What a reorder request carries. `toIndex` is the item's index once it has moved. */
export type SortableListReorderDetail = {
  readonly id: string;
  readonly fromIndex: number;
  readonly toIndex: number;
};

type Grab = {
  readonly id: string;
  readonly fromIndex: number;
  readonly via: 'keyboard' | 'pointer';
  /** The ids in the order the person was looking at when they picked the item up. */
  readonly order: readonly string[];
};

type PointerPress = {
  readonly id: string;
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
};

/** Which control of an item held focus when a move was requested. */
type Control = 'grab' | 'up' | 'down';

function listIsValid(items: unknown): items is readonly SortableListItem[] {
  if (!Array.isArray(items) || items.length > SORTABLE_LIST_LIMITS.items) return false;
  const ids = new Set<string>();
  for (const item of items) {
    if (!itemSchema.safeParse(item).success) return false;
    const { id } = item as SortableListItem;
    if (ids.has(id)) return false;
    ids.add(id);
  }
  return true;
}

/**
 * One ordered list a person can reorder, with keyboard-first moves.
 *
 * CONTROLLED. A move is reported as `aui-sortable-list-reorder-requested` and
 * nothing on screen changes until the host echoes new `items` back — the list
 * never reorders its own data, so it can never disagree with the system that
 * owns the order. While a move is in progress only a drop indicator is drawn.
 *
 * It behaves the way `aui-kanban` does, on purpose, so a person who learned
 * one knows the other. Every item has a move handle in the tab order. Space
 * (or Enter) picks the item up; Arrow Up and Arrow Down move the drop
 * indicator, Home and End send it to the ends; Space or Enter drops; Escape
 * puts it back, and so does leaving the handle. Before picking up, the same
 * keys move focus between handles.
 * Every step is spoken through one polite live region whose words are never
 * the state copy. A pointer drag uses the same drop path.
 *
 * The path that needs no drag at all is the pair of "Move up" and "Move down"
 * buttons on each item: one press is one request, one position.
 *
 * A locked item keeps its handle in the tab order so the reason can be
 * reached and read, and refuses the pick-up. Locking is about the item, not
 * its slot: other items may still be moved past it.
 */
@customElement('aui-sortable-list')
export class SortableList extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name of the list, such as "Launch priorities". */
  @property({ type: String }) accessor label = '';

  /** The items, first to last in the order the host currently holds. */
  @property({ type: Array }) accessor items: readonly SortableListItem[] = [];

  /** Whether each item shows its position number. */
  @property({ type: Boolean }) accessor numbered = false;

  /** Whether reordering is switched off. The order stays readable. */
  @property({ type: Boolean }) accessor disabled = false;

  @state() private accessor grab: Grab | null = null;
  /** Where the picked-up item would land: its index once moved. */
  @state() private accessor target: number | null = null;
  @state() private accessor announcement = '';

  private press: PointerPress | null = null;
  private focusAfterUpdate: { readonly id: string; readonly control: Control } | null = null;
  /**
   * A real move is CONTROLLED: the item only changes place once the host
   * echoes new `items`. Until then focus stays where it is, and the refocus by
   * id waits for that echo instead of firing on the same-tick render that only
   * cleared the grab.
   */
  private focusAfterItems = false;
  /** The order a requested move started from: an equal list passed back is not the echo. */
  private requestedOrder: readonly string[] = [];
  /**
   * True while Lit is committing a render. Reordering moves the focused
   * control's row in the DOM, and a browser blurs a node it moves; that blur is
   * this element's own doing, not the person leaving, and must not cancel the
   * refocus that is about to follow the item.
   */
  private committing = false;

  private readonly onWindowPointerMove = (event: PointerEvent) => this.pointerMove(event);
  private readonly onWindowPointerUp = (event: PointerEvent) => this.pointerUp(event);
  private readonly onWindowPointerCancel = () => this.cancelPointer();
  /** On the window, because a drag that began on the item's text leaves focus elsewhere. */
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
    if (typeof this.label !== 'string' || this.label.trim() === '' || !listIsValid(this.items)) return 'error';
    if (supplied === 'ready' && this.items.length === 0) return 'empty';
    return supplied;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /** A list arriving keeps the box its items will occupy; the silhouette lies over it. */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  private get movable(): boolean {
    return this.stateKind === 'ready' && !this.disabled;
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
    // The host changed the order underneath a move in progress: the indicator
    // would now point at a place the person never chose.
    if (this.sameOrder(this.grab.order)) return;
    if (this.grab.via === 'pointer') this.cancelPointer();
    else this.cancel();
  }

  private get order(): readonly string[] {
    return this.items.map((item) => item.id);
  }

  private sameOrder(order: readonly string[]): boolean {
    const { items } = this;
    return Array.isArray(items) && items.length === order.length && order.every((id, index) => items[index]?.id === id);
  }

  protected override update(changed: PropertyValues<this>): void {
    this.committing = true;
    try {
      super.update(changed);
    } finally {
      this.committing = false;
    }
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    const wanted = this.focusAfterUpdate;
    if (!wanted) return;
    if (this.focusAfterItems && (!changed.has('items') || this.sameOrder(this.requestedOrder))) return;
    this.focusAfterUpdate = null;
    this.focusAfterItems = false;
    this.focusControl(wanted.id, wanted.control);
  }

  private controlFor(id: string, control: Control): HTMLButtonElement | undefined {
    const selector = control === 'grab' ? 'button.grab' : `button.step[data-direction="${control}"]`;
    return [...this.renderRoot.querySelectorAll<HTMLButtonElement>(selector)].find(
      (button) => button.dataset.itemId === id,
    );
  }

  /**
   * Put focus back on the control the person used. A step button that the move
   * just disabled (the item reached an end) hands focus to its opposite, so a
   * keyboard user is never dropped at the top of the page.
   */
  private focusControl(id: string, control: Control): void {
    const order: Control[] = control === 'up' ? ['up', 'down', 'grab'] : control === 'down' ? ['down', 'up', 'grab'] : ['grab'];
    for (const candidate of order) {
      const button = this.controlFor(id, candidate);
      if (button && !button.disabled) {
        button.focus({ preventScroll: false });
        return;
      }
    }
  }

  private indexOf(id: string): number {
    return this.items.findIndex((item) => item.id === id);
  }

  private say(context: LocaleContext, id: string, fallback: string, values: Record<string, string | number>): void {
    this.announcement = formatMessage(context, `sortableList.announce.${id}`, fallback, values);
  }

  private describeTarget(context: LocaleContext, item: SortableListItem, target: number): void {
    this.say(context, 'target', '{item}: position {position} of {total}.', {
      item: item.title,
      position: target + 1,
      total: this.items.length,
    });
  }

  private sayLocked(context: LocaleContext, item: SortableListItem): void {
    this.say(context, 'locked', '{item} cannot be moved. {reason}', {
      item: item.title,
      reason: this.lockedReasonFor(context, item),
    });
  }

  private lockedReasonFor(context: LocaleContext, item: SortableListItem): string {
    return item.lockedReason?.trim() || formatMessage(context, 'sortableList.lockedReason', 'Its place in the order is fixed.');
  }

  private pickUp(id: string, via: Grab['via']): void {
    const index = this.indexOf(id);
    const item = this.items[index];
    if (!item || !this.movable || item.locked === true) return;
    this.grab = { id, fromIndex: index, via, order: this.order };
    this.target = index;
    this.focusAfterUpdate = null;
    this.focusAfterItems = false;
    if (via === 'keyboard') {
      this.say(
        getLocaleContext(this),
        'grabbed',
        'Picked up {item}, position {position} of {total}. Use the arrow keys to move it, Space to drop it, Escape to cancel.',
        { item: item.title, position: index + 1, total: this.items.length },
      );
    }
  }

  private cancel(): void {
    const grab = this.grab;
    this.grab = null;
    this.target = null;
    if (!grab) return;
    const index = this.indexOf(grab.id);
    const item = this.items[index];
    if (grab.via !== 'pointer' && item) {
      this.say(getLocaleContext(this), 'cancelled', 'Move cancelled. {item} stays at position {position}.', {
        item: item.title,
        position: index + 1,
      });
      this.focusAfterUpdate = { id: grab.id, control: 'grab' };
    }
  }

  private drop(): void {
    const grab = this.grab;
    const target = this.target;
    this.grab = null;
    this.target = null;
    if (!grab || target === null || !this.movable) return;
    const item = this.items[grab.fromIndex];
    if (!item || item.id !== grab.id || target >= this.items.length) return;
    this.controlFor(grab.id, 'grab')?.focus();
    if (target === grab.fromIndex) {
      this.focusAfterUpdate = { id: grab.id, control: 'grab' };
      this.say(getLocaleContext(this), 'unchanged', '{item} stays at position {position}.', {
        item: item.title,
        position: target + 1,
      });
      return;
    }
    this.requestReorder(item, grab.fromIndex, target, 'grab');
  }

  /** The one place a reorder leaves this element. It reports; the host decides. */
  private requestReorder(item: SortableListItem, fromIndex: number, toIndex: number, control: Control): void {
    this.focusAfterUpdate = { id: item.id, control };
    this.focusAfterItems = true;
    this.requestedOrder = this.order;
    this.say(getLocaleContext(this), 'dropped', 'Requested move of {item} to position {position} of {total}.', {
      item: item.title,
      position: toIndex + 1,
      total: this.items.length,
    });
    this.dispatchEvent(new CustomEvent<SortableListReorderDetail>('aui-sortable-list-reorder-requested', {
      detail: { id: item.id, fromIndex, toIndex },
      bubbles: true,
      composed: true,
    }));
  }

  private step(id: string, direction: 'up' | 'down'): void {
    const index = this.indexOf(id);
    const item = this.items[index];
    const toIndex = direction === 'up' ? index - 1 : index + 1;
    if (!item || !this.movable || this.grab || item.locked === true || toIndex < 0 || toIndex >= this.items.length) return;
    this.requestReorder(item, index, toIndex, direction);
  }

  private onHandleKey(event: KeyboardEvent, id: string): void {
    const index = this.indexOf(id);
    const item = this.items[index];
    if (!item) return;
    const context = getLocaleContext(this);
    const last = this.items.length - 1;

    if (!this.grab) {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        if (item.locked === true && this.movable) this.sayLocked(context, item);
        else this.pickUp(id, 'keyboard');
        return;
      }
      const focusItem = (next: SortableListItem | undefined) => {
        if (!next) return;
        event.preventDefault();
        this.controlFor(next.id, 'grab')?.focus();
      };
      if (event.key === 'ArrowDown') focusItem(this.items[index + 1]);
      else if (event.key === 'ArrowUp') focusItem(this.items[index - 1]);
      else if (event.key === 'Home') focusItem(this.items[0]);
      else if (event.key === 'End') focusItem(this.items[last]);
      return;
    }

    if (this.grab.id !== id || this.grab.via === 'pointer') return;
    const target = this.target ?? index;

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
    let next: number;
    if (event.key === 'ArrowDown') next = Math.min(target + 1, last);
    else if (event.key === 'ArrowUp') next = Math.max(target - 1, 0);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    else return;
    event.preventDefault();
    this.target = next;
    this.describeTarget(context, item, next);
  }

  private onPointerDown(event: PointerEvent, id: string): void {
    if (event.button !== 0 || !this.movable || this.grab) return;
    const row = event.currentTarget as Element;
    for (const node of event.composedPath()) {
      if (node === row) break;
      if (node instanceof Element && node.matches('button:not(.grab), a, input, select, textarea')) return;
    }
    if (this.items[this.indexOf(id)]?.locked === true) return;
    this.press = { id, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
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
      this.pickUp(press.id, 'pointer');
    }
    const target = this.targetAt(event.clientY, press.id);
    if (target !== this.target) this.target = target;
  }

  /** The gap between items nearest the pointer's block position, counted without the moving item. */
  private targetAt(y: number, id: string): number {
    return [...this.renderRoot.querySelectorAll<HTMLElement>('.item')]
      .filter((row) => row.dataset.itemId !== id)
      .filter((row) => {
        const rect = row.getBoundingClientRect();
        return rect.top + rect.height / 2 < y;
      }).length;
  }

  private pointerUp(event: PointerEvent): void {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) return;
    this.removePointerListeners();
    this.press = null;
    if (this.grab?.via === 'pointer') {
      this.target = this.targetAt(event.clientY, press.id);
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

  /**
   * Three rows the size of three items. `reservesReadyBox` lays them over the
   * real list, so each block stretches to a third of whatever the list
   * occupies; a list with nothing in it yet reserves three rows of its own
   * (`sortable-list.css`, `[data-empty]`).
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span><span class="sk-block"></span><span class="sk-block"></span>`;
  }

  private renderItem(item: SortableListItem, index: number, context: LocaleContext): TemplateResult {
    const grabbed = this.grab?.id === item.id;
    const locked = item.locked === true;
    const canMove = this.movable && !locked;
    const stepOff = !canMove || this.grab !== null;
    const reasonId = `locked-${index}`;
    const stepLabel = (direction: 'up' | 'down') => direction === 'up'
      ? formatMessage(context, 'sortableList.moveUp', 'Move {item} up', { item: item.title })
      : formatMessage(context, 'sortableList.moveDown', 'Move {item} down', { item: item.title });
    const stepButton = (direction: 'up' | 'down', atEnd: boolean) => html`<button
      class="step"
      part="step"
      type="button"
      data-item-id=${item.id}
      data-direction=${direction}
      aria-label=${stepLabel(direction)}
      ?disabled=${stepOff || atEnd}
      @click=${() => this.step(item.id, direction)}
      @blur=${() => this.forgetFocus(item.id)}
    ><span class="chevron" aria-hidden="true"></span></button>`;

    return html`<li
      class="item"
      part="item"
      data-item-id=${item.id}
      ?data-grabbed=${grabbed}
      ?data-locked=${locked}
      @pointerdown=${(event: PointerEvent) => this.onPointerDown(event, item.id)}
    >
      <button
        class="grab"
        part="grab"
        type="button"
        data-item-id=${item.id}
        aria-pressed=${grabbed ? 'true' : 'false'}
        aria-describedby=${locked ? reasonId : 'sortable-instructions'}
        aria-disabled=${canMove ? nothing : 'true'}
        @keydown=${(event: KeyboardEvent) => this.onHandleKey(event, item.id)}
        @blur=${(event: FocusEvent) => {
          this.forgetFocus(item.id);
          this.leaveGrab(event, item.id);
        }}
      >
        <span class=${locked ? 'lock' : 'grip'} aria-hidden="true"></span>
        <span class="visually-hidden">${formatMessage(context, 'sortableList.move', 'Move {item}', { item: item.title })}</span>
      </button>
      ${this.numbered
        ? html`<span class="position" part="position" aria-hidden="true">${index + 1}</span>`
        : nothing}
      <div class="content">
        <div class="heading">
          <span class="title" part="title" dir="auto">${item.title}</span>
          ${item.statusLabel?.trim()
            ? html`<span class="status" part="status" dir="auto">${item.statusLabel}</span>`
            : nothing}
        </div>
        ${item.detail?.trim() ? html`<span class="detail" part="detail" dir="auto">${item.detail}</span>` : nothing}
        ${locked
          ? html`<span class="locked-reason" part="locked-reason" id=${reasonId} dir="auto">${formatMessage(
              context,
              'sortableList.lockedNote',
              'Locked. {reason}',
              { reason: this.lockedReasonFor(context, item) },
            )}</span>`
          : nothing}
      </div>
      <div class="steps">
        ${stepButton('up', index === 0)}${stepButton('down', index === this.items.length - 1)}
      </div>
    </li>`;
  }

  /** A later host refresh must not reclaim focus after the person leaves. */
  private forgetFocus(id: string): void {
    if (this.committing) return;
    if (this.focusAfterItems && this.focusAfterUpdate?.id === id) {
      this.focusAfterItems = false;
      this.focusAfterUpdate = null;
    }
  }

  /** Leaving a picked-up item puts it back: no other control can move or drop it. */
  private leaveGrab(event: FocusEvent, id: string): void {
    if (this.committing || this.grab?.via !== 'keyboard' || this.grab.id !== id) return;
    // Still the active element: the whole window lost focus, and will give it back.
    if (this.renderRoot instanceof ShadowRoot && this.renderRoot.activeElement === event.currentTarget) return;
    this.cancel();
    this.focusAfterUpdate = null;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const items = listIsValid(this.items) ? this.items : [];
    const indicatorAt = this.grab !== null && this.target !== null ? this.target : -1;

    // Keyed by item id, and the picked-up item stays where it was until the
    // host echoes a move: its handle holds focus for the whole gesture, and a
    // re-created or recycled node would drop that focus onto another item.
    // The indicator is placed in "without the moving item" positions, which
    // is what `toIndex` in the reorder event means.
    const entries: Array<{ key: string; template: TemplateResult }> = [];
    const indicator = { key: 'drop-indicator', template: html`<li class="drop-indicator" aria-hidden="true"></li>` };
    let position = 0;
    for (const [index, item] of items.entries()) {
      const moving = item.id === this.grab?.id;
      if (!moving && position === indicatorAt) entries.push(indicator);
      entries.push({ key: `item:${item.id}`, template: this.renderItem(item, index, context) });
      if (!moving) position += 1;
    }
    if (indicatorAt === position) entries.push(indicator);

    return html`<section class="root" part="root" aria-label=${this.label} ?data-dragging=${this.grab?.via === 'pointer'} ?data-empty=${items.length === 0}>
      <p class="visually-hidden" id="sortable-instructions">${formatMessage(
        context,
        'sortableList.instructions',
        'Press Space to pick up an item. Use the arrow keys to move it, Space to drop it, and Escape to cancel.',
      )}</p>
      <ol class="items" part="items" role="list">
        ${repeat(entries, (entry) => entry.key, (entry) => entry.template)}
      </ol>
      <p class="visually-hidden" part="announcer" aria-live="polite" aria-atomic="true">${this.announcement}</p>
    </section>`;
  }
}

export const SortableListEntry = defineComponent({
  name: 'SortableList',
  tagName: 'aui-sortable-list',
  description:
    'Show one ordered list and let a person change the order, such as priorities, the steps of a plan ' +
    'or a queue. Each item has a drag handle that also works from the keyboard, and Move up and Move ' +
    'down buttons. It is controlled: a move is reported as ReorderRequested with the item id, the index ' +
    'it came from and the index it should end at, and the list does not change until the host sends the ' +
    'reordered items back. Mark an item locked, with lockedReason, when a person may not move it.',
  whenToUse:
    'Use it when the order of one list is the thing a person decides, such as ranking priorities or sequencing steps.',
  doNotUse:
    'Do not use it to move items between stages or buckets — use Kanban — or for a list nobody reorders — use TaskList or RecordList.',
  alternatives: ['Kanban', 'TaskList', 'RecordList', 'ListRow'],
  props: z.object({
    label: limitedText().trim().min(1).max(160).describe('Accessible name of the list, such as "Launch priorities".'),
    items: z.array(itemSchema).max(SORTABLE_LIST_LIMITS.items).describe('Items in their current order, first to last. Item ids must be unique.'),
    numbered: z.boolean().optional().describe('Show the position number of each item. Defaults to false.'),
    disabled: z.boolean().optional().describe('Switch reordering off while keeping the order readable. Defaults to false.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Reordering is only offered while ready.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'items', kind: 'json' },
    { name: 'numbered', kind: 'boolean' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ReorderRequested: {
      browserName: 'aui-sortable-list-reorder-requested',
      description: 'Report that a person moved an item. The list does not change until the host echoes reordered items.',
      detail: z.object({
        id: z.string().describe('The id of the item moved.'),
        fromIndex: wholeNumber().describe('Its zero-based index before the move.'),
        toIndex: wholeNumber().describe('Its zero-based index once moved: remove the item, then insert it here.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'items', 'item', 'grab', 'position', 'title', 'status', 'detail', 'locked-reason', 'step', 'announcer',
    'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Launch priorities',
      state: 'ready',
      numbered: true,
      items: [
        { id: 'legal', title: 'Clear the legal review', detail: 'Blocks everything that ships to customers.', statusLabel: 'Done', locked: true, lockedReason: 'Finished steps keep their place.' },
        { id: 'pricing', title: 'Publish the pricing page', detail: 'Needs the final plan names.', statusLabel: 'In progress' },
        { id: 'brief', title: 'Send the launch brief', statusLabel: 'Not started' },
        { id: 'review', title: 'Book the go or no-go review' },
      ],
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-sortable-list
      label=${String(props.label ?? '')}
      .items=${(props.items as SortableListItem[]) ?? []}
      ?numbered=${props.numbered === true}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-sortable-list-reorder-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-sortable-list>
  `,
});

registerComponent(SortableListEntry);
