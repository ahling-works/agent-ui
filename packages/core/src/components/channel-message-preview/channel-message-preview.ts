import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import '@ahling_dev/agent-ui-core/components/attachment-chip';
import '@ahling_dev/agent-ui-core/components/avatar';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './channel-message-preview.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing the message preview' },
  streaming: { title: 'The message is still being written', detail: 'Its wording may change before you send it.' },
  empty: { title: 'Nothing to preview', detail: 'The message has no text or attachments yet.', action: 'Write a message' },
  error: { title: 'Could not preview this message', detail: 'It has no destination or author.', action: 'Retry' },
  offline: { title: 'Showing the last preview received', detail: 'Reconnect before sending.' },
  ready: { title: 'Message preview' },
} as const satisfies SurfaceStateCopy;

export const CHANNEL_DESTINATION_KINDS = ['channel', 'chat'] as const;
export type ChannelDestinationKind = (typeof CHANNEL_DESTINATION_KINDS)[number];
export const CHANNEL_MESSAGE_IMPORTANCE = ['normal', 'high', 'urgent'] as const;
export type ChannelMessageImportance = (typeof CHANNEL_MESSAGE_IMPORTANCE)[number];

export const CHANNEL_MESSAGE_PREVIEW_LIMITS = Object.freeze({
  label: 512,
  participants: 250,
  segments: 2_000,
  segmentText: 50_000,
  attachments: 50,
  reason: 4_096,
});

const ATTACHMENT_KINDS = ['text', 'markup', 'spreadsheet', 'document', 'presentation', 'image', 'media', 'archive', 'unknown'] as const;

const segmentSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text').describe('Literal text; line breaks inside it are kept.'), text: limitedText().max(CHANNEL_MESSAGE_PREVIEW_LIMITS.segmentText).describe('Plain text, never parsed as markup.') }),
  z.object({ type: z.literal('mention').describe('A person, tag, team or channel the message mentions.'), id: limitedText().max(256).describe('Opaque host-owned mention target identifier.'), label: limitedText().trim().min(1).max(CHANNEL_MESSAGE_PREVIEW_LIMITS.label).describe('Name shown in the mention pill, without the @.') }),
  z.object({ type: z.literal('break').describe('An explicit line break.') }),
]);

const attachmentSchema = z.object({
  key: limitedText().trim().min(1).max(256).describe('Opaque host-owned attachment identifier.'),
  name: limitedText().trim().min(1).max(255).describe('File name shown on the chip.'),
  kind: z.enum(ATTACHMENT_KINDS).describe('File kind for the chip glyph; "unknown" when not determined.'),
  sizeBytes: wholeNumber().min(0).nullable().describe('Size in bytes, or null when not measured.'),
});

const replyToSchema = z.object({
  authorName: limitedText().trim().min(1).max(CHANNEL_MESSAGE_PREVIEW_LIMITS.label).describe('Author of the message being replied to.'),
  snippet: limitedText().max(CHANNEL_MESSAGE_PREVIEW_LIMITS.label).describe('Plain-text excerpt of the message being replied to.'),
});

export type ChannelMessageSegment = z.infer<typeof segmentSchema>;
export type ChannelMessageAttachment = z.infer<typeof attachmentSchema>;
export type ChannelMessageReplyTo = z.infer<typeof replyToSchema>;

function bounded(value: unknown, limit: number): string {
  const text = typeof value === 'string' ? value : '';
  if (text.length <= limit) return text;
  let end = limit - 1;
  const code = text.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  return `${text.slice(0, end)}…`;
}

function list<T>(value: unknown, limit: number): readonly T[] {
  return Array.isArray(value) ? (value.slice(0, limit) as T[]).filter((item) => item !== null && item !== undefined) : [];
}

/**
 * A faithful, read-only preview of a chat or channel post before it is sent:
 * where it goes, who it is from, the body with mention pills and line breaks,
 * attachments, importance, and the message it replies to.
 *
 * Named consumer: the desktop Message proposal card (JSDoc only, stripped from
 * the shipped bundle; the element stays product-neutral).
 *
 * Mentions are host-resolved `segments`, never detected by pattern: only the
 * host knows which "@Alex" is a resolved person. Every segment renders as
 * text; nothing is parsed as markup. Edit and Send are requests only, and a
 * non-empty `blockedReason` keeps Send disabled with the reason stated beside
 * it -- this element never sends, fetches, or navigates.
 */
@customElement('aui-channel-message-preview')
export class ChannelMessagePreview extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Whether the post goes to a team channel or a chat. */
  @property({ type: String, attribute: 'destination-kind' }) accessor destinationKind: ChannelDestinationKind = 'channel';

  /** Team name for a channel destination. */
  @property({ type: String, attribute: 'team-name' }) accessor teamName = '';

  /** Channel name for a channel destination. */
  @property({ type: String, attribute: 'channel-name' }) accessor channelName = '';

  /** Participant display names for a chat destination. */
  @property({ type: Array }) accessor participants: readonly string[] = [];

  /** Display name of the author. */
  @property({ type: String, attribute: 'author-name' }) accessor authorName = '';

  /** Optional author picture URL handed to the avatar. */
  @property({ type: String, attribute: 'author-image-url' }) accessor authorImageUrl = '';

  /** Optional post subject, shown above the body. */
  @property({ type: String }) accessor subject = '';

  /** Message body as ordered text, mention and break segments. */
  @property({ type: Array }) accessor segments: readonly ChannelMessageSegment[] = [];

  /** Files that will be attached. */
  @property({ type: Array }) accessor attachments: readonly ChannelMessageAttachment[] = [];

  /** Delivery importance flag. */
  @property({ type: String }) accessor importance: ChannelMessageImportance = 'normal';

  /** The message this post replies to, or null for a new post. */
  @property({ type: Object, attribute: 'reply-to' }) accessor replyTo: ChannelMessageReplyTo | null = null;

  /** Why sending is blocked, or empty when the post may be sent. */
  @property({ type: String, attribute: 'blocked-reason' }) accessor blockedReason = '';

  /** Disable both actions, for example while the host is sending. */
  @property({ type: Boolean }) accessor disabled = false;

  private get destinationValid(): boolean {
    return this.destinationKind === 'chat'
      ? list<string>(this.participants, CHANNEL_MESSAGE_PREVIEW_LIMITS.participants).some((name) => typeof name === 'string' && name.trim() !== '')
      : this.channelName.trim() !== '';
  }

  private get bodySegments(): readonly ChannelMessageSegment[] {
    return list<ChannelMessageSegment>(this.segments, CHANNEL_MESSAGE_PREVIEW_LIMITS.segments);
  }

  private get fileList(): readonly ChannelMessageAttachment[] {
    return list<ChannelMessageAttachment>(this.attachments, CHANNEL_MESSAGE_PREVIEW_LIMITS.attachments);
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    if (!this.destinationValid || this.authorName.trim() === '') return 'error';
    const hasBody = this.bodySegments.some((segment) => segment?.type === 'mention' || (segment?.type === 'text' && typeof segment.text === 'string' && segment.text.trim() !== ''));
    return hasBody || this.fileList.length > 0 ? 'ready' : 'empty';
  }

  protected override get keepsContentWhenOffline(): boolean { return true; }

  private t(id: string, fallback: string, values: Record<string, string | number> = {}): string {
    return formatMessage(getLocaleContext(this), `channelMessagePreview.${id}`, fallback, values);
  }

  private request(name: 'aui-channel-message-preview-edit-requested' | 'aui-channel-message-preview-send-requested'): void {
    if (this.stateKind !== 'ready' || this.disabled) return;
    if (name === 'aui-channel-message-preview-send-requested' && this.blockedReason.trim() !== '') return;
    this.dispatchEvent(new CustomEvent(name, { detail: {}, bubbles: true, composed: true }));
  }

  private renderDestination(): TemplateResult {
    const label = CHANNEL_MESSAGE_PREVIEW_LIMITS.label;
    if (this.destinationKind === 'chat') {
      const names = list<string>(this.participants, CHANNEL_MESSAGE_PREVIEW_LIMITS.participants).map((name) => bounded(name, label));
      return html`<nav class="destination" part="destination" aria-label=${this.t('destination', 'Destination')}><ol><li>${this.t('chatWith', 'Chat')}</li><li aria-current="location">${names.join(', ')}</li></ol></nav>`;
    }
    const team = bounded(this.teamName, label).trim();
    return html`<nav class="destination" part="destination" aria-label=${this.t('destination', 'Destination')}><ol>${team ? html`<li>${team}</li>` : nothing}<li aria-current="location">${bounded(this.channelName, label)}</li></ol></nav>`;
  }

  private renderSegment(segment: ChannelMessageSegment): TemplateResult | string | typeof nothing {
    if (segment.type === 'break') return html`<br>`;
    if (segment.type === 'mention') return html`<span class="mention" part="mention" data-mention-id=${bounded(segment.id, 256)}>@${bounded(segment.label, CHANNEL_MESSAGE_PREVIEW_LIMITS.label)}</span>`;
    if (segment.type === 'text') return bounded(segment.text, CHANNEL_MESSAGE_PREVIEW_LIMITS.segmentText);
    return nothing;
  }

  /** The destination line, the author row, then the body. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span><span class="sk-block"></span>`;
  }

  protected override get reservesReadyBox(): boolean { return true; }

  protected override renderReady(): TemplateResult {
    const importance = CHANNEL_MESSAGE_IMPORTANCE.includes(this.importance) ? this.importance : 'normal';
    const author = bounded(this.authorName, CHANNEL_MESSAGE_PREVIEW_LIMITS.label);
    const subject = bounded(this.subject, CHANNEL_MESSAGE_PREVIEW_LIMITS.label).trim();
    const reply = this.replyTo && typeof this.replyTo === 'object' ? this.replyTo : null;
    const files = this.fileList;
    const blocked = bounded(this.blockedReason, CHANNEL_MESSAGE_PREVIEW_LIMITS.reason).trim();
    const interactive = this.stateKind === 'ready' && !this.disabled;

    return html`<article class="root" part="root" aria-labelledby="preview-author" data-importance=${importance} ?data-blocked=${blocked !== ''}>
      ${this.renderDestination()}
      <div class="post" part="post">
        <aui-avatar class="avatar" part="avatar" name=${author} image-url=${bounded(this.authorImageUrl, 2_048)} size="md" live-region-mode="delegated"></aui-avatar>
        <div class="content">
          <div class="byline">
            <span class="author" part="author" id="preview-author">${author}</span>
            ${importance !== 'normal' ? html`<span class="importance" part="importance" data-importance=${importance}>${importance === 'urgent' ? this.t('urgent', 'Urgent') : this.t('important', 'Important')}</span>` : nothing}
          </div>
          ${reply ? html`<blockquote class="reply-to" part="reply-to"><span class="reply-author">${this.t('replyingTo', 'Replying to {author}', { author: bounded(reply.authorName, CHANNEL_MESSAGE_PREVIEW_LIMITS.label) })}</span><span class="reply-snippet">${bounded(reply.snippet, CHANNEL_MESSAGE_PREVIEW_LIMITS.label)}</span></blockquote>` : nothing}
          <p class="subject" part="subject" ?hidden=${!subject}>${subject}</p>
          <p class="body" part="body">${this.bodySegments.map((segment) => this.renderSegment(segment))}</p>
          ${files.length ? html`<ul class="attachments" part="attachments" aria-label=${this.t('attachments', 'Attachments')}>${files.map((file) => html`<li><aui-attachment-chip live-region-mode="delegated" item-key=${bounded(file.key, 256)} name=${bounded(file.name, 255)} kind=${file.kind} .sizeBytes=${typeof file.sizeBytes === 'number' ? file.sizeBytes : null}></aui-attachment-chip></li>`)}</ul>` : nothing}
        </div>
      </div>
      <p class="blocked" part="blocked-reason" id="blocked-reason" ?hidden=${!blocked}>${blocked}</p>
      <div class="actions" part="actions">
        <button type="button" part="edit-button" ?disabled=${!interactive} @click=${() => this.request('aui-channel-message-preview-edit-requested')}>${this.t('edit', 'Edit')}</button>
        <button type="button" class="primary" part="send-button" ?disabled=${!interactive || blocked !== ''} aria-describedby=${blocked ? 'blocked-reason' : nothing} @click=${() => this.request('aui-channel-message-preview-send-requested')}>${this.t('send', 'Send')}</button>
      </div>
    </article>`;
  }
}

export const ChannelMessagePreviewEntry = defineComponent({
  name: 'ChannelMessagePreview',
  tagName: 'aui-channel-message-preview',
  description:
    'Preview a chat or channel post exactly as it will be sent: the destination (team and channel, or chat ' +
    'participants), the author, the body with @mention pills and line breaks, attachments, importance, and the ' +
    'message it replies to. Mentions come from the host as resolved segments and are never detected from text. ' +
    'Edit and Send are request events only; set blockedReason to disable Send and say why.',
  props: z.object({
    destinationKind: z.enum(CHANNEL_DESTINATION_KINDS).describe('"channel" for a team channel post, "chat" for a chat message.'),
    teamName: limitedText().max(CHANNEL_MESSAGE_PREVIEW_LIMITS.label).optional().describe('Team name, for a channel destination.'),
    channelName: limitedText().max(CHANNEL_MESSAGE_PREVIEW_LIMITS.label).optional().describe('Channel name; required for a channel destination.'),
    participants: z.array(limitedText().max(CHANNEL_MESSAGE_PREVIEW_LIMITS.label)).max(CHANNEL_MESSAGE_PREVIEW_LIMITS.participants).optional().describe('Participant display names; required for a chat destination.'),
    authorName: limitedText().trim().min(1).max(CHANNEL_MESSAGE_PREVIEW_LIMITS.label).describe('Display name of the author.'),
    authorImageUrl: limitedText().max(2_048).optional().describe('Optional author picture URL; initials show when absent or broken.'),
    subject: limitedText().max(CHANNEL_MESSAGE_PREVIEW_LIMITS.label).optional().describe('Optional post subject shown above the body.'),
    segments: z.array(segmentSchema).max(CHANNEL_MESSAGE_PREVIEW_LIMITS.segments).describe('Body as ordered text, mention and break segments. All render as text.'),
    attachments: z.array(attachmentSchema).max(CHANNEL_MESSAGE_PREVIEW_LIMITS.attachments).optional().describe('Files that will be attached.'),
    importance: z.enum(CHANNEL_MESSAGE_IMPORTANCE).optional().describe('Delivery importance: normal, high, or urgent.'),
    replyTo: replyToSchema.nullable().optional().describe('The message this post replies to, or null for a new post.'),
    blockedReason: limitedText().max(CHANNEL_MESSAGE_PREVIEW_LIMITS.reason).optional().describe('Why the post cannot be sent. Non-empty disables Send and shows the reason.'),
    disabled: z.boolean().optional().describe('Disable Edit and Send, for example while the host is sending.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. The preview stays visible while streaming or offline.'),
  }),
  elementProperties: [
    { name: 'destinationKind', kind: 'string' }, { name: 'teamName', kind: 'string' }, { name: 'channelName', kind: 'string' },
    { name: 'participants', kind: 'json' }, { name: 'authorName', kind: 'string' }, { name: 'authorImageUrl', kind: 'string' },
    { name: 'subject', kind: 'string' }, { name: 'segments', kind: 'json' }, { name: 'attachments', kind: 'json' },
    { name: 'importance', kind: 'string' }, { name: 'replyTo', kind: 'json' }, { name: 'blockedReason', kind: 'string' },
    { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    Edit: { browserName: 'aui-channel-message-preview-edit-requested', description: 'Ask the host to reopen the message for editing.', detail: z.object({}) },
    Send: { browserName: 'aui-channel-message-preview-send-requested', description: 'Ask the host to send the message. Never emitted while blocked or disabled.', detail: z.object({}) },
  },
  acceptsChildren: false,
  parts: ['root', 'destination', 'post', 'avatar', 'author', 'importance', 'reply-to', 'subject', 'body', 'mention', 'attachments', 'blocked-reason', 'actions', 'edit-button', 'send-button', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: {
    destinationKind: 'channel', teamName: 'Account team', channelName: 'Renewals', authorName: 'Sam Rivera',
    segments: [
      { type: 'mention', id: 'u1', label: 'Jordan Lee' }, { type: 'text', text: ' the renewal terms are ready for review.' },
      { type: 'break' }, { type: 'text', text: 'The discount now applies to the full year.' },
    ],
    attachments: [{ key: 'a1', name: 'renewal-terms.pdf', kind: 'document', sizeBytes: 184_320 }],
    importance: 'high', replyTo: { authorName: 'Jordan Lee', snippet: 'Where are we on the renewal?' }, blockedReason: '', disabled: false, state: 'ready',
  } },
  render: ({ props, dispatch }) => html`<aui-channel-message-preview
      destination-kind=${String(props.destinationKind ?? 'channel')} team-name=${String(props.teamName ?? '')} channel-name=${String(props.channelName ?? '')}
      .participants=${(props.participants as string[]) ?? []} author-name=${String(props.authorName ?? '')} author-image-url=${String(props.authorImageUrl ?? '')}
      subject=${String(props.subject ?? '')} .segments=${(props.segments as ChannelMessageSegment[]) ?? []} .attachments=${(props.attachments as ChannelMessageAttachment[]) ?? []}
      importance=${String(props.importance ?? 'normal')} .replyTo=${(props.replyTo as ChannelMessageReplyTo | null) ?? null}
      blocked-reason=${String(props.blockedReason ?? '')} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')}
      @aui-channel-message-preview-edit-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-channel-message-preview-send-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-channel-message-preview>`,
});

registerComponent(ChannelMessagePreviewEntry);
