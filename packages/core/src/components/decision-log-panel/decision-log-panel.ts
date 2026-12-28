import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, prose, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './decision-log-panel.css?inline';

const STATE_COPY = workflowStateCopy('Decision log', 'decisions');

@customElement('aui-decision-log-panel')
export class DecisionLogPanel extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const DecisionLogPanelEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'DecisionLogPanel',
  tagName: 'aui-decision-log-panel',
  description:
    'List decisions, each with every field the host sends, such as reason, owner and date. The ' +
    'host keeps the record. For grouping and links to evidence, use DecisionLog.',
  props: workflowProps(
    {
      reason: prose('Why it was decided.'),
    },
    'The decisions in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Decisions',
      subtitle: 'Store opening',
      status: '2 recorded',
      detail: 'Newest first.',
      items: [
        { label: 'Open one week later', reason: 'The floor arrives late.', owner: 'Steering group', date: '2026-03-12' },
        { label: 'Keep the current supplier', owner: 'Procurement', date: '2026-03-03' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-decision-log-panel`),
});

registerComponent(DecisionLogPanelEntry);
