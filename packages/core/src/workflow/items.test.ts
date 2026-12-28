import { describe, expect, it } from 'vitest';
import { fieldName, fieldNumber, fieldText, readText, workflowRows } from './items.js';

const labels = (items: unknown) => workflowRows(items).map(({ label }) => label);

describe('workflowRows', () => {
  it.each([[undefined], [null], [{}], ['text'], [7]])('reads %j as no rows', (items) => {
    expect(workflowRows(items)).toEqual([]);
  });

  it('skips entries that hold nothing readable and keeps the host order', () => {
    expect(labels([null, 'First', undefined, {}, { label: ' ' }, { label: 'Second' }, ''])).toEqual(['First', 'Second']);
  });

  it('names an item by the first naming field it has', () => {
    expect(labels([{ id: 'a1', title: 'By title' }, { name: 'By name' }, { description: 'By description' }, { id: 'a1', amount: 5 }]))
      .toEqual(['By title', 'By name', 'By description', 'a1']);
  });

  it('names an item without a naming field by its first readable field', () => {
    const [row] = workflowRows([{ note: null, amount: 5 }]);
    expect(row?.label).toBe('Amount: 5');
    expect(fieldText(row!, 'amount')).toBe('5');
  });

  it('keeps every other readable field, and never the text [object Object]', () => {
    const [row] = workflowRows([{ label: 'Metformin', dose: { value: 500, unit: 'mg' }, days: ['Mon', 'Tue'], stopped: false, note: '' }]);
    expect(row?.fields.map(({ name, text }) => [name, text])).toEqual([
      ['Dose', 'Value: 500, Unit: mg'], ['Days', 'Mon, Tue'], ['Stopped', 'false'],
    ]);
  });

  it('ends on an object that contains itself', () => {
    const loop: Record<string, unknown> = { label: 'Loop' };
    loop['self'] = loop;
    expect(labels([loop])).toEqual(['Loop']);
  });

  it('hands back the host value untouched', () => {
    const item = { label: 'Kept' };
    expect(workflowRows([item])[0]?.source).toBe(item);
  });
});

describe('reading values', () => {
  it('shows numbers and text exactly as sent', () => {
    expect([readText(0), readText(36.8), readText('36.80'), readText(-0.125)]).toEqual(['0', '36.8', '36.80', '-0.125']);
  });

  it('reads a Date, and nothing from an invalid one', () => {
    expect(readText(new Date('2026-03-12T08:30:00Z'))).toBe('2026-03-12T08:30:00.000Z');
    expect(readText(new Date('never'))).toBe('');
  });

  it('spells field names for people', () => {
    expect(['dueDate', 'due_date', 'last-sync', 'VAT'].map(fieldName)).toEqual(['Due date', 'Due date', 'Last sync', 'VAT']);
  });

  it('takes only a finite number as a number', () => {
    const [row] = workflowRows([{ label: 'A', count: 0, text: '12', broken: Number.NaN }]);
    expect(['count', 'text', 'broken', 'gone'].map((key) => fieldNumber(row!, key))).toEqual([0, undefined, undefined, undefined]);
    expect(fieldText(row!, 'text')).toBe('12');
  });
});
