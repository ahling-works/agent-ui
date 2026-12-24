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
import styles from './container.css?inline';

const STATE_COPY = {
  loading: { title: 'Working out how wide this page runs' },
  streaming: {
    title: 'The page is still arriving',
    detail: 'More may follow what is already here.',
  },
  empty: {
    title: 'Nothing on this page yet',
    detail: 'This container holds no content.',
    action: 'Add something to it',
  },
  error: {
    title: 'Could not set this page width',
    detail: 'It arrived asking for a width this container does not offer.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while the page was arriving',
    detail: 'What is here is the last thing received.',
    action: 'Reconnect',
  },
  ready: { title: 'Page' },
} as const satisfies SurfaceStateCopy;

/**
 * Page widths.
 *
 * `prose` is the one that is not a layout decision. It is `68ch` — a measure
 * derived from the font rather than the monitor — because a line much past
 * about 75 characters costs the reader the return sweep at the end of it. Every
 * other value is a round `rem` because those ARE layout decisions, about how
 * much of a wide screen an application surface should claim.
 */
export const CONTAINER_WIDTHS = ['prose', 'sm', 'md', 'lg', 'xl', 'full'] as const;
export type ContainerWidth = (typeof CONTAINER_WIDTHS)[number];

export const CONTAINER_GUTTERS = ['none', 'sm', 'md', 'lg'] as const;
export type ContainerGutter = (typeof CONTAINER_GUTTERS)[number];

/**
 * The one element that decides how wide a page runs, and keeps it off the
 * viewport edge.
 *
 * ### Why this is a component and not a utility class
 *
 * Page width is the single decision most often made in the wrong place. Left
 * to each surface, it ends up expressed as a `max-width` on some div deep in a
 * feature, and the next page picks a different number — so the application
 * reads as several applications. Naming it once, here, is what makes "the
 * settings page and the conversation page are the same width" a fact rather
 * than a coincidence that survives until someone edits either file.
 *
 * ### Why the gutter is the only thing it paints
 *
 * It is not decoration: without it, content touches the glass on a phone.
 * `padding-inline` only — the vertical rhythm belongs to whatever `Stack` sits
 * inside, and a container that also set vertical padding would be fighting it.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-container')
export class Container extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** How wide the content may run before it stops growing. */
  @property({ type: String, reflect: true }) accessor width: ContainerWidth = 'lg';

  /** How far the content stays off the viewport edge. */
  @property({ type: String, reflect: true }) accessor gutter: ContainerGutter = 'md';

  protected override willUpdate(): void {
    // Same reasoning as Stack. The likely mistake here is a raw CSS length —
    // `width="1200px"` — which matches no selector and silently renders the
    // CSS default of `72rem`, a width nobody chose.
    if (!CONTAINER_WIDTHS.includes(this.width)) this.width = 'lg';
    if (!CONTAINER_GUTTERS.includes(this.gutter)) this.gutter = 'md';
  }

  protected override renderReady(): TemplateResult {
    // No landmark role. `main`, `nav` and the rest describe what a REGION is
    // for, and this element does not know — it is width, not meaning. A
    // container that announced itself as `main` would put several mains on any
    // page that used it twice.
    return html`<div class="root" part="root"><slot></slot></div>`;
  }

  // The page's content area, as one block.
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

  // The page holds arbitrary content, not a value that could mislead by
  // going stale — the last thing received, marked stale, beats a blank page.
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const ContainerEntry = defineComponent({
  name: 'Container',
  tagName: 'aui-container',
  description:
    'Decide how wide a page runs and keep it off the screen edge — put one at the top of ' +
    'every page and let everything else size itself inside it. Use width "prose" for anything ' +
    'that is mostly read, which holds the line to a comfortable measure; "sm" through "xl" for ' +
    'application surfaces; "full" only when the content genuinely spans the screen, like a ' +
    'board or a canvas. Use gutter for how far content stays off the edge on a phone. It sets ' +
    'width only: no background, no border, and no vertical spacing — put a Stack inside for ' +
    'that. Do not nest one inside another; the inner one wins and the outer becomes a lie.',
  props: z.object({
    width: z
      .enum(CONTAINER_WIDTHS)
      .optional()
      .describe(
        'How wide the content may run: "prose" for a comfortable reading measure, "sm", "md", ' +
          '"lg" or "xl" for application surfaces, "full" for no limit. Defaults to "lg".',
      ),
    gutter: z
      .enum(CONTAINER_GUTTERS)
      .optional()
      .describe(
        'How far content stays off the screen edge: "none", "sm", "md" or "lg". Defaults to ' +
          '"md". Leave it on unless something else already provides the inset.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to show the page itself.'),
  }),
  elementProperties: [
    { name: 'width', kind: 'string' },
    { name: 'gutter', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { width: 'lg', gutter: 'md', state: 'ready' } },
  render: ({ props, children }) => html`
    <aui-container
      width=${String(props.width ?? 'lg')}
      gutter=${String(props.gutter ?? 'md')}
      state=${String(props.state ?? 'ready')}
      >${children('children')}</aui-container
    >
  `,
});

registerComponent(ContainerEntry);
