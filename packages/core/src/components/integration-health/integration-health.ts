import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './integration-health.css?inline';

const STATE_COPY = workflowStateCopy('Integration health', 'connections');

@customElement('aui-integration-health')
export class IntegrationHealth extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const IntegrationHealthEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'IntegrationHealth',
  tagName: 'aui-integration-health',
  description:
    'List connections to other systems, each with every field the host sends, such as last sync ' +
    'and status. The host checks the connections. The panel runs no check itself.',
  props: workflowProps(
    {
      last_sync: figure('When data last synced, shown exactly as sent.'),
    },
    'The connections in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Connections',
      subtitle: 'Production workspace',
      status: '1 needs attention',
      detail: 'Checked every five minutes.',
      items: [
        { label: 'Accounting', status: 'Connected', last_sync: '10:42' },
        { label: 'Mail', status: 'Sign-in expired', owner: 'IT' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-integration-health`),
});

registerComponent(IntegrationHealthEntry);
