import { beforeEach, describe, expect, it } from 'vitest';
import './action-bar.js';
import { ActionBar, ActionBarEntry } from './action-bar.js';

async function mount(props: Partial<ActionBar> = {}): Promise<ActionBar> {
  const el = document.createElement('aui-action-bar') as ActionBar;
  Object.assign(el, { state: 'ready', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('ActionBar', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders object item labels and preserves the raw selection', async () => {
    const el = await mount({ items: [{ label: 'Approve' }] });
    const seen: unknown[] = [];
    el.addEventListener('aui-item-selected', (event) => seen.push((event as CustomEvent).detail));
    expect(el.shadowRoot?.querySelector('button')?.textContent?.trim()).toBe('Approve');
    el.shadowRoot?.querySelector('button')?.click();
    expect(seen).toEqual([{ item: { label: 'Approve' } }]);
  });

  it('renders without throwing when items is null', async () => {
    const el = await mount({ items: null as unknown as readonly unknown[] });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
  });

  it('declares only events it dispatches', () => {
    expect(Object.keys(ActionBarEntry.events)).toEqual(['ItemSelected']);
  });
});
