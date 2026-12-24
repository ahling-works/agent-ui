import { describe, expect, it } from 'vitest';
import type { CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import { pythonCode, typescriptCode } from './codegen.js';

// Every shipped recipe has been run through both SDKs. These hold the spellings that were wrong before that.
const root: CompositionNode = {
  id: 'root', component: 'Card', props: { state: 'ready' },
  children: [
    { id: 'title', component: 'Heading', props: { headingLevel: 2, text: 'Hi' } },
    { id: 'more', component: 'Button', slot: 'actions', props: { label: 'More', for: 'x' } },
  ],
};

describe('typescriptCode', () => {
  it('puts the id with the props and named slots in a record', () => {
    expect(typescriptCode(root, 's')).toContain([
      'ui.Card({ state: "ready" }, {',
      '  default: [',
      '    ui.Heading({ id: "title", headingLevel: 2, text: "Hi" }),',
      '  ],',
      '  actions: [',
      '    ui.Button({ id: "more", label: "More", for: "x" }),',
      '  ],',
      '})',
    ].join('\n'));
  });
});

describe('pythonCode', () => {
  it('spells props the way the Python SDK does, and marks words Python already uses', () => {
    const code = pythonCode(root, 's');
    expect(code).toContain('ui.Heading(id="title", heading_level=2, text="Hi")');
    expect(code).toContain('ui.Button(id="more", slot="actions", label="More", for_="x")');
  });
});
