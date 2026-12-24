import { beforeAll, describe, expect, it } from 'vitest';
import { getCatalog, resetCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import {
  COMPOSITION_LIMITS,
  compositionFromVariant,
  getRecipes,
  parseComposition,
  parseCustomRecipe,
  projectComposition,
  validateComposition,
  validateRecipeLook,
  type CompositionNode,
} from '../../packages/core/src/recipes/index.js';

const stack = (children: readonly CompositionNode[] = [], props: Record<string, unknown> = { state: 'ready' }): CompositionNode =>
  ({ id: 'root', component: 'Stack', props, children });

describe('composition format', () => {
  beforeAll(async () => {
    resetCatalog();
    await loadRealCatalog();
  });

  it('rebuilds every shipped recipe variant from its composition', async () => {
    const recipes = await getRecipes();
    const variants = recipes.flatMap((recipe) => recipe.variants.map((variant) => ({ recipe, variant })));
    expect(variants.length).toBeGreaterThan(recipes.length);
    for (const { recipe, variant } of variants) {
      const root = compositionFromVariant(variant, getCatalog());
      const projection = projectComposition(root, getCatalog(), recipe.name);
      expect(projection.a2ui, `${recipe.name}/${variant.name}`).toEqual(variant.a2ui);
      expect(projection.effect, `${recipe.name}/${variant.name}`).toBe(variant.effect);
    }
  });

  it('reports every problem in a composition, not only the first', () => {
    const root = stack([
      { id: 'ghost', component: 'GhostCard', props: {} },
      { id: 'badge', component: 'Badge', props: { state: 'ready' } },
      { id: 'badge', component: 'Badge', props: { label: 'Ready', state: 'ready', colour: 'red' } },
    ]);
    expect(validateComposition(root, getCatalog()).map(({ code, severity }) => `${severity}:${code}`)).toEqual([
      'error:unknown-component', 'error:invalid-props', 'error:duplicate-id', 'warning:unknown-prop',
    ]);
  });

  it('refuses to project a composition with an error, and allows a warning', () => {
    expect(() => projectComposition(stack([], { state: 'sideways' }), getCatalog(), 's')).toThrow(/composition: .*state/u);
    expect(projectComposition(stack([], { state: 'ready', colour: 'red' }), getCatalog(), 's').uses).toEqual(['aui-stack']);
  });

  it('keeps an undeclared prop from overwriting a validated wire field', () => {
    const root = stack([], { state: 'ready', component: 'GhostCard', children: ['missing'], colour: 'red' });
    const { a2ui, data } = projectComposition(root, getCatalog(), 's');
    expect(a2ui.updateComponents.updateComponents).toMatchObject({ components: [{ id: 'root', component: 'Stack', state: 'ready' }] });
    expect(data).toEqual({ root: { state: 'ready' } });
    expect(JSON.stringify(a2ui)).not.toMatch(/GhostCard|missing|colour/u);
  });

  it('bounds an untrusted tree before recursing into it', () => {
    let deep: Record<string, unknown> = { id: 'leaf', component: 'Stack', props: {} };
    for (let level = 0; level < 100_000; level += 1) deep = { id: 'n', component: 'Stack', props: {}, children: [deep] };
    const nested = parseComposition(deep);
    expect(nested.ok ? [] : nested.issues.map((issue) => issue.message)).toEqual([
      `A composition nests at most ${COMPOSITION_LIMITS.depth} levels.`,
    ]);
    const wide = parseComposition(stack(Array.from({ length: COMPOSITION_LIMITS.nodes }, (_, index) =>
      ({ id: `n${index}`, component: 'Text', props: {} }))));
    expect(wide.ok).toBe(false);
  });

  it('rejects markup smuggled through an element id', () => {
    const result = parseComposition(stack([{ id: 'a"><script>', component: 'Text', props: {} }]));
    expect(result.ok).toBe(false);
  });

  it('names the field a malformed custom recipe got wrong', () => {
    const result = parseCustomRecipe({
      schemaVersion: 1, name: 'Not Kebab', title: 'T', summary: 'S', category: 'custom', whenToUse: ['Use it.'], root: stack(),
    });
    expect(result.ok ? [] : result.issues.map((issue) => issue.path)).toEqual(['name']);
  });
});

describe('an oversized recipe', () => {
  const recipe = (extra: Record<string, unknown>) => ({ root: stack(), ...extra });
  const messages = (value: unknown) => {
    const parsed = parseCustomRecipe(value);
    return parsed.ok ? [] : parsed.issues.map((issue) => issue.message);
  };
  const theme = (count: number) => ({ tokens: Object.fromEntries(Array.from({ length: count }, (_, index) => [`--x-${index}`, 7])) });

  it('is refused for its size alone', () => {
    expect(messages(recipe({ theme: theme(300_000) }))).toEqual(['A recipe holds at most 100000 values.']);
    const composition = parseComposition(stack([], { rows: Array(300_000).fill(0) }));
    expect(composition.ok ? [] : composition.issues.map((issue) => issue.message)).toEqual(['A recipe holds at most 100000 values.']);
    expect(messages({ root: stack([], { rows: Array(300_000).fill(0) }) })).toEqual(['A recipe holds at most 100000 values.']);
    expect(validateRecipeLook({ theme: theme(300_000) } as never).map((issue) => issue.message)).toEqual(['A recipe holds at most 100000 values.']);
  });

  it('is refused for a list of children too long to hold, without reading the list', () => {
    const children = Object.assign(Array(501), { [Symbol.iterator]: () => { throw new Error('read the list'); } });
    const parsed = parseComposition({ ...stack(), children });
    expect(parsed.ok ? [] : parsed.issues.map((issue) => issue.message)).toEqual(['A composition holds at most 500 elements.']);
  });

  it('is not told about each of its tokens when there are too many', () => {
    const issues = validateRecipeLook({ theme: theme(5_000) } as never);
    expect(issues.map((issue) => issue.message)).toEqual([expect.stringContaining('must hold at most 200 tokens')]);
  });
});
