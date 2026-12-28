import { html, type TemplateResult } from 'lit';
import { fieldText, type WorkflowRow } from './items.js';
import { renderDate, renderFields, renderSelect } from './view.js';

function renderEntry(host: HTMLElement, row: WorkflowRow): TemplateResult {
  const date = fieldText(row, 'date');
  return html`<li class="entry">
    <div class="entry-date">${date ? renderDate(date) : html`<span class="missing">No date given</span>`}</div>
    <div class="entry-body">${renderSelect(host, row)}${renderFields(row, ['date'])}</div>
  </li>`;
}

/** Items as an ordered timeline, each beside its date, in the order the host sent them. */
export function renderTimeline(host: HTMLElement, rows: readonly WorkflowRow[]): TemplateResult {
  return html`<ol class="timeline" part="items">${rows.map((row) => renderEntry(host, row))}</ol>`;
}
