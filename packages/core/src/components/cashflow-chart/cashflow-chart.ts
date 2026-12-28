import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import '@ahling_dev/agent-ui-core/components/chart';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import type { WorkflowRow } from '../../workflow/items.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import { renderList, selectRow } from '../../workflow/view.js';
import { cashflowPlot } from './cashflow-plot.js';
import styles from './cashflow-chart.css?inline';

const STATE_COPY = workflowStateCopy('Cash flow', 'cash flow');

/** Money in and out per period, as a bar chart above the periods it was drawn from. */
@customElement('aui-cashflow-chart')
export class CashflowChart extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  private renderChart(rows: readonly WorkflowRow[]): TemplateResult {
    const { periods, series, note } = cashflowPlot(rows);
    if (series.length === 0) return html`<p class="left-out" dir="auto">${note}</p>`;
    const selectPeriod = (event: CustomEvent<{ readonly categoryIndex?: number }>) =>
      selectRow(this, periods[event.detail.categoryIndex ?? -1]);
    return html`<aui-chart
      kind="bar"
      label="Cash flow by period"
      note=${note}
      .categories=${periods.map(({ label }) => label)}
      .series=${series}
      @aui-chart-selection-requested=${selectPeriod}
    ></aui-chart>`;
  }

  protected override renderItems(rows: readonly WorkflowRow[]): TemplateResult {
    return html`<div class="cashflow">${this.renderChart(rows)}${renderList(this, rows)}</div>`;
  }
}

export const CashflowChartEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'CashflowChart',
  tagName: 'aui-cashflow-chart',
  description:
    'Chart inflow, outflow and net for each period, then list every period with all its fields, ' +
    'such as runway. Send one item per period with numeric inflow, outflow or net. It calculates ' +
    'nothing: an amount that is missing is not plotted as 0, and a note names every period or amount ' +
    'the chart leaves out.',
  props: workflowProps(
    {
      inflow: figure('Money in during the period. Only a number is plotted.'),
      outflow: figure('Money out during the period. Only a number is plotted.'),
      net: figure('Inflow minus outflow, calculated by the host. Only a number is plotted.'),
      runway: figure('How long the money lasts, shown in the list and not plotted.'),
    },
    'One entry per period, in time order. Use label for the period.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Cash flow',
      subtitle: 'First quarter',
      status: 'Actuals',
      detail: 'Thousands of US dollars.',
      items: [
        { label: 'January', inflow: 120, outflow: 90, net: 30 },
        { label: 'February', inflow: 95, outflow: 110, net: -15 },
        { label: 'March', inflow: 140, outflow: 100, net: 40 },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-cashflow-chart`),
});

registerComponent(CashflowChartEntry);
