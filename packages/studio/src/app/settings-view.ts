import { html, nothing, type TemplateResult } from 'lit';
import type { CompositionIssue } from '@ahling_dev/agent-ui-core/recipes';
import { blankValue, humanize, type Field, type FieldControl } from './fields.js';
import { icon } from './icons.js';
import type { FieldWriting } from './write-view.js';

/** The settings of one part. Each control reads and writes a plain value; nothing here knows about recipes. */

export type SettingChange = (name: string, value: unknown) => void;

type ControlProps = { readonly id: string; readonly field: Field; readonly value: unknown; readonly change: (value: unknown) => void; readonly invalid: boolean };

const MAX_SEGMENTS = 4;
const MAX_SEGMENT_TEXT = 26;

const typed = (event: Event) => (event.target as HTMLInputElement).value;
const asList = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const asRecord = (value: unknown): Readonly<Record<string, unknown>> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {});
const replaceAt = (list: readonly unknown[], index: number, value: unknown) => list.map((item, at) => (at === index ? value : item));

/** A figure stays a number while it still reads as one. */
function keepNumber(previous: unknown, next: string): unknown {
  return typeof previous === 'number' && next.trim() !== '' && Number.isFinite(Number(next)) ? Number(next) : next;
}

function textControl({ id, field, value, change, invalid }: ControlProps, long: boolean, maxLength?: number): TemplateResult {
  const text = value === undefined || value === null ? '' : String(value);
  const update = (event: Event) => change(typed(event) === '' && !field.required ? undefined : keepNumber(value, typed(event)));
  return long
    ? html`<textarea class="input" id=${id} rows="3" maxlength=${maxLength ?? nothing} aria-invalid=${invalid} .value=${text} @input=${update}></textarea>`
    : html`<input class="input" id=${id} maxlength=${maxLength ?? nothing} aria-invalid=${invalid} autocomplete="off" .value=${text} @input=${update}>`;
}

function choiceControl({ id, field, value, change }: ControlProps, options: readonly string[]): TemplateResult {
  const short = options.length <= MAX_SEGMENTS && options.map(humanize).join('').length <= MAX_SEGMENT_TEXT;
  if (short && (field.required || value !== undefined)) {
    return html`<div class="segments" role="radiogroup" aria-labelledby="${id}-label">
      ${options.map((option) => html`<label><input type="radio" name=${id} .checked=${value === option} @change=${() => change(option)}><span>${humanize(option)}</span></label>`)}
    </div>`;
  }
  return html`<select class="input" id=${id} @change=${(event: Event) => change(typed(event) || undefined)}>
    ${field.required ? nothing : html`<option value="" .selected=${value === undefined}>Default</option>`}
    ${options.map((option) => html`<option value=${option} .selected=${value === option}>${humanize(option)}</option>`)}
  </select>`;
}

function numberControl({ id, field, value, change, invalid }: ControlProps, control: Extract<FieldControl, { kind: 'number' }>): TemplateResult {
  const update = (event: Event) => {
    const next = (event.target as HTMLInputElement).valueAsNumber;
    if (Number.isFinite(next)) change(next);
    else if (!field.required) change(undefined);
  };
  return html`<input class="input number" id=${id} type="number" step=${control.integer ? 1 : 'any'} min=${control.min ?? nothing} max=${control.max ?? nothing}
    aria-invalid=${invalid} .value=${typeof value === 'number' ? String(value) : ''} @input=${update}>`;
}

function rowActions(list: readonly unknown[], index: number, name: string, change: (value: unknown) => void): TemplateResult {
  const swap = (to: number) => change(list.map((item, at) => (at === index ? list[to] : at === to ? list[index] : item)));
  return html`<span class="row-actions">
    <button class="icon-button" type="button" aria-label="Move ${name} up" ?disabled=${index === 0} @click=${() => swap(index - 1)}>${icon('up')}</button>
    <button class="icon-button" type="button" aria-label="Remove ${name}" @click=${() => change(list.filter((_item, at) => at !== index))}>${icon('remove')}</button>
  </span>`;
}

function addButton(field: Field, add: () => void): TemplateResult {
  return html`<button class="text-button" type="button" @click=${add}>${icon('add')}Add to ${field.label.toLowerCase()}</button>`;
}

function linesControl({ field, value, change }: ControlProps): TemplateResult {
  const lines = asList(value);
  return html`<div class="rows">
    ${lines.map((line, index) => html`<div class="line">
      <input class="input" aria-label="${field.label}, line ${index + 1}" .value=${String(line)} @input=${(event: Event) => change(replaceAt(lines, index, typed(event)))}>
      ${rowActions(lines, index, `line ${index + 1}`, change)}
    </div>`)}
    ${addButton(field, () => change([...lines, 'New line']))}
  </div>`;
}

function rowTitle(row: Readonly<Record<string, unknown>>, fields: readonly Field[], index: number): string {
  const named = fields.find((field) => /label|title|name|heading|text/i.test(field.name) && typeof row[field.name] === 'string' && row[field.name] !== '');
  return named ? String(row[named.name]) : `Item ${index + 1}`;
}

/** Ids inside rows have to differ from each other, or the component would refuse the list. */
function newRow(control: Extract<FieldControl, { kind: 'rows' }>, count: number): unknown {
  const row = asRecord(blankValue({ kind: 'group', fields: control.fields }));
  const texts = control.fields.filter((field) => field.required && field.control.kind === 'text');
  return { ...row, ...Object.fromEntries(texts.map((field) => [field.name, /id$|^key$/i.test(field.name) ? `item-${count + 1}` : 'New item'])) };
}

function rowsControl(props: ControlProps, control: Extract<FieldControl, { kind: 'rows' }>): TemplateResult {
  const { id, field, value, change } = props;
  const rows = asList(value);
  return html`<div class="rows">
    ${rows.map((item, index) => {
      const row = asRecord(item);
      const title = rowTitle(row, control.fields, index);
      return html`<details class="row"><summary><span>${title}</span>${rowActions(rows, index, title, change)}</summary>
        ${fieldList({ idPrefix: `${id}-${index}`, fields: control.fields, values: row, change: (name, next) => change(replaceAt(rows, index, withValue(row, name, next))), issues: [] })}
      </details>`;
    })}
    ${addButton(field, () => change([...rows, newRow(control, rows.length)]))}
  </div>`;
}

/** Structured data no form fits. It is applied when the text is valid JSON and left alone until then. */
function jsonControl({ id, value, change }: ControlProps): TemplateResult {
  const apply = (event: Event) => {
    const box = event.target as HTMLTextAreaElement;
    try {
      const next: unknown = box.value.trim() === '' ? undefined : JSON.parse(box.value);
      box.setCustomValidity('');
      change(next);
    } catch {
      box.setCustomValidity('This is not valid JSON yet.');
      box.reportValidity();
    }
  };
  return html`<textarea class="input code" id=${id} rows="5" spellcheck="false" .value=${value === undefined ? '' : JSON.stringify(value, null, 2)} @change=${apply}></textarea>`;
}

function controlView(props: ControlProps): TemplateResult {
  const { id, field, value, change } = props;
  const { control } = field;
  switch (control.kind) {
    case 'text': return textControl(props, control.long, control.maxLength);
    case 'choice': return choiceControl(props, control.options);
    case 'number': return numberControl(props, control);
    case 'switch': return html`<input class="switch" type="checkbox" role="switch" id=${id} .checked=${value === true} @change=${(event: Event) => change((event.target as HTMLInputElement).checked)}>`;
    case 'lines': return linesControl(props);
    case 'rows': return rowsControl(props, control);
    case 'group': return html`<div class="group">${fieldList({ idPrefix: id, fields: control.fields, values: asRecord(value), change: (name, next) => change(withValue(asRecord(value), name, next)), issues: [] })}</div>`;
    case 'json': return jsonControl(props);
  }
}

export function withValue(values: Readonly<Record<string, unknown>>, name: string, value: unknown): Readonly<Record<string, unknown>> {
  const { [name]: _previous, ...rest } = values;
  return value === undefined ? rest : { ...rest, [name]: value };
}

/** The schema's own words, without the path it repeats. */
function issueText(issue: CompositionIssue): string {
  const words = issue.message.slice(issue.message.lastIndexOf(': ') + 2);
  return /at least 1 character|^Required$/i.test(words) ? 'This needs a value.' : words;
}

export type FieldListProps = {
  readonly idPrefix: string;
  readonly fields: readonly Field[];
  readonly values: Readonly<Record<string, unknown>>;
  readonly change: SettingChange;
  readonly issues: readonly CompositionIssue[];
  /** Left out where nothing should be written, such as inside a list. */
  readonly writing?: FieldWriting;
};

function writeButton(field: Field, writing: FieldWriting | undefined): TemplateResult | typeof nothing {
  if (!writing?.can(field)) return nothing;
  const label = `Write ${field.label.toLowerCase()} with AI`;
  return html`<button class="write-button" type="button" aria-label=${label} title=${label} ?disabled=${writing.busy(field.name)} @click=${() => writing.run(field.name)}>${icon('write')}</button>`;
}

export function fieldList({ idPrefix, fields, values, change, issues, writing }: FieldListProps): TemplateResult {
  return html`<div class="fields">${fields.map((field) => {
    const id = `${idPrefix}-${field.name}`;
    const issue = issues.find((entry) => entry.path?.split('.')[0] === field.name);
    const inline = field.control.kind === 'switch';
    return html`<div class="field ${inline ? 'inline' : ''}" ?data-writing=${writing?.busy(field.name) === true}>
      <span class="field-head"><label id="${id}-label" for=${id} title=${field.help || nothing}>${field.label}</label>${writeButton(field, writing)}</span>
      ${controlView({ id, field, value: values[field.name], change: (value) => change(field.name, value), invalid: issue !== undefined })}
      ${issue ? html`<p class="field-issue" role="alert">${icon('attention')}${issueText(issue)}</p>` : nothing}
    </div>`;
  })}</div>`;
}
