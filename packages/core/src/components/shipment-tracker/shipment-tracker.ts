import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './shipment-tracker.css?inline';

const STATE_COPY = workflowStateCopy('Shipment tracker', 'shipment milestones');

@customElement('aui-shipment-tracker')
export class ShipmentTracker extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const ShipmentTrackerEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'ShipmentTracker',
  tagName: 'aui-shipment-tracker',
  description:
    'List the milestones and exceptions of a shipment, each with its own detail, owner, date and ' +
    'status. The host supplies tracking updates. It draws no map.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Shipment SH-2041',
      subtitle: 'Rotterdam to Leeds',
      status: 'In transit',
      detail: 'Two pallets.',
      items: [
        { label: 'Left the warehouse', date: '2026-03-10', status: 'Done' },
        { label: 'Customs', detail: 'Waiting for one document.', status: 'Held' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-shipment-tracker`),
});

registerComponent(ShipmentTrackerEntry);
