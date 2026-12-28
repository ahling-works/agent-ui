import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceState } from '../../states.js';
import { renderArrivingLayout, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { readText } from '../../workflow/items.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './privilege-banner.css?inline';

const STATE_COPY = workflowStateCopy('Privilege notice', 'notice details');
const DEFAULT_MARKING = 'Privileged and confidential';

const LOCK = html`<svg class="lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11" /></svg>`;

/** A notice that marks material as privileged. The marking is visible in every state. */
@customElement('aui-privilege-banner')
export class PrivilegeBanner extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override renderStatus(): TemplateResult {
    return html`<p class="marking">${LOCK}<strong part="status" dir="auto">${readText(this.status) || DEFAULT_MARKING}</strong></p>`;
  }

  private renderNotice(content: TemplateResult): TemplateResult {
    return html`<div class="root notice" part="root" role="note" aria-label=${this.surfaceName}>
      ${this.renderStatus()}${content}
    </div>`;
  }

  private renderContent(): TemplateResult {
    return html`${this.renderHeading()}${this.renderBody()}`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderNotice(this.renderContent());
  }

  /** Loading keeps the box of the content only, so the marking stays readable above it. */
  private renderArriving(): TemplateResult {
    return this.renderNotice(html`<div class="arriving">
      ${renderArrivingLayout('loading', this.renderContent(), this.renderStateBlock('loading'), true)}
    </div>`);
  }

  /** The base class shows these three states without the marking, so it has to join them. */
  protected override renderStateView(kind: SurfaceState): TemplateResult {
    if (kind === 'loading' && this.reservesReadyBox) return this.renderArriving();
    const view = super.renderStateView(kind);
    return kind === 'loading' || kind === 'empty' || kind === 'error' ? this.renderNotice(view) : view;
  }
}

export const PrivilegeBannerEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'PrivilegeBanner',
  tagName: 'aui-privilege-banner',
  description:
    'Mark material as privileged with a notice that stands apart from lists. Put the exact marking ' +
    'in status. Without one it reads "Privileged and confidential". The marking stays visible in ' +
    'every state. Items name what it covers. It only informs: the host restricts access.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Harbor lease dispute',
      subtitle: 'Matter 2026-014',
      status: 'Attorney-client privileged',
      detail: 'Do not forward outside the legal team.',
      items: [
        { label: 'Advice memo', date: '2026-02-03' },
        { label: 'Interview notes', owner: 'Litigation team' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-privilege-banner`),
});

registerComponent(PrivilegeBannerEntry);
