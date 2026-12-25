import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { renderArrivingLayout, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { SURFACE_STATES, type SurfaceState } from '../../states.js';
import { stateStyles } from '../../state-styles.js';
import styles from './section.css?inline';

const STATE_COPY = {
  ready: { title: 'Section' },
  loading: { title: 'Loading this section' },
  streaming: { title: 'More content is arriving' },
  empty: { title: 'Nothing in this section yet', action: 'Add content' },
  error: { title: 'Could not load this section', action: 'Retry' },
  offline: { title: 'This section may be out of date', action: 'Reconnect' },
} as const satisfies SurfaceStateCopy;

@customElement('aui-section')
export class Section extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor label: string | null = '';

  protected override renderReady(): TemplateResult {
    const label = this.label?.trim() ?? '';
    return html`<section part="root" aria-label=${label.length > 0 ? label : nothing}><slot></slot></section>`;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span>`;
  }

  protected override renderStateView(kind: SurfaceState): TemplateResult {
    if (kind === 'loading' || kind === 'streaming') {
      return renderArrivingLayout(kind, this.renderReady(), this.renderStateBlock(kind));
    }
    return super.renderStateView(kind);
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const SectionEntry = defineComponent({
  name: 'Section',
  tagName: 'aui-section',
  description: 'Group related catalog components in a native section. Include a Heading to name the content. Give the section a label when it should be a landmark.',
  props: z.object({
    label: limitedText().trim().min(1).max(160).optional().describe('Accessible region name. Omit for a section that does not need to be a navigation landmark.'),
    state: z.enum(SURFACE_STATES).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  slots: [],
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { label: 'Evidence', state: 'ready' } },
  render: ({ props, children }) => html`<aui-section
    .label=${props.label ?? ''}
    .state=${props.state}
  >${children('children')}</aui-section>`,
});

registerComponent(SectionEntry);
