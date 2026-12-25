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
import styles from './box.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this area' },
  streaming: {
    title: 'What sits here is still arriving',
    detail: 'More may follow what is already shown.',
  },
  empty: {
    title: 'Nothing in this area yet',
    detail: 'This box holds no content.',
    action: 'Add something to it',
  },
  error: {
    title: 'Could not draw this area',
    detail: 'It arrived asking for a surface this box does not offer.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this was arriving',
    detail: 'What is shown here is the last thing received.',
    action: 'Reconnect',
  },
  ready: { title: 'Area' },
} as const satisfies SurfaceStateCopy;

export const BOX_PADS = ['none', '1', '2', '3', '4', '5', '6'] as const;
export type BoxPad = (typeof BOX_PADS)[number];

/**
 * Surfaces named for the ROLE they play, not the colour they happen to be.
 *
 * `raised` rather than `#0b1521`, so a theme moves every raised surface in the
 * product at once and a consumer never encodes one theme's palette into their
 * markup. This is the same reason the token layer exists at all; a `Box` that
 * accepted a colour would be a hole straight through it.
 */
export const BOX_SURFACES = ['none', 'base', 'raised', 'soft', 'strong'] as const;
export type BoxSurface = (typeof BOX_SURFACES)[number];

export const BOX_RADII = ['none', 'sm', 'md', 'lg'] as const;
export type BoxRadius = (typeof BOX_RADII)[number];

/**
 * A surface with padding: the piece that paints, so that `Stack` and `Grid`
 * never have to.
 *
 * ### Why this is separate from Stack
 *
 * The tempting move is one component that both arranges its children and
 * decorates itself, since most real groups want both. It is the wrong move,
 * and predictably so: every prop then has to be understood in combination with
 * every other, the component grows a variant for each pairing, and the thing
 * nobody can do is the simple one — arrange without painting, or paint without
 * arranging. Keeping them apart means `Box` wrapping a `Stack` reads exactly
 * as what it is, and either can be used alone.
 *
 * ### Why there is no colour prop
 *
 * `surface` takes a role — `raised`, `soft` — and never a value. A `Box` that
 * accepted `#0b1521` would let one theme's palette into a consumer's markup,
 * where no theme switch can ever reach it again. That is precisely the failure
 * the token layer exists to prevent, so the escape hatch is not offered here.
 * A surface genuinely outside the set is a token, added to the scale.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-box')
export class Box extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Room between the edge and the contents, named on the space scale. */
  @property({ type: String, reflect: true }) accessor pad: BoxPad = '4';

  /** Which surface role this area paints. */
  @property({ type: String, reflect: true }) accessor surface: BoxSurface = 'none';

  /** How rounded the corners are. */
  @property({ type: String, reflect: true }) accessor radius: BoxRadius = 'md';

  /** Whether a hairline is drawn around it. */
  @property({ type: Boolean, reflect: true }) accessor bordered = false;

  protected override willUpdate(): void {
    // Same reasoning as Stack. `surface` is the one most likely to be got
    // wrong, because a consumer reaches for a colour word — "dark", "grey" —
    // and gets a transparent box that looks deliberate.
    if (!BOX_PADS.includes(this.pad)) this.pad = '4';
    if (!BOX_SURFACES.includes(this.surface)) this.surface = 'none';
    if (!BOX_RADII.includes(this.radius)) this.radius = 'md';
  }

  protected override renderReady(): TemplateResult {
    return html`<div class="root" part="root"><slot></slot></div>`;
  }

  // The children's area, as one block — a box holds whatever it is given, not
  // a known number of known-shaped things.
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

  // A box holds arbitrary content, not a value that could mislead by going
  // stale — the last thing received, marked stale, beats an empty area.
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const BoxEntry = defineComponent({
  name: 'Box',
  tagName: 'aui-box',
  description:
    'Give an area its own surface: padding, and optionally a background, a hairline and ' +
    'rounded corners. Use it to wrap a Stack or a Grid when the group needs to sit on ' +
    'something — those two arrange but never paint, and this paints but never arranges, so ' +
    'they are used together. Set surface by role ("raised" for a panel that lifts off the ' +
    'page, "soft" for a quiet tint, "strong" for the firmest, "base" to match the page, "none" for no fill) and never by ' +
    'colour; the theme owns colour. Set pad to a step on the space scale. Reach for Card ' +
    'instead when the area is a titled block a person reads as one thing — a Card has a ' +
    'heading and can be opened; a Box is just a surface.',
  props: z.object({
    pad: z
      .literal(BOX_PADS)
      .optional()
      .describe(
        'Room between the edge and the contents, as a step on the space scale: "1" (4px) ' +
          'through "6" (32px), or "none". Defaults to "4" (16px).',
      ),
    surface: z
      .enum(BOX_SURFACES)
      .optional()
      .describe(
        'Which surface role this area paints: "none" (transparent, the default), "base" to ' +
          'match the page, "raised" for a panel that lifts off it, "soft" for a quiet tint, "strong" for the firmest. Always ' +
          'a role, never a colour.',
      ),
    radius: z
      .enum(BOX_RADII)
      .optional()
      .describe('How rounded the corners are: "none", "sm", "md" or "lg". Defaults to "md".'),
    bordered: z
      .boolean()
      .optional()
      .describe(
        'Whether a hairline is drawn around the area. Defaults to false. Use it instead of a ' +
          'raised surface where the page is already busy.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to show the contents.'),
  }),
  elementProperties: [
    { name: 'pad', kind: 'string' },
    { name: 'surface', kind: 'string' },
    { name: 'radius', kind: 'string' },
    { name: 'bordered', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: { pad: '4', surface: 'raised', radius: 'md', bordered: true, state: 'ready' },
  },
  render: ({ props, children }) => html`
    <aui-box
      pad=${String(props.pad ?? '4')}
      surface=${String(props.surface ?? 'none')}
      radius=${String(props.radius ?? 'md')}
      ?bordered=${Boolean(props.bordered)}
      state=${String(props.state ?? 'ready')}
      >${children('children')}</aui-box
    >
  `,
});

registerComponent(BoxEntry);
