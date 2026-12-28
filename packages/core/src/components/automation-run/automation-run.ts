import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, prose, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './automation-run.css?inline';

const STATE_COPY = workflowStateCopy('Automation run', 'run steps');

@customElement('aui-automation-run')
export class AutomationRun extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const AutomationRunEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'AutomationRun',
  tagName: 'aui-automation-run',
  description:
    'List the steps of one automation run, each with every field the host sends, such as output, ' +
    'date and status. The host runs, stops and retries the automation.',
  props: workflowProps(
    {
      output: prose('What the step produced.'),
    },
    'The run steps in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Nightly import',
      subtitle: 'Run 318',
      status: 'Failed',
      detail: 'Stopped at the second step.',
      items: [
        { label: 'Download the file', status: 'Finished', output: '1,204 rows' },
        { label: 'Check the rows', status: 'Failed', detail: 'Row 87 has no customer number.' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-automation-run`),
});

registerComponent(AutomationRunEntry);
