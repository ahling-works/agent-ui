import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Scaffolds a component so the correct path is the cheap path: all five states,
 * an explicit personalization decision, token-only styles with literal
 * fallbacks, and a manifest entry. Every guard passes on first run.
 */

function toKebab(pascal: string): string {
  return pascal.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

const ELEMENT = (Name: string, kebab: string) => `import { LitElement, html, css, unsafeCSS } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import styles from './${kebab}.css?inline';

@customElement('aui-${kebab}')
export class ${Name} extends LitElement {
  static override styles = css\`\${unsafeCSS(styles)}\`;

  /** The visible label. Keep it to what the person controls. */
  @property({ type: String }) accessor label = '';

  override render() {
    return html\`<div class="root" part="root"><slot></slot></div>\`;
  }
}

export const ${Name}Entry = defineComponent({
  name: '${Name}',
  tagName: 'aui-${kebab}',
  description:
    'TODO: describe what this renders and where it may be used. ' +
    'Written imperatively — the model reads this.',
  props: z.object({
    label: z.string().describe('The visible label for this surface.'),
  }),
  // Every prop must be forwarded to the element, or defineComponent refuses
  // the entry: a prop the model can send but the element never reads is a
  // silent no-op at run time.
  elementProperties: [{ name: 'label', kind: 'string' }],
  // Browser events this element emits, keyed by generated .NET event name.
  // Empty is a legitimate answer for a display-only component.
  events: {},
  // Every part="..." the element renders, so a host can style it.
  parts: ['root'],
  // Whether declarative children may be projected into the default slot.
  acceptsChildren: false,
  // Declare an axis schema, or null to opt out explicitly. Never omit.
  personalization: null,
  states: {
    loading: { title: 'Loading ${Name}' },
    streaming: { title: 'Receiving ${Name}' },
    empty: { title: 'Nothing here yet', action: 'Add the first item' },
    error: { title: 'Could not load ${Name}', action: 'Retry' },
    offline: { title: 'Disconnected', action: 'Reconnect' },
    ready: { title: '${Name}' },
  },
  render: ({ props }) => html\`<aui-${kebab} label=\${String(props.label ?? '')}></aui-${kebab}>\`,
});

registerComponent(${Name}Entry);
`;

const STYLES = () => `.root {
  background: var(--aui-surface-raised, #0b1521);
  color: var(--aui-text, #f7f9fc);
  border: 1px solid var(--aui-line-subtle, rgba(255, 255, 255, 0.09));
  border-radius: var(--aui-radius-md, 10px);
  padding: var(--aui-space-4, 16px);
  font-family: var(--aui-font-sans, system-ui);
  font-size: var(--aui-fs-body, 16px);
  transition: background var(--aui-dur-fast, 140ms) var(--aui-ease-standard, cubic-bezier(0.2, 0, 0, 1));
}

.root:focus-visible {
  outline: var(--aui-focus-width, 2px) solid var(--aui-focus-ring, light-dark(#0d6f6a, #3dd6d0));
  outline-offset: var(--aui-focus-offset, 2px);
}
`;

const TEST = (Name: string, kebab: string) => `import { describe, it, expect } from 'vitest';
import { ${Name}Entry } from './${kebab}.js';

describe('${Name}', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(${Name}Entry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(${Name}Entry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });
});
`;

export function generateComponent(name: string, targetRoot: string): string[] {
  if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) {
    throw new Error(`Component name must be PascalCase, received "${name}"`);
  }

  const kebab = toKebab(name);
  const dir = join(targetRoot, kebab);
  if (existsSync(dir)) {
    throw new Error(`Component "${name}" already exists at ${dir}`);
  }
  mkdirSync(dir, { recursive: true });

  const files: Array<[string, string]> = [
    [join(dir, `${kebab}.ts`), ELEMENT(name, kebab)],
    [join(dir, `${kebab}.css`), STYLES()],
    [join(dir, `${kebab}.test.ts`), TEST(name, kebab)],
  ];

  for (const [path, contents] of files) {
    writeFileSync(path, contents, 'utf8');
  }
  return files.map(([path]) => path);
}
