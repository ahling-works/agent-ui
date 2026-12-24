import { html, css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import {
  renderArrivingLayout,
  SurfaceElement,
  type SurfaceStateCopy,
} from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './grid.css?inline';

const STATE_COPY = {
  loading: { title: 'Working out the columns' },
  streaming: {
    title: 'Still filling in',
    detail: 'More may follow the items already placed.',
  },
  empty: {
    title: 'Nothing to lay out yet',
    detail: 'This grid has no items in it.',
    action: 'Add the first one',
  },
  error: {
    title: 'Could not lay these out',
    detail: 'They arrived asking for a column count this grid does not offer.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while these were arriving',
    detail: 'What is laid out here is the last thing received.',
    action: 'Reconnect',
  },
  ready: { title: 'Grid' },
} as const satisfies SurfaceStateCopy;

/**
 * Column counts, as a closed set rather than a number.
 *
 * `auto` is first because it is the answer most of the time: tracks stay at
 * least `min` wide and the count follows the container, so one piece of markup
 * serves a sidebar and a full page with no breakpoint to keep true. The fixed
 * counts are the divisors of 12 a layout actually reaches for — offering 5, 7
 * or 11 would invite a grid nothing else in the system can align to.
 */
export const GRID_COLUMNS = ['auto', '1', '2', '3', '4', '6', '12'] as const;
export type GridColumns = (typeof GRID_COLUMNS)[number];

export const GRID_GAPS = ['none', '1', '2', '3', '4', '5', '6'] as const;
export type GridGap = (typeof GRID_GAPS)[number];

export const GRID_MINIMUMS = ['sm', 'md', 'lg', 'xl'] as const;
export type GridMinimum = (typeof GRID_MINIMUMS)[number];

export const GRID_ALIGNMENTS = ['start', 'center', 'end', 'stretch'] as const;
export type GridAlignment = (typeof GRID_ALIGNMENTS)[number];

/**
 * Items in columns that line up with each other.
 *
 * ### Why this is not just a wrapping Stack
 *
 * A wrapped `Stack` row packs items by their own widths, so the second line
 * starts wherever the first happened to end and nothing aligns vertically.
 * That is right for tags and chips and wrong for anything a person scans down
 * a column — cards, stat tiles, a settings list. Grid is for when the columns
 * have to agree.
 *
 * ### Why `columns="auto"` is the default
 *
 * An auto-fit track expression is a responsive
 * grid with no media query and no breakpoint list to maintain: tracks are
 * floored at the `min` width and the count follows the container. The inner
 * `min(..., 100%)` is load-bearing and the easiest part to leave out: without
 * it, a track floored at 240px inside a 200px container overflows its parent
 * instead of shrinking, and the whole page scrolls sideways on a phone. With
 * it, the track yields to the container.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-grid')
export class Grid extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** How many columns, or `auto` to let the container decide. */
  @property({ type: String, reflect: true }) accessor columns: GridColumns = 'auto';

  /** How far apart, named on the space scale. */
  @property({ type: String, reflect: true }) accessor gap: GridGap = '4';

  /** Narrowest a track may get before the count drops. Read only when `columns` is `auto`. */
  @property({ type: String, reflect: true }) accessor min: GridMinimum = 'md';

  /** Where an item sits within its own track. */
  @property({ type: String, reflect: true }) accessor align: GridAlignment = 'stretch';

  protected override willUpdate(): void {
    // Same reasoning as Stack: an unrecognised value matches no selector, so
    // the browser default applies and the mistake is invisible in a
    // screenshot. `columns="5"` is the likely one here — a plausible number
    // this grid deliberately does not offer.
    if (!GRID_COLUMNS.includes(this.columns)) this.columns = 'auto';
    if (!GRID_GAPS.includes(this.gap)) this.gap = '4';
    if (!GRID_MINIMUMS.includes(this.min)) this.min = 'md';
    if (!GRID_ALIGNMENTS.includes(this.align)) this.align = 'stretch';
  }

  protected override renderReady(): TemplateResult {
    // No role, for the reason Stack gives: the meaning arrives with whatever
    // the host slots in.
    return html`<div class="root" part="root"><slot></slot></div>`;
  }

  // The children's area, as one block.
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span>`;
  }

  /**
   * Both arrival states keep the box the children will occupy.
   *
   * The silhouette and the live indicator are laid OVER that box rather than
   * replacing it or stacking under it (`renderArrivingLayout`), so this
   * surface is the same height in `loading`, `streaming` and `ready` and
   * nothing below it moves as the content arrives.
   */
  protected override renderStateView(kind: SurfaceState): TemplateResult {
    if (kind === 'loading' || kind === 'streaming') {
      return renderArrivingLayout(kind, this.renderReady(), this.renderStateBlock(kind));
    }
    return super.renderStateView(kind);
  }

  // The grid holds arbitrary items, not a value that could mislead by going
  // stale — the last layout received, marked stale, beats an empty grid.
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const GridEntry = defineComponent({
  name: 'Grid',
  tagName: 'aui-grid',
  description:
    'Lay items out in columns that line up with each other — cards, stat tiles, a settings ' +
    'list. Leave columns at "auto" unless you have a reason not to: tracks stay at least min ' +
    'wide and the count follows the container, so the same markup works in a sidebar and on a ' +
    'full page with no breakpoints. Set min to say how narrow a track may get ("sm" 160px ' +
    'through "xl" 420px). Use a fixed count ("2", "3", "4", "6", "12") only when the layout ' +
    'genuinely must not reflow. Set gap to a step on the space scale; it is the only spacing ' +
    'control, so do not put margins on the children. It arranges only — no background, border ' +
    'or padding. Reach for Stack when items flow along one line rather than into aligned ' +
    'columns, and for DataGrid when the point is comparing values down a column of records.',
  props: z.object({
    columns: z
      .literal(GRID_COLUMNS)
      .optional()
      .describe(
        'How many columns: "auto" to let the container decide (the default, and usually the ' +
          'right answer), or a fixed "1", "2", "3", "4", "6" or "12".',
      ),
    gap: z
      .literal(GRID_GAPS)
      .optional()
      .describe(
        'How far apart, as a step on the space scale: "1" (4px) through "6" (32px), or ' +
          '"none". Defaults to "4" (16px).',
      ),
    min: z
      .enum(GRID_MINIMUMS)
      .optional()
      .describe(
        'Narrowest a track may get before the column count drops: "sm" (160px), "md" (240px), ' +
          '"lg" (320px) or "xl" (420px). Defaults to "md". Read only when columns is "auto".',
      ),
    align: z
      .enum(GRID_ALIGNMENTS)
      .optional()
      .describe(
        'Where an item sits within its own track: "start", "center", "end" or "stretch". ' +
          'Defaults to "stretch", which makes every item in a row the same height.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to lay the items out.'),
  }),
  elementProperties: [
    { name: 'columns', kind: 'string' },
    { name: 'gap', kind: 'string' },
    { name: 'min', kind: 'string' },
    { name: 'align', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: { columns: 'auto', gap: '4', min: 'md', align: 'stretch', state: 'ready' },
  },
  render: ({ props, children }) => html`
    <aui-grid
      columns=${String(props.columns ?? 'auto')}
      gap=${String(props.gap ?? '4')}
      min=${String(props.min ?? 'md')}
      align=${String(props.align ?? 'stretch')}
      state=${String(props.state ?? 'ready')}
      >${children('children')}</aui-grid
    >
  `,
});

registerComponent(GridEntry);
