import type { ChartSeries } from '@ahling_dev/agent-ui-core/components/chart';
import { fieldNumber, fieldText, type WorkflowRow } from '../../workflow/items.js';

const AMOUNTS = [
  { key: 'inflow', name: 'Inflow' },
  { key: 'outflow', name: 'Outflow' },
  { key: 'net', name: 'Net' },
];

export type CashflowPlot = {
  readonly periods: readonly WorkflowRow[];
  readonly series: readonly ChartSeries[];
  /** What the host sent and the chart does not draw, in words. */
  readonly note: string;
};

const labelsOf = (rows: readonly WorkflowRow[]): string => rows.map(({ label }) => label).join(', ');

/**
 * The part of the periods a chart can draw truthfully.
 *
 * A chart series may stop early and may not have a hole, because a hole would
 * have to be drawn as 0. Whatever stays out of the chart is named in `note`.
 */
export function cashflowPlot(rows: readonly WorkflowRow[]): CashflowPlot {
  const periods = rows.filter((row) => AMOUNTS.some(({ key }) => fieldNumber(row, key) !== undefined));
  if (periods.length === 0) return { periods, series: [], note: 'No chart, because no period has an amount sent as a number.' };

  const series: ChartSeries[] = [];
  const unplotted: string[] = [];
  const notes: string[] = [];
  for (const { key, name } of AMOUNTS.filter((amount) => rows.some((row) => fieldText(row, amount.key) !== ''))) {
    const amounts = periods.map((row) => fieldNumber(row, key));
    const values = amounts.filter((amount) => amount !== undefined);
    if (values.length === 0 || amounts.slice(0, values.length).includes(undefined)) {
      unplotted.push(name);
      continue;
    }
    series.push({ name, values });
    if (values.length < periods.length) notes.push(`${name} has no number for: ${labelsOf(periods.slice(values.length))}.`);
  }
  if (unplotted.length > 0) notes.unshift(`Amounts left out, because some periods have no number for them: ${unplotted.join(', ')}.`);
  const leftOut = rows.filter((row) => !periods.includes(row));
  if (leftOut.length > 0) notes.unshift(`Periods left out, because they have no amount sent as a number: ${labelsOf(leftOut)}.`);
  return { periods, series, note: notes.join(' ') };
}
