import { css, html, unsafeCSS, type TemplateResult } from 'lit';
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
import styles from './simple-grid.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this layout' },
  streaming: {
    title: 'Items are still arriving',
    detail: 'New items join the grid as they arrive.',
  },
  empty: {
    title: 'No items yet',
    detail: 'This grid is empty.',
    action: 'Add the first one',
  },
  error: {
    title: 'Could not arrange these items',
    detail: 'The grid could not be displayed.',
    action: 'Retry',
  },
  offline: {
    title: 'This grid may be out of date',
    detail: 'Showing the last items received.',
    action: 'Reconnect',
  },
  ready: { title: 'Grid' },
} as const satisfies SurfaceStateCopy;

export const SIMPLE_GRID_COLUMNS = ['auto-fit', '1', '2', '3', '4'] as const;
export type SimpleGridColumns = (typeof SIMPLE_GRID_COLUMNS)[number];

export const SIMPLE_GRID_GAPS = ['none', '1', '2', '3', '4', '5', '6'] as const;
export type SimpleGridGap = (typeof SIMPLE_GRID_GAPS)[number];

/**
 * A deliberately small responsive grid for repeatable cards, tiles, and
 * fields. It arranges slotted children without adding visual or list semantics.
 */
@customElement('aui-simple-grid')
export class SimpleGrid extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** A fixed count from one to four, or a container-responsive auto-fit grid. */
  @property({ type: String, reflect: true }) accessor columns: SimpleGridColumns = 'auto-fit';

  /** Space between tracks, constrained to the shared spacing-token scale. */
  @property({ type: String, reflect: true }) accessor gap: SimpleGridGap = '4';

  protected override willUpdate(): void {
    if (!SIMPLE_GRID_COLUMNS.includes(this.columns)) this.columns = 'auto-fit';
    if (!SIMPLE_GRID_GAPS.includes(this.gap)) this.gap = '4';
  }

  protected override renderReady(): TemplateResult {
    return html`<div class="root" part="root"><slot></slot></div>`;
  }

  // The tiles' area, as one block.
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

  // The grid holds arbitrary tiles, not a value that could mislead by going
  // stale — the last set received, marked stale, beats an empty grid.
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const SimpleGridEntry = defineComponent({
  name: 'SimpleGrid',
  tagName: 'aui-simple-grid',
  description:
    'Arrange repeatable cards, tiles, or fields in a small responsive grid. Use "auto-fit" ' +
    'for a layout that follows its container, including narrow embedded hosts, or choose a ' +
    'fixed count from "1" through "4" when the composition requires it. SimpleGrid only ' +
    'arranges content: slotted children retain their own appearance and semantics.',
  props: z.object({
    columns: z
      .literal(SIMPLE_GRID_COLUMNS)
      .optional()
      .describe(
        'Column strategy: "auto-fit" (the responsive default), or a fixed "1", "2", "3", or "4" columns.',
      ),
    gap: z
      .literal(SIMPLE_GRID_GAPS)
      .optional()
      .describe(
        'Space between rows and columns: "1" (4px) through "6" (32px), or "none". Defaults to "4" (16px).',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to arrange the slotted items.'),
  }),
  elementProperties: [
    { name: 'columns', kind: 'string' },
    { name: 'gap', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: { columns: 'auto-fit', gap: '4', state: 'ready' },
  },
  render: ({ props, children }) => html`
    <aui-simple-grid
      columns=${String(props.columns ?? 'auto-fit')}
      gap=${String(props.gap ?? '4')}
      state=${String(props.state ?? 'ready')}
      >${children('children')}</aui-simple-grid
    >
  `,
});

registerComponent(SimpleGridEntry);
