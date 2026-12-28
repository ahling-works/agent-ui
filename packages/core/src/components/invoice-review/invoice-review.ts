import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './invoice-review.css?inline';

const STATE_COPY = workflowStateCopy('Invoice review', 'invoice checks');

@customElement('aui-invoice-review')
export class InvoiceReview extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const InvoiceReviewEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'InvoiceReview',
  tagName: 'aui-invoice-review',
  description:
    'List the checks and exceptions on one invoice, each with its own detail, owner, date and ' +
    'status. The host matches the invoice and records any approval.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Invoice 2087',
      subtitle: 'Northwind Paper',
      status: 'Needs review',
      detail: 'Total 1,480.00 US dollars, due in 14 days.',
      items: [
        { label: 'Purchase order', detail: 'Matches PO-553.', status: 'Matched' },
        { label: 'Quantity', detail: '12 invoiced, 10 received.', status: 'Exception' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-invoice-review`),
});

registerComponent(InvoiceReviewEntry);
