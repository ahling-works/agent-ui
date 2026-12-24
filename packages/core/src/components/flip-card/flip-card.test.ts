import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FlipCard } from './flip-card.js';

async function mount<T extends HTMLElement>(tag: string, props: Partial<T>): Promise<T> {
  const element = Object.assign(document.createElement(tag), { state: 'ready' }, props) as unknown as T & { updateComplete: Promise<boolean> };
  document.body.append(element);
  await element.updateComplete;
  return element;
}
const settle = (element: HTMLElement) => (element as unknown as { updateComplete: Promise<boolean> }).updateComplete;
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

describe('FlipCard', () => {
  it('keeps the answer from a screen reader until it is turned', async () => {
    const card = await mount<FlipCard>('aui-flip-card', { heading: 'Today', text: 'Begin again.' });
    const face = () => find(card, '.front');
    const said = () => find(card, '.said').textContent;
    expect(face().getAttribute('aria-hidden')).toBe('true');
    expect(said()).toBe('');
    card.turned = true;
    await settle(card);
    expect(face().getAttribute('aria-hidden')).toBe('false');
    expect(said()).toBe('Begin again.');
  });

  it('asks to turn and leaves the turning to the host', async () => {
    const card = await mount<FlipCard>('aui-flip-card', { heading: 'Today', text: 'Begin again.' });
    const heard = vi.fn();
    card.addEventListener('aui-flip-requested', (event) => heard((event as CustomEvent).detail));
    find(card, 'button').click();
    expect(heard).toHaveBeenCalledWith({ turned: true });
    expect(card.turned).toBe(false);
  });
});
