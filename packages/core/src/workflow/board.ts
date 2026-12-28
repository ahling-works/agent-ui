import { html, type TemplateResult } from 'lit';
import { fieldName, fieldText, type WorkflowRow } from './items.js';
import { renderFields, renderSelect } from './view.js';

type Column = { readonly name: string; readonly rows: WorkflowRow[] };

/** One column per value of the field, in the order the values first appear. */
function columnsBy(rows: readonly WorkflowRow[], key: string): readonly Column[] {
  const columns = new Map<string, Column>();
  for (const row of rows) {
    const value = fieldText(row, key);
    const column = columns.get(value) ?? { name: value || `No ${fieldName(key).toLowerCase()} given`, rows: [] };
    column.rows.push(row);
    columns.set(value, column);
  }
  return [...columns.values()];
}

/** Items as cards in columns, grouped by one of their fields. */
export function renderBoard(host: HTMLElement, rows: readonly WorkflowRow[], key: string): TemplateResult {
  return html`<div class="board" part="items">${columnsBy(rows, key).map(
    (column, index) => html`<div class="board-column">
      <p class="board-title" id=${`column-${index}`} dir="auto">${column.name}</p>
      <ul class="board-cards" aria-labelledby=${`column-${index}`}>${column.rows.map(
        (row) => html`<li class="item">${renderSelect(host, row)}${renderFields(row, [key])}</li>`,
      )}</ul>
    </div>`,
  )}</div>`;
}
