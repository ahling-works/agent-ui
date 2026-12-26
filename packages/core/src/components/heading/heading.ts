import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { html as staticHtml } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { DEFAULT_HEADING_LEVEL, HEADING_LEVELS, headingTag, type HeadingLevel } from '../../heading-level.js';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { SURFACE_STATES, type SurfaceState } from '../../states.js';
import { stateStyles } from '../../state-styles.js';
import styles from './heading.css?inline';

const RANKS = ['page', 'section', 'subsection'] as const;
type HeadingRank = (typeof RANKS)[number];

const STATE_COPY = {
  ready: { title: 'Heading' },
  loading: { title: 'Loading the heading' },
  streaming: { title: 'The heading is still arriving' },
  empty: { title: 'No heading yet', action: 'Add a heading' },
  error: { title: 'Could not show the heading', action: 'Retry' },
  offline: { title: 'The heading may be out of date', action: 'Reconnect' },
} as const satisfies SurfaceStateCopy;

@customElement('aui-heading')
export class Heading extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor text: string | null = '';
  @property({ type: String, attribute: 'heading-level' }) accessor headingLevel: HeadingLevel = DEFAULT_HEADING_LEVEL;
  @property({ type: String, reflect: true }) accessor rank: HeadingRank = 'section';

  protected override get stateKind(): SurfaceState {
    return this.requireNonBlank(super.stateKind, this.text ?? '');
  }

  /** With nothing to keep the size of, the state stands alone. */
  protected override get reservesReadyBox(): boolean {
    return Boolean(this.text?.trim());
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return Boolean(this.text?.trim());
  }

  protected override renderReady(): TemplateResult {
    const tag = headingTag(this.headingLevel);
    return staticHtml`<${tag} part="root" dir="auto">${this.text}</${tag}>`;
  }
}

export const HeadingEntry = defineComponent({
  name: 'Heading',
  tagName: 'aui-heading',
  description: 'Name the content that follows with a native heading. Set headingLevel for the surrounding document outline, and rank for the visual hierarchy. Use PageHeader for a full page header with supporting information.',
  props: z.object({
    text: limitedText().trim().min(1).max(512).describe('The words that name the content that follows.'),
    headingLevel: z.enum(HEADING_LEVELS).optional().describe('Native heading level from h1 to h6. Defaults to h2.'),
    rank: z.enum(RANKS).optional().describe('Visual rank independently of the heading level. Defaults to section.'),
    state: z.enum(SURFACE_STATES).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'text', kind: 'string' },
    { name: 'headingLevel', kind: 'string' },
    { name: 'rank', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { text: 'Account activity', headingLevel: 'h3', rank: 'section', state: 'ready' } },
  render: ({ props }) => html`<aui-heading
    .text=${props.text}
    .headingLevel=${props.headingLevel ?? DEFAULT_HEADING_LEVEL}
    .rank=${props.rank ?? 'section'}
    .state=${props.state}
  ></aui-heading>`,
});

registerComponent(HeadingEntry);
