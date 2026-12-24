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
import styles from './stack.css?inline';

const STATE_COPY = {
  loading: { title: 'Working out how these sit together' },
  streaming: {
    title: 'Still arriving',
    detail: 'More may follow the items already placed here.',
  },
  empty: {
    title: 'Nothing to arrange yet',
    detail: 'This group has no items in it.',
    action: 'Add the first one',
  },
  error: {
    title: 'Could not arrange these',
    detail: 'They arrived along an axis that is neither down the page nor across it.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while these were arriving',
    detail: 'What is arranged here is the last thing received.',
    action: 'Reconnect',
  },
  ready: { title: 'Group' },
} as const satisfies SurfaceStateCopy;

export const STACK_DIRECTIONS = ['column', 'row'] as const;
export type StackDirection = (typeof STACK_DIRECTIONS)[number];

/**
 * The gap scale, as NAMES on the token scale rather than CSS lengths.
 *
 * This is the deliberate constraint that makes the component a design-system
 * part instead of a flexbox passthrough. A free-form `gap` string would let a
 * consumer write `gap="13px"` and step straight off the scale, and it would do
 * so invisibly — nothing downstream could tell an intentional 13px from a
 * typo.
 *
 * It is NOT, today, about generated binding types, and the first version of
 * this comment claimed that it was. Measured 2026-08-19: consumer bindings
 * carry both `ZodEnum` and `ZodString` values as plain strings, so `direction`
 * and `gap` reach non-JavaScript consumers as bare strings and the permitted
 * values survive only in the prop description. Emitting real enums would be a
 * genuine binding-layer improvement. Until then, the closed set is enforced
 * by this library at run time (`willUpdate` below) and by the description the
 * model reads -- not by a generated host-language compiler type.
 *
 * The names are the scale's own (`--aui-space-1` .. `-6`), not t-shirt
 * sizes, because the scale is already numbered and inventing a second
 * vocabulary on top would mean two things to learn and one more mapping to
 * keep true. `none` is spelled out rather than written `0`, so that "no gap"
 * reads as a decision in the markup.
 */
export const STACK_GAPS = ['none', '1', '2', '3', '4', '5', '6'] as const;
export type StackGap = (typeof STACK_GAPS)[number];

export const STACK_ALIGNMENTS = ['start', 'center', 'end', 'stretch', 'baseline'] as const;
export type StackAlignment = (typeof STACK_ALIGNMENTS)[number];

export const STACK_JUSTIFICATIONS = ['start', 'center', 'end', 'between', 'around'] as const;
export type StackJustification = (typeof STACK_JUSTIFICATIONS)[number];

/**
 * One axis of layout: a column of things down the page, or a row of them
 * across it, separated by one value off the space scale.
 *
 * ### Why this exists at all
 *
 * Measured 2026-08-19, this library shipped 49 components and NO way to place
 * two of them next to each other. Fourteen accepted children, and every one of
 * those is a container with a purpose — a Card, a Dialog, a set of Tabs — not
 * a tool for composition. The practical consequence is one this repo has
 * already paid for: a consumer who cannot express "these two, side by side,
 * 16px apart" writes their own flexbox in their own stylesheet, and once they
 * are writing layout CSS anyway the next component is cheaper to hand-roll
 * than to adopt. `wagonworks-installer` hand-rolled its own toggle in ten
 * files while `toggle` was shipping.
 *
 * ### Why the slot has `display: contents`
 *
 * This is the whole mechanism, and it is not obvious. A layout component in
 * the shadow DOM has a problem an ordinary `<div>` does not: the children it
 * must arrange live in the LIGHT DOM, while the flex container lives in the
 * shadow root. A slotted node keeps its light-DOM parent for inheritance but
 * takes its layout box from where the `<slot>` sits — so the `<slot>` element
 * is the flex item, and every child inside it collapses into that single box.
 * One flex item, no gaps, the layout silently absent.
 *
 * `display: contents` on the `<slot>` removes the slot's own box and promotes
 * its assigned nodes to children of the flex container, which is what lets
 * `gap` reach them. Nothing here works without it, so it is pinned by a test
 * rather than left to be rediscovered.
 *
 * ### What it deliberately does not do
 *
 * No padding, no background, no border. Those belong to whatever the stack is
 * INSIDE — a Card, a Container, a SurfaceShell — and a component that both
 * arranges its children and decorates itself is two components that then have
 * to be configured together. Reach for `Box` when a group needs its own
 * surface.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-stack')
export class Stack extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Which way the items run: down the page, or across it. */
  @property({ type: String, reflect: true }) accessor direction: StackDirection = 'column';

  /** How far apart, named on the space scale. */
  @property({ type: String, reflect: true }) accessor gap: StackGap = '4';

  /** Where items sit across the axis they do NOT run along. */
  @property({ type: String, reflect: true }) accessor align: StackAlignment = 'stretch';

  /** How spare room along the running axis is shared out. */
  @property({ type: String, reflect: true }) accessor justify: StackJustification = 'start';

  /** Whether a row that runs out of room continues onto another line. */
  @property({ type: Boolean, reflect: true }) accessor wrap = false;

  protected override willUpdate(): void {
    // Every one of these drives an attribute selector in the stylesheet, so an
    // unrecognised value matches no rule and falls back to the browser's
    // default rather than the library's. That failure is invisible in a
    // screenshot: `direction="vertical"` — the word a consumer is likeliest to
    // reach for, since it is not the flex vocabulary — would match nothing,
    // lay out as the CSS initial `row`, and read as a deliberate design.
    // Normalising here means a wrong value renders the DOCUMENTED default
    // instead of a silent third behaviour. Lit permits reactive properties to
    // be corrected in `willUpdate` without scheduling another update.
    if (!STACK_DIRECTIONS.includes(this.direction)) this.direction = 'column';
    if (!STACK_GAPS.includes(this.gap)) this.gap = '4';
    if (!STACK_ALIGNMENTS.includes(this.align)) this.align = 'stretch';
    if (!STACK_JUSTIFICATIONS.includes(this.justify)) this.justify = 'start';
  }

  protected override renderReady(): TemplateResult {
    // No ARIA role, deliberately. A stack is a box that arranges what it is
    // handed; it carries no meaning a screen reader should announce, and
    // `role="group"` would put an unnamed group into the accessibility tree at
    // every level of every page. The MEANING belongs to what the host slots in
    // — a list, a toolbar, a form — which arrives carrying its own.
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

  // The group holds arbitrary items, not a value that could mislead by going
  // stale — the last arrangement received, marked stale, beats an empty group.
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const StackEntry = defineComponent({
  name: 'Stack',
  tagName: 'aui-stack',
  description:
    'Place things along one axis with even space between them — the layout primitive to ' +
    'reach for before writing any CSS of your own. Use direction "column" for things stacked ' +
    'down the page and "row" for things side by side. Set gap to a step on the space scale ' +
    '("1" tightest through "6" loosest, or "none"); it is the ONLY spacing control here, so ' +
    'do not put margins on the children. Use align for where items sit across the other axis ' +
    'and justify for how spare room along the running axis is shared out. Set wrap on a row ' +
    'that should continue onto another line rather than squeeze. It arranges only: it draws ' +
    'no background, border or padding, so put it inside a Card or a Box when the group needs ' +
    'a surface of its own. Reach for Grid instead when items belong in aligned columns rather ' +
    'than one flowing line.',
  props: z.object({
    direction: z
      .enum(STACK_DIRECTIONS)
      .optional()
      .describe(
        'Which way the items run: "column" down the page, "row" across it. Defaults to ' +
          '"column".',
      ),
    gap: z
      .literal(STACK_GAPS)
      .optional()
      .describe(
        'How far apart, as a step on the space scale: "1" (4px) through "6" (32px), or ' +
          '"none". Defaults to "4" (16px). Every step tracks density, so a compact surface ' +
          'tightens all of them at once.',
      ),
    align: z
      .enum(STACK_ALIGNMENTS)
      .optional()
      .describe(
        'Where items sit across the axis they do not run along: "start", "center", "end", ' +
          '"stretch" or "baseline". Defaults to "stretch", which makes a column of items the ' +
          'same width as each other.',
      ),
    justify: z
      .enum(STACK_JUSTIFICATIONS)
      .optional()
      .describe(
        'How spare room along the running axis is shared out: "start", "center", "end", ' +
          '"between" or "around". Defaults to "start". Use "between" to push the last item of ' +
          'a row out to the far edge.',
      ),
    wrap: z
      .boolean()
      .optional()
      .describe(
        'Whether a row that runs out of room continues onto another line instead of squeezing ' +
          'its items. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to arrange the items themselves.'),
  }),
  elementProperties: [
    { name: 'direction', kind: 'string' },
    { name: 'gap', kind: 'string' },
    { name: 'align', kind: 'string' },
    { name: 'justify', kind: 'string' },
    { name: 'wrap', kind: 'boolean' },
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
      justify: 'start',
      wrap: true,
      state: 'ready',
    },
  },
  render: ({ props, children }) => html`
    <aui-stack
      direction=${String(props.direction ?? 'column')}
      gap=${String(props.gap ?? '4')}
      align=${String(props.align ?? 'stretch')}
      justify=${String(props.justify ?? 'start')}
      ?wrap=${Boolean(props.wrap)}
      state=${String(props.state ?? 'ready')}
      >${children('children')}</aui-stack
    >
  `,
});

registerComponent(StackEntry);
