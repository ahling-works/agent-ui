import type { CompositionNode } from '@ahling_dev/agent-ui-core/recipes';

/** SDK source for a composition. The output runs as written against each SDK. */

const PAD = '  ';
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

function tsValue(value: unknown, pad: string): string {
  const inner = pad + PAD;
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    if (value.every((entry) => typeof entry !== 'object' || entry === null)) return `[${value.map((entry) => JSON.stringify(entry)).join(', ')}]`;
    return `[\n${value.map((entry) => `${inner}${tsValue(entry, inner)},\n`).join('')}${pad}]`;
  }
  if (typeof value !== 'object' || value === null) return JSON.stringify(value) ?? 'undefined';
  return tsObject(Object.entries(value), pad);
}

function tsObject(entries: readonly (readonly [string, unknown])[], pad: string): string {
  if (entries.length === 0) return '{}';
  const fields = entries.map(([key, value]) => `${IDENTIFIER.test(key) ? key : JSON.stringify(key)}: ${tsValue(value, pad + PAD)}`);
  const inline = `{ ${fields.join(', ')} }`;
  if (inline.length <= 72 && !inline.includes('\n')) return inline;
  return `{\n${fields.map((field) => `${pad}${PAD}${field},\n`).join('')}${pad}}`;
}

function tsNode(node: CompositionNode, pad: string): string {
  const props = tsObject(Object.entries(node.props), pad);
  const options = [
    ...(node.id === 'root' ? [] : [`id: ${JSON.stringify(node.id)}`]),
    ...(node.slot ? [`slot: ${JSON.stringify(node.slot)}`] : []),
  ];
  const inner = pad + PAD;
  const children = (node.children ?? []).map((child) => `${inner}${tsNode(child, inner)},\n`).join('');
  const args = [props];
  if (children) args.push(`[\n${children}${pad}]`);
  if (options.length > 0) args.push(`{ ${options.join(', ')} }`);
  return `ui.${node.component}(${args.join(', ')})`;
}

export function typescriptCode(root: CompositionNode, surfaceId: string): string {
  return [
    "import { createAgentUi } from '@ahling_dev/agent-ui-sdk';", '',
    'const ui = await createAgentUi();',
    `const surface = ui.surface(${JSON.stringify(surfaceId)}, ${tsNode(root, '')});`, '',
    'export const messages = surface.toA2UI();',
  ].join('\n');
}

function pyValue(value: unknown, pad: string): string {
  const inner = `${pad}    `;
  if (value === null || value === undefined) return 'None';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    if (value.every((entry) => typeof entry !== 'object' || entry === null)) return `[${value.map((entry) => pyValue(entry, pad)).join(', ')}]`;
    return `[\n${value.map((entry) => `${inner}${pyValue(entry, inner)},\n`).join('')}${pad}]`;
  }
  if (typeof value !== 'object') return JSON.stringify(value);
  const fields = Object.entries(value).map(([key, entry]) => `${JSON.stringify(key)}: ${pyValue(entry, inner)}`);
  const inline = `{${fields.join(', ')}}`;
  return inline.length <= 72 && !inline.includes('\n') ? inline : `{\n${fields.map((field) => `${inner}${field},\n`).join('')}${pad}}`;
}

function pyNode(node: CompositionNode, pad: string): string {
  const inner = `${pad}    `;
  const args = [
    ...(node.id === 'root' ? [] : [`id=${JSON.stringify(node.id)}`]),
    ...(node.slot ? [`slot=${JSON.stringify(node.slot)}`] : []),
    ...Object.entries(node.props).map(([key, value]) => `${key}=${pyValue(value, inner)}`),
    ...(node.children?.length
      ? [`children=[\n${node.children.map((child) => `${inner}    ${pyNode(child, `${inner}    `)},\n`).join('')}${inner}]`]
      : []),
  ];
  const inline = `ui.${node.component}(${args.join(', ')})`;
  if (inline.length <= 80 && !inline.includes('\n')) return inline;
  return `ui.${node.component}(\n${args.map((arg) => `${inner}${arg},\n`).join('')}${pad})`;
}

export function pythonCode(root: CompositionNode, surfaceId: string): string {
  return [
    'from agent_ui import surface, components as ui', '',
    `view = surface(${JSON.stringify(surfaceId)}, ${pyNode(root, '')})`, '',
    'messages = view.to_a2ui()',
  ].join('\n');
}
