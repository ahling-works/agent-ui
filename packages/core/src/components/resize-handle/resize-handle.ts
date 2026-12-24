import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import styles from './resize-handle.css?inline';

const STATE_COPY = {
  loading: { title: 'Working out where this pane ends' },
  streaming: {
    title: 'This edge is still settling',
    detail: 'How wide the pane beside it ends up is not decided yet.',
  },
  empty: {
    title: 'Nothing here to resize',
    detail: 'There is one pane on this surface, so there is no edge to move.',
    action: 'Add a second pane',
  },
  error: {
    title: 'Could not draw this resize handle',
    detail:
      'It arrived with no name, or with a width and bounds that do not describe a range it could move through.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this edge was being moved',
    detail: 'The displayed width may not match the last saved layout.',
    action: 'Reconnect',
  },
  ready: { title: 'Resize handle' },
} as const satisfies SurfaceStateCopy;

/** Which side of the handle the pane it resizes sits on. */
export const RESIZE_EDGES = ['leading', 'trailing'] as const;

export type ResizeEdge = (typeof RESIZE_EDGES)[number];

/**
 * How far one arrow press moves the edge, and how far a shifted one jumps.
 *
 * Two sizes rather than one, because a single step cannot be both. 16px is
 * small enough to land on a chosen width and large enough that a nudge is
 * visible; 64px crosses the usual 200-450px range in a handful of presses
 * instead of twenty. Home and End cover the ends, so nothing needs a third.
 */
export const RESIZE_STEP = 16;
export const RESIZE_JUMP = 64;

/**
 * The bounds a handle assumes when its host states none.
 *
 * Deliberately generic. A product's real bounds are a product decision — the
 * WagonWorks sidebar is 210-430 — and a component that shipped those as its
 * defaults would quietly impose one surface's numbers on every other.
 */
export const DEFAULT_RESIZE_MIN = 160;
export const DEFAULT_RESIZE_MAX = 640;

/**
 * THE clamp. Every route into a width goes through this function and there is
 * no second implementation anywhere — not in the drag, not in the keyboard
 * path, not in a consumer.
 *
 * The failure this shape exists to prevent is two clamps that agree on the day
 * they are written: one in the drag handler and one in the host, drifting apart
 * the first time a bound moves in only one of them. A caller that needs a
 * bounded width imports this; it never writes `Math.min(max, ...)` again.
 *
 * A value that is not a number lands on the MINIMUM rather than on zero. A NaN
 * arriving from a pointer arithmetic edge case or a model-generated prop must
 * not collapse a pane to nothing, which is a state a person cannot drag back
 * out of.
 */
export function clampSize(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * The draggable seam between two panes: it reports the width a person asked
 * for and never stores one.
 *
 * ### It holds no width of its own
 *
 * `value` is the host's prop. Pointer and keyboard both report `Resized` with
 * a width, and the host decides whether that becomes the new `value` and
 * whether it is persisted. A handle that kept its own copy would keep showing a
 * width a failed save never stored, and a person would be looking at a layout
 * their next launch does not have.
 *
 * ### Nothing about it depends on where it sits in the DOM
 *
 * The implementation this replaces resized `previousElementSibling` or
 * `nextElementSibling` depending on which edge it was told it was on
 * (`wagonworks-installer`, `wwwroot/home/sidebar-resize.js`). That made DOM
 * ORDER a load-bearing, undocumented contract: anything inserted between the
 * handle and its pane pointed every drag at the wrong element, and a drag that
 * resizes the wrong thing is indistinguishable from a drag that did nothing.
 * Two files carried comments begging future editors not to insert a line.
 *
 * Here the arithmetic is absolute and reads no sibling at all: pointer-down
 * records the pointer's position and the width at that moment, and every move
 * is `startWidth + travel`. `edge` only decides the SIGN of the travel — a
 * leading pane grows as the pointer moves away from it, a trailing pane grows
 * as the pointer moves toward it. Nothing is measured, nothing is queried, and
 * the handle can be placed anywhere its host likes.
 *
 * Absolute rather than incremental also means the drag cannot drift: holding
 * against a bound and coming back resumes at exactly the width the pointer is
 * over, instead of accumulating the travel that was clamped away.
 *
 * ### It is reachable by keyboard, which the implementation it replaces was not
 *
 * Arrow keys nudge, Shift+arrow jumps, Home and End go to the bounds — the
 * standard `separator` keys, so nobody has to be told they exist. The
 * direction reverses with `edge`, because on a trailing pane ArrowLeft is the
 * direction that makes it BIGGER, and keeping "left narrows" there would make
 * the keyboard fight the pointer. Home and End stay absolute: they name a
 * bound, not a direction.
 *
 * ### Nothing here touches `document`
 *
 * Pointer capture is taken on the element inside this component's own shadow
 * root, reached through the template's own event target, and every listener is
 * bound in that template. Inside a shadow root `document` sees retargeted
 * events and resolves `activeElement` to the shadow HOST rather than the
 * focused control, which is how three divergent dismiss implementations came to
 * exist in the desktop app. There is no global listener to leak and none to
 * tear down.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-resize-handle')
export class ResizeHandle extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Which side of this handle the pane it resizes sits on. */
  @property({ type: String, reflect: true }) accessor edge: ResizeEdge = 'leading';

  /**
   * The width currently rendered by the host, in pixels, reported to assistive
   * technology as this separator's value.
   *
   * Defaults to NaN rather than to a number: a handle nobody gave a width to
   * has nothing truthful to report, and reporting a made-up value to a screen
   * reader is worse than saying the control is broken.
   */
  @property({ type: Number }) accessor value = Number.NaN;

  /** The narrowest the pane may be dragged, in pixels. */
  @property({ type: Number }) accessor min = DEFAULT_RESIZE_MIN;

  /** The widest the pane may be dragged, in pixels. */
  @property({ type: Number }) accessor max = DEFAULT_RESIZE_MAX;

  /** This separator's accessible name, e.g. "Resize the sidebar". */
  @property({ type: String }) accessor label = '';

  /** The pointer currently dragging, or null. Not reactive: it paints nothing. */
  private pointerId: number | null = null;
  private pointerTarget: HTMLElement | null = null;

  /** Where the pointer went down, and the width at that moment. */
  private startClientX = 0;
  private startValue = 0;

  /**
   * The last width reported, so a move that lands on the same pixel — or on a
   * bound already reached — does not raise a second identical event. A host
   * that persists on every event would otherwise write a change nobody made.
   */
  private lastReported: number | null = null;

  private get bounded(): number {
    return clampSize(this.value, this.min, this.max);
  }

  /** The physical direction in which this pane grows. */
  private get growthDirection(): 1 | -1 {
    const edgeDirection: 1 | -1 = this.edge === 'trailing' ? -1 : 1;
    if (getComputedStyle(this).direction !== 'rtl') return edgeDirection;
    return edgeDirection === 1 ? -1 : 1;
  }

  /**
   * A handle with no name, no width, or bounds that describe no range is not a
   * control — it is a 5px sliver a screen reader announces as nothing.
   *
   * Model-generated props will eventually arrive that way, and the honest
   * answer is the error state, which says what is missing, rather than a
   * separator reporting a value it invented.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    if (this.label.trim() === '') return 'error';
    if (!Number.isFinite(this.value) || !Number.isFinite(this.min) || !Number.isFinite(this.max)) {
      return 'error';
    }
    return this.min > this.max ? 'error' : 'ready';
  }

  protected override willUpdate(): void {
    // Every direction decision below reads `edge`, and an unrecognised value
    // would silently take the leading branch — a trailing pane whose drag runs
    // backwards. Lit allows a reactive property to be corrected here without
    // scheduling a further update.
    if (!RESIZE_EDGES.includes(this.edge)) this.edge = 'leading';
    if (this.pointerId !== null && this.stateKind !== 'ready') this.endDrag();
  }

  override disconnectedCallback(): void {
    this.endDrag();
    super.disconnectedCallback();
  }

  /** The single place a width leaves this component. */
  private report(next: number): void {
    if (next === this.lastReported) return;
    this.lastReported = next;
    this.dispatchEvent(
      new CustomEvent('aui-resize-handle-resized', {
        detail: { value: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private onPointerDown(event: PointerEvent): void {
    // Primary button only; a right-click on the seam is a context menu.
    if (event.button !== 0 || event.isPrimary === false || this.pointerId !== null) return;

    const root = event.currentTarget as HTMLElement;
    this.pointerId = event.pointerId;
    this.pointerTarget = root;
    this.startClientX = event.clientX;
    this.startValue = this.bounded;
    this.lastReported = this.startValue;
    this.toggleAttribute('data-dragging', true);

    // Pointer capture, not a move listener on the strip: the target is 11px
    // wide, so an ordinary listener loses the drag the instant the pointer
    // outruns it — which is most drags. Capture keeps the events arriving at
    // this element until release, wherever the pointer goes, WITHOUT a
    // document-level listener.
    //
    // The capability check is for test environments, not for browsers: jsdom
    // implements neither capture nor release, and calling them unguarded would
    // throw and take the suite with it. Where capture is missing there is
    // nothing to escape from, and the element's own listeners are the whole of
    // the drag.
    if (typeof root.setPointerCapture === 'function') root.setPointerCapture(event.pointerId);

    // Without this the drag selects the text either side of the seam.
    event.preventDefault();
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.pointerId === null || event.pointerId !== this.pointerId) return;

    // Absolute, from the width the drag started at — never from the pane's
    // measured box, and never from a sibling. See the class comment.
    const travel = event.clientX - this.startClientX;
    const requested = this.startValue + this.growthDirection * travel;
    this.report(clampSize(requested, this.min, this.max));
  }

  private onPointerEnd(event: PointerEvent): void {
    if (this.pointerId === null || event.pointerId !== this.pointerId) return;
    this.endDrag(event.type !== 'lostpointercapture');
  }

  private endDrag(releaseCapture = true): void {
    if (this.pointerId === null) return;
    const pointerId = this.pointerId;
    const root = this.pointerTarget;
    this.pointerId = null;
    this.pointerTarget = null;
    this.lastReported = null;
    this.toggleAttribute('data-dragging', false);
    if (
      releaseCapture &&
      root !== null &&
      typeof root.releasePointerCapture === 'function' &&
      root.hasPointerCapture?.(pointerId)
    ) {
      root.releasePointerCapture(pointerId);
    }
  }

  private onKeyDown(event: KeyboardEvent): void {
    const step = event.shiftKey ? RESIZE_JUMP : RESIZE_STEP;
    // On a trailing pane the pointer widens by moving LEFT, so the arrows
    // mirror rather than making the keyboard disagree with the pointer about
    // which way "bigger" is.
    const wider = this.growthDirection * step;
    const current = this.bounded;

    let requested: number;
    switch (event.key) {
      case 'ArrowRight':
        requested = current + wider;
        break;
      case 'ArrowLeft':
        requested = current - wider;
        break;
      case 'Home':
        requested = this.min;
        break;
      case 'End':
        requested = this.max;
        break;
      default:
        return;
    }

    // Only for keys this handle actually acts on: Home and End scroll the
    // surface otherwise, and an unhandled key must stay the host's.
    event.preventDefault();

    const next = clampSize(requested, this.min, this.max);
    // Already against the stop. Raising the width it already has would ask the
    // host to persist a change nobody made.
    if (next === current) return;
    this.lastReported = null;
    this.report(next);
  }

  private stepBy(amount: number): void {
    if (this.stateKind !== 'ready') return;
    const next = clampSize(this.bounded + amount, this.min, this.max);
    if (next === this.bounded) return;
    this.lastReported = null;
    this.report(next);
  }

  private onDoubleClick(): void {
    // What the default width IS belongs to the host — this component was never
    // told one and must not invent it. It reports that a person asked for it.
    this.dispatchEvent(
      new CustomEvent('aui-resize-handle-reset', {
        detail: { value: this.bounded },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected override renderReady(): TemplateResult {
    const now = this.bounded;
    // `role="separator"` WITH a value is the ARIA window-splitter pattern, and
    // the value half is the half that gets dropped: a focusable separator with
    // no aria-valuenow is a control assistive technology can reach, move, and
    // never report the result of. `aria-valuetext` gives the bare number a
    // unit, since "268" alone is not a width.
    return html`
      <div
        class="root"
        part="root"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        aria-label=${this.label}
        aria-valuenow=${now}
        aria-valuemin=${this.min}
        aria-valuemax=${this.max}
        aria-valuetext=${formatMessage(
          this.locale.context,
          'resizeHandle.valuePixels',
          '{value} pixels',
          { value: now },
        )}
        @pointerdown=${this.onPointerDown}
        @pointermove=${this.onPointerMove}
        @pointerup=${this.onPointerEnd}
        @pointercancel=${this.onPointerEnd}
        @lostpointercapture=${this.onPointerEnd}
        @keydown=${this.onKeyDown}
        @dblclick=${this.onDoubleClick}
      >
        <span class="grip" part="grip"></span>
      </div>
      <div class="step-controls" role="group" aria-label=${this.label}>
        <button type="button" ?disabled=${now <= this.min}
          aria-label=${formatMessage(this.locale.context, 'resizeHandle.narrower', 'Make pane narrower')}
          @click=${() => this.stepBy(-RESIZE_STEP)}>&minus;</button>
        <button type="button" ?disabled=${now >= this.max}
          aria-label=${formatMessage(this.locale.context, 'resizeHandle.wider', 'Make pane wider')}
          @click=${() => this.stepBy(RESIZE_STEP)}>+</button>
      </div>
    `;
  }

  // The grip itself, standing in for the seam before its position is known.
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }
}

export const ResizeHandleEntry = defineComponent({
  name: 'ResizeHandle',
  tagName: 'aui-resize-handle',
  description:
    'Put a draggable seam between two panes so a person can decide how the space is split. ' +
    'Give it the pane\'s current width in value, the range it may move through in min and ' +
    'max, and a label naming what it resizes — "Resize the sidebar", not "Resize". Use edge ' +
    '"leading" when the pane it resizes comes before it and grows rightward, "trailing" when ' +
    'the pane follows it and grows leftward. It reports Resized with the width a person ' +
    'asked for and stores nothing: the host decides whether that becomes the new value and ' +
    'whether it is remembered. A double-click reports Reset, meaning "put it back to your ' +
    'default" — the handle does not know what that is. Reach for SplitShell instead when you ' +
    'want the two panes and the seam together rather than the seam alone.',
  props: z.object({
    value: z
      .number()
      .finite()
      .describe(
        'How wide the pane this handle resizes is right now, in pixels. The host owns this ' +
          'number; the handle renders it, reports the width a person asks for, and never ' +
          'keeps a copy.',
      ),
    label: z
      .string()
      .describe(
        'What this handle resizes, read aloud as the separator\'s name, e.g. "Resize the ' +
          'sidebar". A drag handle with no name is one assistive technology cannot describe.',
      ),
    edge: z
      .enum(RESIZE_EDGES)
      .optional()
      .describe(
        'Which side of the handle the pane it resizes sits on: "leading" when that pane ' +
          'comes before the handle and grows rightward, "trailing" when it follows and grows ' +
          'leftward. The arrow keys reverse with it. Defaults to "leading".',
      ),
    min: z
      .number()
      .finite()
      .optional()
      .describe(
        'The narrowest the pane may be dragged, in pixels, and where Home lands. Defaults ' +
          'to 160.',
      ),
    max: z
      .number()
      .finite()
      .optional()
      .describe(
        'The widest the pane may be dragged, in pixels, and where End lands. Defaults to 640.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the pane has a width.'),
  }),
  elementProperties: [
    { name: 'value', kind: 'number' },
    { name: 'label', kind: 'string' },
    { name: 'edge', kind: 'string' },
    { name: 'min', kind: 'number' },
    { name: 'max', kind: 'number' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Resized: {
      browserName: 'aui-resize-handle-resized',
      description:
        'Report the width a person asked the pane to be, already inside min and max. Raised ' +
        'as the pointer moves and once per keyboard step, so the layout can follow the ' +
        'gesture; persist on the trailing edge rather than once per event.',
      detail: z.object({
        value: z
          .number()
          .describe('The requested width in pixels, already clamped into the handle\'s range.'),
      }),
    },
    Reset: {
      browserName: 'aui-resize-handle-reset',
      description:
        'Report that a person double-clicked the seam, asking for the default width back. ' +
        'The handle does not know what that width is and changes nothing itself.',
      detail: z.object({
        value: z
          .number()
          .describe('The width showing when the reset was asked for, in pixels.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'grip', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      value: 268,
      label: 'Resize the sidebar',
      edge: 'leading',
      min: 210,
      max: 430,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-resize-handle
      .value=${Number(props.value ?? Number.NaN)}
      label=${String(props.label ?? '')}
      edge=${String(props.edge ?? 'leading')}
      .min=${Number(props.min ?? DEFAULT_RESIZE_MIN)}
      .max=${Number(props.max ?? DEFAULT_RESIZE_MAX)}
      state=${String(props.state ?? 'ready')}
      @aui-resize-handle-resized=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-resize-handle-reset=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-resize-handle>
  `,
});

registerComponent(ResizeHandleEntry);
