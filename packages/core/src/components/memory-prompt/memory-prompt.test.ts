import { afterEach, describe, expect, it, vi } from 'vitest';
import { type MemoryPrompt } from './memory-prompt.js';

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

describe('MemoryPrompt', () => {
  it.each([['keep', true], ['drop', false]])('reports %s and waits for the host', async (part, keep) => {
    const prompt = await mount<MemoryPrompt>('aui-memory-prompt', { noteKey: 'n', note: 'You like mornings.' });
    const heard = vi.fn();
    prompt.addEventListener('aui-memory-answered', (event) => heard((event as CustomEvent).detail));
    find(prompt, `[part="${part}"]`).click();
    await settle(prompt);
    expect(heard).toHaveBeenCalledWith({ noteKey: 'n', keep });
    expect(shadow(prompt).querySelector('[role="status"].ask')).toBeNull();
  });

  it('stops asking once the host has settled it', async () => {
    const prompt = await mount<MemoryPrompt>('aui-memory-prompt', { note: 'You like mornings.', status: 'kept' });
    expect(shadow(prompt).querySelector('button')).toBeNull();
    expect(find(prompt, '.ask').textContent).toContain('Remembered');
  });
});
