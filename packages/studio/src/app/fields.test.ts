import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { blankValue, fieldsOf, humanize } from './fields.js';

const field = (schema: z.ZodTypeAny, name = 'value') => fieldsOf(z.object({ [name]: schema }))[0]!;

describe('fieldsOf', () => {
  it('reads each kind of setting through its wrappers', () => {
    expect(field(z.string().trim().max(80).optional().describe('Shown first.'))).toMatchObject({ required: false, help: 'Shown first.', control: { kind: 'text', maxLength: 80 } });
    expect(field(z.string().max(4000), 'description').control).toEqual({ kind: 'text', long: true, maxLength: 4000 });
    expect(field(z.enum(['low', 'high']).nullable())).toMatchObject({ nullable: true, control: { kind: 'choice', options: ['low', 'high'] } });
    expect(field(z.union([z.literal('auto'), z.literal('2')])).control).toEqual({ kind: 'choice', options: ['auto', '2'] });
    expect(field(z.number().int().min(1).max(9)).control).toEqual({ kind: 'number', integer: true, min: 1, max: 9 });
    expect(field(z.union([z.number(), z.string()])).control).toMatchObject({ kind: 'text' });
    expect(field(z.array(z.string())).control).toEqual({ kind: 'lines' });
    expect(field(z.array(z.object({ id: z.string() }))).control).toMatchObject({ kind: 'rows', fields: [{ name: 'id' }] });
  });

  it('falls back to JSON for anything a form would misrepresent', () => {
    expect(field(z.record(z.string(), z.unknown())).control).toEqual({ kind: 'json' });
    expect(field(z.array(z.object({ rows: z.array(z.object({ id: z.string() })) }))).control)
      .toMatchObject({ kind: 'rows', fields: [{ control: { kind: 'json' } }] });
  });

  it('puts required settings first and starts a new row with only those', () => {
    const rows = field(z.array(z.object({ note: z.string().optional(), tone: z.enum(['a', 'b']), count: z.number().min(1) }))).control;
    if (rows.kind !== 'rows') throw new Error('expected rows');
    expect(rows.fields.map((entry) => entry.name)).toEqual(['tone', 'count', 'note']);
    expect(blankValue({ kind: 'group', fields: rows.fields })).toEqual({ tone: 'a', count: 1 });
  });

  it('writes setting names as words', () => {
    expect(['effectiveDate', 'imageUrl', 'toolName', 'up-is-good', 'checkpointId'].map(humanize)).toEqual(['Effective date', 'Image URL', 'Tool name', 'Up is good', 'Checkpoint ID']);
  });
});
