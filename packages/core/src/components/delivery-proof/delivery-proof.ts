import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './delivery-proof.css?inline';

const STATE_COPY = workflowStateCopy('Proof of delivery', 'delivery details');

@customElement('aui-delivery-proof')
export class DeliveryProof extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const DeliveryProofEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'DeliveryProof',
  tagName: 'aui-delivery-proof',
  description:
    'List what was recorded at a delivery, such as who received it and when, each with its own ' +
    'detail, owner, date and status. It shows text only: the host stores and opens signatures and ' +
    'photos.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Delivery 7730',
      subtitle: 'Two pallets',
      status: 'Delivered',
      detail: 'Left at goods-in.',
      items: [
        { label: 'Received by', detail: 'Goods-in desk', date: '2026-03-15' },
        { label: 'Condition', detail: 'One box dented.', status: 'Reported' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-delivery-proof`),
});

registerComponent(DeliveryProofEntry);
