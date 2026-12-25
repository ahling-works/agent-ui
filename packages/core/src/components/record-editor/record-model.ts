import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';

const identifier = limitedText().min(1).max(128).regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
const label = limitedText().trim().min(1).max(80);
const shortText = limitedText().max(512).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/);
const longText = limitedText().max(2048).regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/);
const dateText = z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/);
const numberText = z.string().regex(/^$|^-?(?:\d+\.?\d*|\.\d+)$/);
const common = {
  id: identifier.describe('Stable field identifier used in change requests.'),
  label: label.describe('Short human-readable field label.'),
  hint: limitedText().max(160).optional().describe('Optional help for the selected field.'),
  required: z.boolean().optional().describe('Whether the host requires a non-empty value.'),
};

export const recordFieldSchema = z.discriminatedUnion('kind', [
  z.object({ ...common, kind: z.literal('text'), value: shortText, originalValue: shortText }).strict(),
  z.object({ ...common, kind: z.literal('multiline'), value: longText, originalValue: longText }).strict(),
  z.object({
    ...common,
    kind: z.literal('number'),
    value: numberText,
    originalValue: numberText,
    minimum: z.number().finite().optional(),
    maximum: z.number().finite().optional(),
  }).strict(),
  z.object({ ...common, kind: z.literal('date'), value: dateText, originalValue: dateText }).strict(),
  z.object({
    ...common,
    kind: z.literal('choice'),
    value: shortText,
    originalValue: shortText,
    options: z.array(z.object({ value: shortText, label }).strict()).min(1).max(24),
  }).strict(),
]);

export const editableRecordSchema = z.object({
  id: identifier.describe('Stable record identifier retained by the host.'),
  type: label.describe('Short record type, such as Account or Task.'),
  title: limitedText().trim().min(1).max(120).describe('Record title shown throughout the editor.'),
  subtitle: limitedText().max(160).optional().describe('Optional context such as owner or account.'),
  fields: z.array(recordFieldSchema).min(1).max(24).describe('Bounded editable fields and their original values.'),
}).strict();

export type RecordField = z.infer<typeof recordFieldSchema>;
export type EditableRecord = z.infer<typeof editableRecordSchema>;

export function validEditableRecord(value: unknown): EditableRecord | undefined {
  const parsed = editableRecordSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const record = parsed.data;
  if (new Set(record.fields.map((field) => field.id)).size !== record.fields.length) return undefined;
  for (const field of record.fields) {
    if (field.required && field.value.trim() === '') return undefined;
    if (field.kind === 'choice' && field.value !== '' && !field.options.some((option) => option.value === field.value)) return undefined;
    if (field.kind === 'number' && field.value !== '') {
      const number = Number(field.value);
      if (!Number.isFinite(number) || field.minimum !== undefined && number < field.minimum || field.maximum !== undefined && number > field.maximum) return undefined;
    }
  }
  return JSON.stringify(record).length <= 65536 ? record : undefined;
}

export const SAMPLE_EDITABLE_RECORD = editableRecordSchema.parse({
  id: 'account-1042',
  type: 'Account',
  title: 'Northwind Renewables',
  subtitle: 'Owner: Morgan Lee',
  fields: [
    { id: 'status', label: 'Status', kind: 'choice', value: 'review', originalValue: 'active', options: [{ value: 'active', label: 'Active' }, { value: 'review', label: 'Needs review' }] },
    { id: 'renewal', label: 'Renewal date', kind: 'date', value: '2026-10-15', originalValue: '2026-10-15' },
    { id: 'notes', label: 'Notes', kind: 'multiline', value: 'Confirm the implementation timeline.', originalValue: 'Confirm the implementation timeline.' },
  ],
});
