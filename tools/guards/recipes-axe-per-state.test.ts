// @vitest-environment jsdom
/**
 * jsdom for the same reason a11y.test.ts uses it — see that file's header.
 */
import { describe, it, expect } from 'vitest';
import axe from 'axe-core';
import { resetCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { DISABLED_AXE_RULES } from './a11y-harness.js';
import { getRecipes } from '../../packages/core/src/recipes/index.js';
import { mountRecipe } from './recipe-harness.js';

/**
 * Guard 3 of 5: every recipe mounts, in every state it declares, with zero
 * axe violations. Manifest-driven over `getRecipes()`, same shape as
 * `a11y.test.ts`'s sweep over `getCatalog()` — the difference is what gets
 * mounted (a whole composed recipe tree, through the real A2UI runtime, with
 * every component's `state` forced to the state under test) rather than one
 * catalog entry at a time.
 */
// Loaded at module scope, not in beforeAll: one test per recipe is declared
// below, and Vitest collects tests while evaluating the module. getRecipes()
// needs the real catalog registered first, and a dynamic import is cached, so
// this is the one load -- a beforeAll reload would register nothing.
resetCatalog();
await loadRealCatalog();
const RECIPES = await getRecipes();
let sweptChecked = 0;

// Queued behind the previous run: axe holds one global lock, and a run left
// behind by a timed-out test used to fail the next test with "Axe is already
// running" instead of its own result.
let lastRun: Promise<unknown> = Promise.resolve();
function violationsFor(element: HTMLElement): Promise<string[]> {
  const run = lastRun.then(async () => {
    const results = await axe.run(element, {
      rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
    });
    return results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} node(s))`);
  });
  lastRun = run.catch(() => undefined);
  return run;
}

describe('recipe guard: axe per state', () => {
  it('has recipes to check — a vacuous sweep passes forever', async () => {
    expect((await getRecipes()).length).toBe(35);
  });

  // One test per recipe, for the reason a11y.test.ts gives: a single sweep
  // with one budget went red on runner contention and named no recipe.
  for (const recipe of RECIPES) {
    it(`${recipe.name} is axe-clean in every state it declares`, async () => {
      const failures: string[] = [];
      const emptyMounts: string[] = [];
      let checked = 0;
      for (const state of recipe.states) {
        const mounted = await mountRecipe(recipe, state);
        if (mounted.errors.length > 0) {
          failures.push(`${recipe.name} [${state}]: runtime errors: ${mounted.errors.map((e) => e.message).join('; ')}`);
        }
        if (mounted.container.childElementCount === 0) {
          emptyMounts.push(`${recipe.name} [${state}]`);
        }
        for (const violation of await violationsFor(mounted.container)) {
          failures.push(`${recipe.name} [${state}] ${violation}`);
        }
        mounted.cleanup();
        checked += 1;
      }
      expect(checked).toBe(recipe.states.length);
      expect(checked).toBeGreaterThan(0);
      sweptChecked += checked;
      expect(emptyMounts, `empty mounts:\n${emptyMounts.join('\n')}`).toEqual([]);
      expect(failures, `axe violations:\n${failures.join('\n')}`).toEqual([]);
    }, 30000);
  }

  it('swept more states than there are recipes', () => {
    expect(sweptChecked).toBeGreaterThan(31);
  });

  // Planted violation — RED PROOF, mirroring a11y.test.ts's own final case:
  // proves axe is actually reachable and catches a real defect, rather than
  // silently reporting zero violations for the wrong reason. Appended
  // directly into a container (never through a recipe or the catalog, which
  // render only accessible markup), so this never touches a shipped recipe.
  it('actually reports a violation when one exists', async () => {
    const probe = document.createElement('div');
    probe.innerHTML = '<img src="x.png">';
    document.body.append(probe);
    const violations = await violationsFor(probe);
    probe.remove();
    expect(violations.join(' ')).toContain('image-alt');
  });

  it('disables only the rules jsdom cannot evaluate, and names why', () => {
    expect(DISABLED_AXE_RULES).toEqual(['color-contrast', 'target-size']);
  });
});
