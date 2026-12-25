import { html, css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import styles from './skeleton.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this placeholder' },
  streaming: {
    title: 'The shape of this content is still arriving',
    detail: 'How much space it needs is not known yet.',
  },
  empty: {
    title: 'Nothing is on its way here',
    detail: 'No content was requested for this space.',
    action: 'Ask for the content',
  },
  error: {
    title: 'Could not hold this space',
    detail: 'The placeholder arrived with no shape to draw.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this content arrived',
    detail: 'The space stays reserved until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Placeholder' },
} as const satisfies SurfaceStateCopy;

/** The three geometries a placeholder is ever asked to stand in for. */
export const SKELETON_SHAPES = ['text', 'block', 'circle'] as const;

export type SkeletonShape = (typeof SKELETON_SHAPES)[number];

/** More placeholder rows than this is a wall of grey, not a preview. */
const MAX_LINES = 12;

/**
 * The space content is about to occupy, held open at the size it will be.
 *
 * ### Why it is invisible to a screen reader
 *
 * The whole placeholder carries `aria-hidden`. A skeleton is a drawing of
 * content that does not exist yet, and announcing it produces a reader hearing
 * three empty groups where a sighted person sees "something is coming". The
 * loading SEMANTICS belong to the surface around it — `aui-surface-shell`
 * already owns a `state="loading"` with a live region and real words — so this
 * component draws and says nothing. A skeleton that announced itself would be
 * noise competing with the one announcement that is true.
 *
 * That division is also why this is not a `aui-spinner`: a spinner says a
 * wait is happening and is the right answer when nothing is known about what
 * arrives; a skeleton is the right answer when the shape IS known, because
 * holding the space is what stops the page jumping when the content lands.
 *
 * Measured 2026-08-18 in `wagonworks-installer`: three files, three different
 * pulse animations, and none of them had a `prefers-reduced-motion` block.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-skeleton')
export class Skeleton extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** How many placeholder rows to draw. */
  @property({ type: Number }) accessor lines = 3;

  /** What the content will be: prose, a solid area, or an avatar. */
  @property({ type: String, reflect: true }) accessor shape: SkeletonShape = 'text';

  /**
   * Coerces an unrecognised shape to `text` BEFORE the attribute reflects.
   *
   * Every geometry in the stylesheet hangs off `:host([shape='...'])`, so an
   * unknown value (a typo, a shape a future model invents) matches no rule at
   * all and the rows render at zero height — a component that is present,
   * correct-looking in the DOM, and completely invisible. Fixing the property
   * here rather than in `render` is what makes the reflected attribute honest
   * too, so a consumer's own `::part(line)` rules see the same shape this
   * element drew. Lit allows a reactive property to be changed in `willUpdate`
   * without scheduling a further update.
   */
  protected override willUpdate(): void {
    if (!SKELETON_SHAPES.includes(this.shape)) this.shape = 'text';
  }

  /**
   * How many rows are actually drawn.
   *
   * Zero rows would render an empty box that still occupies its margins, which
   * is worse than the layout jump a skeleton exists to prevent, and an
   * unbounded count lets one bad number paint a screen of grey. Both ends are
   * clamped rather than rejected: a placeholder is decoration, and refusing to
   * draw it would take away the space it was holding.
   */
  private get rowCount(): number {
    const requested = Math.trunc(this.lines);
    if (!Number.isFinite(requested) || requested < 1) return 1;
    return Math.min(requested, MAX_LINES);
  }

  /**
   * A placeholder that itself grows the moment it starts loading defeats its
   * own purpose. `renderReady()` already draws honestly from blank props
   * (its default shape, `lines` rows of `text`), so it is also the shape
   * `loading` and `streaming` reserve (`docs/components/states.md`,
   * "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    // `aria-hidden` on the whole placeholder, not on each row: hiding the rows
    // alone would leave an announced-but-empty container behind.
    return html`
      <div class="root" part="root" aria-hidden="true">
        ${Array.from({ length: this.rowCount }, () => html`<span class="line" part="line"></span>`)}
      </div>
    `;
  }
}

export const SkeletonEntry = defineComponent({
  name: 'Skeleton',
  tagName: 'aui-skeleton',
  description:
    'Hold open the space content is about to fill, at the size it will be, so the page does ' +
    'not jump when it lands. Use shape "text" for prose, "block" for a card or image, ' +
    '"circle" for an avatar, and set lines to the number of rows the real content will ' +
    'take. It is deliberately silent to a screen reader — the surface around it announces ' +
    'the wait — so use a Spinner instead when nothing is known about what arrives, and ' +
    'never leave a Skeleton on screen as a substitute for saying that something failed.',
  props: z.object({
    lines: wholeNumber()
      .min(1)
      .max(MAX_LINES)
      .optional()
      .describe(
        'How many placeholder rows to draw, matching the rows the real content will take. ' +
          'Must be an integer from 1 through 12. Defaults to 3.',
      ),
    shape: z
      .enum(SKELETON_SHAPES)
      .optional()
      .describe(
        'What the content will be: "text" for prose, "block" for a card or image, "circle" ' +
          'for an avatar. Defaults to "text".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" while the content is on its way.'),
  }),
  elementProperties: [
    { name: 'lines', kind: 'number' },
    { name: 'shape', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'line', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      lines: 3,
      shape: 'text',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-skeleton
      .lines=${Number(props.lines ?? 3)}
      shape=${String(props.shape ?? 'text')}
      state=${String(props.state ?? 'ready')}
    ></aui-skeleton>
  `,
});

registerComponent(SkeletonEntry);
