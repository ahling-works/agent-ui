import { html, nothing, type TemplateResult } from 'lit';
import type { RecipeDraft } from '../draft/draft.js';
import type { DraftOperation } from '../draft/operations.js';
import { icon } from './icons.js';

/** The three small panels that open from the top bar: open, save and code. */

export type RecipeSummary = { readonly name: string; readonly title: string; readonly summary: string; readonly saved: boolean; readonly uses: readonly string[] };

export const CODE_LANGUAGES = [
  { id: 'typescript', label: 'TypeScript' },
  { id: 'python', label: 'Python' },
  { id: 'html', label: 'HTML' },
  { id: 'a2ui', label: 'A2UI' },
] as const;
export type CodeLanguage = (typeof CODE_LANGUAGES)[number]['id'];

type DetailsEdit = Omit<Extract<DraftOperation, { op: 'set-details' }>, 'op'>;

const typed = (event: Event) => (event.target as HTMLInputElement).value;

/** "Storage request!" is saved as storage-request.recipe.json. */
export function fileName(title: string): string {
  const words = title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '');
  return words.slice(0, 64).replace(/-+$/, '');
}

function sheet(title: string, close: () => void, body: TemplateResult): TemplateResult {
  return html`<section class="sheet" role="dialog" aria-label=${title}>
    <header><h2>${title}</h2><button class="icon-button" type="button" aria-label="Close" @click=${close}>${icon('close')}</button></header>
    ${body}
  </section>`;
}

export type OpenSheetProps = {
  readonly recipes: readonly RecipeSummary[] | undefined;
  readonly unsaved: boolean;
  readonly close: () => void;
  readonly open: (name: string | undefined) => void;
};

function recipeList(label: string, recipes: readonly RecipeSummary[], open: OpenSheetProps['open']): TemplateResult | typeof nothing {
  if (recipes.length === 0) return nothing;
  return html`<h3>${label}</h3><ul class="recipe-list">${recipes.map((recipe) => html`<li>
    <button type="button" @click=${() => open(recipe.name)}><strong>${recipe.title}</strong><span>${recipe.summary}</span></button>
  </li>`)}</ul>`;
}

export function openSheet({ recipes, unsaved, close, open }: OpenSheetProps): TemplateResult {
  return sheet('Open a recipe', close, html`
    ${unsaved ? html`<p class="sheet-note">You have changes you haven’t saved. Opening another recipe leaves them behind.</p>` : nothing}
    <div class="sheet-scroll">
      <button class="text-button" type="button" @click=${() => open(undefined)}>${icon('add')}Start a blank recipe</button>
      ${recipes
        ? html`${recipeList('Yours', recipes.filter((recipe) => recipe.saved), open)}${recipeList('Ready-made', recipes.filter((recipe) => !recipe.saved), open)}`
        : html`<p class="sheet-note">Loading recipes…</p>`}
    </div>`);
}

export type SaveSheetProps = {
  readonly draft: RecipeDraft;
  readonly savedName: string | undefined;
  readonly errors: number;
  readonly saving: boolean;
  readonly message: string | undefined;
  readonly close: () => void;
  readonly change: (details: DetailsEdit) => void;
  readonly save: () => void;
};

export function saveSheet({ draft, savedName, errors, saving, message, close, change, save }: SaveSheetProps): TemplateResult {
  const complete = draft.title.trim() !== '' && draft.name !== '' && draft.summary.trim() !== '' && draft.whenToUse.some((use) => use.trim() !== '');
  // The name is the file, so renaming a saved recipe keeps the file it already has.
  const retitle = (event: Event) => change({ title: typed(event), ...(savedName ? {} : { name: fileName(typed(event)) }) });
  const submit = (event: Event) => { event.preventDefault(); save(); };
  return sheet('Save recipe', close, html`<form @submit=${submit}>
    <div class="fields">
      <div class="field"><label for="save-title">Name</label><input class="input" id="save-title" maxlength="120" required .value=${draft.title} @input=${retitle}></div>
      <div class="field"><label for="save-summary">What it shows</label><input class="input" id="save-summary" maxlength="300" required .value=${draft.summary} @input=${(event: Event) => change({ summary: typed(event) })}></div>
      <div class="field"><label for="save-when">When to use it</label><textarea class="input" id="save-when" rows="2" maxlength="500" required .value=${draft.whenToUse[0] ?? ''}
        @input=${(event: Event) => change({ whenToUse: [typed(event), ...draft.whenToUse.slice(1)] })}></textarea></div>
    </div>
    ${errors > 0 ? html`<p class="sheet-note">${errors === 1 ? 'One part needs' : `${errors} parts need`} attention before this can be saved. The outline marks where.</p>` : nothing}
    ${message ? html`<p class="sheet-note" role="alert">${message}</p>` : nothing}
    <footer><span class="file-name">${draft.name ? `${draft.name}.recipe.json` : ''}</span>
      <button class="button primary" type="submit" ?disabled=${!complete || errors > 0 || saving}>${saving ? 'Saving…' : 'Save'}</button></footer>
  </form>`);
}

export type CodeSheetProps = {
  readonly language: CodeLanguage;
  readonly code: string | undefined;
  readonly message: string | undefined;
  readonly copied: boolean;
  readonly close: () => void;
  readonly pick: (language: CodeLanguage) => void;
  readonly copy: () => void;
};

export function codeSheet({ language, code, message, copied, close, pick, copy }: CodeSheetProps): TemplateResult {
  return sheet('Get code', close, html`
    <div class="segments" role="radiogroup" aria-label="Language">
      ${CODE_LANGUAGES.map(({ id, label }) => html`<label><input type="radio" name="code-language" .checked=${id === language} @change=${() => pick(id)}><span>${label}</span></label>`)}
    </div>
    ${message ? html`<p class="sheet-note" role="alert">${message}</p>` : html`<pre class="code-block" tabindex="0" aria-label="Code">${code ?? 'Writing the code…'}</pre>`}
    <footer><span></span><button class="button primary" type="button" ?disabled=${code === undefined} @click=${copy}>${copied ? 'Copied' : 'Copy code'}</button></footer>`);
}
