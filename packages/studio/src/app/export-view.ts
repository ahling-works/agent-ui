import { html, nothing, type TemplateResult } from 'lit';
import type { RecipeDraft } from '../draft/draft.js';
import { exportFileName, type ExportFormat } from '../draft/export-format.js';
import { copyText } from './clipboard.js';
import type { DraftStore } from './draft-store.js';
import { onEnter } from './enter-key.js';
import { callHostTool, type BuilderHost } from './host.js';
import { sheet } from './sheets.js';

/** Taking a recipe out of the builder: read its code, copy it, or put it in the project as a file. */

const FORMATS: readonly { readonly id: ExportFormat; readonly label: string }[] = [
  { id: 'page', label: 'Web page' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'python', label: 'Python' },
  { id: 'a2ui', label: 'A2UI' },
];

type ExportStatus =
  | { readonly kind: 'idle' | 'writing' }
  | { readonly kind: 'exists' | 'done' | 'failed'; readonly message: string };

type ExportState = {
  readonly format: ExportFormat;
  /** The path the person typed. Until then it follows the recipe's name. */
  readonly file: string | undefined;
  readonly code: string | undefined;
  readonly problem: string | undefined;
  readonly copied: boolean;
  readonly status: ExportStatus;
};

const START_EXPORT: ExportState = { format: 'page', file: undefined, code: undefined, problem: undefined, copied: false, status: { kind: 'idle' } };

function exportPath({ file, format }: ExportState, recipeName: string): string {
  return file ?? exportFileName(recipeName, format);
}

/** The code to show for a format. A web page is a whole program, so it has none to read. */
async function readCode(host: BuilderHost, { root, name, theme }: RecipeDraft, format: ExportFormat): Promise<Pick<ExportState, 'code' | 'problem'>> {
  const answer = await callHostTool(host, 'check_composition', { root, ...(format === 'page' ? {} : { language: format, surfaceId: name || 'recipe', ...(theme ? { theme } : {}) }) });
  if (!answer.ok) return { code: undefined, problem: answer.message };
  if (answer.value['ready'] !== true) return { code: undefined, problem: 'Fix the parts marked in the outline first. Then it can be exported.' };
  const code = answer.value['code'];
  return { code: typeof code === 'string' ? code : undefined, problem: undefined };
}

async function writeExport(host: BuilderHost, draftId: string, format: ExportFormat, file: string, replace: boolean): Promise<ExportStatus> {
  const answer = await callHostTool(host, 'export_recipe', { draftId, as: format, file, replace });
  if (!answer.ok) return { kind: 'failed', message: answer.message };
  if (answer.value['written'] !== true) return { kind: 'exists', message: `${file} already exists.` };
  const path = String(answer.value['path']);
  return { kind: 'done', message: answer.value['change'] === 'unchanged' ? `Already up to date: ${path}` : `Added to ${path}` };
}

type ExportSheetProps = {
  readonly state: ExportState;
  readonly recipeName: string;
  readonly project: string | undefined;
  readonly empty: boolean;
  readonly close: () => void;
  readonly pick: (format: ExportFormat) => void;
  readonly rename: (file: string) => void;
  readonly copy: () => void;
  readonly write: (replace: boolean) => void;
  readonly share: () => void;
};

function preview({ format, code, problem }: ExportState): TemplateResult {
  if (problem) return html`<p class="sheet-note" role="alert">${problem}</p>`;
  if (format === 'page') return html`<p class="sheet-note">One file that opens in any browser. Nothing to install.</p>`;
  return html`<pre class="code-block" tabindex="0" aria-label="Code">${code ?? 'Writing the code…'}</pre>`;
}

function exportSheet({ state, recipeName, project, empty, close, pick, rename, copy, write, share }: ExportSheetProps): TemplateResult {
  const { format, code, problem, copied, status } = state;
  const file = exportPath(state, recipeName);
  const exists = status.kind === 'exists';
  const ready = !empty && !problem && file.trim() !== '' && status.kind !== 'writing';
  return sheet('Export', close, html`
    <div class="segments" role="radiogroup" aria-label="Export as">
      ${FORMATS.map(({ id, label }) => html`<label><input type="radio" name="export-format" .checked=${id === format} @change=${() => pick(id)}><span>${label}</span></label>`)}
    </div>
    ${empty ? html`<p class="sheet-note">Add a part first. Then there is something to export.</p>` : preview(state)}
    <div class="field"><label for="export-file">File in your project</label>
      <input class="input" id="export-file" maxlength="300" spellcheck="false" autocomplete="off" aria-describedby="export-folder" .value=${file}
        @input=${(event: Event) => rename((event.target as HTMLInputElement).value)} @keydown=${onEnter(() => { if (ready) write(exists); })}>
      ${project ? html`<span class="file-name" id="export-folder">${project}</span>` : nothing}</div>
    ${'message' in status ? html`<p class="sheet-note export-result" role=${status.kind === 'done' ? 'status' : 'alert'}>${status.message}</p>` : nothing}
    <footer>${code === undefined ? html`<span></span>` : html`<button class="button" type="button" @click=${copy}>${copied ? 'Copied' : 'Copy code'}</button>`}
      <button class="button primary" type="button" ?disabled=${!ready} @click=${() => write(exists)}>${status.kind === 'writing' ? 'Adding…' : exists ? 'Replace it' : 'Add to project'}</button></footer>
    ${empty ? nothing : html`<div class="sheet-more"><span class="quiet">Useful to other people too?</span><button class="link" type="button" @click=${share}>Share with the community</button></div>`}`);
}

export type ExporterOptions = { readonly host: BuilderHost; readonly store: DraftStore; readonly onChange: () => void };

export class Exporter {
  readonly #options: ExporterOptions;
  #state = START_EXPORT;

  constructor(options: ExporterOptions) {
    this.#options = options;
  }

  /** Reads the code again, because the recipe may have changed since the sheet was last open. */
  show(format: ExportFormat = this.#state.format): void {
    void this.#read(format);
  }

  sheet(project: string | undefined, close: () => void, share: () => void): TemplateResult {
    const { draft } = this.#options.store.state;
    return exportSheet({
      state: this.#state, recipeName: draft.name, project, empty: !draft.root.children?.length, close, share,
      pick: (format) => this.show(format),
      rename: (file) => this.#set({ file, status: { kind: 'idle' } }),
      copy: () => void this.#copy(),
      write: (replace) => void this.#write(replace),
    });
  }

  #set(change: Partial<ExportState>): void {
    this.#state = { ...this.#state, ...change };
    this.#options.onChange();
  }

  async #read(format: ExportFormat): Promise<void> {
    const file = format === this.#state.format ? this.#state.file : undefined;
    this.#set({ format, file, code: undefined, problem: undefined, copied: false, status: { kind: 'idle' } });
    const read = await readCode(this.#options.host, this.#options.store.state.draft, format);
    if (this.#state.format === format) this.#set(read);
  }

  async #copy(): Promise<void> {
    const { code } = this.#state;
    if (code !== undefined) this.#set({ copied: await copyText(code) });
  }

  async #write(replace: boolean): Promise<void> {
    const { host, store } = this.#options;
    this.#set({ status: { kind: 'writing' } });
    await store.flush();
    const { draft, draftId, sync } = store.state;
    const file = exportPath(this.#state, draft.name).trim();
    this.#set({
      status: sync === 'offline'
        ? { kind: 'failed', message: 'The recipe server did not answer. Your work is still here; try again.' }
        : await writeExport(host, draftId, this.#state.format, file, replace),
    });
  }
}
