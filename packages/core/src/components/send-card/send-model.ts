import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';

const plainText = (maximum: number) =>
  limitedText().max(maximum).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/);

/** Outlook (mail) or Teams. Teams offers no Cc, Bcc, subject or attachments. */
export const SEND_CARD_CHANNELS = ['mail', 'teams'] as const;
export type SendCardChannel = (typeof SEND_CARD_CHANNELS)[number];

/**
 * Where the confirm-and-send gate has got to. Library vocabulary, mirroring
 * `ChatSendCardState` (WagonWorks desktop, `ChatSendCard.razor`) 1:1 so the
 * installer's adoption PR is a rename, not a redesign: `editing` and
 * `refused` are the only phases the body and (unlocked) addressing stay
 * editable in, `sending` and `sent` are terminal-in-progress and terminal,
 * and `dismissed` is the closed card a host still renders once to finish an
 * exit transition.
 */
export const SEND_CARD_PHASES = ['editing', 'sending', 'sent', 'refused', 'dismissed'] as const;
export type SendCardPhase = (typeof SEND_CARD_PHASES)[number];

/** What the host established about a recipient before the press. */
export const SEND_CARD_RECIPIENT_STATUSES = ['inside', 'outside', 'unchecked'] as const;
export type SendCardRecipientStatus = (typeof SEND_CARD_RECIPIENT_STATUSES)[number];

export const sendCardRecipientSchema = z
  .object({
    address: plainText(320).min(1).describe('The address that will actually be written to.'),
    displayName: plainText(256).optional().describe("The recipient's real name, when the directory resolved one."),
    status: z
      .enum(SEND_CARD_RECIPIENT_STATUSES)
      .describe('Inside the organization, outside it (ordinary for mail, flagged for Teams), or not checked yet.'),
  })
  .strict();
export type SendCardRecipient = z.infer<typeof sendCardRecipientSchema>;

export const sendCardAttachmentSchema = z
  .object({
    id: plainText(128).min(1).describe('Stable host-owned attachment identifier.'),
    name: plainText(512).min(1).describe('The name the recipient will see.'),
    sizeLabel: plainText(64).optional().describe('Optional host-formatted size, such as "1.8 MB".'),
    problem: plainText(256).optional().describe('Plain-language reason this attachment cannot be sent, when it cannot.'),
  })
  .strict();
export type SendCardAttachment = z.infer<typeof sendCardAttachmentSchema>;

/**
 * The immutable thread this message answers. Never a Graph identifier — see
 * `HomeMailReplyOrigin` (WagonWorks desktop, `IHomeMessageSender.cs`), which
 * exists specifically so that value is never rendered or logged. Presence
 * alone is the fact this component acts on: it locks `to`, `cc` and the
 * subject, because Graph — not the assistant's draft — owns who a reply
 * reaches and what its subject is.
 */
export const sendCardReplyOriginSchema = z
  .object({
    label: plainText(256).min(1).describe('Plain-language description of the thread this reply targets, e.g. "Replying to Avery Morgan".'),
  })
  .strict();
export type SendCardReplyOrigin = z.infer<typeof sendCardReplyOriginSchema>;

export const sendCardBannerSchema = z
  .object({
    tone: z.enum(['warning', 'blocked']).describe('"warning" still allows sending; "blocked" means Send must stay disabled.'),
    text: plainText(280).min(1).describe("What is wrong, in the surface's own words."),
  })
  .strict();
export type SendCardBanner = z.infer<typeof sendCardBannerSchema>;

export function isSendCardRecipient(value: unknown): value is SendCardRecipient {
  return sendCardRecipientSchema.safeParse(value).success;
}

export function isSendCardAttachment(value: unknown): value is SendCardAttachment {
  return sendCardAttachmentSchema.safeParse(value).success;
}

export function isSendCardReplyOrigin(value: unknown): value is SendCardReplyOrigin {
  return sendCardReplyOriginSchema.safeParse(value).success;
}

export function isSendCardBanner(value: unknown): value is SendCardBanner {
  return sendCardBannerSchema.safeParse(value).success;
}

export const SAMPLE_SEND_CARD_TO: SendCardRecipient[] = [
  { address: 'avery@example.com', displayName: 'Avery Morgan', status: 'inside' },
];

export const SAMPLE_SEND_CARD_CC: SendCardRecipient[] = [
  { address: 'ops@partner.example.com', displayName: 'Partner Ops', status: 'outside' },
];

export const SAMPLE_SEND_CARD_BCC: SendCardRecipient[] = [
  { address: 'records@example.com', status: 'unchecked' },
];
