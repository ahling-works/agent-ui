import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './work-order-card.css?inline';

const STATE_COPY = workflowStateCopy('Work order', 'work order steps');

@customElement('aui-work-order-card')
export class WorkOrderCard extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const WorkOrderCardEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'WorkOrderCard',
  tagName: 'aui-work-order-card',
  description:
    'Show one work order with its steps, each with its own detail, owner, date and status. The ' +
    'host assigns the order and records progress.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Replace pump seal',
      subtitle: 'Work order 4417',
      status: 'In progress',
      detail: 'Close the inlet valve before starting.',
      items: [
        { label: 'Drain the pump', status: 'Done' },
        { label: 'Fit the new seal', owner: 'Maintenance', status: 'Next' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-work-order-card`),
});

registerComponent(WorkOrderCardEntry);
