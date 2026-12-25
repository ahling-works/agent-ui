import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';

const text = limitedText().max(512).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/);
export const documentSchema = z.object({
  format: z.enum(['document', 'presentation']),
  design: z.object({
    title: text,
    purpose: text.optional(),
    subtitle: text.optional(),
    organization: text.optional(),
    preparedFor: text.optional(),
    theme: z.enum(['executive', 'modern', 'minimal']).default('executive'),
    density: z.enum(['comfortable', 'compact']).default('comfortable'),
    paper: z.enum(['letter', 'a4']).default('letter'),
    pageNumbers: z.boolean().default(true),
    coverPage: z.boolean().default(false),
  }).strict(),
  sections: z.array(z.object({ heading: text, lines: z.array(text).max(32) }).strict()).max(64),
  table: z.object({ columns: z.array(text.min(1)).min(1).max(32), rows: z.array(z.array(text).max(32)).max(4096) }).strict().nullish(),
}).strict();
export type DocumentDraft = z.infer<typeof documentSchema>;
export function validDocument(value: unknown): DocumentDraft | undefined {
  const parsed = documentSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const d = parsed.data;
  if (!d.sections.length && !d.table || d.table?.rows.some(r => r.length > d.table!.columns.length)
    || d.table?.columns.some(c => !c.trim()) || JSON.stringify(d).length > 1048576) return undefined;
  return d;
}
export const SAMPLE_DOCUMENT = documentSchema.parse({
  format: 'document', design: { title: 'Quarterly business review', purpose: 'Executive report', subtitle: 'Results, decisions, and next steps', organization: 'Agent UI Kit', preparedFor: 'Leadership team' },
  sections: [
    { heading: 'Executive summary', lines: ['The team delivered the agreed milestones. Review the results and next steps before sharing this document.', 'Illustrative content for the document preview.'] },
    { heading: 'Next steps', lines: ['Confirm the priorities with each workstream owner.'] },
  ],
  table: { columns: ['Workstream', 'Status'], rows: [['Delivery', 'On track'], ['Operations', 'Review planned']] },
});
