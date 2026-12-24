import { afterEach, describe, expect, it, vi } from 'vitest';
import { type MemoryPrompt } from './memory-prompt.js';

async function mount<T extends HTMLElement>(tag: string, props: Partial<T>): Promise<T> {
  const element = Object.assign(document.createElement(tag), { state: 'ready' }, props) as unknown as T & { updateComplete: Promise<boolean> };
  document.body.append(element);
  await element.updateComplete;
  return element;
}
const settle = (element: HTMLElement) => (element as unknown as { updateComplete: Promise<boolean> }).updateComplete;
const kind = (element: HTMLElement) => (element as unknown as { stateKind: string }).stateKind;

afterEach(() => { document.body.replaceChildren(); });

describe('MemoryPrompt', () => {
  it.each([['keep', true], ['drop', false]])('reports %s and waits for the host', async (part, keep) => {
    const prompt = await mount<MemoryPrompt>('aui-memory-prompt', { noteKey: 'n', note: 'You like mornings.' });
    const heard = vi.fn();
    prompt.addEventListener('aui-memory-answered', (event) => heard((event as CustomEvent).detail));
    prompt.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`)!.click();
    await settle(prompt);
    expect(heard).toHaveBeenCalledWith({ noteKey: 'n', keep });
    expect(prompt.shadowRoot!.querySelector('[role="status"].ask')).toBeNull();
  });

  it('stops asking once the host has settled it', async () => {
    const prompt = await mount<MemoryPrompt>('aui-memory-prompt', { note: 'You like mornings.', status: 'kept' });
    expect(prompt.shadowRoot!.querySelector('button')).toBeNull();
    expect(prompt.shadowRoot!.querySelector('.ask')!.textContent).toContain('Remembered');
  });
});
