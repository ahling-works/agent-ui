import { css, html, nothing, unsafeCSS, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import {
  messageDraftSchema,
  SAMPLE_MESSAGE_DRAFT,
  validMessageDraft,
  type MessageDraft,
} from './message-model.js';
import styles from './message-composer.css?inline';
export { messageDraftSchema } from './message-model.js';
export type { MessageDraft, MessageAttachment } from './message-model.js';

const STATE_COPY = {
  loading: { title: 'Preparing this message' },
  streaming: { title: 'Receiving this message', detail: 'The latest draft is still arriving.' },
  empty: { title: 'No message to compose', detail: 'Add a draft before opening the composer.', action: 'Start message' },
  error: { title: 'Could not read this message', detail: 'Check its recipients, body and attachments.' },
  offline: { title: 'Message editing is paused', detail: 'Reconnect before saving or requesting delivery.' },
  ready: { title: 'Message composer' },
} satisfies SurfaceStateCopy;

@customElement('aui-message-composer')
export class MessageComposer extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;

  protected override get reservesReadyBox(): boolean { return true; }

  /** Complete host-controlled draft. The component proposes replacements and never sends it. */
  @property({ attribute: false }) accessor draft: MessageDraft | undefined;

  /** Prevent editing and action requests while preserving the visible draft. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Show a busy state on Save draft while the host processes that request. */
  @property({ type: Boolean, attribute: 'saving', reflect: true }) accessor saving = false;

  /** Show a busy state on Send request while the host processes that request. */
  @property({ type: Boolean, attribute: 'requesting-send', reflect: true }) accessor requestingSend = false;

  @state() private accessor working: MessageDraft | undefined;

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has('draft')) {
      const accepted = validMessageDraft(this.draft);
      this.working = accepted ? structuredClone(accepted) : undefined;
    }
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    return this.draft === undefined ? 'empty' : validMessageDraft(this.draft) ? 'ready' : 'error';
  }

  private get interactive(): boolean {
    return this.stateKind === 'ready' && !this.disabled && !this.saving && !this.requestingSend;
  }

  private emit(name: string, draft: MessageDraft): void {
    this.dispatchEvent(new CustomEvent(name, {
      detail: { draft: structuredClone(draft) },
      bubbles: true,
      composed: true,
    }));
  }

  private propose(edit: (next: MessageDraft) => void): void {
    if (!this.interactive || !this.working) return;
    const next = structuredClone(this.working);
    edit(next);
    const valid = validMessageDraft(next);
    if (!valid) return;
    this.working = valid;
    this.emit('aui-message-composer-change-requested', valid);
  }

  private recipientText(draft: MessageDraft): string {
    return draft.recipients.join('; ');
  }

  private recipients(value: string): string[] {
    return value.split(';').map((entry) => entry.trim()).filter(Boolean).slice(0, 50);
  }

  private removeAttachment(id: string): void {
    this.propose((draft) => { draft.attachments = draft.attachments.filter((item) => item.id !== id); });
  }

  private requestAttachments(): void {
    if (!this.interactive || !this.working) return;
    this.dispatchEvent(new CustomEvent('aui-message-composer-attachments-requested', {
      detail: {
        currentCount: this.working.attachments.length,
        remainingCount: Math.max(0, 20 - this.working.attachments.length),
      },
      bubbles: true,
      composed: true,
    }));
  }

  private requestSave(): void {
    if (this.interactive && this.working) this.emit('aui-message-composer-save-draft-requested', this.working);
  }

  private requestSend(): void {
    const draft = this.working;
    if (!this.interactive || !draft || !draft.recipients.length || !draft.body.trim()) return;
    this.emit('aui-message-composer-send-requested', draft);
  }

  private attachmentList(draft: MessageDraft) {
    if (!draft.attachments.length) return html`<p class="none">No attachments</p>`;
    return html`<ul aria-label="Attachments">${draft.attachments.map((item) => html`
      <li>
        <span><strong title=${item.name}>${item.name}</strong>${item.sizeLabel || item.mediaType
          ? html`<small>${[item.sizeLabel, item.mediaType].filter(Boolean).join(' · ')}</small>` : nothing}</span>
        <button type="button" class="remove" aria-label=${`Remove ${item.name}`} ?disabled=${!this.interactive}
          @click=${() => this.removeAttachment(item.id)}>Remove</button>
      </li>`)}
    </ul>`;
  }

  protected override renderReady() {
    const draft = this.working;
    if (!draft) return html`<div class="root placeholder" part="root"></div>`;
    const canSend = draft.recipients.length > 0 && draft.body.trim().length > 0;
    const busy = this.saving || this.requestingSend;
    return html`<section class="root" part="root" aria-labelledby="message-composer-title" aria-busy=${busy ? 'true' : nothing}>
      <header>
        <div><strong id="message-composer-title">Review message</strong><p>Changes appear in the preview as you type</p></div>
        <span>MESSAGE</span>
      </header>
      <div class="body" part="canvas">
        <div class="fields" part="fields">
          <label>To
            <input aria-label="Recipients, separated by semicolons" maxlength="16000" .value=${this.recipientText(draft)}
              ?disabled=${!this.interactive} @input=${(event: Event) => this.propose((next) => { next.recipients = this.recipients((event.target as HTMLInputElement).value); })} />
          </label>
          <label>Subject
            <input aria-label="Subject" maxlength="998" .value=${draft.subject} ?disabled=${!this.interactive}
              @input=${(event: Event) => this.propose((next) => { next.subject = (event.target as HTMLInputElement).value; })} />
          </label>
          <div class="body-heading"><label for="message-body">Body</label>
            <select aria-label="Body format" .value=${draft.bodyFormat} ?disabled=${!this.interactive}
              @change=${(event: Event) => this.propose((next) => { next.bodyFormat = (event.target as HTMLSelectElement).value as MessageDraft['bodyFormat']; })}>
              <option value="formatted">Formatted</option><option value="plain">Plain text</option>
            </select>
          </div>
          <textarea id="message-body" aria-label="Message body" maxlength="100000" .value=${draft.body} ?disabled=${!this.interactive}
            @input=${(event: Event) => this.propose((next) => { next.body = (event.target as HTMLTextAreaElement).value; })}></textarea>
          <div class="attachment-heading"><strong>Attachments</strong>
            <button type="button" class="text-action" ?disabled=${!this.interactive || draft.attachments.length >= 20}
              @click=${() => this.requestAttachments()}>Add attachment</button>
          </div>
          ${this.attachmentList(draft)}
        </div>
        <aside class=${`preview ${draft.bodyFormat}`} part="preview" aria-label="Message preview">
          <span class="eyebrow">${draft.bodyFormat === 'plain' ? 'Plain-text preview' : 'Formatted draft preview'}</span>
          <div class="preview-to"><strong>To</strong><span>${draft.recipients.length ? draft.recipients.join(', ') : 'No recipients yet'}</span></div>
          <h3>${draft.subject || 'No subject'}</h3>
          <p class="preview-body">${draft.body || 'Start writing to preview the message.'}</p>
          <div class="preview-files"><strong>${draft.attachments.length} attachment${draft.attachments.length === 1 ? '' : 's'}</strong>
            <span>${draft.attachments.map((item) => item.name).join(', ') || 'None'}</span></div>
        </aside>
      </div>
      <footer>
        <button type="button" class="secondary" ?disabled=${!this.interactive} @click=${() => this.requestSave()}>${this.saving ? 'Saving…' : 'Save draft'}</button>
        <button type="button" class="primary" ?disabled=${!this.interactive || !canSend} @click=${() => this.requestSend()}>${this.requestingSend ? 'Requesting…' : 'Send request'}</button>
      </footer>
    </section>`;
  }
}

const draftEventSchema = z.object({
  draft: messageDraftSchema.describe('Complete bounded draft for host validation. No delivery occurs inside the component.'),
});

export const MessageComposerEntry = defineComponent({
  name: 'MessageComposer',
  tagName: 'aui-message-composer',
  description: 'Edit and preview a message inside chat while keeping the host authoritative. Shows unresolved recipient text, subject, plain or formatted body source, and host-owned attachment metadata. Emits distinct change, save-draft and send requests. It never resolves recipients, sanitizes or interprets HTML, reads attachments, chooses attachment policy, saves through a provider, or sends a message.',
  props: z.object({
    draft: messageDraftSchema.describe('Complete controlled message draft. Recipient strings remain unresolved until the host validates them.'),
    disabled: z.boolean().optional().describe('Disable editing and all action requests while preserving the visible draft.'),
    saving: z.boolean().optional().describe('Whether the host is processing the latest Save draft request.'),
    requestingSend: z.boolean().optional().describe('Whether the host is processing the latest Send request.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('The host-provided surface state.'),
  }),
  elementProperties: [
    { name: 'draft', kind: 'json' }, { name: 'disabled', kind: 'boolean' },
    { name: 'saving', kind: 'boolean' }, { name: 'requestingSend', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ChangeRequested: { browserName: 'aui-message-composer-change-requested', description: 'Propose the current edited draft for host validation and return through the draft property.', detail: draftEventSchema },
    SaveDraftRequested: { browserName: 'aui-message-composer-save-draft-requested', description: 'Ask the host to save this draft. This event does not persist it.', detail: draftEventSchema },
    SendRequested: { browserName: 'aui-message-composer-send-requested', description: 'Ask the host to run its delivery approval and provider flow. This event does not send.', detail: draftEventSchema },
    AttachmentsRequested: {
      browserName: 'aui-message-composer-attachments-requested',
      description: 'Ask the host to open its governed attachment workflow.',
      detail: z.object({
        currentCount: wholeNumber().min(0).max(20).describe('Number of host-controlled attachments already displayed.'),
        remainingCount: wholeNumber().min(0).max(20).describe('Remaining metadata slots before the component boundary is reached.'),
      }),
    },
  },
  acceptsChildren: false,
  personalization: null,
  states: STATE_COPY,
  parts: ['root', 'canvas', 'fields', 'preview', 'state', 'state-glyph', 'state-action'],
  preview: { props: { draft: SAMPLE_MESSAGE_DRAFT, disabled: false, saving: false, requestingSend: false, state: 'ready' } },
  render: ({ props, dispatch }) => html`<aui-message-composer
    .draft=${props.draft} ?disabled=${props.disabled === true} ?saving=${props.saving === true}
    ?requesting-send=${props.requestingSend === true} state=${String(props.state ?? 'ready')}
    @aui-message-composer-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    @aui-message-composer-save-draft-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    @aui-message-composer-send-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    @aui-message-composer-attachments-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
  ></aui-message-composer>`,
});

registerComponent(MessageComposerEntry);
