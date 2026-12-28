import { html, nothing, type TemplateResult } from 'lit';
import type { WorkflowField, WorkflowRow } from './items.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const PROSE_KEYS: readonly string[] = ['detail', 'description'];

/** The host's date text as sent, marked up as a time when a machine can read it. */
export function renderDate(text: string): TemplateResult {
  return ISO_DATE.test(text) ? html`<time datetime=${text}>${text}</time>` : html`<span dir="auto">${text}</span>`;
}

function emitItemSelected(host: HTMLElement, row: WorkflowRow): void {
  host.dispatchEvent(
    new CustomEvent('aui-item-selected', { detail: { item: row.source }, bubbles: true, composed: true }),
  );
}

/** Report `row` as the person's selection. */
export function selectRow(host: HTMLElement, row: WorkflowRow | undefined): void {
  if (row !== undefined) emitItemSelected(host, row);
}

/** The button that names an item and reports its selection. */
export function renderSelect(host: HTMLElement, row: WorkflowRow, text: string = row.label): TemplateResult {
  return html`<button class="select" type="button" dir="auto" @click=${() => emitItemSelected(host, row)}>${text}</button>`;
}

function renderProse({ text }: WorkflowField): TemplateResult {
  return html`<p class="prose" dir="auto">${text}</p>`;
}

function renderFact({ key, name, text }: WorkflowField): TemplateResult {
  return html`<div class="fact"><dt>${name}</dt><dd>${key === 'date' ? renderDate(text) : html`<span dir="auto">${text}</span>`}</dd></div>`;
}

/** What an item says about itself beside its label and the fields its form already shows. */
export function renderFields(row: WorkflowRow, shown: readonly string[] = []): TemplateResult {
  const fields = row.fields.filter(({ key }) => key !== row.labelledBy && !shown.includes(key));
  const facts = fields.filter(({ key }) => !PROSE_KEYS.includes(key));
  return html`${fields.filter(({ key }) => PROSE_KEYS.includes(key)).map(renderProse)}${facts.length > 0
    ? html`<dl class="facts">${facts.map(renderFact)}</dl>`
    : nothing}`;
}

/** Items one below the other, each with its own fields. */
export function renderList(host: HTMLElement, rows: readonly WorkflowRow[]): TemplateResult {
  return html`<ul class="items" part="items">${rows.map(
    (row) => html`<li class="item">${renderSelect(host, row)}${renderFields(row)}</li>`,
  )}</ul>`;
}
