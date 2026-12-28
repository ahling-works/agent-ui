import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, prose, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './portfolio-overview.css?inline';

const STATE_COPY = workflowStateCopy('Portfolio overview', 'initiatives');

@customElement('aui-portfolio-overview')
export class PortfolioOverview extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const PortfolioOverviewEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'PortfolioOverview',
  tagName: 'aui-portfolio-overview',
  description:
    'List initiatives, each with every field the host sends, such as investment, outcome, owner ' +
    'and status. The host supplies and totals the figures.',
  props: workflowProps(
    {
      investment: figure('What the initiative costs.'),
      outcome: prose('What the initiative achieved or should achieve.'),
    },
    'The initiatives in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: '2026 initiatives',
      subtitle: 'Operations portfolio',
      status: 'On plan',
      detail: 'Investment in US dollars.',
      items: [
        { label: 'Warehouse scanners', investment: '80,000', owner: 'Logistics', status: 'Delivering' },
        { label: 'Supplier portal', investment: '45,000', owner: 'Procurement', status: 'Paused' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-portfolio-overview`),
});

registerComponent(PortfolioOverviewEntry);
