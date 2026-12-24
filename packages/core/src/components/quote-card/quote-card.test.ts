import { afterEach, describe, expect, it, vi } from 'vitest';
import { type QuoteCard } from './quote-card.js';

async function mount<T extends HTMLElement>(tag: string, props: Partial<T>): Promise<T> {
  const element = Object.assign(document.createElement(tag), { state: 'ready' }, props) as unknown as T & { updateComplete: Promise<boolean> };
  document.body.append(element);
  await element.updateComplete;
  return element;
}
const settle = (element: HTMLElement) => (element as unknown as { updateComplete: Promise<boolean> }).updateComplete;
const kind = (element: HTMLElement) => (element as unknown as { stateKind: string }).stateKind;
function shadow(element: HTMLElement): ShadowRoot {
  const root = element.shadowRoot;
  if (root === null) throw new Error('The element has no shadow root.');
  return root;
}
function find<T extends Element = HTMLElement>(element: HTMLElement, selector: string): T {
  const match = shadow(element).querySelector<T>(selector);
  if (match === null) throw new Error(`Nothing matches ${selector}.`);
  return match;
}

afterEach(() => { document.body.replaceChildren(); });

const base = { quoteKey: 'q', quote: 'Exact words.', source: 'A book', note: 'For you.', views: [{ label: 'A critic', text: 'Or not.' }] };
const press = async (card: QuoteCard, part: string) => {
  find(card, `[part="${part}"]`).click();
  await settle(card);
};
const view = (card: QuoteCard) => find(card, '.view').textContent.trim();

describe('QuoteCard', () => {
  it('replaces the commentary in place and comes back round', async () => {
    const card = await mount<QuoteCard>('aui-quote-card', base);
    expect(view(card)).toBe('For you.');
    await press(card, 'deeper');
    expect(view(card)).toBe('A critic. Or not.');
    expect(shadow(card).querySelectorAll('.view')).toHaveLength(1);
    await press(card, 'deeper');
    expect(view(card)).toBe('For you.');
  });

  it('asks the host to save and never claims it did', async () => {
    const card = await mount<QuoteCard>('aui-quote-card', { ...base, savable: true });
    const heard = vi.fn();
    card.addEventListener('aui-quote-save-requested', (event) => heard((event as CustomEvent).detail));
    await press(card, 'save');
    expect(heard).toHaveBeenCalledWith({ quoteKey: 'q', saved: true });
    expect(card.saved).toBe(false);
  });

  it('never links an unsafe address', async () => {
    const card = await mount<QuoteCard>('aui-quote-card', { ...base, href: 'javascript:alert(1)' });
    expect(shadow(card).querySelector('a')).toBeNull();
    expect(find(card, 'cite').textContent).toBe('A book');
  });

  it('refuses words without a source', async () => {
    expect(kind(await mount<QuoteCard>('aui-quote-card', { quote: 'Unsourced.' }))).toBe('error');
    expect(kind(await mount<QuoteCard>('aui-quote-card', {}))).toBe('empty');
  });
});
