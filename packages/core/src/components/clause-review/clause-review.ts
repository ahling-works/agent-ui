import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './clause-review.css?inline';

const STATE_COPY = workflowStateCopy('Clause review', 'clauses');

@customElement('aui-clause-review')
export class ClauseReview extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const ClauseReviewEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'ClauseReview',
  tagName: 'aui-clause-review',
  description:
    'List the clauses of a contract under review, each with its own detail, owner, date and ' +
    'status. The host supplies the text and the assessment. It does not compare versions: use ' +
    'DiffView for that.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Supply agreement',
      subtitle: 'Draft 3',
      status: 'In review',
      detail: 'Comments from the last call are included.',
      items: [
        { label: '7.2 Liability', detail: 'The cap excludes data loss.', owner: 'Legal', status: 'Change requested' },
        { label: '9.1 Termination', detail: 'Thirty days of notice.', status: 'Agreed' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-clause-review`),
});

registerComponent(ClauseReviewEntry);
