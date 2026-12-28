import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './patient-summary.css?inline';

const STATE_COPY = workflowStateCopy('Patient summary', 'patient details');

@customElement('aui-patient-summary')
export class PatientSummary extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const PatientSummaryEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'PatientSummary',
  tagName: 'aui-patient-summary',
  description:
    'List the facts a care team needs about one patient, each with its own detail, owner, date and ' +
    "status. Shows exactly what the host sends, in the host's order, and judges none of it. The " +
    'host supplies and checks every fact.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Patient summary',
      subtitle: 'Ward 4, bed 12',
      status: 'Admitted',
      detail: 'Admitted for observation after a fall at home.',
      items: [
        { label: 'Allergy', detail: 'Penicillin', status: 'Confirmed' },
        { label: 'Mobility', detail: 'Walks with a frame', owner: 'Physiotherapy' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-patient-summary`),
});

registerComponent(PatientSummaryEntry);
