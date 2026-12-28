import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './care-plan.css?inline';

const STATE_COPY = workflowStateCopy('Care plan', 'care plan entries');

@customElement('aui-care-plan')
export class CarePlan extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const CarePlanEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'CarePlan',
  tagName: 'aui-care-plan',
  description:
    'List the goals and actions of a care plan, each with its own detail, owner, date and status. ' +
    "Shows exactly what the host sends, in the host's order, and judges none of it. The host " +
    'supplies the plan and saves any change to it.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Care plan',
      subtitle: 'Recovery at home',
      status: 'Active',
      detail: 'Reviewed with the patient on the ward.',
      items: [
        { label: 'Walk 50 metres unaided', owner: 'Physiotherapy', date: '2026-03-20', status: 'In progress' },
        { label: 'Manage own dressing', owner: 'District nursing', status: 'Not started' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-care-plan`),
});

registerComponent(CarePlanEntry);
