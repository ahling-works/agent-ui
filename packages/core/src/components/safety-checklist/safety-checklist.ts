import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './safety-checklist.css?inline';

const STATE_COPY = workflowStateCopy('Safety checklist', 'safety checks');

@customElement('aui-safety-checklist')
export class SafetyChecklist extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const SafetyChecklistEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'SafetyChecklist',
  tagName: 'aui-safety-checklist',
  description:
    'List safety checks, each with its own detail, owner, date and status. It shows results and is ' +
    'not a form: people cannot tick or sign here. The host records the inspection and any sign-off.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Scaffold inspection',
      subtitle: 'North face',
      status: 'Not signed off',
      detail: 'Check again after strong wind.',
      items: [
        { label: 'Guard rails fitted', status: 'Passed' },
        { label: 'Base plates level', status: 'Failed', owner: 'Scaffold crew' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-safety-checklist`),
});

registerComponent(SafetyChecklistEntry);
