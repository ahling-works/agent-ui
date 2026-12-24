import { RecipeBuilder, type BuilderEntry } from './builder.js';
import type { BuilderHost } from './host.js';
import type { PartGroup } from './parts.js';

/** Puts the builder inside the surface shell every Agent UI app is delivered in. */

export type MountOptions = {
  readonly entries: readonly BuilderEntry[];
  readonly groups: readonly PartGroup[];
  readonly styles: string;
};

function resultPayload(event: Event): unknown {
  const detail = event instanceof CustomEvent ? event.detail as { readonly result?: { readonly structuredContent?: unknown } } : undefined;
  return detail?.result?.structuredContent;
}

export function mountRecipeBuilder(shell: HTMLElement, host: BuilderHost, { entries, groups, styles }: MountOptions): RecipeBuilder {
  const style = document.createElement('style');
  style.textContent = styles;
  document.head.append(style);
  const root = document.createElement('div');
  root.className = 'recipe-builder';
  shell.append(root);

  const builder = new RecipeBuilder(root, { host, entries, groups });
  const { signal } = host;
  shell.addEventListener('aui-tool-result', (event) => {
    if (shell.getAttribute('state') !== 'ready') return;
    if (!builder.open(resultPayload(event))) shell.setAttribute('state', 'error');
  }, { signal });

  // The person can also leave full screen with the app's own button.
  const followSize = () => builder.setExpanded(shell.getAttribute('display-mode') === 'fullscreen');
  const modes = new MutationObserver(followSize);
  modes.observe(shell, { attributes: true, attributeFilter: ['display-mode'] });
  signal.addEventListener('abort', () => { modes.disconnect(); style.remove(); root.remove(); }, { once: true });
  followSize();
  return builder;
}
