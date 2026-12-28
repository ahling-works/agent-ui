import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, prose, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './meeting-agenda.css?inline';

const STATE_COPY = workflowStateCopy('Meeting agenda', 'agenda items');

@customElement('aui-meeting-agenda')
export class MeetingAgenda extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const MeetingAgendaEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'MeetingAgenda',
  tagName: 'aui-meeting-agenda',
  description:
    'List agenda items in order, each with every field the host sends, such as owner, length and ' +
    'decision. It is not editable: the host saves changes and decisions.',
  props: workflowProps(
    {
      length: figure('How long the item takes.'),
      decision: prose('The decision needed or made.'),
    },
    'The agenda items in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Weekly planning',
      subtitle: 'Tuesday 10:00',
      status: 'Agenda set',
      detail: 'Read the capacity report before the meeting.',
      items: [
        { label: 'Capacity for April', owner: 'Operations', length: '15 minutes' },
        { label: 'Supplier choice', owner: 'Procurement', decision: 'Needed today' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-meeting-agenda`),
});

registerComponent(MeetingAgendaEntry);
