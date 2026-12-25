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
import styles from './center.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this centered area' },
  streaming: {
    title: 'This centered area is still arriving',
    detail: 'More may follow what is already shown.',
  },
  empty: {
    title: 'Nothing to center yet',
    detail: 'This area has no content.',
    action: 'Add something to it',
  },
  error: {
    title: 'Could not center this area',
    detail: 'It arrived asking for a height this component does not offer.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this area was arriving',
    detail: 'What is shown here is the last thing received.',
    action: 'Reconnect',
  },
  ready: { title: 'Centered area' },
} as const satisfies SurfaceStateCopy;

/** Purpose-sized lower bounds, not arbitrary CSS lengths. */
export const CENTER_MIN_HEIGHTS = ['none', 'control', 'panel', 'viewport'] as const;
export type CenterMinHeight = (typeof CENTER_MIN_HEIGHTS)[number];

/**
 * Centers projected content on both axes without painting a surface.
 *
 * `minHeight` names the job the space performs. This keeps generated markup
 * declarative and prevents model-authored CSS lengths from escaping the token
 * system. `inline` changes only the outer formatting context; centering still
 * happens on both axes.
 *
 * Takes data and tokens only — no transport, host handle, or protocol object.
 */
@customElement('aui-center')
export class Center extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Participate in surrounding text or controls instead of claiming a line. */
  @property({ type: Boolean, reflect: true }) accessor inline = false;

  /** Semantic minimum height for the centered area. */
  @property({ type: String, reflect: true, attribute: 'min-height' })
  accessor minHeight: CenterMinHeight = 'none';

  protected override willUpdate(): void {
    if (!CENTER_MIN_HEIGHTS.includes(this.minHeight)) this.minHeight = 'none';
  }

  protected override renderReady(): TemplateResult {
    // Layout carries no meaning of its own. The projected content owns any
    // region, group, status, or landmark semantics it needs.
    return html`<div class="root" part="root"><slot></slot></div>`;
  }

  // The centered area, as one block.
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

  // Centered content is arbitrary, not a value that could mislead by going
  // stale — the last thing received, marked stale, beats an empty area.
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const CenterEntry = defineComponent({
  name: 'Center',
  tagName: 'aui-center',
  description:
    'Center content horizontally and vertically without painting a surface. Use it for a single ' +
    'empty-state illustration, spinner, compact control, or panel body that belongs in the middle ' +
    'of known space. Set minHeight by purpose: "control" for a touch-sized row, "panel" for a ' +
    'substantial region, "viewport" for a full-screen state, or "none" when the parent already ' +
    'provides height. Set inline only when the centered item must remain in a line of text or ' +
    'controls. Use Stack when several items need spacing; Center intentionally adds no gap, padding, ' +
    'background, border, or accessibility role.',
  props: z.object({
    inline: z
      .boolean()
      .optional()
      .describe('Participate inline with surrounding content rather than claiming a full line. Defaults to false.'),
    minHeight: z
      .enum(CENTER_MIN_HEIGHTS)
      .optional()
      .describe(
        'Minimum space to center within: "none", "control", "panel", or "viewport". Defaults to "none".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to show the centered content.'),
  }),
  elementProperties: [
    { name: 'inline', kind: 'boolean' },
    { name: 'minHeight', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { inline: false, minHeight: 'panel', state: 'ready' } },
  render: ({ props, children }) => html`
    <aui-center
      .inline=${Boolean(props.inline)}
      min-height=${String(props.minHeight ?? 'none')}
      state=${String(props.state ?? 'ready')}
      >${children('children')}</aui-center
    >
  `,
});

registerComponent(CenterEntry);
