import { html, css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import styles from './spacer.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this space' },
  streaming: {
    title: 'This space is still being placed',
    detail: 'The surrounding layout may change as more arrives.',
  },
  empty: {
    title: 'No space is needed here',
    detail: 'There is nothing on either side to separate yet.',
    action: 'Add surrounding content',
  },
  error: {
    title: 'Could not place this space',
    detail: 'It arrived with a size or direction this component does not offer.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this space was being placed',
    detail: 'The surrounding layout is the last one received.',
    action: 'Reconnect',
  },
  ready: { title: 'Space' },
} as const satisfies SurfaceStateCopy;

/** Physical axes keep the spacer predictable in both row and column layouts. */
export const SPACER_AXES = ['inline', 'block'] as const;
export type SpacerAxis = (typeof SPACER_AXES)[number];

/** Closed token-scale sizes; arbitrary CSS lengths never enter generated markup. */
export const SPACER_SIZES = ['none', '1', '2', '3', '4', '5', '6'] as const;
export type SpacerSize = (typeof SPACER_SIZES)[number];

/**
 * An intentionally empty flex item that either reserves token-sized space or
 * absorbs remaining room. It carries no content or semantics of its own.
 */
@customElement('aui-spacer')
export class Spacer extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override get announcesStateTransitions(): boolean {
    return false;
  }

  /** The physical dimension in which the spacer reserves room. */
  @property({ type: String, reflect: true }) accessor axis: SpacerAxis = 'inline';

  /** Minimum room reserved on the selected axis, from the space token scale. */
  @property({ type: String, reflect: true }) accessor size: SpacerSize = 'none';

  /** Whether the spacer absorbs spare room in a surrounding flex layout. */
  @property({ type: Boolean, reflect: true }) accessor grow = true;

  protected override willUpdate(): void {
    if (!SPACER_AXES.includes(this.axis)) this.axis = 'inline';
    if (!SPACER_SIZES.includes(this.size)) this.size = 'none';
  }

  protected override renderReady(): TemplateResult {
    // Empty layout geometry must never become a stop in the accessibility tree.
    return html`<span class="root" part="root" aria-hidden="true"></span>`;
  }

  override render(): TemplateResult {
    // A spacer is structural even while its surrounding generated surface is
    // loading or offline. Replacing it with prose would reflow that surface
    // and turn intentionally empty geometry into an accessibility stop.
    return this.renderSurface(html`
      <span class="root" part="root" aria-hidden="true"></span>
      <span part="state" data-kind=${this.stateKind} hidden></span>
    `);
  }
}

export const SpacerEntry = defineComponent({
  name: 'Spacer',
  tagName: 'aui-spacer',
  description:
    'Reserve or absorb empty room between items in Flex, Stack, or another flex layout without ' +
    'adding visual or accessibility semantics. Leave grow on to push later items to the far edge; ' +
    'turn it off for a fixed token-sized gap. Set axis to "inline" in a row and "block" in a ' +
    'column. Size is constrained to the shared space scale, so use Stack gap for repeated even ' +
    'spacing and Spacer only when one deliberate stretch or break is needed.',
  props: z.object({
    axis: z
      .enum(SPACER_AXES)
      .optional()
      .describe(
        'Dimension in which space is reserved: "inline" for a row or "block" for a column. Defaults to "inline".',
      ),
    size: z
      .literal(SPACER_SIZES)
      .optional()
      .describe(
        'Minimum reserved space: "none", or token step "1" (4px) through "6" (32px). Defaults to "none".',
      ),
    grow: z
      .boolean()
      .optional()
      .describe(
        'Whether to absorb available room in a surrounding flex layout. Defaults to true; set false for fixed space.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" for the empty layout item.'),
  }),
  elementProperties: [
    { name: 'axis', kind: 'string' },
    { name: 'size', kind: 'string' },
    { name: 'grow', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'state'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { axis: 'block', size: '4', grow: false, state: 'ready' } },
  render: ({ props }) => html`
    <aui-spacer
      axis=${String(props.axis ?? 'inline')}
      size=${String(props.size ?? 'none')}
      ?grow=${Boolean(props.grow ?? true)}
      state=${String(props.state ?? 'ready')}
    ></aui-spacer>
  `,
});

registerComponent(SpacerEntry);
