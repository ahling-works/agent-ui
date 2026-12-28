import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './matter-overview.css?inline';

const STATE_COPY = workflowStateCopy('Matter overview', 'matter details');

@customElement('aui-matter-overview')
export class MatterOverview extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const MatterOverviewEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'MatterOverview',
  tagName: 'aui-matter-overview',
  description:
    'List what matters about one legal matter, such as parties and deadlines, each with its own ' +
    'detail, owner, date and status. The host supplies every fact and tracks the deadlines.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Harbor lease dispute',
      subtitle: 'Matter 2026-014',
      status: 'Open',
      detail: 'Dispute over repairs at the end of a lease.',
      items: [
        { label: 'Reply due', date: '2026-04-02', owner: 'Litigation team' },
        { label: 'Opposing party', detail: 'Harbor Estates' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-matter-overview`),
});

registerComponent(MatterOverviewEntry);
