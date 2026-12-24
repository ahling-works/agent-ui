import { html, nothing, type TemplateResult } from 'lit';
import { askHint, type AskStatus } from './ask.js';
import { onEnter } from './enter-key.js';
import { icon } from './icons.js';

export type AskBoxProps = {
  readonly request: string;
  readonly status: AskStatus;
  readonly hidden: boolean;
  /** What the assistant changed last, while nothing newer is going on. */
  readonly change: string | undefined;
  readonly type: (text: string) => void;
  readonly send: () => void;
  readonly undo: () => void;
};

export function askBox({ request, status, hidden, change, type, send, undo }: AskBoxProps): TemplateResult {
  const hint = askHint(status) ?? (change ? `Assistant: ${change}` : undefined);
  return html`<div class="ask" ?hidden=${hidden}>
    ${hint ? html`<p class="ask-hint" role="status">${hint}${status.kind === 'idle' ? html`<button class="link" type="button" @click=${undo}>Undo</button>` : nothing}</p>` : nothing}
    <div class="ask-row"><input placeholder="Ask for a change" aria-label="Ask for a change" .value=${request} @keydown=${onEnter(send)} @input=${(event: Event) => type((event.target as HTMLInputElement).value)}>
    <button class="send" type="button" aria-label="Send" ?disabled=${!request.trim() || status.kind === 'sending'} @click=${send}>${icon('send')}</button></div>
  </div>`;
}
