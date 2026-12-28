import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { readText } from '../../workflow/items.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './risk-badge.css?inline';

const STATE_COPY = workflowStateCopy('Risk', 'risk factors');

/** One risk level in words, named as a risk level, with its reasons below. */
@customElement('aui-risk-badge')
export class RiskBadge extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override renderStatus(): TemplateResult {
    const level = readText(this.status) || 'Not given';
    return html`<p class="risk"><span class="risk-name">Risk level:</span> <strong class="risk-level" part="status" dir="auto">${level}</strong></p>`;
  }
}

export const RiskBadgeEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'RiskBadge',
  tagName: 'aui-risk-badge',
  description:
    'Show one risk level as a labelled badge, with its reasons below. Put the level in status, in ' +
    'the words to show, such as "High". The host decides the level. The badge never colors it.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'New supplier',
      subtitle: 'Payment terms',
      status: 'High',
      detail: 'The supplier asked for full payment in advance.',
      items: [
        { label: 'No trading history', owner: 'Procurement' },
        { label: 'Bank details changed', date: '2026-03-10' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-risk-badge`),
});

registerComponent(RiskBadgeEntry);
