import { ReactiveElement } from 'lit';
import type { PreviewNode } from '../lib/community.mts';

/** Builds a community recipe out of real components. The generator already kept only declared props. */

function buildElement({ tag, slot, props, children }: PreviewNode): HTMLElement {
  const element = Object.assign(document.createElement(tag), props);
  if (slot) element.slot = slot;
  element.append(...children.map(buildElement));
  return element;
}

/** `settle` keeps an open dialog inside its stage. It runs once per component, after the first render. */
export async function mountRecipe(node: HTMLElement, settle: (mounted: Element, stage: Element, previousFocus: Element | null) => void): Promise<void> {
  const stage = node.querySelector('[data-example-stage]');
  const tree = node.querySelector('script[data-recipe-tree]')?.textContent;
  if (!stage || !tree) return;
  const previousFocus = document.activeElement;
  const root = buildElement(JSON.parse(tree) as PreviewNode);
  const shell = root.localName === 'aui-surface-shell' ? root : document.createElement('aui-surface-shell');
  if (shell !== root) {
    shell.setAttribute('state', 'ready');
    shell.append(root);
  }
  shell.setAttribute('display-mode', 'inline');
  stage.replaceChildren(shell);
  const mounted = [shell, ...shell.querySelectorAll('*')].filter((element) => element instanceof ReactiveElement);
  await Promise.all(mounted.map((element) => element.updateComplete));
  for (const element of mounted) settle(element, stage, previousFocus);
}
