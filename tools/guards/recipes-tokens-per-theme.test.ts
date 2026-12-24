// @vitest-environment jsdom
/**
 * jsdom for the same reason a11y.test.ts uses it — see that file's header.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { AUI_TOKENS } from '@ahling_dev/agent-ui-tokens';
import { resetCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { getRecipes } from '../../packages/core/src/recipes/index.js';
import { mountRecipe } from './recipe-harness.js';
import { findUnresolvedTokenUsages } from './recipe-predicates.js';

/**
 * Guard 4 of 5: every recipe renders inside `aui-surface-shell`, under
 * each of the three ratified themes, with no unresolved `--aui-*` token.
 *
 * "Unresolved" is checked the way `tools/guards/token-coverage.test.ts`
 * already checks it per component source file — every `var(--aui-*, …)`
 * names a token in the published contract (`AUI_TOKENS`) and carries a
 * literal fallback — applied here to the shadow-DOM style text a RECIPE
 * actually mounts, through the real A2UI runtime, rather than to raw source.
 * A token name's presence in the contract does not depend on which theme is
 * active (`token-contract.test.ts` already proves every contract token is
 * declared in root.css's base rule, which every `[data-theme]` value
 * matches); what this guard adds beyond the per-component source check is
 * that a RECIPE's actual composed, rendered output is clean, under each
 * selectable theme, wrapped in the real `aui-surface-shell` — not that its
 * source text merely looks clean.
 */

const THEMES = ['light', 'dark', 'truedark'] as const;
const DECLARED_TOKENS = new Set<string>(AUI_TOKENS);

function shadowStyleText(root: HTMLElement): string {
  let text = '';
  for (const element of [root, ...root.querySelectorAll('*')]) {
    const shadow = (element as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
    if (!shadow) continue;
    for (const style of shadow.querySelectorAll('style')) text += `${style.textContent ?? ''}\n`;
  }
  return text;
}

describe('recipe guard: tokens per theme', () => {
  beforeAll(async () => {
    resetCatalog();
    await loadRealCatalog();
  });

  it('has recipes to check — a vacuous sweep passes forever', async () => {
    expect((await getRecipes()).length).toBe(35);
  });

  it.each(THEMES)('every recipe renders inside aui-surface-shell under [data-theme=\'%s\'] with no unresolved token', async (theme) => {
    const recipes = await getRecipes();
    const failures: string[] = [];
    let checked = 0;
    for (const recipe of recipes) {
      const mounted = await mountRecipe(recipe);
      const shell = document.createElement('aui-surface-shell') as HTMLElement & {
        state?: string;
        displayMode?: string;
        updateComplete?: Promise<unknown>;
      };
      shell.dataset.theme = theme;
      shell.state = 'ready';
      shell.displayMode = 'inline';
      shell.append(...[...mounted.container.childNodes]);
      document.body.append(shell);
      if (shell.updateComplete) await shell.updateComplete;

      const cssText = shadowStyleText(shell);
      for (const problem of findUnresolvedTokenUsages(cssText, DECLARED_TOKENS)) {
        failures.push(`${recipe.name} [data-theme=${theme}]: ${problem}`);
      }
      shell.remove();
      mounted.cleanup();
      checked += 1;
    }
    expect(checked).toBe(35);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60000);

  // Planted violations — RED PROOF, against raw CSS text held only in memory.
  it('flags a var() naming a token outside the published contract', () => {
    const css = '.x{color:var(--aui-not-a-real-token, #ff0000);}';
    expect(findUnresolvedTokenUsages(css, DECLARED_TOKENS)).toEqual([
      '--aui-not-a-real-token is not a declared --aui-* token',
    ]);
  });

  it('flags a var() with no literal fallback', () => {
    const css = `.x{color:var(${AUI_TOKENS[0]});}`;
    expect(findUnresolvedTokenUsages(css, DECLARED_TOKENS)).toEqual([`${AUI_TOKENS[0]} has no literal fallback`]);
  });

  it('accepts a var() naming a real token with a literal fallback', () => {
    const css = `.x{color:var(${AUI_TOKENS[0]}, #f7f9fc);}`;
    expect(findUnresolvedTokenUsages(css, DECLARED_TOKENS)).toEqual([]);
  });
});
