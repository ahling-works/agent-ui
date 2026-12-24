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
import styles from './wrap.css?inline';

const STATE_COPY = {
  loading: { title: 'Arranging this collection' },
  streaming: { title: 'Items are still arriving', detail: 'New items join the collection as they arrive.' },
  empty: { title: 'No items yet', detail: 'This collection is empty.', action: 'Add the first one' },
  error: {
    title: 'Could not arrange this collection',
    detail: 'The items could not be displayed.',
    action: 'Retry',
  },
  offline: {
    title: 'This collection may be out of date',
    detail: 'Showing the last items received.',
    action: 'Reconnect',
  },
  ready: { title: 'Collection' },
} as const satisfies SurfaceStateCopy;

export const WRAP_GAPS = ['none', '1', '2', '3', '4', '5', '6'] as const;
export type WrapGap = (typeof WRAP_GAPS)[number];

export const WRAP_ALIGNMENTS = ['start', 'center', 'end', 'stretch', 'baseline'] as const;
export type WrapAlignment = (typeof WRAP_ALIGNMENTS)[number];

export const WRAP_JUSTIFICATIONS = ['start', 'center', 'end', 'between', 'around', 'evenly'] as const;
export type WrapJustification = (typeof WRAP_JUSTIFICATIONS)[number];

/**
 * A wrapping row for collections whose items keep their intrinsic width, such
 * as chips, actions, tags, or compact cards. Wrap arranges only; the slotted
 * content supplies its own semantics and appearance.
 */
@customElement('aui-wrap')
export class Wrap extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Space between items and between wrapped lines, named on the token scale. */
  @property({ type: String, reflect: true }) accessor gap: WrapGap = '2';

  /** Alignment of items within each wrapped line. */
  @property({ type: String, reflect: true }) accessor align: WrapAlignment = 'center';

  /** Distribution of spare inline space on each line. */
  @property({ type: String, reflect: true }) accessor justify: WrapJustification = 'start';

  protected override willUpdate(): void {
    if (!WRAP_GAPS.includes(this.gap)) this.gap = '2';
    if (!WRAP_ALIGNMENTS.includes(this.align)) this.align = 'center';
    if (!WRAP_JUSTIFICATIONS.includes(this.justify)) this.justify = 'start';
  }

  protected override renderReady(): TemplateResult {
    // Layout carries no meaning of its own. Hosts may slot a list, toolbar, or
    // group with the semantics appropriate to the content.
    return html`<div class="root" part="root"><slot></slot></div>`;
  }

  // The collection's area, as one block.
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

  // The collection holds arbitrary items, not a value that could mislead by
  // going stale — the last set received, marked stale, beats an empty group.
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const WrapEntry = defineComponent({
  name: 'Wrap',
  tagName: 'aui-wrap',
  description:
    'Arrange intrinsic-width items in a row that continues onto new lines when space runs out. ' +
    'Use it for chips, tags, compact actions, or cards that should pack naturally. Wrap paints ' +
    'nothing and adds no semantic role; the slotted items keep their own appearance and meaning. ' +
    'Use Stack for a single axis that may not wrap, and Grid when columns must line up.',
  props: z.object({
    gap: z
      .literal(WRAP_GAPS)
      .optional()
      .describe(
        'Space between items and wrapped lines: "1" (4px) through "6" (32px), or "none". Defaults to "2" (8px).',
      ),
    align: z
      .enum(WRAP_ALIGNMENTS)
      .optional()
      .describe(
        'How differently sized items align within each line: "start", "center", "end", "stretch", or "baseline". Defaults to "center".',
      ),
    justify: z
      .enum(WRAP_JUSTIFICATIONS)
      .optional()
      .describe(
        'How spare inline space is distributed on each line: "start", "center", "end", "between", "around", or "evenly". Defaults to "start".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to arrange the slotted items.'),
  }),
  elementProperties: [
    { name: 'gap', kind: 'string' },
    { name: 'align', kind: 'string' },
    { name: 'justify', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: { gap: '2', align: 'center', justify: 'start', state: 'ready' },
  },
  render: ({ props, children }) => html`
    <aui-wrap
      gap=${String(props.gap ?? '2')}
      align=${String(props.align ?? 'center')}
      justify=${String(props.justify ?? 'start')}
      state=${String(props.state ?? 'ready')}
      >${children('children')}</aui-wrap
    >
  `,
});

registerComponent(WrapEntry);
