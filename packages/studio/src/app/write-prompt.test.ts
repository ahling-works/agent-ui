import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { fieldsOf } from './fields.js';
import { canWrite, fieldsToWrite, fitText, readAnswer, writePrompt } from './write-prompt.js';
import { EMPTY_DRAFT } from '../draft/draft.js';

const FIELDS = fieldsOf(z.object({
  title: z.string().max(20), body: z.string().optional(), tone: z.enum(['info', 'warning']), effects: z.array(z.string()),
  imageUrl: z.string(), itemId: z.string(), total: z.number(), columns: z.number(), items: z.array(z.object({ label: z.string(), value: z.number().optional() })),
}));
const names = (fields: readonly { readonly name: string }[]) => fields.map((field) => field.name).sort();

describe('writing settings', () => {
  it('writes words, lists and figures, and leaves choices, links and ids to a person', () => {
    expect(names(FIELDS.filter(canWrite))).toEqual(['body', 'effects', 'items', 'title', 'total']);
  });

  it('fills blanks first, so nothing a person wrote is replaced', () => {
    const typed = { title: 'Mine', body: ' ', effects: ['One'], total: 4, items: [] };
    expect(names(fieldsToWrite(FIELDS, typed))).toEqual(['body', 'items']);
    expect(names(fieldsToWrite(FIELDS, { ...typed, body: 'Mine too', items: [{ label: 'A' }] }))).toEqual(['body', 'effects', 'items', 'title', 'total']);
  });

  it('tells the model what each field takes', () => {
    const { text } = writePrompt({ draft: EMPTY_DRAFT, about: 'its card', fields: FIELDS, values: { title: 'Old' } });
    expect(text).toContain('text of at most 20 characters. Now: "Old"');
    expect(text).toContain('objects like { label: text, value (optional): a number }');
  });

  it('reads an answer with words or a fence around it, and refuses anything else', () => {
    expect(readAnswer('Sure:\n```json\n{"title":"A {b}"}\n```')).toEqual({ title: 'A {b}' });
    for (const bad of ['', 'No.', '{"title":', '[1]']) expect(readAnswer(bad)).toBeUndefined();
  });

  it('cuts text at a word when it runs over', () => {
    const { control } = FIELDS.find((field) => field.name === 'title')!;
    expect(fitText('Quarterly storage, by team', control)).toBe('Quarterly storage');
    expect(fitText('  Storage ', control)).toBe('Storage');
  });
});
