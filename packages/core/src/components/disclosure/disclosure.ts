import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { renderArrivingLayout, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { SURFACE_STATES } from '../../states.js';
import styles from './disclosure.css?inline';

const STATE_COPY = {
  ready: { title: 'Disclosure' },
  loading: { title: 'Loading details' },
  streaming: { title: 'More details are arriving' },
  empty: { title: 'No details available', action: 'Add details' },
  error: { title: 'Could not load details', action: 'Retry' },
  offline: { title: 'Details are unavailable offline', action: 'Reconnect' },
} as const satisfies SurfaceStateCopy;

@customElement('aui-disclosure')
export class Disclosure extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor label: string | null = '';
  @property({ type: Boolean, reflect: true }) accessor open = false;

  private readonly onToggle = (event: Event): void => {
    const details = event.currentTarget;
    if (
      !(details instanceof HTMLDetailsElement) ||
      details !== this.renderRoot.querySelector('details') ||
      details.open === this.open
    ) return;
    this.open = details.open;
    this.dispatchEvent(new CustomEvent('aui-disclosure-toggled', {
      bubbles: true,
      composed: true,
      detail: { open: this.open },
    }));
  };

  protected override renderReady(): TemplateResult {
    const label = this.label?.trim() ?? '';
    return html`<details part="root" .open=${live(this.open)} @toggle=${this.onToggle}>
      <summary part="trigger">${label.length > 0 ? label : 'Details'}</summary>
      <div class="content" part="content"><slot></slot></div>
    </details>`;
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  protected override renderStreaming(): TemplateResult {
    return renderArrivingLayout('streaming', this.renderReady(), this.renderStateBlock('streaming'));
  }
}

export const DisclosureEntry = defineComponent({
  name: 'Disclosure',
  tagName: 'aui-disclosure',
  description: 'Reveal one optional block of inline content under a concise summary. Use it for examples, explanations, or secondary settings that a person can open and close in place.',
  props: z.object({
    label: z.string().trim().min(1).describe('Visible summary, such as Try an example.'),
    open: z.boolean().optional().describe('Whether the details are expanded. Defaults to closed.'),
    state: z.enum(SURFACE_STATES).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'open', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Toggled: {
      browserName: 'aui-disclosure-toggled',
      description: 'The person opened or closed the details.',
      detail: z.object({ open: z.boolean().describe('Whether the details are now shown.') }),
    },
  },
  acceptsChildren: true,
  slots: [],
  parts: ['root', 'trigger', 'content', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { label: 'Try an example', state: 'ready' } },
  render: ({ props, children, dispatch }) => html`<aui-disclosure .label=${props.label}
    .open=${props.open ?? false} .state=${props.state}
    @aui-disclosure-toggled=${(event: CustomEvent<{ open: boolean }>) => {
      if (event.target === event.currentTarget) dispatch?.(event.detail);
    }}
  >${children('children')}</aui-disclosure>`,
});

registerComponent(DisclosureEntry);
