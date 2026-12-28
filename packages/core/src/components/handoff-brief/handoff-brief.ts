import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './handoff-brief.css?inline';

const STATE_COPY = workflowStateCopy('Handoff brief', 'handoff notes');

@customElement('aui-handoff-brief')
export class HandoffBrief extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const HandoffBriefEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'HandoffBrief',
  tagName: 'aui-handoff-brief',
  description:
    'List what the next person, team or agent needs to take over, each with its own detail, owner, ' +
    'date and status. The host sends the handoff and records who accepted it.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Evening handoff',
      subtitle: 'Support desk',
      status: 'Ready',
      detail: 'Two customers expect a call today.',
      items: [
        { label: 'Call the bakery about its refund', owner: 'Evening team', status: 'Open' },
        { label: 'Printer on floor 2', detail: 'Spare part ordered.', status: 'Waiting' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-handoff-brief`),
});

registerComponent(HandoffBriefEntry);
