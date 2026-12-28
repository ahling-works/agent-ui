import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './punch-list.css?inline';

const STATE_COPY = workflowStateCopy('Punch list', 'punch list items');

@customElement('aui-punch-list')
export class PunchList extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const PunchListEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'PunchList',
  tagName: 'aui-punch-list',
  description:
    'List defects to fix before handover, each with its own detail, owner, date and status. The ' +
    'host assigns the work and records when it is done.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Punch list',
      subtitle: 'Level 2',
      status: '2 open',
      detail: 'Walkthrough with the client.',
      items: [
        { label: 'Door 204 does not close', owner: 'Joinery', date: '2026-03-18', status: 'Open' },
        { label: 'Scratched window, room 210', owner: 'Glazing', status: 'Ordered' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-punch-list`),
});

registerComponent(PunchListEntry);
