import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import '@ahling_dev/agent-ui-core/components/attachment-chip';
import '@ahling_dev/agent-ui-core/components/callout';
import '@ahling_dev/agent-ui-core/components/diff-view';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './message-thread.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this conversation' },
  streaming: { title: 'More messages are arriving', detail: 'The conversation may still grow.' },
  empty: { title: 'No messages in this conversation', detail: 'Nothing has been sent or received here yet.', action: 'Start a message' },
  error: { title: 'Could not show this conversation', detail: 'A message arrived without a sender.', action: 'Retry' },
  offline: { title: 'Showing the messages received so far', detail: 'Reconnect to check for newer replies.' },
  ready: { title: 'Conversation' },
} as const satisfies SurfaceStateCopy;

export const MESSAGE_THREAD_LIMITS = Object.freeze({
  messages: 200,
  recipients: 500,
  warnings: 20,
  attachments: 50,
  label: 512,
  snippet: 200,
  body: 50_000,
});

export const RECIPIENT_WARNING_TONES = ['caution', 'info'] as const;
export type RecipientWarningTone = (typeof RECIPIENT_WARNING_TONES)[number];

const ATTACHMENT_KINDS = ['text', 'markup', 'spreadsheet', 'document', 'presentation', 'image', 'media', 'archive', 'unknown'] as const;

const keySchema = limitedText().trim().min(1).max(256);
const recipientsSchema = z.array(limitedText().max(MESSAGE_THREAD_LIMITS.label)).max(MESSAGE_THREAD_LIMITS.recipients);

const attachmentSchema = z.object({
  key: keySchema.describe('Opaque host-owned attachment identifier.'),
  name: limitedText().trim().min(1).max(255).describe('File name shown on the chip.'),
  kind: z.enum(ATTACHMENT_KINDS).describe('File kind for the chip glyph; "unknown" when not determined.'),
  sizeBytes: wholeNumber().min(0).nullable().describe('Size in bytes, or null when not measured.'),
});

const messageSchema = z.object({
  key: keySchema.describe('Opaque host-owned message identifier, carried on every request.'),
  senderName: limitedText().trim().min(1).max(MESSAGE_THREAD_LIMITS.label).describe('Display name of the sender.'),
  senderAddress: limitedText().max(MESSAGE_THREAD_LIMITS.label).optional().describe('Sender address shown beside the name.'),
  sentAtLabel: limitedText().max(MESSAGE_THREAD_LIMITS.label).describe('Host-formatted send time, such as "Tue 9:41 AM".'),
  sentAt: limitedText().max(64).optional().describe('Machine-readable ISO 8601 send time for the time element.'),
  to: recipientsSchema.optional().describe('Primary recipients as display strings.'),
  cc: recipientsSchema.optional().describe('Copied recipients as display strings.'),
  snippet: limitedText().max(MESSAGE_THREAD_LIMITS.snippet).optional().describe('One-line preview shown while collapsed. Derived from bodyText when omitted.'),
  bodyText: limitedText().max(MESSAGE_THREAD_LIMITS.body).optional().describe('Plain-text body, rendered as text with line breaks kept. Never parsed as markup.'),
  quotedText: limitedText().max(MESSAGE_THREAD_LIMITS.body).optional().describe('Quoted earlier history the host split from the body. Folded until requested.'),
  unread: z.boolean().optional().describe('Whether the person has not read this message yet.'),
  attachments: z.array(attachmentSchema).max(MESSAGE_THREAD_LIMITS.attachments).optional().describe('Files attached to this message.'),
});

const draftSchema = z.object({
  text: limitedText().max(MESSAGE_THREAD_LIMITS.body).describe('The draft reply as plain text.'),
  originalText: limitedText().max(MESSAGE_THREAD_LIMITS.body).optional().describe('The text the draft was revised from. When present, the draft renders as a comparison.'),
  to: recipientsSchema.optional().describe('Draft primary recipients.'),
  cc: recipientsSchema.optional().describe('Draft copied recipients.'),
  inReplyToKey: limitedText().max(256).optional().describe('Key of the message the draft answers. Defaults to the latest message.'),
});

const warningSchema = z.object({
  key: keySchema.describe('Opaque host-owned rule result identifier.'),
  tone: z.enum(RECIPIENT_WARNING_TONES).describe('"caution" for something to check before sending, "info" for a neutral fact.'),
  title: limitedText().trim().min(1).max(MESSAGE_THREAD_LIMITS.label).describe('What the rule found, such as "2 recipients are outside your organization".'),
  detail: limitedText().max(4_096).optional().describe('What to check or do about it.'),
});

export type MessageThreadMessage = z.infer<typeof messageSchema>;
export type MessageThreadDraft = z.infer<typeof draftSchema>;
export type MessageThreadWarning = z.infer<typeof warningSchema>;

function bounded(value: unknown, limit: number): string {
  const text = typeof value === 'string' ? value : '';
  if (text.length <= limit) return text;
  let end = limit - 1;
  const code = text.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  return `${text.slice(0, end)}…`;
}

function list<T>(value: unknown, limit: number): readonly T[] {
  return Array.isArray(value) ? (value.slice(0, limit) as T[]) : [];
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * An email-style conversation: every message collapsed to sender, snippet and
 * time except the latest, a folded quoted history, attachments, recipients,
 * host-evaluated recipient warnings, and the draft reply awaiting a send.
 *
 * Named consumer: the desktop Connectors triage inbox mail reply (JSDoc only,
 * stripped from the shipped bundle; the element stays product-neutral).
 *
 * ### Trust contract for message bodies
 *
 * `bodyText`, `quotedText` and every other string prop render as TEXT. Nothing
 * here parses, sanitizes, or interprets markup, so a body carrying `<script>`
 * or an `onerror` attribute is shown as those characters and never runs. A
 * host that wants a formatted body sanitizes it itself and projects the
 * result into the per-message named slot `body-<index>` (zero-based position
 * in `messages`), exactly as `aui-answer-card` and `aui-attachment-chip`
 * take host-rendered content: the host is the sanitizing authority, and this
 * library never ships a second, weaker copy of that allowlist. Quoted history
 * is split by the host (`quotedText`, or slot `quoted-<index>`); this element
 * never guesses where a quote starts.
 *
 * Every control only asks: reply, reply all, forward, edit draft and send
 * draft are request events. It never sends, fetches, or navigates.
 */
@customElement('aui-message-thread')
export class MessageThread extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Conversation subject, shown as the heading. */
  @property({ type: String }) accessor subject = '';

  /** Messages oldest first. The last one starts expanded. */
  @property({ type: Array }) accessor messages: readonly MessageThreadMessage[] = [];

  /** The draft reply, or null when there is none. */
  @property({ type: Object }) accessor draft: MessageThreadDraft | null = null;

  /** Host-evaluated recipient rule results for the draft. */
  @property({ type: Array, attribute: 'recipient-warnings' }) accessor recipientWarnings: readonly MessageThreadWarning[] = [];

  /** Why sending the draft is blocked, or empty when it may be sent. */
  @property({ type: String, attribute: 'send-blocked-reason' }) accessor sendBlockedReason = '';

  /** Whether reply, reply all and forward are offered. */
  @property({ type: Boolean, attribute: 'hide-reply-actions' }) accessor hideReplyActions = false;

  @state() private accessor expanded: ReadonlySet<string> = new Set();
  @state() private accessor unfolded: ReadonlySet<string> = new Set();
  private latestKey = '';

  private get items(): readonly MessageThreadMessage[] {
    return list<MessageThreadMessage>(this.messages, MESSAGE_THREAD_LIMITS.messages)
      .filter((message) => message !== null && typeof message === 'object');
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    const items = this.items;
    if (items.length === 0) return 'empty';
    const keys = new Set(items.map((message) => message.key));
    return keys.size === items.length && items.every((message) => hasText(message.senderName) && hasText(message.key)) ? 'ready' : 'error';
  }

  protected override get keepsContentWhenOffline(): boolean { return true; }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has('messages')) return;
    const items = this.items;
    const latest = items.at(-1)?.key ?? '';
    if (latest !== this.latestKey) {
      this.latestKey = latest;
      this.expanded = new Set(latest ? [latest] : []);
    }
  }

  private t(id: string, fallback: string, values: Record<string, string | number> = {}): string {
    return formatMessage(getLocaleContext(this), `messageThread.${id}`, fallback, values);
  }

  private get interactive(): boolean {
    return this.stateKind === 'ready';
  }

  private request(name: string, detail: Record<string, string>): void {
    if (!this.interactive) return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private toggle(key: string): void {
    const next = new Set(this.expanded);
    if (next.has(key)) next.delete(key); else next.add(key);
    this.expanded = next;
  }

  private toggleAll(): void {
    const keys = this.items.map((message) => message.key);
    this.expanded = keys.every((key) => this.expanded.has(key)) ? new Set() : new Set(keys);
  }

  private unfold(key: string): void {
    const next = new Set(this.unfolded);
    if (next.has(key)) next.delete(key); else next.add(key);
    this.unfolded = next;
  }

  private recipientLine(to: unknown, cc: unknown): TemplateResult | typeof nothing {
    const toList = list<string>(to, MESSAGE_THREAD_LIMITS.recipients).map((value) => bounded(value, MESSAGE_THREAD_LIMITS.label));
    const ccList = list<string>(cc, MESSAGE_THREAD_LIMITS.recipients).map((value) => bounded(value, MESSAGE_THREAD_LIMITS.label));
    if (toList.length === 0 && ccList.length === 0) return nothing;
    return html`<p class="recipients" part="recipients">${toList.length ? html`<span><span class="label">${this.t('to', 'To')}</span> ${toList.join(', ')}</span>` : nothing}${ccList.length ? html`<span><span class="label">${this.t('cc', 'Cc')}</span> ${ccList.join(', ')}</span>` : nothing}</p>`;
  }

  private renderMessage(message: MessageThreadMessage, index: number): TemplateResult {
    const key = message.key;
    const open = this.expanded.has(key);
    const sender = bounded(message.senderName, MESSAGE_THREAD_LIMITS.label);
    const address = bounded(message.senderAddress, MESSAGE_THREAD_LIMITS.label);
    const when = bounded(message.sentAtLabel, MESSAGE_THREAD_LIMITS.label);
    const body = bounded(message.bodyText, MESSAGE_THREAD_LIMITS.body);
    const quoted = bounded(message.quotedText, MESSAGE_THREAD_LIMITS.body);
    const snippet = bounded(hasText(message.snippet) ? message.snippet : body.replace(/\s+/g, ' ').trim(), MESSAGE_THREAD_LIMITS.snippet);
    const attachments = list<z.infer<typeof attachmentSchema>>(message.attachments, MESSAGE_THREAD_LIMITS.attachments);
    const unfolded = this.unfolded.has(key);
    const disabled = !this.interactive;

    return html`<li class="message" part="message" data-open=${open ? 'true' : 'false'} ?data-unread=${message.unread === true}>
      <article aria-labelledby="sender-${index}">
        <h3 class="header-heading">
          <button type="button" class="header" part="message-header" aria-expanded=${open ? 'true' : 'false'} aria-controls="body-${index}" @click=${() => this.toggle(key)}>
            <span class="sender" id="sender-${index}">${sender}${message.unread === true ? html`<span class="unread" part="unread"><span class="visually-hidden">${this.t('unread', 'Unread')}</span></span>` : nothing}</span>
            ${open && address ? html`<span class="address">${address}</span>` : nothing}
            ${open ? nothing : html`<span class="snippet" part="snippet">${snippet}</span>`}
            ${attachments.length && !open ? html`<span class="clip" part="attachment-count">${this.t('attachmentCount', '{count} attached', { count: attachments.length })}</span>` : nothing}
            <time class="time" part="time" datetime=${hasText(message.sentAt) ? message.sentAt : nothing}>${when}</time>
          </button>
        </h3>
        <div class="body-region" id="body-${index}" part="message-body" ?hidden=${!open}>
          ${this.recipientLine(message.to, message.cc)}
          <div class="body" part="body"><slot name="body-${index}">${body}</slot></div>
          <div class="quoted-region" ?hidden=${!quoted && !this.querySelector(`[slot="quoted-${index}"]`)}>
            <button type="button" class="fold" part="quote-toggle" aria-expanded=${unfolded ? 'true' : 'false'} aria-controls="quoted-${index}" @click=${() => this.unfold(key)}>${unfolded ? this.t('hideQuoted', 'Hide quoted text') : this.t('showQuoted', 'Show quoted text')}</button>
            <blockquote class="quoted" part="quoted" id="quoted-${index}" ?hidden=${!unfolded}><slot name="quoted-${index}" @slotchange=${() => this.requestUpdate()}>${quoted}</slot></blockquote>
          </div>
          ${attachments.length ? html`<ul class="attachments" part="attachments" aria-label=${this.t('attachments', 'Attachments')}>${attachments.map((file) => html`<li><aui-attachment-chip live-region-mode="delegated" item-key=${bounded(file.key, 256)} name=${bounded(file.name, 255)} kind=${file.kind} .sizeBytes=${typeof file.sizeBytes === 'number' ? file.sizeBytes : null}></aui-attachment-chip></li>`)}</ul>` : nothing}
          ${this.hideReplyActions ? nothing : html`<div class="actions" part="message-actions">
            <button type="button" part="reply-button" ?disabled=${disabled} aria-label=${this.t('replyTo', 'Reply to {sender}', { sender })} @click=${() => this.request('aui-message-thread-reply-requested', { messageKey: key })}>${this.t('reply', 'Reply')}</button>
            <button type="button" part="reply-all-button" ?disabled=${disabled} aria-label=${this.t('replyAllTo', 'Reply all to {sender}', { sender })} @click=${() => this.request('aui-message-thread-reply-all-requested', { messageKey: key })}>${this.t('replyAll', 'Reply all')}</button>
            <button type="button" part="forward-button" ?disabled=${disabled} aria-label=${this.t('forwardFrom', 'Forward message from {sender}', { sender })} @click=${() => this.request('aui-message-thread-forward-requested', { messageKey: key })}>${this.t('forward', 'Forward')}</button>
          </div>`}
        </div>
      </article>
    </li>`;
  }

  private renderDraft(): TemplateResult | typeof nothing {
    const draft = this.draft;
    const warnings = list<MessageThreadWarning>(this.recipientWarnings, MESSAGE_THREAD_LIMITS.warnings)
      .filter((warning) => warning && hasText(warning.title));
    if (!draft || typeof draft !== 'object') return nothing;
    const text = bounded(draft.text, MESSAGE_THREAD_LIMITS.body);
    const inReplyToKey = hasText(draft.inReplyToKey) ? draft.inReplyToKey : this.latestKey;
    const blocked = bounded(this.sendBlockedReason, 4_096).trim();
    const disabled = !this.interactive;
    const compare = typeof draft.originalText === 'string';

    return html`<section class="draft" part="draft" aria-labelledby="draft-heading">
      <h3 id="draft-heading" class="draft-heading">${this.t('draft', 'Draft reply')}</h3>
      ${this.recipientLine(draft.to, draft.cc)}
      ${warnings.length ? html`<div class="warnings" part="recipient-warnings">${warnings.map((warning) => html`<aui-callout live-region-mode="delegated" tone=${warning.tone === 'info' ? 'info' : 'caution'} title=${bounded(warning.title, MESSAGE_THREAD_LIMITS.label)}>${bounded(warning.detail, 4_096)}</aui-callout>`)}</div>` : nothing}
      <div class="draft-body" part="draft-body"><slot name="draft">${compare
        ? html`<aui-diff before=${bounded(draft.originalText, MESSAGE_THREAD_LIMITS.body)} after=${text} before-label=${this.t('original', 'Original')} after-label=${this.t('revised', 'Draft')}></aui-diff>`
        : html`<p class="draft-text">${text}</p>`}</slot></div>
      <p class="blocked" part="send-blocked-reason" id="blocked-reason" ?hidden=${!blocked}>${blocked}</p>
      <div class="actions" part="draft-actions">
        <button type="button" part="edit-draft-button" ?disabled=${disabled} @click=${() => this.request('aui-message-thread-edit-draft-requested', { inReplyToKey })}>${this.t('editDraft', 'Edit draft')}</button>
        <button type="button" class="primary" part="send-draft-button" ?disabled=${disabled || blocked !== ''} aria-describedby=${blocked ? 'blocked-reason' : nothing} @click=${() => { if (!blocked) this.request('aui-message-thread-send-draft-requested', { inReplyToKey }); }}>${this.t('sendDraft', 'Send draft')}</button>
      </div>
    </section>`;
  }

  /** The heading line, then two collapsed message rows. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span><span class="sk-block"></span>`;
  }

  protected override get reservesReadyBox(): boolean { return true; }

  protected override renderReady(): TemplateResult {
    const items = this.items;
    const allOpen = items.length > 0 && items.every((message) => this.expanded.has(message.key));
    const subject = bounded(this.subject, MESSAGE_THREAD_LIMITS.label).trim() || this.t('noSubject', '(No subject)');
    return html`<div class="root" part="root">
      <div class="top">
        <h2 class="subject" part="subject">${subject}</h2>
        <span class="count" part="count">${this.t('messageCount', '{count} messages', { count: items.length })}</span>
        ${items.length > 1 ? html`<button type="button" class="toggle-all" part="expand-all" aria-pressed=${allOpen ? 'true' : 'false'} @click=${() => this.toggleAll()}>${allOpen ? this.t('collapseAll', 'Collapse all') : this.t('expandAll', 'Expand all')}</button>` : nothing}
      </div>
      <ol class="messages" part="messages">${items.map((message, index) => this.renderMessage(message, index))}</ol>
      ${this.renderDraft()}
    </div>`;
  }
}

export const MessageThreadEntry = defineComponent({
  name: 'MessageThread',
  tagName: 'aui-message-thread',
  description:
    'Show an email-style conversation: each message collapsed to sender, snippet and time except the latest, ' +
    'with expand all, folded quoted history, recipients, attachments, and a draft reply. When the draft carries ' +
    'originalText it renders as a before/after comparison. Recipient warnings are rule results the host already ' +
    'evaluated and render as caution or info notes. Bodies render as plain text and are never parsed as markup; a ' +
    'host that wants formatting sanitizes it itself and projects it into slot "body-<index>" (quoted history: "quoted-<index>"). Reply, reply all, ' +
    'forward, edit draft and send draft are request events only; nothing is sent.',
  props: z.object({
    subject: limitedText().max(MESSAGE_THREAD_LIMITS.label).describe('Conversation subject shown as the heading.'),
    messages: z.array(messageSchema).max(MESSAGE_THREAD_LIMITS.messages).refine((messages) => new Set(messages.map((message) => message.key)).size === messages.length, { message: 'Message keys must be unique.' }).describe('Messages oldest first; the last starts expanded.'),
    draft: draftSchema.nullable().optional().describe('The draft reply awaiting a send, or null for none.'),
    recipientWarnings: z.array(warningSchema).max(MESSAGE_THREAD_LIMITS.warnings).optional().describe('Host-evaluated recipient rule results for the draft, such as external domains or a large distribution.'),
    sendBlockedReason: limitedText().max(4_096).optional().describe('Why the draft cannot be sent yet. Non-empty disables send and shows the reason.'),
    hideReplyActions: z.boolean().optional().describe('Hide reply, reply all and forward on each message.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Messages already received stay visible while streaming or offline.'),
  }),
  elementProperties: [
    { name: 'subject', kind: 'string' }, { name: 'messages', kind: 'json' }, { name: 'draft', kind: 'json' },
    { name: 'recipientWarnings', kind: 'json' }, { name: 'sendBlockedReason', kind: 'string' },
    { name: 'hideReplyActions', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    Reply: { browserName: 'aui-message-thread-reply-requested', description: 'Ask the host to start a reply to one message.', detail: z.object({ messageKey: z.string().describe('Key of the message to reply to.') }) },
    ReplyAll: { browserName: 'aui-message-thread-reply-all-requested', description: 'Ask the host to start a reply to everyone on one message.', detail: z.object({ messageKey: z.string().describe('Key of the message to reply to.') }) },
    Forward: { browserName: 'aui-message-thread-forward-requested', description: 'Ask the host to start forwarding one message.', detail: z.object({ messageKey: z.string().describe('Key of the message to forward.') }) },
    SendDraft: { browserName: 'aui-message-thread-send-draft-requested', description: 'Ask the host to send the draft. Never emitted while sending is blocked.', detail: z.object({ inReplyToKey: z.string().describe('Key of the message the draft answers.') }) },
    EditDraft: { browserName: 'aui-message-thread-edit-draft-requested', description: 'Ask the host to open the draft for editing.', detail: z.object({ inReplyToKey: z.string().describe('Key of the message the draft answers.') }) },
  },
  acceptsChildren: true,
  slots: [{ name: 'draft', description: 'Host-rendered draft editor or preview, replacing the built-in draft text or comparison. Host-sanitized.' }],
  parts: ['root', 'subject', 'count', 'expand-all', 'messages', 'message', 'message-header', 'unread', 'snippet', 'attachment-count', 'time', 'message-body', 'recipients', 'body', 'quote-toggle', 'quoted', 'attachments', 'message-actions', 'reply-button', 'reply-all-button', 'forward-button', 'draft', 'recipient-warnings', 'draft-body', 'send-blocked-reason', 'draft-actions', 'edit-draft-button', 'send-draft-button', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: {
    subject: 'Renewal terms for next quarter',
    messages: [
      { key: 'm1', senderName: 'Jordan Lee', senderAddress: 'jordan@example.com', sentAtLabel: 'Mon 4:12 PM', unread: true, attachments: [{ key: 'a0', name: 'current-terms.pdf', kind: 'document', sizeBytes: 96_000 }], to: ['Sam Rivera'], bodyText: 'Can you check the renewal terms before Friday?' },
      { key: 'm2', senderName: 'Sam Rivera', senderAddress: 'sam@example.org', sentAtLabel: 'Tue 9:41 AM', to: ['Jordan Lee'], cc: ['Priya Shah'], bodyText: 'Here are the updated terms.\nThe discount now applies to the full year.', quotedText: 'Can you check the renewal terms before Friday?', attachments: [{ key: 'a1', name: 'renewal-terms.pdf', kind: 'document', sizeBytes: 184_320 }] },
    ],
    draft: { text: 'Thanks, the full-year discount works for us.', originalText: 'Thanks, the discount works.', to: ['Sam Rivera'], cc: ['Priya Shah'] },
    recipientWarnings: [{ key: 'external', tone: 'caution', title: '1 recipient is outside your organization', detail: 'Check that sam@example.org should receive this reply.' }],
    sendBlockedReason: '',
    state: 'ready',
  } },
  render: ({ props, children, dispatch }) => html`<aui-message-thread
      subject=${String(props.subject ?? '')} .messages=${(props.messages as MessageThreadMessage[]) ?? []}
      .draft=${(props.draft as MessageThreadDraft | null) ?? null} .recipientWarnings=${(props.recipientWarnings as MessageThreadWarning[]) ?? []}
      send-blocked-reason=${String(props.sendBlockedReason ?? '')} ?hide-reply-actions=${props.hideReplyActions === true} state=${String(props.state ?? 'ready')}
      @aui-message-thread-reply-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-message-thread-reply-all-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-message-thread-forward-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-message-thread-send-draft-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-message-thread-edit-draft-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-message-thread>`,
});

registerComponent(MessageThreadEntry);
