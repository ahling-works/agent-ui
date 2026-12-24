import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';

const plainText = (maximum: number) => limitedText().max(maximum).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/);

export const messageAttachmentSchema = z.object({
  id: plainText(128).min(1).describe('Stable host-owned attachment identifier.'),
  name: plainText(512).min(1).describe('Visible file name.'),
  sizeLabel: plainText(64).optional().describe('Optional host-formatted size, such as 1.8 MB.'),
  mediaType: plainText(128).optional().describe('Optional host-provided media type label.'),
}).strict();

export const messageDraftSchema = z.object({
  recipients: z.array(plainText(320).min(1)).max(50).describe('Unresolved recipient text. The host validates and resolves every entry.'),
  subject: plainText(998).describe('Editable message subject.'),
  body: plainText(100_000).describe('Editable message body source.'),
  bodyFormat: z.enum(['plain', 'formatted']).describe('Whether the host should treat the body as plain or formatted source.'),
  attachments: z.array(messageAttachmentSchema).max(20).describe('Host-owned attachment metadata; no file content is carried by this component.'),
}).strict();

export type MessageDraft = z.infer<typeof messageDraftSchema>;
export type MessageAttachment = z.infer<typeof messageAttachmentSchema>;

export function validMessageDraft(value: unknown): MessageDraft | undefined {
  const parsed = messageDraftSchema.safeParse(value);
  if (!parsed.success || JSON.stringify(parsed.data).length > 262_144) return undefined;
  if (new Set(parsed.data.attachments.map((item) => item.id)).size !== parsed.data.attachments.length) return undefined;
  return parsed.data;
}

export const SAMPLE_MESSAGE_DRAFT = messageDraftSchema.parse({
  recipients: ['Avery Morgan <avery@example.com>', 'Operations team'],
  subject: 'Quarterly business review',
  body: 'Hello team,\n\nThe quarterly review is ready. Please review the results and next steps before Friday.',
  bodyFormat: 'formatted',
  attachments: [{ id: 'review', name: 'quarterly-review.docx', sizeLabel: '1.8 MB', mediaType: 'DOCX' }],
});
