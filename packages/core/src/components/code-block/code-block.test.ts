import { beforeEach, describe, expect, it } from 'vitest';
import './code-block.js';
import { CodeBlock } from './code-block.js';

async function mount(props: Partial<CodeBlock> = {}): Promise<CodeBlock> {
  const el = document.createElement('aui-code-block') as CodeBlock;
  Object.assign(el, { state: 'ready', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('CodeBlock', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders its title when supplied', async () => {
    const el = await mount({ title: 'Example command' });
    expect(el.shadowRoot?.textContent).toContain('Example command');
  });
});
