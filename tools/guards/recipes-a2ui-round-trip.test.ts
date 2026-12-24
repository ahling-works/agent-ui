// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom, for the same reason a11y.test.ts uses
 * it: several composed recipes mount components (Chart) that render SVG,
 * and happy-dom drops comment nodes inside <svg>, breaking Lit's binding
 * markers.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { render } from 'lit';
import { CATALOG_ID, getCatalog, resetCatalog } from '@ahling_dev/agent-ui-core';
import { createA2UIRuntime, toA2UICatalog } from '@ahling_dev/agent-ui-a2ui';
import { loadRealCatalog } from './load-real-components.js';
import { getRecipes } from '../../packages/core/src/recipes/index.js';
import { mountRecipe, mountedTagSet } from './recipe-harness.js';
import { flattenRecipeMarkup, parseRecipeMarkup } from '../../packages/core/src/recipes/markup.js';

/**
 * Guard 2 of 5: a recipe's `a2ui` payload resolves and renders through the
 * REAL A2UI runtime (`@ahling_dev/agent-ui-a2ui`) with zero errors, and the
 * set of custom-element tags that runtime actually mounts equals the set the
 * html variant declares. `packages/a2ui` depends on `packages/core`, so this
 * lives here in `tools/guards`, never inside `packages/core` itself
 * (core can never import a2ui statically).
 */
describe('recipe guard: a2ui round trip', () => {
  beforeAll(async () => {
    resetCatalog();
    await loadRealCatalog();
  });

  it('has recipes to check — a vacuous sweep passes forever', async () => {
    expect((await getRecipes()).length).toBe(35);
  });

  it('every shipped recipe’s a2ui payload renders with zero runtime errors', async () => {
    const recipes = await getRecipes();
    const failures: string[] = [];
    for (const recipe of recipes) {
      const mounted = await mountRecipe(recipe);
      if (mounted.errors.length > 0) {
        failures.push(`${recipe.name}: ${mounted.errors.map((e) => e.message).join('; ')}`);
      }
      mounted.cleanup();
    }
    expect(failures, failures.join('\n')).toEqual([]);
  }, 30000);

  it('every shipped variant renders the tags from its own html with no runtime errors', async () => {
    const recipes = await getRecipes();
    const failures: string[] = [];
    for (const recipe of recipes) {
      for (const variant of recipe.variants) {
        expect(variant.a2ui, `${recipe.name}/${variant.name} must ship its own projection`).toBeDefined();
        const htmlTags = new Set(
          flattenRecipeMarkup(parseRecipeMarkup(variant.html)).map((n) => n.tag),
        );
        const mounted = await mountRecipe({ ...recipe, a2ui: variant.a2ui! });
        failures.push(...mounted.errors.map((error) => `${recipe.name}/${variant.name}: ${error.message}`));
        const renderedTags = mountedTagSet(mounted.container);
        mounted.cleanup();
        const missing = [...htmlTags].filter((t) => !renderedTags.has(t)).sort();
        const extra = [...renderedTags].filter((t) => !htmlTags.has(t)).sort();
        if (missing.length > 0 || extra.length > 0) {
          failures.push(`${recipe.name}/${variant.name}: missing=[${missing.join(',')}] extra=[${extra.join(',')}]`);
        }
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  }, 30000);

  // Planted violations — RED PROOF. A fixture a2ui payload constructed by
  // hand and applied directly through the real runtime, never a shipped
  // recipe: one names a component the catalog does not register at all
  // (a genuine round-trip failure), the other's rendered tag set is missing
  // a tag its own html claims to have (the mismatch this guard's second
  // assertion exists to catch).
  it('reports a runtime error for a payload naming an unregistered component', () => {
    const runtime = createA2UIRuntime({ catalog: toA2UICatalog(getCatalog()) });
    const created = runtime.apply({
      version: 'v0.9',
      createSurface: { surfaceId: 'probe', catalogId: 'not-a-real-catalog-id' },
    });
    expect(created.ok).toBe(false);
    expect(runtime.getErrors().length).toBeGreaterThan(0);
  });

  it('flags a mismatched tag set between html and a fabricated a2ui payload', () => {
    // html claims two tags; the payload below only ever creates one of them
    // (a `aui-badge` root with no children), so the rendered tag set is
    // missing `aui-avatar` — exactly the shape findUnknownTagViolations'
    // sibling assertion above exists to catch.
    const htmlTags = new Set(['aui-badge', 'aui-avatar']);
    const runtime = createA2UIRuntime({ catalog: toA2UICatalog(getCatalog()) });
    runtime.apply({ version: 'v0.9', createSurface: { surfaceId: 'probe', catalogId: CATALOG_ID } });
    runtime.apply({
      version: 'v0.9',
      updateComponents: { surfaceId: 'probe', components: [{ id: 'root', component: 'Badge', label: 'Draft', state: 'ready' }] },
    });
    const container = document.createElement('div');
    document.body.append(container);
    const rendered = runtime.renderSurface('probe');
    render(rendered as never, container);
    const renderedTags = mountedTagSet(container);
    container.remove();
    const missing = [...htmlTags].filter((t) => !renderedTags.has(t));
    expect(missing).toEqual(['aui-avatar']);
  });
});
