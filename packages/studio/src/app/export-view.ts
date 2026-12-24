import { html, nothing, type TemplateResult } from 'lit';
import type { CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import { exportFileName, type ExportFormat } from '../draft/export-format.js';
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

export type ExportStatus =
  | { readonly kind: 'idle' | 'writing' }
  | { readonly kind: 'exists' | 'done' | 'failed'; readonly message: string };

export type ExportState = {
  readonly format: ExportFormat;
  /** The path the person typed. Until then it follows the recipe's name. */
  readonly file: string | undefined;
  readonly code: string | undefined;
  readonly problem: string | undefined;
  readonly copied: boolean;
  readonly status: ExportStatus;
};

export const START_EXPORT: ExportState = { format: 'page', file: undefined, code: undefined, problem: undefined, copied: false, status: { kind: 'idle' } };

export function exportPath({ file, format }: ExportState, recipeName: string): string {
  return file ?? exportFileName(recipeName, format);
}

/** The code to show for a format. A web page is a whole program, so it has none to read. */
export async function readCode(host: BuilderHost, root: CompositionNode, format: ExportFormat): Promise<Pick<ExportState, 'code' | 'problem'>> {
  const answer = await callHostTool(host, 'check_composition', { root, ...(format === 'page' ? {} : { language: format }) });
  if (!answer.ok) return { code: undefined, problem: answer.message };
  if (answer.value['ready'] !== true) return { code: undefined, problem: 'Fix the parts marked in the outline first. Then it can be exported.' };
  const code = answer.value['code'];
  return { code: typeof code === 'string' ? code : undefined, problem: undefined };
}

export async function writeExport(host: BuilderHost, draftId: string, format: ExportFormat, file: string, replace: boolean): Promise<ExportStatus> {
  const answer = await callHostTool(host, 'export_recipe', { draftId, as: format, file, replace });
  if (!answer.ok) return { kind: 'failed', message: answer.message };
  if (answer.value['written'] !== true) return { kind: 'exists', message: `${file} already exists.` };
  const path = String(answer.value['path']);
  return { kind: 'done', message: answer.value['change'] === 'unchanged' ? `Already up to date: ${path}` : `Added to ${path}` };
}

export type ExportSheetProps = {
  readonly state: ExportState;
  readonly recipeName: string;
  readonly project: string | undefined;
  readonly empty: boolean;
  readonly close: () => void;
  readonly pick: (format: ExportFormat) => void;
  readonly rename: (file: string) => void;
  readonly copy: () => void;
  readonly write: (replace: boolean) => void;
};

function preview({ format, code, problem }: ExportState): TemplateResult {
  if (problem) return html`<p class="sheet-note" role="alert">${problem}</p>`;
  if (format === 'page') return html`<p class="sheet-note">One file that opens in any browser. Nothing to install.</p>`;
  return html`<pre class="code-block" tabindex="0" aria-label="Code">${code ?? 'Writing the code…'}</pre>`;
}

export function exportSheet({ state, recipeName, project, empty, close, pick, rename, copy, write }: ExportSheetProps): TemplateResult {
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
      <button class="button primary" type="button" ?disabled=${!ready} @click=${() => write(exists)}>${status.kind === 'writing' ? 'Adding…' : exists ? 'Replace it' : 'Add to project'}</button></footer>`);
}
