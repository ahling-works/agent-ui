import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { OverlayController } from '../../controllers/overlay-controller.js';
import { RovingTabindexController } from '../../controllers/roving-tabindex-controller.js';
import styles from './menu.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading these actions' },
  streaming: {
    title: 'These actions are still arriving',
    detail: 'What can be done here is not settled yet.',
  },
  empty: {
    title: 'No actions to offer here',
    detail: 'Nothing on this surface has a next step attached to it.',
    action: 'Ask for a next step',
  },
  error: {
    title: 'Could not show these actions',
    detail: 'The list arrived with nothing in it to pick from.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before an action could be picked',
    detail: 'This list is the last one received.',
    action: 'Reconnect',
  },
  ready: { title: 'Actions' },
} as const satisfies SurfaceStateCopy;

/** Which side of the anchor the list is drawn on, in reading order. */
export const MENU_PLACEMENTS = ['top', 'bottom', 'start', 'end'] as const;

export type MenuPlacement = (typeof MENU_PLACEMENTS)[number];

/** Why the menu is asking to close. Reported; never acted on here. */
export const MENU_DISMISS_REASONS = ['escape', 'outside', 'tab'] as const;

export type MenuDismissReason = (typeof MENU_DISMISS_REASONS)[number];

const menuItemSchema = z.object({
  id: z.string().describe('A stable id for this action, reported when it is picked.'),
  label: z
    .string()
    .describe('The words on the action, naming what it does, e.g. "Export as CSV".'),
  icon: z
    .string()
    .optional()
    .describe(
      'A short glyph or letter drawn beside the label. Decorative only — it is ' +
        'never read aloud, so the label must carry the whole meaning.',
    ),
  disabled: z
    .boolean()
    .optional()
    .describe(
      'Whether this action is unavailable right now. It stays reachable and ' +
        'announced, so a person learns it exists; it simply cannot be picked.',
    ),
  destructive: z
    .boolean()
    .optional()
    .describe(
      'Whether this action destroys something or cannot be undone. Colours it ' +
        'through the danger palette. Defaults to false.',
    ),
});

/** One action a person can pick: the id reported, the words they read. */
export type MenuItem = z.infer<typeof menuItemSchema>;

/**
 * A short list of actions, opened beside the thing they act on.
 *
 * ### Why this exists
 *
 * Measured 2026-08-18 in `wagonworks-installer`: the anchored-panel family is
 * eight files with THREE independent open/close/dismiss implementations, and
 * one of them is a whole `wwwroot/home/context-menu.js` shim. None carries a
 * `role="menu"`, an arrow-key traversal or a single tab stop, so every one of
 * them is a list a keyboard cannot walk.
 *
 * ### The keyboard contract
 *
 * A menu is ONE composite focus target, not one tab stop per action (the
 * WAI-ARIA composite widget pattern). Opening moves focus to its first item;
 * Up/Down move within it and wrap, Home/End jump to the ends, Enter and Space
 * activate — those two through the native `<button>`, so they cannot drift
 * apart from the pointer path — Escape asks to close, and Tab or Shift+Tab
 * asks to close while the browser moves focus out. Exactly ONE item is left
 * at `tabindex="0"`; `tabStopIndex` is what keeps that true even when the host
 * swaps the list under an open menu.
 *
 * A disabled item stays IN the traversal and keeps its `tabindex`: APG makes
 * disabled menu items focusable but not activatable, so a person walking the
 * list still hears that the action exists and is unavailable, instead of it
 * silently not being there.
 *
 * ### Dismissal without `document`
 *
 * The reason those three implementations diverged is that the obvious one is
 * wrong inside a shadow root, and wrong SILENTLY:
 *
 *  - **Outside press.** `document.addEventListener('click', …)` sees events
 *    retargeted at the shadow HOST, so a press on an item reads as a press on
 *    the component and the menu closes under the person using it. Here the
 *    outside press lands on `.catcher`, a full-viewport layer this component
 *    renders itself, one rung below the list on the shared z ladder
 *    (`--aui-z-overlay` under `--aui-z-popover`). No listener, no
 *    retargeting.
 *  - **Escape.** Bound to this component's own `.root`, so it fires while
 *    focus is in the list, and `stopPropagation()` keeps a menu inside a
 *    dialog from closing the dialog too.
 *  - **Focus.** `document.activeElement` resolves to the shadow HOST, not the
 *    focused control. This component reads `getRootNode()`'s `activeElement`
 *    instead — the same question asked of the root that holds the focus.
 *
 * Nothing in this file touches `document`.
 *
 * ### It is CONTROLLED, and it is not an approval gate
 *
 * `open` is the host's prop and this element never flips it. Picking an action
 * reports the id; Escape, Tab/Shift+Tab and the outside press report
 * `dismissed`. The host decides what closes and when, so what is drawn can
 * never disagree with the host's own state. A step a person must AGREE to
 * before it happens is not a menu item — it belongs in `aui-action-card`,
 * projected from the host's own light DOM (this repo's issue #18).
 * `destructive` colours an action that cannot be undone; it does not turn the
 * menu into the gate for it.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-menu')
export class Menu extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The actions to offer, in the order they should be read. */
  @property({ type: Array }) accessor items: readonly MenuItem[] = [];

  /** Whether the list is on screen. The host owns this; the element never flips it. */
  @property({ type: Boolean, reflect: true }) accessor open = false;

  /**
   * What this menu is for, read as the composite widget's accessible name.
   * Empty means "unnamed": the aria-label then falls back to the LOCALIZED
   * default ('menu.label' / "Actions") rather than a hardcoded English word,
   * so a host label always wins and an unnamed menu still localizes.
   */
  @property({ type: String }) accessor label = '';

  /** Optional id applied to the actual role=menu panel for trigger aria-controls. */
  @property({ type: String }) accessor panelId = '';

  /** Optional id of the element that names the actual role=menu panel. */
  @property({ type: String }) accessor labelledBy = '';

  /** Which side of the anchor the list is drawn on, in reading order. */
  @property({ type: String, reflect: true }) accessor placement: MenuPlacement = 'bottom';

  /**
   * Where the single tab stop currently sits. Never set from outside.
   *
   * Deliberately still owned HERE rather than by the roving controller. Moving
   * a `@state()` mutation behind a controller's `requestUpdate()` would change
   * how many update cycles this element runs, and `renderStateBlock` draws a
   * live region — a changed update count is how a refactor becomes a duplicate
   * announcement (this repo's issue #96). `aui-tabs` keeps no such field at
   * all, deriving its index from the host-controlled `current`, so a controller
   * that owned the index could not serve both consumers anyway.
   */
  @state() private accessor activeIndex = 0;

  /**
   * The open/closed edge, and the focus this menu owes back when it closes.
   *
   * Both were plain fields here — bookkeeping about the last render, not state
   * that should cause another — and the controller keeps them that way. What
   * moving them buys is the `document`-free focus probe living in one place
   * rather than being re-derived, subtly differently, by every overlay.
   */
  private readonly overlay = new OverlayController(this, { isOpen: () => this.open });

  /**
   * Vertical: this list owns Up and Down, and the horizontal arrows belong to
   * whatever contains it.
   */
  private readonly roving = new RovingTabindexController(this, { orientation: 'vertical' });

  /**
   * A list with nothing in it is the `empty` state, not a `ready` one.
   *
   * Model-generated props will eventually arrive with no items, and an empty
   * `role="menu"` is worse than nothing: it promises a composite widget to a
   * screen reader and then holds no members of it — and, having no member at
   * `tabindex="0"`, it is a widget Tab cannot enter either.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.items.length === 0 ? 'empty' : kind;
  }

  /**
   * The index of the single tab stop, clamped into the current list.
   *
   * `activeIndex` and `items` can disagree — a host swapping the list under an
   * open menu is the ordinary case — and this is the one rule that settles it.
   * Clamping rather than leaving the stale index is what keeps the roving tab
   * index honest: a menu with zero members at `tabindex="0"` is one Tab cannot
   * enter, which is the real defect a roving index introduces.
   */
  private get tabStopIndex(): number {
    return this.roving.clamp(this.activeIndex, this.items.length);
  }

  /**
   * Coerces an unrecognised placement, and puts the tab stop back on the first
   * action each time the menu opens.
   *
   * Three of the four sides are drawn only by `:host([placement='…'])` rules,
   * so an unknown value would leave the list wherever the base rule put it
   * while the attribute claimed something else. Re-opening onto the FIRST
   * action is the APG behaviour and it is also the honest one: the place a
   * person left the list last time is not where they expect to arrive next
   * time. Lit allows a reactive property to be changed in `willUpdate` without
   * scheduling a further update, and `isOpening` still describes the previous
   * cycle here because `settle()` in `updated` is what advances the edge.
   */
  protected override willUpdate(): void {
    if (!MENU_PLACEMENTS.includes(this.placement)) this.placement = 'bottom';
    if (this.overlay.isOpening) this.activeIndex = 0;
  }

  /**
   * Seeds the open/closed bookkeeping WITHOUT treating the first render as an
   * opening.
   *
   * A menu that is already open when it mounts did not just open — nothing a
   * person did put it there — and taking focus at page load is the one thing
   * an overlay must never do. `firstUpdated` runs before `updated` in the same
   * cycle, so seeding here is what makes the first cycle a no-op.
   */
  protected override firstUpdated(): void {
    this.overlay.seed();
  }

  /**
   * Moves focus onto the first action when the menu opens and hands it back
   * when it closes.
   *
   * The capture happens BEFORE focus moves into the list, which is the whole
   * ordering: reading it afterwards would remember the menu item rather than
   * the control that opened the menu. The controller's default probe reads
   * `getRootNode()`, never `document` — inside a shadow root
   * `document.activeElement` is the shadow HOST, so a restore built on it
   * returns focus to the wrong element, and nothing throws.
   */
  protected override updated(): void {
    const edge = this.overlay.settle();

    if (edge === 'opening') {
      this.overlay.capture();
      this.focusItem(this.tabStopIndex);
      return;
    }

    if (edge === 'closing') this.overlay.restore();
  }

  private focusItem(index: number): void {
    this.renderRoot.querySelectorAll<HTMLButtonElement>('.item')[index]?.focus();
  }

  private requestDismissal(reason: MenuDismissReason): void {
    this.dispatchEvent(
      new CustomEvent('aui-menu-dismissed', {
        detail: { reason },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Moves the single tab stop, focus first.
   *
   * The button is the same DOM node before and after the update, so focusing
   * it now survives the re-render — and moving focus after the roving index
   * has already moved would race Lit's update rather than follow it. This is
   * the same ordering `aui-tabs` uses, for the same reason.
   */
  private moveTo(index: number): void {
    this.focusItem(index);
    this.activeIndex = index;
  }

  private activate(index: number): void {
    const item = this.items[index];
    if (!item || item.disabled === true) return;
    this.dispatchEvent(
      new CustomEvent('aui-menu-item-selected', {
        detail: { id: item.id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Arrow traversal and Escape, bound to this component's own root.
   *
   * Up/Down rather than Left/Right: this list has the vertical orientation a
   * menu carries by default, and in a vertical menu the horizontal arrows
   * belong to whatever contains it. Movement does NOT activate — every item
   * here starts something, so arrowing past one must never run it, which is
   * the opposite of `aui-tabs` where a move only changes which view is on
   * screen.
   */
  private onKeyDown(event: KeyboardEvent): void {
    if (!this.open) return;

    if (event.key === 'Escape') {
      // Only when the menu handles it: a menu inside a dialog must close the
      // menu and NOT the dialog behind it.
      event.stopPropagation();
      this.requestDismissal('escape');
      return;
    }

    if (event.key === 'Tab') {
      // APG sends Tab and Shift+Tab out of the composite and closes its menu.
      // The browser owns the focus move, while this controlled element asks
      // the host to close without changing `open` behind its back. Closing in
      // response must not restore the opener over the browser's new target.
      this.overlay.release();
      this.requestDismissal('tab');
      return;
    }

    // The controller resolves the target, wraps at both ends and calls
    // preventDefault only for a key it answered — so Home/End and the arrows
    // do not also scroll the page out from under the list, while a key this
    // list does not own is left entirely alone for its container.
    const next = this.roving.targetFor(event, this.tabStopIndex, this.items.length);
    if (next === null) return;
    this.moveTo(next);
  }

  private renderItem(item: MenuItem, index: number, isTabStop: boolean): TemplateResult {
    const disabled = item.disabled === true;
    // `aria-disabled`, never the `disabled` attribute: a natively disabled
    // button leaves the accessibility tree entirely, so a person walking the
    // list would never learn the action exists. This keeps it announced, keeps
    // it in the traversal, and `activate` is what refuses to run it.
    return html`
      <button
        type="button"
        class="item"
        part="item"
        role="menuitem"
        tabindex=${isTabStop ? 0 : -1}
        aria-disabled=${disabled ? 'true' : nothing}
        data-destructive=${item.destructive === true ? '' : nothing}
        @click=${() => this.activate(index)}
      >
        ${item.icon
          ? html`<span class="icon" aria-hidden="true">${item.icon}</span>`
          : nothing}
        <span class="label" part="label">${item.label}</span>
      </button>
    `;
  }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const copy = Menu.stateCopy[kind];
    const context = getLocaleContext(this);
    return html`
      <div
        class=${kind === 'ready' ? 'state-region' : 'state-region state'}
        part=${kind === 'ready' ? nothing : 'state'}
        data-kind=${kind}
        ?hidden=${kind === 'ready'}
      >
        ${this.renderStateBody(
          kind,
          formatMessage(context, `menu.state.${kind}.title`, copy.title),
          copy.detail !== undefined ? formatMessage(context, `menu.state.${kind}.detail`, copy.detail) : undefined,
          copy.action !== undefined ? formatMessage(context, `menu.state.${kind}.action`, copy.action) : undefined,
        )}
      </div>
    `;
  }

  protected override renderReady(): TemplateResult {
    const tabStop = this.tabStopIndex;
    const defaultLabel = formatMessage(getLocaleContext(this), 'menu.label', 'Actions');

    return html`
      <div class="root" part="root" @keydown=${(event: KeyboardEvent) => this.onKeyDown(event)}>
        ${this.open
          ? html`<div class="catcher" @click=${() => this.requestDismissal('outside')}></div>`
          : nothing}
        ${this.open
          ? html`<div
              class="panel"
              part="panel"
              id=${this.panelId.trim() || nothing}
              role="menu"
              aria-labelledby=${this.labelledBy.trim() || nothing}
              aria-label=${this.labelledBy.trim() ? nothing : this.label.trim() || defaultLabel}
            >
              ${this.items.map((item, index) => this.renderItem(item, index, index === tabStop))}
            </div>`
          : nothing}
      </div>
    `;
  }
}

export const MenuEntry = defineComponent({
  name: 'Menu',
  tagName: 'aui-menu',
  description:
    'Offer a short list of actions beside the thing they act on. Place the element right ' +
    'after whatever opens it; placement says which side of that anchor the list falls on. ' +
    'Label each action with what it does — "Rename", "Export as CSV" — never "More", and ' +
    'mark one destructive when it destroys something or cannot be undone. It is CONTROLLED: ' +
    'it reports which action was picked and reports Dismissed for Escape, Tab, Shift+Tab ' +
    'or a press outside, and the host decides when open becomes false. Reach for a Popover ' +
    'when the panel holds content rather than a list of actions, and for a Toolbar or ' +
    'Buttons when the actions should be visible without opening anything.',
  props: z.object({
    items: z
      .array(menuItemSchema)
      .describe('The actions to offer, in the order they should be read.'),
    open: z
      .boolean()
      .describe(
        'Whether the list is on screen. The host owns this value; the menu reports what was ' +
          'picked and never flips it itself.',
      ),
    label: z
      .string()
      .optional()
      .describe(
        'What this menu is for, read as the menu accessible name, e.g. "Workspace actions". ' +
          'Defaults to "Actions".',
      ),
    panelId: z
      .string()
      .optional()
      .describe('Optional id applied to the actual role=menu panel so a trigger can reference it with aria-controls.'),
    labelledBy: z
      .string()
      .optional()
      .describe('Optional id of the external trigger or heading that names the actual role=menu panel.'),
    placement: z
      .enum(MENU_PLACEMENTS)
      .optional()
      .describe(
        'Which side of the anchor the list opens on: "top", "bottom", "start" or "end", in ' +
          'reading order rather than in pixels. Defaults to "bottom".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the actions can be shown.'),
  }),
  elementProperties: [
    { name: 'items', kind: 'json' },
    { name: 'open', kind: 'boolean' },
    { name: 'label', kind: 'string' },
    { name: 'panelId', kind: 'string' },
    { name: 'labelledBy', kind: 'string' },
    { name: 'placement', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ItemSelected: {
      browserName: 'aui-menu-item-selected',
      description: 'Report that a person picked one of the actions.',
      detail: z.object({
        id: z.string().describe('The id of the action that was picked.'),
      }),
    },
    Dismissed: {
      browserName: 'aui-menu-dismissed',
      description:
        'Report that a person asked to close this list without picking anything. The list ' +
        'stays on screen until the host sets open to false.',
      detail: z.object({
        reason: z
          .enum(MENU_DISMISS_REASONS)
          .describe('How the dismissal was asked for: "escape", "outside" or "tab".'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'panel', 'item', 'label', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      items: [
        { id: 'rename', label: 'Rename' },
        { id: 'duplicate', label: 'Duplicate' },
        { id: 'export', label: 'Export as CSV', icon: '↓' },
        { id: 'archive', label: 'Archive', disabled: true },
        { id: 'delete', label: 'Delete workspace', destructive: true },
      ],
      open: true,
      placement: 'bottom',
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-menu
      .items=${(props.items as MenuItem[]) ?? []}
      ?open=${props.open === true}
      label=${String(props.label ?? 'Actions')}
      panelId=${String(props.panelId ?? '')}
      labelledBy=${String(props.labelledBy ?? '')}
      placement=${String(props.placement ?? 'bottom')}
      state=${String(props.state ?? 'ready')}
      @aui-menu-item-selected=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-menu-dismissed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-menu>
  `,
});

registerComponent(MenuEntry);
