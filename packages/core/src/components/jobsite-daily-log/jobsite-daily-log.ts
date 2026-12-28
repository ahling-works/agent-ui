import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './jobsite-daily-log.css?inline';

const STATE_COPY = workflowStateCopy('Daily log', 'log entries');

@customElement('aui-jobsite-daily-log')
export class JobsiteDailyLog extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const JobsiteDailyLogEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'JobsiteDailyLog',
  tagName: 'aui-jobsite-daily-log',
  description:
    "List the entries of a construction site's daily log, such as weather, labor and notes, each " +
    'with its own detail, owner, date and status. The host records and stores the entries.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Daily log',
      subtitle: 'Riverside site',
      status: 'Submitted',
      detail: 'Work stopped for one hour because of rain.',
      items: [
        { label: 'Weather', detail: 'Rain until 10:00, then dry.' },
        { label: 'Crew on site', detail: '14 people', owner: 'Site manager' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-jobsite-daily-log`),
});

registerComponent(JobsiteDailyLogEntry);
