import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './medication-list.css?inline';

const STATE_COPY = workflowStateCopy('Medication list', 'medications');

@customElement('aui-medication-list')
export class MedicationList extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const MedicationListEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'MedicationList',
  tagName: 'aui-medication-list',
  description:
    'List medications, each with every field the host sends, such as dose, route, date and status. ' +
    "Shows exactly what the host sends, in the host's order, and judges none of it. It does not " +
    'check doses or interactions.',
  props: workflowProps(
    {
      dose: figure('The dose with its unit, exactly as prescribed.'),
      route: figure('How it is taken, such as by mouth.'),
      schedule: figure('When it is taken.'),
    },
    'The medications in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Medications',
      subtitle: 'On admission',
      status: 'Not yet reconciled',
      detail: 'As recorded in the referral letter.',
      items: [
        { name: 'Metformin', dose: '500 mg', schedule: 'Twice a day with food', status: 'Continue' },
        { name: 'Ibuprofen', dose: '200 mg', schedule: 'As needed', status: 'Stopped' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-medication-list`),
});

registerComponent(MedicationListEntry);
