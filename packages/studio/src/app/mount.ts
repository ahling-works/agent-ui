import { RecipeBuilder, type BuilderEntry } from './builder.js';
import type { BuilderHost } from './host.js';
import type { PartGroup } from './parts.js';
import type { ThemeSource } from './theme-tokens.js';

/** Puts the builder inside the surface shell every Agent UI app is delivered in. */

export type MountOptions = {
  readonly entries: readonly BuilderEntry[];
  readonly groups: readonly PartGroup[];
  readonly themes: ThemeSource;
  readonly styles: string;
};

function resultPayload(event: Event): unknown {
  const detail = event instanceof CustomEvent ? event.detail as { readonly result?: { readonly structuredContent?: unknown } } : undefined;
  return detail?.result?.structuredContent;
}

const INLINE_HEIGHT = 680;

/**
 * The app decides the height when it gives a fixed one, and in full screen.
 * Otherwise the builder asks for its own, up to the app's limit. It cannot use
 * the window's height then, because the app sizes the window from the builder.
 */
function fitHeight(shell: HTMLElement, root: HTMLElement): void {
  const { height, maxHeight } = document.documentElement.style;
  const fills = height !== '' || shell.getAttribute('display-mode') === 'fullscreen';
  const limit = Number.parseFloat(maxHeight);
  // The shell keeps the app's own controls clear with padding, which the window's height includes.
  const { paddingTop, paddingBottom } = shell.style;
  const room = `calc(100dvh - ${paddingTop || '0px'} - ${paddingBottom || '0px'})`;
  root.style.setProperty('--builder-height', fills ? room : `${Math.min(INLINE_HEIGHT, Number.isFinite(limit) ? limit : INLINE_HEIGHT)}px`);
}

export function mountRecipeBuilder(shell: HTMLElement, host: BuilderHost, { entries, groups, themes, styles }: MountOptions): RecipeBuilder {
  const style = document.createElement('style');
  style.textContent = styles;
  document.head.append(style);
  const root = document.createElement('div');
  root.className = 'recipe-builder';
  shell.append(root);

  const builder = new RecipeBuilder(root, { host, entries, groups, themes });
  const { signal } = host;
  shell.addEventListener('aui-tool-result', (event) => {
    if (shell.getAttribute('state') !== 'ready') return;
    if (!builder.open(resultPayload(event))) shell.setAttribute('state', 'error');
  }, { signal });

  // The person can also leave full screen with the app's own button.
  const followSize = () => {
    fitHeight(shell, root);
    builder.setExpanded(shell.getAttribute('display-mode') === 'fullscreen');
  };
  const modes = new MutationObserver(followSize);
  modes.observe(shell, { attributes: true, attributeFilter: ['display-mode', 'style'] });
  modes.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
  signal.addEventListener('abort', () => { modes.disconnect(); style.remove(); root.remove(); }, { once: true });
  followSize();
  return builder;
}
