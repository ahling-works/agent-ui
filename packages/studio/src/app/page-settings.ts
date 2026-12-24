import { html, nothing, type TemplateResult } from 'lit';
import type { RecipePage } from '@ahling_dev/agent-ui-core/recipes';
import type { DraftOperation } from '../draft/operations.js';
import type { Field } from './fields.js';
import { fieldList } from './settings-view.js';
import type { FieldWriting } from './write-view.js';
import type { Writable } from './writer.js';

/** What a web page made from the recipe tells browsers, search engines and shared links. */

export type PageEdit = Omit<Extract<DraftOperation, { op: 'set-page' }>, 'op'>;

const words = (name: string, label: string, help: string, maxLength: number, long: boolean): Field => ({ name, label, help, required: false, nullable: false, control: { kind: 'text', long, maxLength } });

const PAGE_FIELDS: readonly Field[] = [
  words('title', 'Page title', 'Shown on the browser tab and in search results', 120, false),
  words('description', 'Page description', 'One sentence for search results and shared links', 300, true),
];
const LANGUAGES = ['en', 'ar', 'bn', 'cs', 'da', 'de', 'el', 'es', 'fa', 'fi', 'fr', 'he', 'hi', 'hu', 'id', 'it', 'ja', 'ko', 'nl', 'no', 'pl', 'pt', 'ro', 'ru', 'sv', 'th', 'tr', 'uk', 'ur', 'vi', 'zh'];
const RIGHT_TO_LEFT: ReadonlySet<string> = new Set(['ar', 'fa', 'he', 'ur']);
const DEFAULT_LANGUAGE = 'en';

const typed = (event: Event) => (event.target as HTMLInputElement | HTMLSelectElement).value;

function languageName(code: string): string {
  return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
}

export type PageSettingsProps = {
  readonly page: RecipePage | undefined;
  readonly change: (edit: PageEdit) => void;
  readonly writing: FieldWriting;
  readonly writeBar: TemplateResult | typeof nothing;
};

function languageField({ page, change }: PageSettingsProps): TemplateResult {
  const current = page?.language ?? DEFAULT_LANGUAGE;
  const known = LANGUAGES.includes(current) ? LANGUAGES : [current, ...LANGUAGES];
  const choose = (event: Event) => {
    const language = typed(event);
    change({ language: language === DEFAULT_LANGUAGE ? null : language, direction: RIGHT_TO_LEFT.has(language) ? 'rtl' : null });
  };
  return html`<div class="field"><span class="field-head"><label for="page-language">Language</label></span>
    <select class="input" id="page-language" @change=${choose}>${known.map((code) => html`<option value=${code} .selected=${code === current}>${languageName(code)}</option>`)}</select></div>`;
}

function directionField({ page, change }: PageSettingsProps): TemplateResult {
  const current = page?.direction ?? 'ltr';
  const option = (value: 'ltr' | 'rtl', label: string) => html`<label><input type="radio" name="page-direction" .checked=${current === value} @change=${() => change({ direction: value === 'ltr' ? null : value })}><span>${label}</span></label>`;
  return html`<div class="field"><span class="field-head"><label id="page-direction">Reads from</label></span>
    <div class="segments" role="radiogroup" aria-labelledby="page-direction">${option('ltr', 'Left')}${option('rtl', 'Right')}</div></div>`;
}

function imageField({ page, change }: PageSettingsProps): TemplateResult {
  const apply = (event: Event) => {
    const box = event.target as HTMLInputElement;
    const image = box.value.trim();
    const usable = image === '' || /^https:\/\/[^\s"'<>]+$/.test(image);
    box.setCustomValidity(usable ? '' : 'Use a full web address that starts with https.');
    if (usable) change({ image: image || null });
    else box.reportValidity();
  };
  return html`<div class="field"><span class="field-head"><label for="page-image" title="The picture shown where the page is shared">Preview image</label></span>
    <input class="input" id="page-image" type="url" inputmode="url" autocomplete="off" .value=${page?.image ?? ''} @change=${apply}></div>`;
}

export function pageSettings(props: PageSettingsProps): TemplateResult {
  const { page, change, writing, writeBar } = props;
  return html`<details class="more-settings"><summary>Web page</summary><div class="fields">
    <p class="quiet">Used when you export a web page. Left blank, it takes the name and summary above.</p>
    ${writeBar}
    ${fieldList({ idPrefix: 'page', fields: PAGE_FIELDS, values: { ...page }, issues: [], writing, change: (name, value) => change({ [name]: value ?? null }) })}
    ${languageField(props)}${directionField(props)}${imageField(props)}
  </div></details>`;
}

export function writablePage(read: () => RecipePage | undefined): Writable {
  return {
    key: 'page',
    about: 'the web page the recipe becomes, as a browser tab, a search result and a shared link show it',
    fields: PAGE_FIELDS,
    values: () => ({ ...read() }),
    accepts: (_name, value) => typeof value === 'string' && value.trim() !== '',
    toOperation: (values) => ({ op: 'set-page', ...values }),
  };
}
