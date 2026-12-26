import { html, nothing, type TemplateResult } from 'lit';
import type { RecipeDraft } from '../draft/draft.js';
import { activities, filterWorkflows, industries, type WorkflowFilters } from '../draft/workflows.js';
import { DETAILS_FIELDS, detailsEdit, detailsValues, isDescribed, type DetailsEdit } from './details.js';
import { onEnter } from './enter-key.js';
import { icon } from './icons.js';
import { fieldList } from './settings-view.js';
import type { FieldWriting } from './write-view.js';

/** The small panels that open from the top bar, and the recipe details they share. */

export type RecipeSummary = { readonly name: string; readonly title: string; readonly summary: string; readonly saved: boolean; /** Who shared it, for a community recipe. */ readonly author: string | undefined; readonly problems: number; readonly uses: readonly string[] };

export function sheet(title: string, close: () => void, body: TemplateResult): TemplateResult {
  return html`<section class="sheet" role="dialog" aria-label=${title}>
    <header><h2>${title}</h2><button class="icon-button" type="button" aria-label="Close" @click=${close}>${icon('close')}</button></header>
    ${body}
  </section>`;
}

export type OpenSheetProps = {
  readonly recipes: readonly RecipeSummary[] | undefined;
  readonly unsaved: boolean;
  readonly filters: WorkflowFilters | undefined;
  readonly change: (filters: WorkflowFilters | undefined) => void;
  readonly start: (id: string) => void;
  readonly close: () => void;
  readonly open: (name: string | undefined) => void;
};

function recipeList(label: string, recipes: readonly RecipeSummary[], open: OpenSheetProps['open']): TemplateResult | typeof nothing {
  if (recipes.length === 0) return nothing;
  return html`<h3>${label}</h3><ul class="recipe-list">${recipes.map((recipe) => html`<li>
    <button type="button" @click=${() => open(recipe.name)}><strong>${recipe.title}</strong><span>${recipe.summary}</span>${recipe.author ? html`<span>Shared by ${recipe.author}</span>` : nothing}
      ${recipe.problems > 0 ? html`<span class="recipe-issue">${icon('attention')}Needs an update to match the current parts</span>` : nothing}</button>
  </li>`)}</ul>`;
}

function workflowPicker({ filters = {}, change, start }: OpenSheetProps): TemplateResult {
  const matches = filterWorkflows(filters);
  return html`
    <div class="workflow-filters">
      <input class="input" type="search" aria-label="Search workflows" placeholder="Job title, task or source" maxlength="160"
        .value=${filters.query ?? ''} @input=${(e: Event) => change({ ...filters, query: (e.target as HTMLInputElement).value })}>
      <select class="input" aria-label="Industry"
        @change=${(e: Event) => change({ ...filters, industry: (e.target as HTMLSelectElement).value })}>
        <option value="" .selected=${!filters.industry}>All industries</option>
        ${industries.map(name => html`<option .selected=${filters.industry === name}>${name}</option>`)}
      </select>
      <select class="input" aria-label="Activity"
        @change=${(e: Event) => change({ ...filters, kind: (e.target as HTMLSelectElement).value })}>
        <option value="" .selected=${!filters.kind}>All activities</option>
        ${Object.entries(activities).map(([id, label]) => html`<option value=${id} .selected=${filters.kind === id}>${label}</option>`)}
      </select>
    </div>
    <div class="workflow-count">
      <span role="status">${matches.length === 1 ? '1 workflow' : matches.length + ' workflows'}</span>
      <button type="button" class="text-button" @click=${() => change({})}>Clear filters</button>
    </div>
    <div class="sheet-scroll">
      ${matches.length ? html`<ul class="recipe-list workflow-list">${matches.map(w => html`
        <li><button type="button" @click=${() => start(w.id)}>
          <span>${w.industry} · ${w.role}</span>
          <strong>${w.name}</strong><span>${w.task}</span>
        </button></li>`)}
      </ul>` : html`<p class="sheet-note">Try a different role or clear the filters.</p>`}
    </div>`;
}

export function openSheet(props: OpenSheetProps): TemplateResult {
  const { recipes, unsaved, close, open, filters, change } = props;
  return sheet('Open a recipe', close, html`
    ${unsaved ? html`<p class="sheet-note">You have changes you haven’t saved. Opening another recipe leaves them behind.</p>` : nothing}
    <div class="segments" role="group" aria-label="Browse templates">
      <label><input type="radio" name="collection" .checked=${!filters} @change=${() => change(undefined)}><span>Recipes</span></label>
      <label><input type="radio" name="collection" .checked=${!!filters} @change=${() => change({})}><span>By industry</span></label>
    </div>
    ${filters ? workflowPicker(props) : html`<div class="sheet-scroll">
      <button class="text-button" type="button" @click=${() => open(undefined)}>${icon('add')}Start a blank recipe</button>
      ${recipes
        ? html`${recipeList('Yours', recipes.filter((recipe) => recipe.saved), open)}${recipeList('Community', recipes.filter((recipe) => !recipe.saved && recipe.author), open)}${recipeList('Ready-made', recipes.filter((recipe) => !recipe.saved && !recipe.author), open)}`
        : html`<p class="sheet-note">Loading recipes…</p>`}
    </div>`}`);
}

export type DetailsProps = {
  readonly draft: RecipeDraft;
  readonly savedName: string | undefined;
  readonly change: (details: DetailsEdit) => void;
  readonly writing: FieldWriting;
  readonly writeBar: TemplateResult | typeof nothing;
};

/** The same fields open beside the canvas and when saving. */
export function detailsFields(idPrefix: string, { draft, savedName, change, writing, writeBar }: DetailsProps): TemplateResult {
  return html`${writeBar}${fieldList({
    idPrefix, fields: DETAILS_FIELDS, values: detailsValues(draft), issues: [], writing,
    change: (name, value) => change(detailsEdit({ [name]: value ?? '' }, draft, savedName)),
  })}`;
}

export type SaveSheetProps = DetailsProps & {
  readonly errors: number;
  readonly saving: boolean;
  readonly message: string | undefined;
  readonly close: () => void;
  readonly save: () => void;
};

export function saveSheet({ errors, saving, message, close, save, ...details }: SaveSheetProps): TemplateResult {
  const { draft } = details;
  const ready = isDescribed(draft) && errors === 0 && !saving;
  const saveOnEnter = onEnter(() => { if (ready) save(); });
  return sheet('Save recipe', close, html`<div class="sheet-stack" @keydown=${(event: KeyboardEvent) => { if (event.target instanceof HTMLInputElement) saveOnEnter(event); }}>
    ${detailsFields('save', details)}
    ${errors > 0 ? html`<p class="sheet-note">${errors === 1 ? 'One part needs' : `${errors} parts need`} attention before this can be saved. The outline marks where.</p>` : nothing}
    ${message ? html`<p class="sheet-note" role="alert">${message}</p>` : nothing}
    <footer><span class="file-name">${draft.name ? `${draft.name}.recipe.json` : ''}</span>
      <button class="button primary" type="button" ?disabled=${!ready} @click=${save}>${saving ? 'Saving…' : 'Save'}</button></footer>
  </div>`);
}
