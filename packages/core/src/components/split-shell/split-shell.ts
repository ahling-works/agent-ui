import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import {
  clampSize,
  DEFAULT_RESIZE_MAX,
  DEFAULT_RESIZE_MIN,
  RESIZE_EDGES,
  type ResizeHandle,
  type ResizeEdge,
  // Bare specifier, NOT '../resize-handle/resize-handle.js'. Each component is
  // bundled separately with '@ahling_dev/agent-ui-core/*' marked external, so a
  // relative path is INLINED into split-shell.js -- and then
  // @customElement('aui-resize-handle') runs a second time, throwing "the
  // name has already been used with this registry" the moment both modules
  // load. split-shell is the first component to compose another; this is the
  // rule every later composite follows.
} from '@ahling_dev/agent-ui-core/components/resize-handle';
import styles from './split-shell.css?inline';

const STATE_COPY = {
  loading: { title: 'Laying out this split view' },
  streaming: {
    title: 'This split view is still arriving',
    detail: 'What sits either side of the seam is not settled yet.',
  },
  empty: {
    title: 'Nothing on either side of this split',
    detail: 'Both panes arrived with nothing in them, so there is nothing to divide.',
    action: 'Put something in a pane',
  },
  error: {
    title: 'Could not lay out this split view',
    detail:
      'It arrived without a usable pane width, resize range, or name for its handle.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this split view was open',
    detail: 'What each pane shows is the last thing received.',
    action: 'Reconnect',
  },
  ready: { title: 'Split view' },
} as const satisfies SurfaceStateCopy;

/**
 * The icon-rail width a collapsed pane falls back to.
 *
 * 68px is the ratified WagonWorks rail (`docs/design/wagonworks-visual-polish`
 * in the desktop app) and a defensible default for any rail carrying icons at
 * a touchable size — but it is only a default, and a host with different
 * chrome states its own.
 */
export const DEFAULT_COLLAPSED_WIDTH = 68;

/** What the seam is called when a host does not name it. */
export const DEFAULT_HANDLE_LABEL = 'Resize the panel';

/** What the way back out of a collapsed rail is called. */
/**
 * Two panes with a draggable seam between them, and a collapsed rail state for
 * the primary one.
 *
 * ### The grid owns placement, so DOM order is not load-bearing
 *
 * This is the reason the component exists rather than a handle plus a host
 * stylesheet. The implementation it replaces resized the handle's
 * `previousElementSibling` or `nextElementSibling`, which made the ORDER of
 * three lines of markup an undocumented contract: anything inserted between
 * the pane and the seam pointed every drag at the wrong element, and a drag
 * that resizes the wrong thing looks exactly like a drag that did nothing.
 * Two files in the desktop app carry comments asking editors not to insert a
 * line, which is the shape of a contract that cannot defend itself.
 *
 * Here the shadow tree is always written primary, seam, secondary, and each is
 * PLACED into a grid column by name. `handleEdge="trailing"` swaps two
 * `grid-column` values and moves no markup. Nothing reads a sibling; the
 * handle's own arithmetic is absolute (see `resize-handle.ts`), so it does not
 * care where it sits either.
 *
 * ### One clamp, in one function, shared
 *
 * The bound is `clampSize` from `resize-handle.ts` and there is no second
 * implementation here. This element calls the same function the drag and the
 * keyboard call, so a bound cannot hold in the gesture and drift in the
 * layout — which is what two hand-written clamps become the first time one of
 * them moves.
 *
 * ### Controlled, with a live preview that expires
 *
 * `primaryWidth` and `collapsed` are the host's props and this element never
 * writes either. It does paint the width the pointer is currently over WHILE A
 * DRAG IS IN PROGRESS, because a pane that only moves after a round trip
 * through the host reads as broken — but that preview is dropped the moment
 * the pointer is released or the host's own prop changes. If the host accepted
 * the width, nothing moves; if it did not, the pane snaps back to what the
 * host actually holds. A keyboard step takes no preview at all: it is one
 * discrete change and the host's answer arrives in the same frame, so nothing
 * here would ever clear a stale one.
 *
 * ### The seam's own events
 *
 * The inner handle's `Resized` is stopped here and re-stated as this
 * component's own `Resized`, so a host binding one element does not receive
 * the same gesture twice. `Reset` is not stopped and is not re-stated: this
 * component has nothing to add to "a person asked for the default width back",
 * and swallowing it would make a double-click on the seam a dead affordance.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-split-shell')
export class SplitShell extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /**
   * How wide the primary pane is, in pixels. NaN by default for the same
   * reason the handle's `value` is: a shell nobody gave a width to has no
   * layout, and inventing one hides the missing prop behind a plausible
   * screen.
   */
  @property({ type: Number }) accessor primaryWidth = Number.NaN;

  /** The narrowest the primary pane may be dragged, in pixels. */
  @property({ type: Number }) accessor min = DEFAULT_RESIZE_MIN;

  /** The widest the primary pane may be dragged, in pixels. */
  @property({ type: Number }) accessor max = DEFAULT_RESIZE_MAX;

  /** Whether the primary pane is showing as an icon rail. The host owns this. */
  @property({ type: Boolean, reflect: true }) accessor collapsed = false;

  /** How wide the rail is when collapsed, in pixels. Fixed, and not draggable. */
  @property({ type: Number }) accessor collapsedWidth = DEFAULT_COLLAPSED_WIDTH;

  /** Which side of the seam the primary pane sits on. */
  @property({ type: String }) accessor handleEdge: ResizeEdge = 'leading';

  /** The seam's accessible name, e.g. "Resize the sidebar". */
  @property({ type: String }) accessor handleLabel = DEFAULT_HANDLE_LABEL;

  /**
   * The width the pointer is currently over, or null when no drag is running.
   * Never read unless a pointer drag is live, and always dropped when one ends.
   */
  @state() private accessor livePrimary: number | null = null;

  /** Whether a pointer drag on the seam is in progress. Not reactive: it paints nothing. */
  private dragPointerId: number | null = null;

  /** Carry focus across the controlled split/rail element replacement. */
  private restoreSeamFocus = false;

  private get boundedPrimary(): number {
    return clampSize(this.primaryWidth, this.min, this.max);
  }

  /**
   * A shell with no width for its primary pane, or bounds that describe no
   * range, cannot lay anything out — and a two-column frame with a zero-width
   * column is a blank screen that reads as "nothing to show" rather than as a
   * missing prop.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    if (
      !Number.isFinite(this.primaryWidth) ||
      !Number.isFinite(this.collapsedWidth) ||
      this.collapsedWidth < 0
    ) {
      return 'error';
    }
    if (!Number.isFinite(this.min) || !Number.isFinite(this.max)) return 'error';
    if (this.min < 0 || this.max < 0 || this.min > this.max) return 'error';
    return this.handleLabel.trim() === '' ? 'error' : 'ready';
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!RESIZE_EDGES.includes(this.handleEdge)) this.handleEdge = 'leading';
    // The stylesheet places both panes by this attribute. Written here rather
    // than reflected off `handleEdge` so the CSS reads `data-edge` — a name a
    // consumer's own `::part(primary)` rules can match too — instead of the
    // lowercased mangling Lit would give a camelCase property.
    this.setAttribute('data-edge', this.handleEdge);

    // The host answered. Whatever it decided is now the truth on screen, so
    // the preview has nothing left to say.
    if (changed.has('primaryWidth')) this.livePrimary = null;

    // Changing the layout contract expires a proposal made under the previous
    // one. In particular, collapsing or leaving ready removes the handle, so
    // no later event from that handle may keep a preview alive.
    if (
      changed.has('min') ||
      changed.has('max') ||
      changed.has('handleEdge') ||
      changed.has('collapsed') ||
      changed.has('state')
    ) {
      this.livePrimary = null;
    }

    if (changed.has('collapsed')) {
      const active = this.shadowRoot?.activeElement;
      this.restoreSeamFocus =
        active?.matches('aui-resize-handle, button.expand') === true;
      this.dragPointerId = null;
    }

    if (changed.has('state') && this.state !== 'ready') this.dragPointerId = null;
  }

  protected override updated(changed: PropertyValues<this>): void {
    if (!changed.has('collapsed') || !this.restoreSeamFocus || this.stateKind !== 'ready') return;
    this.restoreSeamFocus = false;

    if (this.collapsed) {
      this.shadowRoot?.querySelector<HTMLButtonElement>('button.expand')?.focus();
      return;
    }

    const handle = this.shadowRoot?.querySelector<ResizeHandle>('aui-resize-handle');
    if (!handle) return;
    void handle.updateComplete.then(() => {
      if (!this.isConnected || this.collapsed || !handle.isConnected) return;
      handle.shadowRoot?.querySelector<HTMLElement>('[role="separator"]')?.focus();
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.dragPointerId = null;
    this.livePrimary = null;
    this.restoreSeamFocus = false;
  }

  private onHandlePointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.stateKind !== 'ready') return;
    this.dragPointerId = event.pointerId;
  }

  private onHandlePointerEnd(event: PointerEvent): void {
    if (this.dragPointerId === null || event.pointerId !== this.dragPointerId) return;
    this.dragPointerId = null;
    // Dropped on release, not on the host's answer: if the host ignored the
    // drag entirely, the pane must snap back to the width the host actually
    // holds rather than sit at a width nothing recorded.
    this.livePrimary = null;
  }

  private onHandleResized(event: Event): void {
    const detail = (event as CustomEvent<{ value?: unknown }>).detail;
    if (typeof detail?.value !== 'number' || !Number.isFinite(detail.value)) return;
    const value = clampSize(detail.value, this.min, this.max);

    // Stopped and re-stated: a host that binds this element's Resized must not
    // also receive the inner handle's, which is the same gesture arriving
    // twice under a different name.
    event.stopPropagation();

    // The seam stays on screen while streaming ("what sits either side of the
    // seam is not settled yet"), so a resize gesture that lands during it is
    // dropped the same way a press on a Button is under `busy`.
    if (this.stateKind !== 'ready') return;

    if (this.dragPointerId !== null) this.livePrimary = value;

    this.dispatchEvent(
      new CustomEvent('aui-split-shell-resized', {
        detail: { width: value },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Enter on the seam collapses the pane — the window-splitter key, and the
   * only keyboard route to a state the pointer reaches through the rail's own
   * chrome.
   *
   * Bound to the HANDLE element, never to this component's root. A keydown
   * from slotted content composes out of its own tree and bubbles through this
   * root exactly like the seam's own does, so a root-level listener would
   * collapse the pane every time somebody pressed Enter on a button inside it.
   */
  private onHandleKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    this.requestCollapsed(true);
  }

  private requestCollapsed(collapsed: boolean): void {
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-split-shell-collapsed-changed', {
        detail: { collapsed },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** The seam, or — when collapsed — the way back out of the rail. */
  private renderSeam(): TemplateResult {
    const context = this.locale.context;
    // The collapsed expand-button stays on screen and keeps taking pointer
    // input while `streaming` (`requestCollapsed` above drops the toggle),
    // so `aria-busy` mirrors that here the same way `aui-record-header`'s
    // trailing action does -- a control that visibly accepts a press but is
    // not yet acting on it. `aui-resize-handle`'s own `role="separator"`
    // lives on an element inside ITS shadow root, not on this host tag, so
    // an `aria-busy` set here on `<aui-resize-handle>` would not reach the
    // accessible node a screen reader actually lands on -- giving the seam
    // the same signal needs a prop `aui-resize-handle` forwards to that
    // internal element, which is that component's own change to make.
    const busy = this.stateKind === 'streaming' ? 'true' : nothing;
    if (this.collapsed) {
      return html`
        <button
          class="expand"
          part="handle"
          type="button"
          aria-busy=${busy}
          aria-label=${formatMessage(context, 'splitShell.expand', 'Expand the panel')}
          @click=${() => this.requestCollapsed(false)}
        ></button>
      `;
    }

    return html`
      <aui-resize-handle
        class="handle"
        part="handle"
        edge=${this.handleEdge}
        label=${this.handleLabel === DEFAULT_HANDLE_LABEL
          ? formatMessage(context, 'splitShell.resize', DEFAULT_HANDLE_LABEL)
          : this.handleLabel}
        .value=${this.livePrimary ?? this.boundedPrimary}
        .min=${this.min}
        .max=${this.max}
        state="ready"
        @pointerdown=${this.onHandlePointerDown}
        @pointerup=${this.onHandlePointerEnd}
        @pointercancel=${this.onHandlePointerEnd}
        @lostpointercapture=${this.onHandlePointerEnd}
        @aui-resize-handle-resized=${this.onHandleResized}
        @keydown=${this.onHandleKeyDown}
      ></aui-resize-handle>
    `;
  }

  protected override renderReady(): TemplateResult {
    const width = this.collapsed
      ? Math.max(0, Math.round(this.collapsedWidth))
      : (this.livePrimary ?? this.boundedPrimary);

    // The track list, not a custom property: the primary track is a live pixel
    // width, and a `--split-*` property of this component's own invention is
    // not part of the token contract every stylesheet here is held to.
    const columns =
      this.handleEdge === 'trailing'
        ? `minmax(0, 1fr) auto ${width}px`
        : `${width}px auto minmax(0, 1fr)`;

    return html`
      <div class="root" part="root" style="grid-template-columns: ${columns};">
        <div class="primary" part="primary"><slot name="primary"></slot></div>
        ${this.renderSeam()}
        <div class="secondary" part="secondary"><slot name="secondary"></slot></div>
      </div>
    `;
  }

  // The two panes, side by side as they will sit once laid out.
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-block"></span
      ><span class="sk-block"></span></span>`;
  }

  // Both panes stay on screen, seam included, while the layout settles. The
  // arrival states keep the shell's own box (`docs/components/states.md`,
  // "Reserved size") rather than adding a block's height beneath it.
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  // Each pane's own content decides whether it is honest to keep — this
  // shell only arranges them, so the last layout received, marked stale,
  // beats two empty panes.
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const SplitShellEntry = defineComponent({
  name: 'SplitShell',
  tagName: 'aui-split-shell',
  description:
    'Split a surface into two panes with a draggable seam between them — a sidebar beside a ' +
    'conversation, a list beside the item it selects. Put the resizable pane in the primary ' +
    'slot and the one that takes the remaining space in the secondary slot, and give ' +
    'primaryWidth its current width in pixels. Use handleEdge "leading" when the resizable ' +
    'pane is on the left and "trailing" when it is on the right. Set collapsed to show that ' +
    'pane as a fixed icon rail instead; the rail is deliberately not draggable. It is ' +
    'CONTROLLED: it reports Resized and CollapsedChanged and never changes its own layout, ' +
    'so what is on screen can never disagree with what the host stored. Reach for ' +
    'ResizeHandle alone when the panes are already laid out and only the seam is missing.',
  props: z.object({
    primaryWidth: z
      .number()
      .describe(
        'How wide the primary pane is right now, in pixels. The host owns this number; the ' +
          'shell renders it, reports the width a person drags to, and stores nothing.',
      ),
    min: z
      .number()
      .optional()
      .describe(
        'The narrowest the primary pane may be dragged, in pixels, and where Home lands. ' +
          'Defaults to 160.',
      ),
    max: z
      .number()
      .optional()
      .describe(
        'The widest the primary pane may be dragged, in pixels, and where End lands. ' +
          'Defaults to 640.',
      ),
    collapsed: z
      .boolean()
      .optional()
      .describe(
        'Whether the primary pane is showing as a fixed icon rail instead of at its full ' +
          'width. The host owns this; the shell reports the request and never flips it. ' +
          'Defaults to false.',
      ),
    collapsedWidth: z
      .number()
      .optional()
      .describe(
        'How wide the icon rail is while collapsed, in pixels. Fixed on purpose — a rail a ' +
          'person can drag to 90px is too narrow to label and too wide to be a rail. ' +
          'Defaults to 68.',
      ),
    handleEdge: z
      .enum(RESIZE_EDGES)
      .optional()
      .describe(
        'Which side of the seam the primary pane sits on: "leading" when it comes first and ' +
          'grows rightward, "trailing" when it comes last and grows leftward. Defaults to ' +
          '"leading".',
      ),
    handleLabel: z
      .string()
      .optional()
      .describe(
        'What the seam resizes, read aloud as its name, e.g. "Resize the sidebar". Defaults ' +
          'to "Resize the panel", which is worth replacing whenever the surface has a name ' +
          'for the pane.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once both panes have content.'),
  }),
  elementProperties: [
    { name: 'primaryWidth', kind: 'number' },
    { name: 'min', kind: 'number' },
    { name: 'max', kind: 'number' },
    { name: 'collapsed', kind: 'boolean' },
    { name: 'collapsedWidth', kind: 'number' },
    { name: 'handleEdge', kind: 'string' },
    { name: 'handleLabel', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Resized: {
      browserName: 'aui-split-shell-resized',
      description:
        'Report the width a person dragged the primary pane to, already inside min and max. ' +
        'Raised as the pointer moves and once per keyboard step; persist on the trailing ' +
        'edge rather than once per event.',
      detail: z.object({
        width: z
          .number()
          .describe('The requested primary-pane width in pixels, already clamped into range.'),
      }),
    },
    CollapsedChanged: {
      browserName: 'aui-split-shell-collapsed-changed',
      description:
        'Report that a person asked for the primary pane to become an icon rail, or to come ' +
        'back out of one. The shell keeps showing whatever collapsed already says until the ' +
        'host changes it.',
      detail: z.object({
        collapsed: z
          .boolean()
          .describe('True when the request is to collapse to the rail, false to restore it.'),
      }),
    },
  },
  acceptsChildren: true,
  slots: [
    { name: 'primary', description: 'The list or navigation surface that drives the detail pane.' },
    { name: 'secondary', description: 'The detail or workspace for the current selection.' },
  ],
  parts: ['root', 'primary', 'handle', 'secondary', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      primaryWidth: 268,
      min: 210,
      max: 430,
      collapsed: false,
      collapsedWidth: 68,
      handleEdge: 'leading',
      handleLabel: 'Resize the sidebar',
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-split-shell
      .primaryWidth=${Number(props.primaryWidth ?? Number.NaN)}
      .min=${Number(props.min ?? DEFAULT_RESIZE_MIN)}
      .max=${Number(props.max ?? DEFAULT_RESIZE_MAX)}
      ?collapsed=${props.collapsed === true}
      .collapsedWidth=${Number(props.collapsedWidth ?? DEFAULT_COLLAPSED_WIDTH)}
      handleEdge=${String(props.handleEdge ?? 'leading')}
      handleLabel=${String(props.handleLabel ?? DEFAULT_HANDLE_LABEL)}
      state=${String(props.state ?? 'ready')}
      @aui-split-shell-resized=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-split-shell-collapsed-changed=${(event: Event) =>
        dispatch?.((event as CustomEvent).detail)}
    >
      <div slot="primary">${children('primary')}</div>
      <div slot="secondary">${children('secondary')}</div>
    </aui-split-shell>
  `,
});

registerComponent(SplitShellEntry);
