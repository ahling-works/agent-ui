import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import { slottedControls } from '../../slotted-controls.js';
import type { SurfaceState } from '../../states.js';
import styles from './send-card.css?inline';
import {
  SEND_CARD_CHANNELS,
  SEND_CARD_PHASES,
  SEND_CARD_RECIPIENT_STATUSES,
  sendCardAttachmentSchema,
  sendCardBannerSchema,
  sendCardRecipientSchema,
  sendCardReplyOriginSchema,
  isSendCardAttachment,
  isSendCardBanner,
  isSendCardRecipient,
  isSendCardReplyOrigin,
  SAMPLE_SEND_CARD_TO,
  SAMPLE_SEND_CARD_CC,
  SAMPLE_SEND_CARD_BCC,
  type SendCardAttachment,
  type SendCardBanner,
  type SendCardChannel,
  type SendCardPhase,
  type SendCardRecipient,
  type SendCardReplyOrigin,
} from './send-model.js';
export {
  sendCardRecipientSchema, sendCardAttachmentSchema, sendCardReplyOriginSchema, sendCardBannerSchema,
} from './send-model.js';
export type {
  SendCardChannel, SendCardPhase, SendCardRecipient, SendCardAttachment, SendCardReplyOrigin, SendCardBanner,
} from './send-model.js';

const STATE_COPY = {
  loading: { title: 'Preparing this message' },
  streaming: { title: 'Receiving this message', detail: 'The draft is still arriving.' },
  empty: { title: 'Nothing to send', detail: 'This card arrived with no recipient, subject or body.', action: 'Ask the host for the complete draft' },
  error: { title: 'Could not show this message', detail: 'Check its recipients, subject and body.' },
  offline: { title: 'Sending is paused', detail: 'Reconnect before editing or sending.' },
  ready: { title: 'Confirm and send' },
} satisfies SurfaceStateCopy;

/** The three recipient groups. Bcc is never merged into the other two. */
const RECIPIENT_GROUPS = ['to', 'cc', 'bcc'] as const;
type RecipientGroup = (typeof RECIPIENT_GROUPS)[number];

const GROUP_LABEL: Record<RecipientGroup, string> = { to: 'To', cc: 'Cc', bcc: 'Bcc' };

function dispatchDetail(host: HTMLElement, name: string, detail: Record<string, unknown>): void {
  host.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
}

/**
 * The confirm-and-send gate for one Outlook or Teams message.
 *
 * Extracted from the WagonWorks desktop's hand-written `ChatSendCard.razor` /
 * `ChatRecipientRow.razor` shell, which every real send in the product
 * (100% of measured Graph actions, 60-day telemetry: `outlook` and
 * `teams_chat`, nothing else) renders through today. This element NEVER
 * sends a message and never calls Graph — it requests edits, the host
 * resolves and validates them, and the actual Send control is the host's
 * own light-DOM child in the `actions` slot (see the class doc below for
 * why). Recipient strings a person types here stay unresolved until the
 * host validates them; `to`/`cc`/`bcc` are always the host's already-resolved
 * view.
 *
 * `to`, `cc` and `bcc` are three independent properties, never one combined
 * list: Bcc must never leak into a visible recipient group, so nothing in
 * this component ever concatenates them into a shared array or a shared
 * rendered container. `replyOrigin` — set only for a reply to an
 * app-owned thread Graph already fixed — locks `to`, `cc` and the subject:
 * once it is present, no draft edit through this card's own affordances can
 * touch them, in every phase, including `editing`.
 */
@customElement('aui-send-card')
export class SendCard extends SurfaceElement {
  static override styles = [stateStyles, slottedControls, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
  protected override get reservesReadyBox(): boolean { return true; }

  /** Outlook or Teams. Teams offers no Cc, Bcc, subject or attachments. */
  @property({ type: String }) accessor channel: SendCardChannel = 'mail';

  /** Where this confirm-and-send gate has got to. */
  @property({ type: String }) accessor phase: SendCardPhase = 'editing';

  /** Small label above the heading, in the surface's own voice. */
  @property({ type: String }) accessor kicker = '';

  /** Shown when there is no subject lane (Teams' target line). */
  @property({ type: String }) accessor heading = '';

  /** The mail subject. Ignored for Teams, which renders `heading` instead. */
  @property({ type: String }) accessor subject = '';

  /** Resolved To recipients. */
  @property({ type: Array }) accessor to: readonly SendCardRecipient[] = [];

  /** Resolved Cc recipients. Always empty outside `mail`. */
  @property({ type: Array }) accessor cc: readonly SendCardRecipient[] = [];

  /**
   * Resolved Bcc recipients, always empty outside `mail`. Rendered in its
   * own group, never merged with `to` or `cc` — see the class doc.
   */
  @property({ type: Array }) accessor bcc: readonly SendCardRecipient[] = [];

  /** The immutable reply target, or null for a new message. Locks `to`, `cc` and the subject. */
  @property({ type: Object, attribute: 'reply-origin' }) accessor replyOrigin: SendCardReplyOrigin | null = null;

  /** Whether the host authored the body as plain or formatted source. Always rendered as text. */
  @property({ type: String, attribute: 'body-format' }) accessor bodyFormat: 'plain' | 'formatted' = 'plain';

  /** The message body. Editable while `editing` or `refused`, unless offline or disabled by phase. */
  @property({ type: String }) accessor body = '';

  /** The most characters the body may carry, or undefined for no declared limit. */
  @property({ type: Number, attribute: 'body-max-length' }) accessor bodyMaxLength: number | undefined = undefined;

  /** Host-owned attachment metadata. Always empty outside `mail`. Never editable here. */
  @property({ type: Array }) accessor attachments: readonly SendCardAttachment[] = [];

  /** A warning or blocking notice, or null for none. */
  @property({ type: Object }) accessor banner: SendCardBanner | null = null;

  /** Status text carried through the lifecycle, such as "Sent". Empty string for none. */
  @property({ type: String, attribute: 'status-copy' }) accessor statusCopy = '';

  /** Docked at the foot of a column: no shell chrome, fills the parent height. */
  @property({ type: Boolean, reflect: true }) accessor docked = false;

  @state() private accessor toDraft = '';
  @state() private accessor ccDraft = '';
  @state() private accessor bccDraft = '';

  private draftFor(group: RecipientGroup): string {
    return group === 'to' ? this.toDraft : group === 'cc' ? this.ccDraft : this.bccDraft;
  }

  private setDraft(group: RecipientGroup, value: string): void {
    if (group === 'to') this.toDraft = value;
    else if (group === 'cc') this.ccDraft = value;
    else this.bccDraft = value;
  }

  /**
   * Whether `phase` alone puts this card in an editing shape -- independent
   * of `stateKind`. This decides which ELEMENTS `renderReady()` draws
   * (an `<input>`/`<textarea>` and its remove/add controls, versus static
   * text), and it must stay the same value on every call `renderReady()`
   * ever gets while `phase` itself is unchanged.
   *
   * That includes the two calls `reservesReadyBox` makes with `stateKind`
   * still `loading` or `streaming` (`SurfaceElement.renderReservedBox`) --
   * `renderReady()` is called there too, to measure and hold `ready`'s box.
   * The previous version of this getter folded `this.stateKind === 'ready'`
   * into the same flag that gated which elements were drawn, so those two
   * reserved-box calls drew the read-only shape (no subject input, no
   * recipient remove buttons or add-inputs, a `<p>` instead of a
   * `<textarea>`) while the real `ready` call — same `phase: 'editing'` —
   * drew the editing shape. Different elements is a different box: measured
   * 57px shorter in both arrival states, which is exactly the reflow
   * `reservesReadyBox` exists to prevent. See `interactive` below for the
   * flag that still gates ACTUAL edits.
   */
  private get editablePhase(): boolean {
    return this.phase === 'editing' || this.phase === 'refused';
  }

  /**
   * Whether the body and any unlocked addressing may ACTUALLY be edited
   * right now. This never changes which elements `editablePhase` draws --
   * it only disables them (`?disabled` below) and gates the `requestXxx`
   * dispatchers, so a control "stays in the tree ... and refuses a press"
   * while arriving, exactly as `SurfaceElement.reservesReadyBox` documents.
   */
  private get interactive(): boolean {
    return this.stateKind === 'ready' && this.editablePhase;
  }

  /**
   * `to` and `cc` are locked the moment a reply origin is set, in every
   * phase — an immutable reply target cannot be reopened by a later draft
   * edit. `bcc` is the sender's own private addition and is never part of
   * "the reply target" Graph fixed, so it stays editable.
   */
  private groupLocked(group: RecipientGroup): boolean {
    return group !== 'bcc' && this.replyOrigin !== null;
  }

  private get subjectLocked(): boolean {
    return this.replyOrigin !== null;
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (!SEND_CARD_CHANNELS.includes(this.channel) || !SEND_CARD_PHASES.includes(this.phase)) return 'error';

    const noSubjectLane = this.channel === 'teams';
    const headingBlank = this.heading.trim() === '';
    const subjectBlank = this.subject.trim() === '';
    const nothingToShow = this.to.length === 0
      && (noSubjectLane ? headingBlank : subjectBlank)
      && this.body.trim() === '';
    if (nothingToShow) return supplied === 'ready' ? 'empty' : supplied;

    if (!Array.isArray(this.to) || !this.to.every(isSendCardRecipient)) return 'error';
    if (!Array.isArray(this.cc) || !this.cc.every(isSendCardRecipient)) return 'error';
    if (!Array.isArray(this.bcc) || !this.bcc.every(isSendCardRecipient)) return 'error';
    if (!Array.isArray(this.attachments) || !this.attachments.every(isSendCardAttachment)) return 'error';
    if (this.replyOrigin !== null && !isSendCardReplyOrigin(this.replyOrigin)) return 'error';
    if (this.banner !== null && !isSendCardBanner(this.banner)) return 'error';
    if (this.bodyFormat !== 'plain' && this.bodyFormat !== 'formatted') return 'error';
    return supplied;
  }

  private requestSubjectChange(value: string): void {
    if (!this.interactive || this.channel !== 'mail' || this.subjectLocked) return;
    dispatchDetail(this, 'aui-send-card-subject-change-requested', { subject: value });
  }

  private requestBodyChange(value: string): void {
    if (!this.interactive) return;
    dispatchDetail(this, 'aui-send-card-body-change-requested', { body: value });
  }

  private requestSubmit(): void {
    if (!this.interactive) return;
    dispatchDetail(this, 'aui-send-card-submit-requested', {});
  }

  private requestAdd(group: RecipientGroup): void {
    const address = this.draftFor(group).trim();
    this.setDraft(group, '');
    if (address === '' || !this.interactive || this.groupLocked(group)) return;
    dispatchDetail(this, 'aui-send-card-recipient-add-requested', { group, address });
  }

  private requestRemove(group: RecipientGroup, address: string): void {
    if (!this.interactive || this.groupLocked(group)) return;
    dispatchDetail(this, 'aui-send-card-recipient-remove-requested', { group, address });
  }

  private onBodyKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) this.requestSubmit();
  }

  private onRecipientKeyDown(group: RecipientGroup, event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',' || event.key === ';') {
      event.preventDefault();
      this.requestAdd(group);
    }
  }

  private renderRecipientGroup(group: RecipientGroup, list: readonly SendCardRecipient[]): TemplateResult {
    const locked = this.groupLocked(group);
    // Structural: which elements this group draws. Stable across a real
    // `ready` render and a reserved-box `loading`/`streaming` render of the
    // same phase -- see `editablePhase`.
    const editable = this.editablePhase && !locked;
    // Behavioral: whether those elements, once drawn, currently respond.
    const enabled = editable && this.interactive;
    return html`
      <div class="recipients" part="recipients" data-group=${group} aria-label=${GROUP_LABEL[group]}>
        <span class="recipients-label" part="recipients-label">${GROUP_LABEL[group]}</span>
        ${list.map((recipient) => html`
          <span class="chip ${recipient.status === 'outside' ? 'is-external' : ''} ${recipient.status === 'unchecked' ? 'is-unchecked' : ''}"
            data-testid="send-card-recipient" data-group=${group}>
            <span class="chip-name" title=${recipient.displayName && recipient.displayName !== recipient.address ? recipient.address : ''}>${recipient.displayName || recipient.address}</span>
            ${editable ? html`
              <button type="button" class="chip-remove" data-testid="send-card-recipient-remove" data-group=${group}
                aria-label=${`Remove ${recipient.displayName || recipient.address} from ${GROUP_LABEL[group]}`}
                ?disabled=${!enabled}
                @click=${() => this.requestRemove(group, recipient.address)}>×</button>
            ` : nothing}
          </span>
        `)}
        ${editable ? html`
          <input type="email" class="recipient-input" data-testid="send-card-recipient-input" data-group=${group}
            aria-label=${`Add to ${GROUP_LABEL[group]}`} .value=${this.draftFor(group)}
            ?disabled=${!enabled}
            @input=${(event: Event) => this.setDraft(group, (event.target as HTMLInputElement).value)}
            @keydown=${(event: KeyboardEvent) => this.onRecipientKeyDown(group, event)}
            @blur=${() => this.requestAdd(group)} />
        ` : nothing}
      </div>
    `;
  }

  protected override renderReady(): TemplateResult {
    // Structural only -- see `editablePhase`'s doc for why this must not be
    // `this.interactive` here. `enabled` (below) is the runtime gate.
    const editable = this.editablePhase;
    const enabled = this.interactive;
    const useSubject = this.channel === 'mail';
    const showCcBcc = this.channel === 'mail';
    const busy = this.phase === 'sending';
    return html`
      <section class="root" part="root" data-channel=${this.channel} data-phase=${this.phase}
        data-banner-tone=${this.banner?.tone ?? ''} aria-busy=${busy ? 'true' : nothing}>
        <p class="kicker" part="kicker" data-testid="send-card-kicker">${this.kicker}</p>

        ${useSubject && editable && !this.subjectLocked ? html`
          <input type="text" class="subject-input" part="subject" data-testid="send-card-subject"
            aria-label="Subject" .value=${this.subject}
            ?disabled=${!enabled}
            @input=${(event: Event) => this.requestSubjectChange((event.target as HTMLInputElement).value)} />
        ` : html`
          <p class="heading" part="heading" data-testid="send-card-heading">${useSubject ? this.subject || this.heading : this.heading}</p>
        `}

        <div class="addressing" part="addressing">
          ${this.renderRecipientGroup('to', this.to)}
          ${showCcBcc && (this.cc.length > 0 || (editable && !this.groupLocked('cc'))) ? this.renderRecipientGroup('cc', this.cc) : nothing}
          ${showCcBcc ? html`<div class="recipients-bcc" part="recipients-bcc">${this.renderRecipientGroup('bcc', this.bcc)}</div>` : nothing}
        </div>

        <div class="body-field" part="body">
          ${editable ? html`
            <textarea class="body-input" data-testid="send-card-body" aria-label="Message"
              maxlength=${this.bodyMaxLength ?? nothing} .value=${this.body}
              ?disabled=${!enabled}
              @input=${(event: Event) => this.requestBodyChange((event.target as HTMLTextAreaElement).value)}
              @keydown=${(event: KeyboardEvent) => this.onBodyKeyDown(event)}></textarea>
          ` : html`<p class="body-read" part="body-read" data-testid="send-card-body-read">${this.body}</p>`}
          ${this.bodyMaxLength !== undefined ? html`
            <p class="body-count" data-testid="send-card-count">${this.body.length.toLocaleString()} of ${this.bodyMaxLength.toLocaleString()} characters</p>
          ` : nothing}
        </div>

        ${this.channel === 'mail' && this.attachments.length > 0 ? html`
          <div class="attachments" part="attachments" data-testid="send-card-attachments">
            ${this.attachments.map((attachment) => html`
              <p class="attachment" data-problem=${attachment.problem ? 'true' : 'false'}>
                <span class="attachment-name">${attachment.name}</span>
                <span>${attachment.problem ?? attachment.sizeLabel ?? ''}</span>
              </p>
            `)}
          </div>
        ` : nothing}

        ${this.banner ? html`<p class="banner" part="banner" data-tone=${this.banner.tone} data-testid="send-card-banner">${this.banner.text}</p>` : nothing}

        ${busy ? html`<div class="progress" part="progress" aria-hidden="true"><div class="progress-bar"></div></div>` : nothing}

        <div class="footer" part="footer">
          <p class="status" part="status" role="status" data-testid="send-card-status">${this.statusCopy}</p>
          <div class="actions" part="actions"><slot name="actions"></slot></div>
        </div>
      </section>
    `;
  }
}

const recipientGroupSchema = z.enum(RECIPIENT_GROUPS).describe('Which addressing group the request concerns.');

export const SendCardEntry = defineComponent({
  name: 'SendCard',
  tagName: 'aui-send-card',
  description:
    'The confirm-and-send gate for one Outlook or Teams message: resolved recipients, subject or Teams ' +
    'target, an editable body, read-only attachments and a banner. It never sends and never calls a ' +
    'provider API — it only proposes edits for host validation. Put the Send control in the "actions" ' +
    'slot so it stays host-owned light DOM even if this element is blocked or fails to upgrade.',
  whenToUse:
    'Show this immediately before an irreversible Outlook or Teams send, once recipients and body are ' +
    'ready for a person to read and edit one last time. Set "replyOrigin" for a reply so its recipients ' +
    'and subject render locked. Keep "channel" accurate: Teams hides Cc, Bcc, subject and attachments.',
  doNotUse:
    'Do not use it to compose a message from nothing — reach for MessageComposer for that draft. Do not ' +
    'render its own Send button: project the host\'s into "actions". Never treat any event it emits as ' +
    'permission to send; it only reports an edit for the host to validate.',
  alternatives: ['MessageComposer', 'ApprovalCard'],
  props: z.object({
    channel: z.enum(SEND_CARD_CHANNELS).describe('mail (Outlook) or teams. Teams hides Cc, Bcc, subject and attachments.'),
    phase: z.enum(SEND_CARD_PHASES).describe('editing, sending, sent, refused (edit again), or dismissed.'),
    kicker: z.string().describe("Small label above the heading, in the surface's own voice."),
    heading: z.string().describe('Shown when there is no subject lane (the Teams target line).'),
    subject: z.string().describe('The mail subject. Ignored for Teams, which renders heading instead.'),
    to: z.array(sendCardRecipientSchema).describe('Resolved To recipients.'),
    cc: z.array(sendCardRecipientSchema).describe('Resolved Cc recipients. Always empty outside mail.'),
    bcc: z
      .array(sendCardRecipientSchema)
      .describe('Resolved Bcc recipients, rendered in their own group and never merged into To or Cc. Always empty outside mail.'),
    replyOrigin: sendCardReplyOriginSchema
      .nullable()
      .describe('The immutable thread this message replies to, or null for a new message. Locks To, Cc and the subject.'),
    bodyFormat: z.enum(['plain', 'formatted']).describe('Whether the host authored the body as plain or formatted source. Always rendered as text.'),
    body: z.string().describe('The message body. Editable while editing or refused.'),
    bodyMaxLength: wholeNumber().positive().optional().describe('The most characters the body may carry.'),
    attachments: z.array(sendCardAttachmentSchema).describe('Host-owned, read-only attachment metadata. Always empty outside mail.'),
    banner: sendCardBannerSchema.nullable().describe('A warning or blocking notice shown above the footer, or null for none.'),
    statusCopy: z.string().describe('Status text carried through the lifecycle, such as "Sent". Empty string for none.'),
    docked: z.boolean().describe('Docked at the foot of a column: no shell chrome, fills the parent height.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('The host-provided surface state.'),
  }),
  elementProperties: [
    { name: 'channel', kind: 'string' },
    { name: 'phase', kind: 'string' },
    { name: 'kicker', kind: 'string' },
    { name: 'heading', kind: 'string' },
    { name: 'subject', kind: 'string' },
    { name: 'to', kind: 'json' },
    { name: 'cc', kind: 'json' },
    { name: 'bcc', kind: 'json' },
    { name: 'replyOrigin', kind: 'json' },
    { name: 'bodyFormat', kind: 'string' },
    { name: 'body', kind: 'string' },
    { name: 'bodyMaxLength', kind: 'number' },
    { name: 'attachments', kind: 'json' },
    { name: 'banner', kind: 'json' },
    { name: 'statusCopy', kind: 'string' },
    { name: 'docked', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    SubjectChangeRequested: {
      browserName: 'aui-send-card-subject-change-requested',
      description: 'Propose a new subject for host validation. Never emitted while replyOrigin is set.',
      detail: z.object({ subject: z.string().describe('The proposed subject text.') }),
    },
    BodyChangeRequested: {
      browserName: 'aui-send-card-body-change-requested',
      description: 'Propose a new body for host validation. This request never sends anything.',
      detail: z.object({ body: z.string().describe('The proposed body text.') }),
    },
    RecipientAddRequested: {
      browserName: 'aui-send-card-recipient-add-requested',
      description: 'Propose adding one unresolved address to a group. Never emitted for a locked group.',
      detail: z.object({
        group: recipientGroupSchema,
        address: z.string().describe('The unresolved address text as typed. The host resolves and validates it.'),
      }),
    },
    RecipientRemoveRequested: {
      browserName: 'aui-send-card-recipient-remove-requested',
      description: 'Propose removing one resolved recipient from a group. Never emitted for a locked group.',
      detail: z.object({
        group: recipientGroupSchema,
        address: z.string().describe('The resolved address to remove.'),
      }),
    },
    SubmitRequested: {
      browserName: 'aui-send-card-submit-requested',
      description:
        'A convenience request from the Ctrl+Enter / Cmd+Enter shortcut inside the body field. This is ' +
        'never the send gate itself — the host\'s own light-DOM control in "actions" is the only always-available ' +
        'affordance, so this element being blocked or failing to upgrade never removes the ability to send.',
      detail: z.object({}),
    },
  },
  acceptsChildren: true,
  slots: [
    {
      name: 'actions',
      description:
        'Host-owned Send/Cancel controls, rendered as light-DOM children so a blocked or unupgraded ' +
        'custom element can never remove the gate. This surface never emits a send or approval decision.',
    },
  ],
  personalization: null,
  states: STATE_COPY,
  parts: [
    'root', 'kicker', 'heading', 'subject', 'addressing', 'recipients', 'recipients-label',
    'recipients-bcc', 'body', 'body-read', 'attachments', 'banner', 'progress', 'footer', 'status',
    'actions', 'state', 'state-glyph', 'state-action',
  ],
  preview: {
    props: {
      channel: 'mail',
      phase: 'editing',
      kicker: 'DRAFT EMAIL',
      heading: 'New message',
      subject: 'Quarterly business review',
      to: SAMPLE_SEND_CARD_TO,
      cc: SAMPLE_SEND_CARD_CC,
      bcc: SAMPLE_SEND_CARD_BCC,
      replyOrigin: null,
      bodyFormat: 'plain',
      body: 'Hello team,\n\nThe quarterly review is ready. Please review before Friday.',
      attachments: [{ id: 'review', name: 'quarterly-review.docx', sizeLabel: '1.8 MB' }],
      banner: { tone: 'warning', text: 'One recipient is outside your organization.' },
      statusCopy: '',
      docked: false,
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-send-card
      channel=${String(props.channel ?? 'mail')}
      phase=${String(props.phase ?? 'editing')}
      kicker=${String(props.kicker ?? '')}
      heading=${String(props.heading ?? '')}
      subject=${String(props.subject ?? '')}
      .to=${(props.to as SendCardRecipient[]) ?? []}
      .cc=${(props.cc as SendCardRecipient[]) ?? []}
      .bcc=${(props.bcc as SendCardRecipient[]) ?? []}
      .replyOrigin=${(props.replyOrigin as SendCardReplyOrigin | null) ?? null}
      body-format=${String(props.bodyFormat ?? 'plain')}
      body=${String(props.body ?? '')}
      body-max-length=${props.bodyMaxLength === undefined ? nothing : String(props.bodyMaxLength)}
      .attachments=${(props.attachments as SendCardAttachment[]) ?? []}
      .banner=${(props.banner as SendCardBanner | null) ?? null}
      status-copy=${String(props.statusCopy ?? '')}
      ?docked=${props.docked === true}
      state=${String(props.state ?? 'ready')}
      @aui-send-card-subject-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-send-card-body-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-send-card-recipient-add-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-send-card-recipient-remove-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-send-card-submit-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('actions')}</aui-send-card>
  `,
});

registerComponent(SendCardEntry);
