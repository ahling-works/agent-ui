import { css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { renderBoard } from '../../workflow/board.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import type { WorkflowRow } from '../../workflow/items.js';
import { boardStyles, workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './appointment-board.css?inline';

const STATE_COPY = workflowStateCopy('Appointment board', 'appointments');

/** Cards in columns, grouped by `status`. */
@customElement('aui-appointment-board')
export class AppointmentBoard extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, boardStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override renderItems(rows: readonly WorkflowRow[]): TemplateResult {
    return renderBoard(this, rows, 'status');
  }
}

export const AppointmentBoardEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'AppointmentBoard',
  tagName: 'aui-appointment-board',
  description:
    'Show appointments as cards in columns, one column per status, each card with its own detail, ' +
    'owner and date. The host sets each status and moves an appointment by sending a new one. It ' +
    'does not book or drag.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Appointments',
      subtitle: 'Tuesday clinic',
      status: 'Open',
      detail: 'Times are local to the clinic.',
      items: [
        { label: '09:00 Follow-up', owner: 'Room 2', status: 'Checked in' },
        { label: '09:30 New patient', owner: 'Room 1', status: 'Booked' },
        { label: '10:00 Blood test', owner: 'Room 3', status: 'Booked' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-appointment-board`),
});

registerComponent(AppointmentBoardEntry);
