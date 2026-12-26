import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import styles from './popover.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this popover' },
  streaming: {
    title: 'This popover is still arriving',
    detail: 'What it holds is not settled yet.',
  },
  empty: {
    title: 'Nothing to show in this popover',
    detail: 'It opened with nothing inside it.',
    action: 'Close it and ask again',
  },
  error: {
    title: 'Could not show this popover',
    detail: 'What it was meant to hold never arrived.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this popover was open',
    detail: 'Changes made here may not be saved. Reconnect to check their status.',
    action: 'Reconnect',
  },
  ready: { title: 'Popover' },
} as const satisfies SurfaceStateCopy;

/** Which side of the anchor the panel is drawn on, in reading order. */
export const POPOVER_PLACEMENTS = ['top', 'bottom', 'start', 'end'] as const;

export type PopoverPlacement = (typeof POPOVER_PLACEMENTS)[number];

/** Why the popover is asking to close. Reported; never acted on here. */
export const POPOVER_DISMISS_REASONS = ['escape', 'outside', 'close-control'] as const;

export type PopoverDismissReason = (typeof POPOVER_DISMISS_REASONS)[number];

/** The focused element itself, inside however many open shadow trees, or null when nothing holds focus. */
function deepActive(page: Document): Element | null {
  let active = page.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active === page.body || active === page.documentElement ? null : active;
}

/** An element and everything it is drawn inside, through slots and shadow hosts. */
function composedPathOf(element: Element): Node[] {
  const path: Node[] = [];
  for (let node: Node | null = element; node; node = (node as Element).assignedSlot ?? node.parentNode ?? (node as ShadowRoot).host ?? null) {
    path.push(node);
  }
  return path;
}

/**
 * A small panel beside the thing it belongs to, over the surface rather than
 * in it: a detail card, a filter pad, a short form hung off a control.
 *
 * ### Why this exists, and why it is NOT the dialog
 *
 * Measured 2026-08-18 in `wagonworks-installer`: eight files carry THREE
 * independent open/close/dismiss implementations for anchored panels, plus a
 * `wwwroot/home/context-menu.js` shim doing a fourth. `aui-dialog` cannot
 * absorb them — a dialog is modal, takes the top layer and blocks the page,
 * and none of those eight want that. What they want is the part nobody
 * hand-rolls correctly: dismissal.
 *
 * ### Dismissal without `document`
 *
 * The reason those three implementations diverged is that the obvious one is
 * wrong inside a shadow root, and wrong SILENTLY:
 *
 *  - **Outside press.** `document.addEventListener('click', …)` sees events
 *    retargeted at the shadow HOST, so a press on the panel's own contents
 *    reads as a press on the component itself and the panel closes under the
 *    person using it. Here the outside press is caught by a real element —
 *    `.catcher`, a full-viewport layer this component renders itself, one rung
 *    below the panel on the shared z ladder (`--aui-z-overlay` under
 *    `--aui-z-popover`). No listener, no retargeting, and the press that
 *    dismisses does not ALSO reach whatever was underneath it, which is the
 *    light-dismiss behaviour a person expects.
 *  - **Escape.** Bound to this component's own `.root`, not to `document`, so
 *    it fires exactly while focus is inside the popover, and
 *    `stopPropagation()` keeps a popover inside a dialog from closing the
 *    dialog too.
 *  - **Focus.** `document.activeElement` resolves to the shadow HOST, not the
 *    focused control, so a restore built on it lands on the wrong element.
 *    This component reads `getRootNode()`'s `activeElement` instead — the
 *    same question asked of the root that actually contains the focus.
 *
 * Positioning observes only the owning document and viewport, never the parent frame.
 *
 * ### It is CONTROLLED
 *
 * `open` is the host's prop and this element never flips it. Escape, the
 * outside press and the close control all report `dismissed` and leave the
 * panel on screen until the host sets `open` to false, so what is drawn can
 * never disagree with the host's own state — and a half-filled form in the
 * panel is never discarded behind the host's back.
 *
 * The body is the host's default slot. A step a person must agree to before it
 * happens belongs in `aui-action-card`, projected from the host's own light
 * DOM (this repo's issue #18); this component supplies no such control and
 * emits no decision.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-popover')
export class Popover extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Whether the panel is on screen. The host owns this; the element never flips it. */
  @property({ type: Boolean, reflect: true }) accessor open = false;

  /** What this panel is about. Read as the panel's accessible name when present. */
  @property({ type: String }) accessor heading = '';

  /** Which side of the anchor the panel is drawn on, in reading order. */
  @property({ type: String, reflect: true }) accessor placement: PopoverPlacement = 'bottom';

  /** Whether a person may ask to close this panel. */
  @property({ type: Boolean }) accessor dismissible = false;

  /**
   * Whether `open` was true at the end of the previous update.
   *
   * Deliberately a plain field rather than a reactive one: it is bookkeeping
   * about the last render, not state that should cause another.
   */
  private lastOpen = false;
  private positionFrame = 0;
  private resizeObserver: ResizeObserver | null = null;
  private observingPanel: HTMLElement | null = null;
  private scrollRoot: Node | null = null;

  private readonly schedulePosition = (): void => {
    const view = this.ownerDocument.defaultView;
    if (!view || this.positionFrame) return;
    this.positionFrame = view.requestAnimationFrame(() => {
      this.positionFrame = 0;
      this.positionPanel();
    });
  };

  /** Whether focus is in the panel, forwarded content included. The slot that shows it is gone once the panel is. */
  private focusInside = false;

  constructor() {
    super();
    this.addEventListener('focusin', () => { this.focusInside = true; });
    this.addEventListener('focusout', () => { this.focusInside = false; });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  private stopPositioning(): void {
    const view = this.ownerDocument.defaultView;
    view?.cancelAnimationFrame(this.positionFrame);
    this.positionFrame = 0;
    view?.removeEventListener('resize', this.schedulePosition);
    this.ownerDocument.removeEventListener('scroll', this.schedulePosition, true);
    this.scrollRoot?.removeEventListener('scroll', this.schedulePosition, true);
    this.scrollRoot = null;
    view?.visualViewport?.removeEventListener('resize', this.schedulePosition);
    view?.visualViewport?.removeEventListener('scroll', this.schedulePosition);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.observingPanel = null;
  }

  private updatePositioning(): void {
    const panel = this.renderRoot.querySelector<HTMLElement>('.panel');
    if (!panel) { this.stopPositioning(); return; }
    const view = this.ownerDocument.defaultView;
    if (!view) return;
    if (panel !== this.observingPanel) {
      this.stopPositioning();
      this.observingPanel = panel;
      view.addEventListener('resize', this.schedulePosition);
      this.ownerDocument.addEventListener('scroll', this.schedulePosition, true);
      this.scrollRoot = this.getRootNode();
      this.scrollRoot.addEventListener('scroll', this.schedulePosition, true);
      view.visualViewport?.addEventListener('resize', this.schedulePosition);
      view.visualViewport?.addEventListener('scroll', this.schedulePosition);
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(this.schedulePosition);
        this.resizeObserver.observe(panel);
        const anchor = this.renderRoot.querySelector('.root');
        if (anchor) this.resizeObserver.observe(anchor);
      }
    }
    // Manual surfaces retain controlled dismissal and stay in this frame.
    // Promote the catcher before the panel, including when dismissible changes.
    if (typeof panel.showPopover === 'function') {
      const catcher = this.renderRoot.querySelector<HTMLElement>('.catcher');
      if (catcher && !catcher.matches(':popover-open')) {
        catcher.setAttribute('popover', 'manual');
        catcher.showPopover();
        if (panel.matches(':popover-open')) panel.hidePopover();
      }
      panel.setAttribute('popover', 'manual');
      if (!panel.matches(':popover-open')) panel.showPopover();
    }
    this.positionPanel();
  }

  private positionPanel(): void {
    const panel = this.observingPanel;
    const anchor = this.renderRoot.querySelector<HTMLElement>('.root');
    const view = this.ownerDocument.defaultView;
    if (!panel || !anchor || !view || !this.isConnected) return;
    const topLayer = panel.hasAttribute('popover');
    const viewport = view.visualViewport;
    let left = viewport?.offsetLeft ?? 0;
    let top = viewport?.offsetTop ?? 0;
    let right = left + (viewport?.width ?? this.ownerDocument.documentElement.clientWidth);
    let bottom = top + (viewport?.height ?? this.ownerDocument.documentElement.clientHeight);
    // Older hosts retain the absolute-positioned path. Intersect its clipping
    // ancestors instead of promising to escape an overflow it cannot escape.
    if (!topLayer) {
      let ancestor: Element | null = this.parentElement ?? (this.getRootNode() as ShadowRoot).host ?? null;
      while (ancestor) {
        const style = view.getComputedStyle(ancestor);
        const rect = ancestor.getBoundingClientRect();
        if (/(hidden|clip|auto|scroll)/.test(style.overflowX)) {
          left = Math.max(left, rect.left); right = Math.min(right, rect.right);
        }
        if (/(hidden|clip|auto|scroll)/.test(style.overflowY)) {
          top = Math.max(top, rect.top); bottom = Math.min(bottom, rect.bottom);
        }
        ancestor = ancestor.parentElement ?? (ancestor.getRootNode() as ShadowRoot).host ?? null;
      }
    }
    const gap = Number.parseFloat(view.getComputedStyle(anchor).columnGap) || 8;
    left += gap; top += gap; right -= gap; bottom -= gap;
    const width = Math.max(0, right - left);
    const height = Math.max(0, bottom - top);
    panel.style.minInlineSize = `min(calc(var(--aui-space-6, 32px) * 9), ${width}px)`;
    panel.style.maxInlineSize = `min(calc(var(--aui-space-6, 32px) * 12), ${width}px)`;
    panel.style.maxBlockSize = `${height}px`;
    const rect = panel.getBoundingClientRect();
    const origin = anchor.getBoundingClientRect();
    const rtl = view.getComputedStyle(this).direction === 'rtl';
    const preferred: 'top' | 'bottom' | 'left' | 'right' = this.placement === 'start' ? (rtl ? 'right' : 'left')
      : this.placement === 'end' ? (rtl ? 'left' : 'right') : this.placement === 'top' ? 'top' : 'bottom';
    const available = { top: origin.top - top, bottom: bottom - origin.bottom,
      left: origin.left - left, right: right - origin.right };
    const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
    let side = preferred;
    const needed = (side === 'top' || side === 'bottom' ? rect.height : rect.width) + gap;
    if (available[side] < needed && available[opposite[side]] > available[side]) side = opposite[side];
    let x = rtl ? origin.right - rect.width : origin.left;
    let y = origin.bottom + gap;
    if (side === 'top') y = origin.top - rect.height - gap;
    if (side === 'left' || side === 'right') {
      x = side === 'left' ? origin.left - rect.width - gap : origin.right + gap;
      y = origin.top;
    }
    x = Math.max(left, Math.min(x, right - rect.width));
    y = Math.max(top, Math.min(y, bottom - rect.height));
    panel.style.left = `${x - (topLayer ? 0 : origin.left)}px`;
    panel.style.top = `${y - (topLayer ? 0 : origin.top)}px`;
    panel.dataset.resolvedPlacement = side;
  }

  /** What held focus when this panel opened, so closing can hand it back. */
  private returnFocusTo: HTMLElement | null = null;

  /**
   * Coerces an unrecognised placement to `bottom` BEFORE the attribute
   * reflects.
   *
   * Model-generated props will eventually send one. Three of the four sides
   * are drawn only by `:host([placement='…'])` rules, so an unknown value
   * would leave the panel wherever the base rule put it while the attribute
   * claimed something else. Lit allows a reactive property to be changed in
   * `willUpdate` without scheduling a further update.
   */
  protected override willUpdate(): void {
    if (!POPOVER_PLACEMENTS.includes(this.placement)) this.placement = 'bottom';
  }

  /**
   * Seeds the open/closed bookkeeping WITHOUT treating the first render as an
   * opening.
   *
   * A popover that is already open when it mounts did not just open — nothing
   * a person did put it there — and taking focus at page load is the one thing
   * an overlay must never do. `firstUpdated` runs before `updated` in the same
   * cycle, so seeding here is what makes the first cycle a no-op.
   */
  protected override firstUpdated(): void {
    this.lastOpen = this.open;
  }

  /**
   * Moves focus into the panel when it opens and hands it back when it closes.
   *
   * The read is `getRootNode()`, never `document`: inside a shadow root
   * `document.activeElement` is the shadow HOST, so a restore built on it
   * returns focus to the wrong element — and nothing throws, focus simply
   * lands somewhere a person did not ask for. `DocumentOrShadowRoot` is
   * whichever root actually holds this element, and it answers the question
   * that was asked.
   *
   * Focus MOVES but is never trapped: this is a non-modal panel, so Tab may
   * leave it, and the platform's own tab order is what takes a person out. A
   * person who has left keeps their place when the panel closes.
   */
  protected override updated(): void {
    const opening = this.open && !this.lastOpen;
    const closing = !this.open && this.lastOpen;
    this.lastOpen = this.open;

    if (this.closest('[inert]')) {
      this.stopPositioning();
      return;
    }

    if (opening) {
      const root = this.getRootNode() as Document | ShadowRoot;
      const active = root.activeElement;
      // Duck-typed rather than `instanceof HTMLElement`: a test environment or
      // a second window realm has its own HTMLElement, and an instanceof check
      // across realms is false for an element that focuses perfectly well.
      this.returnFocusTo =
        active && typeof (active as HTMLElement).focus === 'function'
          ? (active as HTMLElement)
          : null;
      this.updatePositioning();
      this.renderRoot.querySelector<HTMLElement>('.panel')?.focus();
      return;
    }

    this.updatePositioning();
    if (closing) {
      this.restoreFocus();
    }
  }

  override disconnectedCallback(): void {
    this.stopPositioning();
    super.disconnectedCallback();
    const target = this.returnFocusTo;
    this.returnFocusTo = null;
    const held = this.focusInside ? deepActive(this.ownerDocument) : null;
    this.focusInside = false;
    if (!target) return;

    // Browsers clear focus from a removed shadow tree after the synchronous
    // disconnect callback. Restore on the next microtask so that cleanup
    // cannot overwrite the handoff. A same-turn reparent skips the handoff.
    queueMicrotask(() => {
      if (this.isConnected) return;
      if ((held && deepActive(this.ownerDocument) === held) || !this.focusIsElsewhere()) target.focus();
    });
  }

  private restoreFocus(): void {
    const target = this.returnFocusTo;
    this.returnFocusTo = null;
    if (target && !this.focusIsElsewhere()) target.focus();
  }

  /**
   * Whether the person is already on a control outside this panel. The panel
   * is not modal, so they may leave it before the host closes it, and handing
   * focus back would then pull them away.
   *
   * A press outside gives focus to the nearest focusable thing around this
   * element, such as a dialog or `<main tabindex="-1">`. That is where the
   * press fell through to, not a control the person chose.
   */
  private focusIsElsewhere(): boolean {
    const active = deepActive(this.ownerDocument);
    return active !== null && !composedPathOf(active).includes(this) && !composedPathOf(this).includes(active);
  }

  private requestDismissal(reason: PopoverDismissReason): void {
    if (!this.dismissible) return;
    this.dispatchEvent(
      new CustomEvent('aui-popover-dismissed', {
        detail: { reason },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Escape, bound to this component's own root.
   *
   * `stopPropagation` only when the popover actually handles it: a popover
   * opened inside a dialog must close the popover and NOT the dialog behind
   * it, and a popover that is not dismissible must not swallow the key from
   * whatever would otherwise answer it.
   */
  private onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !this.open || !this.dismissible) return;
    event.stopPropagation();
    this.requestDismissal('escape');
  }

  /**
   * The panel's own shape: a heading line above the body it will hold, in
   * place of where the panel opens rather than the generic three lines.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    // `role="dialog"` only when there is a heading to name it with. An unnamed
    // dialog is an axe violation and, worse, a container a screen reader
    // announces as nothing at all — so an unheaded popover is a plain box and
    // its contents speak for themselves.
    const named = this.heading.trim() !== '';

    return html`
      <div class="root" part="root" @keydown=${(event: KeyboardEvent) => this.onKeyDown(event)}>
        ${this.open && this.dismissible
          ? html`<div class="catcher" @click=${() => this.requestDismissal('outside')}></div>`
          : nothing}
        ${this.open
          ? html`<div
              class="panel"
              part="panel"
              role=${named ? 'dialog' : nothing}
              aria-labelledby=${named ? 'popover-heading' : nothing}
              tabindex="-1"
            >
              ${named || this.dismissible
                ? html`<div class="head">
                    ${named
                      ? html`<h2 class="heading" part="heading" id="popover-heading">
                          ${this.heading}
                        </h2>`
                      : nothing}
                    ${this.dismissible
                      ? html`<button
                          class="dismiss"
                          type="button"
                          @click=${() => this.requestDismissal('close-control')}
                        >
                          ${formatMessage(this.locale.context, 'popover.close', 'Close')}
                        </button>`
                      : nothing}
                  </div>`
                : nothing}
              <div class="body" part="body"><slot></slot></div>
            </div>`
          : nothing}
      </div>
    `;
  }
}

export const PopoverEntry = defineComponent({
  name: 'Popover',
  tagName: 'aui-popover',
  description:
    'Hang a small panel off the thing it belongs to — a detail card, a filter pad, a short ' +
    'form — without blocking the page behind it. Put the contents in the default slot and ' +
    'place the element right after whatever it points at; placement says which side of that ' +
    'anchor it opens on. It is CONTROLLED: it never closes itself, it reports Dismissed and ' +
    'the host decides whether open becomes false, so a half-filled panel is never thrown ' +
    'away behind the host\'s back. Set dismissible so Escape and a press outside can ask. ' +
    'Reach for a Dialog instead when the question must block everything else, and for a ' +
    'Menu when the panel is a list of actions to pick from.',
  props: z.object({
    open: z
      .boolean()
      .describe(
        'Whether the panel is on screen. The host owns this value; the popover reports a ' +
          'dismissal request and never flips it itself.',
      ),
    heading: z
      .string()
      .optional()
      .describe(
        'What this panel is about, read as its accessible name, e.g. "Filter by owner". ' +
          'Without one the panel is an unnamed box and its contents speak for themselves.',
      ),
    placement: z
      .enum(POPOVER_PLACEMENTS)
      .optional()
      .describe(
        'Which side of the anchor the panel opens on: "top", "bottom", "start" or "end", in ' +
          'reading order rather than in pixels. Preferred side flips or shifts to remain visible. Defaults to "bottom".',
      ),
    dismissible: z
      .boolean()
      .optional()
      .describe(
        'Whether a person may ask to close this panel. When true, Escape, a press outside ' +
          'and a Close control each report Dismissed. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the panel can be shown.'),
  }),
  elementProperties: [
    { name: 'open', kind: 'boolean' },
    { name: 'heading', kind: 'string' },
    { name: 'placement', kind: 'string' },
    { name: 'dismissible', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Dismissed: {
      browserName: 'aui-popover-dismissed',
      description:
        'Report that a person asked to close this panel. The panel stays on screen until the ' +
        'host sets open to false.',
      detail: z.object({
        reason: z
          .enum(POPOVER_DISMISS_REASONS)
          .describe('How the dismissal was asked for: "escape", "outside", or "close-control".'),
      }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'panel', 'heading', 'body', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      open: true,
      heading: 'Filter by owner',
      placement: 'bottom',
      dismissible: true,
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-popover
      ?open=${props.open === true}
      heading=${String(props.heading ?? '')}
      placement=${String(props.placement ?? 'bottom')}
      ?dismissible=${props.dismissible === true}
      state=${String(props.state ?? 'ready')}
      @aui-popover-dismissed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-popover>
  `,
});

registerComponent(PopoverEntry);
