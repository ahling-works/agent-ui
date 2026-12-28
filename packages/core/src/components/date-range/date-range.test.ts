import { beforeEach, describe, expect, it } from 'vitest';
import './date-range.js';
import { DateRange } from './date-range.js';

async function mount(props: Partial<DateRange> = {}): Promise<DateRange> {
  const el = document.createElement('aui-date-range') as DateRange;
  Object.assign(el, { state: 'ready', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('DateRange', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('keeps non-ISO values visible', async () => {
    const el = await mount({ start: 'Jan 5 2024', end: '2024/01/08' });
    expect(el.shadowRoot?.textContent).toContain('Jan 5 2024');
    expect(el.shadowRoot?.textContent).toContain('2024/01/08');
  });

  it('requests edits without mutating host-owned values', async () => {
    const el = await mount({ start: '2024-01-05', end: '2024-01-08' });
    const seen: unknown[] = [];
    el.addEventListener('aui-range-changed', (event) => seen.push((event as CustomEvent).detail));
    const input = el.shadowRoot?.querySelector<HTMLInputElement>('input[aria-label="Start date"]');
    if (!input) throw new Error('start input missing');
    Object.defineProperty(input, 'value', { configurable: true, value: '2024-02-01' });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(el.start).toBe('2024-01-05');
    expect(seen).toEqual([{ start: '2024-02-01', end: '2024-01-08' }]);
  });
});
