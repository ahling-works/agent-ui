import * as z from 'zod';
import type { RecipeNode } from '../../../recipes/markup.js';
import { bindStructuredContent, readStructuredContent } from './bind-structured-content.js';
import { widgetConnections } from './widget-connection.js';

type NodeSchemas = Readonly<Record<string, z.ZodType<Record<string, unknown>>>>;

function createNode(node: RecipeNode, data: Record<string, Record<string, unknown>>): HTMLElement {
  const element = document.createElement(node.tag);
  if (node.slot) element.slot = node.slot;
  bindStructuredContent(element, data[node.id]);
  element.append(...node.children.map(child => createNode(child, data)));
  return element;
}

export function mountRecipeSnapshot(tree: RecipeNode, schemas: NodeSchemas): void {
  const surface = document.querySelector<HTMLElement>('aui-surface-shell');
  if (!surface) return;
  const connection = widgetConnections.get(surface);
  if (!connection) return;

  const schema = z.object(schemas);
  const content = document.createElement('div');
  content.style.padding = 'var(--aui-space-4, 16px)';
  surface.append(content);

  surface.addEventListener('aui-tool-result', event => {
    if (!(event instanceof CustomEvent) || surface.getAttribute('state') !== 'ready') return;
    const result = schema.safeParse(readStructuredContent(event.detail?.result));
    if (!result.success) {
      content.replaceChildren();
      surface.setAttribute('state', 'error');
      surface.setAttribute('state-detail', 'The tool result is missing required display data.');
      return;
    }
    content.replaceChildren(createNode(tree, result.data));
  }, { signal: connection.signal });
  connection.signal.addEventListener('abort', () => {
    content.remove();
  }, { once: true });
}
