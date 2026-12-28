import { html, type TemplateResult } from 'lit';
import { fieldText, type WorkflowRow } from './items.js';
import { renderDate, renderSelect } from './view.js';

type Column = { readonly key: string; readonly name: string };

/** One column per field any row has, in the order the host first sent them. */
function columnsOf(rows: readonly WorkflowRow[]): readonly Column[] {
  const columns = new Map<string, Column>();
  for (const { key, name } of rows.flatMap(({ fields }) => fields)) {
    if (!columns.has(key)) columns.set(key, { key, name });
  }
  return [...columns.values()];
}

function renderCell(row: WorkflowRow, { key }: Column): TemplateResult {
  const text = fieldText(row, key);
  if (text === '') return html`<td class="missing">Not given</td>`;
  return html`<td>${key === 'date' ? renderDate(text) : html`<span dir="auto">${text}</span>`}</td>`;
}

/**
 * Items as a table: one row per item, one column per field.
 *
 * @param lead The heading of the first column, which names each row.
 */
export function renderTable(
  host: HTMLElement,
  rows: readonly WorkflowRow[],
  lead: string,
  name: string,
): TemplateResult {
  const columns = columnsOf(rows);
  return html`<div class="table-scroll" part="items">
    <table aria-label=${name}>
      <thead>
        <tr><th scope="col">${lead}</th>${columns.map((column) => html`<th scope="col" dir="auto">${column.name}</th>`)}</tr>
      </thead>
      <tbody>
        ${rows.map(
          (row) => html`<tr><th scope="row">${renderSelect(host, row)}</th>${columns.map((column) => renderCell(row, column))}</tr>`,
        )}
      </tbody>
    </table>
  </div>`;
}
