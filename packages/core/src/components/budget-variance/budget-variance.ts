import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './budget-variance.css?inline';

const STATE_COPY = workflowStateCopy('Budget variance', 'budget lines');

@customElement('aui-budget-variance')
export class BudgetVariance extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const BudgetVarianceEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'BudgetVariance',
  tagName: 'aui-budget-variance',
  description:
    'List budget lines, each with every field the host sends, such as budget, actual and variance. ' +
    'The host calculates the variance and says whether it matters in status.',
  props: workflowProps(
    {
      budget: figure('The planned amount.'),
      actual: figure('The amount spent.'),
      variance: figure('The difference, calculated by the host.'),
    },
    'The budget lines in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Marketing budget',
      subtitle: 'First quarter',
      status: 'Over budget',
      detail: 'Amounts in US dollars.',
      items: [
        { label: 'Events', budget: '20,000', actual: '23,400', variance: '+3,400', status: 'Over' },
        { label: 'Print', budget: '5,000', actual: '4,100', variance: '-900', status: 'Under' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-budget-variance`),
});

registerComponent(BudgetVarianceEntry);
