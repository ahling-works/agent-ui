import { html, nothing, type TemplateResult } from 'lit';
import type { RecipeDraft } from '../draft/draft.js';
import { copyText } from './clipboard.js';
import { isDescribed } from './details.js';
import type { DraftStore } from './draft-store.js';
import { callHostTool, type BuilderHost, type ToolResult } from './host.js';
import { sheet } from './sheets.js';

/**
 * Giving a recipe to everyone. The first press only asks what would be shared.
 * Nothing is public until the person has seen that and presses again.
 */

type Review = { readonly file: string; readonly repository: string };
type ShareState =
  | { readonly kind: 'checking' }
  | { readonly kind: 'refused'; readonly message: string }
  | Review & { readonly kind: 'review' | 'sharing'; readonly login: string; readonly title: string; readonly code: string; readonly changed: boolean }
  /** Without a GitHub sign-in here, the person finishes on GitHub's own page. */
  | Review & { readonly kind: 'elsewhere'; readonly url: string; readonly complete: boolean; readonly copied: boolean; readonly blocked: boolean }
  | { readonly kind: 'done'; readonly url: string; readonly number: number; readonly updated: boolean };

const OFFLINE = 'The recipe server did not answer. Your work is still here; try again.';

/** Reads the server's answer. Anything it does not recognise is refused rather than guessed at. */
function readAnswer(answer: ToolResult): ShareState {
  if (!answer.ok) return { kind: 'refused', message: answer.reason === 'unreachable' ? OFFLINE : answer.message };
  const { value } = answer;
  const text = (key: string) => String(value[key] ?? '');
  const review = { file: text('file'), repository: text('repository') };
  if (value['step'] === 'done') return { kind: 'done', url: text('url'), number: Number(value['number']), updated: value['updated'] === true };
  if (value['route'] === 'github') return { ...review, kind: 'review', login: text('login'), title: text('title'), code: text('code'), changed: value['changed'] === true };
  if (value['route'] === 'browser') return { ...review, kind: 'elsewhere', url: text('url'), complete: value['complete'] === true, copied: false, blocked: false };
  return { kind: 'refused', message: 'The recipe server gave an answer this builder does not know.' };
}

/** The same file saving writes. */
function fileText(draft: RecipeDraft): string {
  return `${JSON.stringify({ schemaVersion: 1, ...draft }, null, 2)}\n`;
}

const fact = (name: string, value: string) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`;

export type SharerOptions = { readonly host: BuilderHost; readonly store: DraftStore; readonly onChange: () => void };

export class Sharer {
  readonly #options: SharerOptions;
  #state: ShareState = { kind: 'checking' };

  constructor(options: SharerOptions) {
    this.#options = options;
  }

  /** Asks what would be shared. A share that is already running keeps the sheet. */
  async review(): Promise<void> {
    if (this.#state.kind === 'sharing') return;
    this.#set({ kind: 'checking' });
    this.#set(readAnswer(await this.#call({})));
  }

  /** `fillIn` opens the recipe's name and description, which sharing asks for as saving does. */
  sheet(close: () => void, fillIn: () => void): TemplateResult {
    return sheet('Share with the community', close, html`<div class="sheet-stack">${this.#body(fillIn)}</div>`);
  }

  #set(state: ShareState): void {
    this.#state = state;
    this.#options.onChange();
  }

  async #call(args: { readonly confirm?: string }): Promise<ToolResult> {
    const { host, store } = this.#options;
    await store.flush();
    const { draftId, sync } = store.state;
    return sync === 'offline' ? { ok: false, reason: 'unreachable', message: OFFLINE } : callHostTool(host, 'share_recipe', { draftId, ...args });
  }

  async #share(): Promise<void> {
    const reviewed = this.#state;
    if (reviewed.kind !== 'review') return;
    this.#set({ ...reviewed, kind: 'sharing' });
    this.#set(readAnswer(await this.#call({ confirm: reviewed.code })));
  }

  async #open(url: string): Promise<void> {
    const opened = await this.#options.host.openLink(url).catch(() => false);
    if (!opened && this.#state.kind === 'elsewhere') this.#set({ ...this.#state, blocked: true });
  }

  async #copy(text: string): Promise<void> {
    const copied = await copyText(text);
    if (this.#state.kind === 'elsewhere') this.#set({ ...this.#state, copied });
  }

  #body(fillIn: () => void): TemplateResult {
    const state = this.#state;
    switch (state.kind) {
      case 'checking': return html`<p class="sheet-note" role="status">Checking the recipe…</p>`;
      case 'refused': return html`<p class="sheet-note" role="alert">${state.message}</p>
        <footer>${isDescribed(this.#options.store.state.draft) ? html`<span></span>` : html`<button class="button" type="button" @click=${fillIn}>Name and describe it</button>`}
          <button class="button" type="button" @click=${() => void this.review()}>Check again</button></footer>`;
      case 'review':
      case 'sharing': return this.#reviewBody(state);
      case 'elsewhere': return this.#elsewhereBody(state);
      case 'done': return html`<p role="status">Pull request ${state.number} ${state.updated ? 'now has your latest version' : 'is open'}. Once it is merged, everyone finds the recipe under Community.</p>
        ${this.#link(state.url, 'View it on GitHub')}`;
    }
  }

  #reviewBody({ kind, login, title, file, repository, changed }: Extract<ShareState, { kind: 'review' | 'sharing' }>): TemplateResult {
    const sharing = kind === 'sharing';
    return html`${changed ? html`<p class="sheet-note" role="alert">The recipe changed after you opened this, so nothing was shared. Check it, then share it.</p>` : nothing}
      <p class="sheet-note">This opens a public pull request with only this recipe in it. Once it is merged, everyone finds it under Community.</p>
      <dl class="facts">${fact('Shared as', login)}${fact('Goes to', repository)}${fact('Title', title)}${fact('File', file)}</dl>
      <footer><span class="sheet-note" role="status">${sharing ? 'This can take a minute.' : ''}</span>
        <button class="button primary" type="button" ?disabled=${sharing} @click=${() => void this.#share()}>${sharing ? 'Opening…' : 'Open pull request'}</button></footer>`;
  }

  #elsewhereBody({ url, file, repository, complete, copied, blocked }: Extract<ShareState, { kind: 'elsewhere' }>): TemplateResult {
    const { draft } = this.#options.store.state;
    return html`<p class="sheet-note">You finish this on GitHub, signed in as yourself. In the file name there, replace YOUR_GITHUB_NAME with your GitHub name.</p>
      ${complete ? nothing : html`<p class="sheet-note">The recipe is too long to fill in for you. Copy it here and paste it there.</p>`}
      <dl class="facts">${fact('Goes to', repository)}${fact('File', file)}</dl>
      ${blocked ? html`<p class="sheet-note" role="alert">This app can’t open links. Copy this one into your browser.</p>
        <textarea class="input code" rows="3" readonly aria-label="Link" .value=${url}></textarea>` : nothing}
      <footer>${complete ? html`<span></span>` : html`<button class="button" type="button" @click=${() => void this.#copy(fileText(draft))}>${copied ? 'Copied' : 'Copy the recipe'}</button>`}
        <button class="button primary" type="button" @click=${() => void this.#open(url)}>Continue on GitHub</button></footer>`;
  }

  #link(url: string, label: string): TemplateResult {
    return this.#options.host.canOpenLinks()
      ? html`<footer><span></span><button class="button" type="button" @click=${() => void this.#open(url)}>${label}</button></footer>`
      : html`<p class="export-result">${url}</p>`;
  }
}
