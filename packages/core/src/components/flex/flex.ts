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
import styles from './flex.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this flexible group' },
  streaming: {
    title: 'This group is still arriving',
    detail: 'More items may join those already placed here.',
  },
  empty: {
    title: 'Nothing in this group yet',
    detail: 'There are no items to arrange.',
    action: 'Add the first item',
  },
  error: {
    title: 'Could not arrange this group',
    detail: 'Its layout settings were not understood.',
    action: 'Retry',
  },
  offline: {
    title: 'Connection lost while this group was arriving',
    detail: 'The items shown are the last ones received.',
    action: 'Reconnect',
  },
  ready: { title: 'Flexible group' },
} as const satisfies SurfaceStateCopy;

export const FLEX_DIRECTIONS = ['row', 'row-reverse', 'column', 'column-reverse'] as const;
export type FlexDirection = (typeof FLEX_DIRECTIONS)[number];

export const FLEX_GAPS = ['none', '1', '2', '3', '4', '5', '6'] as const;
export type FlexGap = (typeof FLEX_GAPS)[number];

export const FLEX_ALIGNMENTS = ['start', 'center', 'end', 'stretch', 'baseline'] as const;
export type FlexAlignment = (typeof FLEX_ALIGNMENTS)[number];

export const FLEX_JUSTIFICATIONS = [
  'start',
  'center',
  'end',
  'between',
  'around',
  'evenly',
] as const;
export type FlexJustification = (typeof FLEX_JUSTIFICATIONS)[number];

export const FLEX_WRAPS = ['nowrap', 'wrap', 'wrap-reverse'] as const;
export type FlexWrap = (typeof FLEX_WRAPS)[number];

/**
 * A closed, token-backed flexbox primitive for groups whose items size
 * themselves. It exposes the useful flex vocabulary without accepting raw CSS.
 *
 * Flex paints nothing and adds no accessibility semantics. The host supplies
 * meaning through its children; this element only controls their geometry.
 * Wrapping, logical sizing and a zero minimum inline size keep it safe in
 * narrow or embedded hosts without introducing application breakpoints.
 */
@customElement('aui-flex')
export class Flex extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Direction in which items flow. */
  @property({ type: String, reflect: true }) accessor direction: FlexDirection = 'row';

  /** Space between items, named on the shared spacing scale. */
  @property({ type: String, reflect: true }) accessor gap: FlexGap = '3';

  /** Alignment across the cross axis. */
  @property({ type: String, reflect: true }) accessor align: FlexAlignment = 'stretch';

  /** Distribution along the main axis. */
  @property({ type: String, reflect: true }) accessor justify: FlexJustification = 'start';

  /** Whether and in which direction items continue onto another line. */
  @property({ type: String, reflect: true }) accessor wrap: FlexWrap = 'nowrap';

  protected override willUpdate(): void {
    // Each value selects a concrete CSS rule. Normalising invalid model output
    // prevents an unmatched attribute from silently falling through to a
    // browser default that differs from this component's contract.
    if (!FLEX_DIRECTIONS.includes(this.direction)) this.direction = 'row';
    if (!FLEX_GAPS.includes(this.gap)) this.gap = '3';
    if (!FLEX_ALIGNMENTS.includes(this.align)) this.align = 'stretch';
    if (!FLEX_JUSTIFICATIONS.includes(this.justify)) this.justify = 'start';
    if (!FLEX_WRAPS.includes(this.wrap)) this.wrap = 'nowrap';
  }

  protected override renderReady(): TemplateResult {
    return html`<div class="root" part="root"><slot></slot></div>`;
  }

  // The children's area, as one block — the items themselves are unknown in
  // shape and count until they arrive.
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

  // The group holds arbitrary items, not a value that could mislead by going
  // stale — the last arrangement received, marked stale, beats an empty group.
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const FlexEntry = defineComponent({
  name: 'Flex',
  tagName: 'aui-flex',
  description:
    'Arrange self-sized children with a constrained flex layout. Flex defaults to a row and ' +
    'paints no surface. Choose direction, alignment and distribution from the closed values; ' +
    'use wrap when a row must remain safe in a narrow host, and gap for token-scaled spacing. ' +
    'Use Stack for the simpler vertical-content default and Grid when rows must share aligned ' +
    'columns. The component accepts no raw CSS lengths or flexbox escape hatches.',
  props: z.object({
    direction: z
      .enum(FLEX_DIRECTIONS)
      .optional()
      .describe(
        'Item flow: "row" (default), "row-reverse", "column", or "column-reverse".',
      ),
    gap: z
      .literal(FLEX_GAPS)
      .optional()
      .describe(
        'Token-scaled space between items: "none", or "1" (4px) through "6" (32px). ' +
          'Defaults to "3" (12px).',
      ),
    align: z
      .enum(FLEX_ALIGNMENTS)
      .optional()
      .describe(
        'Cross-axis alignment: "start", "center", "end", "stretch" (default), or "baseline".',
      ),
    justify: z
      .enum(FLEX_JUSTIFICATIONS)
      .optional()
      .describe(
        'Main-axis distribution: "start" (default), "center", "end", "between", "around", ' +
          'or "evenly".',
      ),
    wrap: z
      .enum(FLEX_WRAPS)
      .optional()
      .describe(
        'Line wrapping: "nowrap" (default), "wrap", or "wrap-reverse". Prefer "wrap" for ' +
          'rows that can appear in narrow or embedded hosts.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Designed state to render. Use "ready" to show and arrange children.'),
  }),
  elementProperties: [
    { name: 'direction', kind: 'string' },
    { name: 'gap', kind: 'string' },
    { name: 'align', kind: 'string' },
    { name: 'justify', kind: 'string' },
    { name: 'wrap', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      direction: 'row',
      gap: '3',
      align: 'center',
      justify: 'between',
      wrap: 'wrap',
      state: 'ready',
    },
  },
  render: ({ props, children }) => html`
    <aui-flex
      direction=${String(props.direction ?? 'row')}
      gap=${String(props.gap ?? '3')}
      align=${String(props.align ?? 'stretch')}
      justify=${String(props.justify ?? 'start')}
      wrap=${String(props.wrap ?? 'nowrap')}
      state=${String(props.state ?? 'ready')}
      >${children('children')}</aui-flex
    >
  `,
});

registerComponent(FlexEntry);
