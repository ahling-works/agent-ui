import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './document-review.css?inline';

const STATE_COPY = workflowStateCopy('Document review', 'findings');

@customElement('aui-document-review')
export class DocumentReview extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const DocumentReviewEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'DocumentReview',
  tagName: 'aui-document-review',
  description:
    'List the findings on a document, each with its own detail, owner, date and status. The host ' +
    'opens the document and records any change to it.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Tender response',
      subtitle: 'Version 4',
      status: 'Changes needed',
      detail: 'Reviewed against the tender rules.',
      items: [
        { label: 'Missing price table', owner: 'Sales', status: 'Open' },
        { label: 'Old company address', detail: 'Page 2', status: 'Fixed' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-document-review`),
});

registerComponent(DocumentReviewEntry);
