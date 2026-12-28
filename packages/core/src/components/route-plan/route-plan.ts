import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './route-plan.css?inline';

const STATE_COPY = workflowStateCopy('Route plan', 'stops');

@customElement('aui-route-plan')
export class RoutePlan extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const RoutePlanEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'RoutePlan',
  tagName: 'aui-route-plan',
  description:
    "List the stops of a route in the host's order, each with every field the host sends, such as " +
    'delivery window and status. The host plans the route. It draws no map.',
  props: workflowProps(
    {
      window: figure('The delivery window of the stop.'),
    },
    'The stops in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Route 12',
      subtitle: 'Van 3',
      status: 'On the road',
      detail: 'Start at the main depot.',
      items: [
        { label: 'Bakery, Mill Street', window: '08:00 to 09:00', status: 'Delivered' },
        { label: 'School kitchen', window: '09:30 to 10:30', status: 'Next' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-route-plan`),
});

registerComponent(RoutePlanEntry);
