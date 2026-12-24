import { describe, it, expect, beforeAll } from 'vitest';
import { z } from 'zod';
import { getCatalog, resetCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { getRecipes } from '../../packages/core/src/recipes/index.js';
import {
  findUnknownTagViolations,
  findPropSchemaViolations,
  findUnknownUsesViolations,
  type RecipeLike,
} from './recipe-predicates.js';

/**
 * Guard 1 of 5 (spec "Recipes: the unit Explore shows"): every tag in every
 * recipe's markup is a registered catalog entry, and every bound prop
 * validates against that entry's own props schema.
 *
 * Manifest-driven: iterates `getRecipes()`, so a 32nd recipe is covered the
 * day it lands with zero edits here — same shape as
 * `catalog-conformance.test.ts` iterating `getCatalog()`.
 */
describe('recipe guard: tags and schemas', () => {
  beforeAll(async () => {
    resetCatalog();
    await loadRealCatalog();
  });

  it('has recipes to check — a vacuous sweep passes forever', async () => {
    const recipes = await getRecipes();
    expect(recipes.length).toBe(35);
  });

  it('every shipped recipe uses only registered catalog tags', async () => {
    const recipes = await getRecipes();
    const catalogTags = new Set(getCatalog().map((entry) => entry.tagName));
    const failures = findUnknownTagViolations(recipes, catalogTags);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it("every shipped recipe's uses[] names only registered catalog tags", async () => {
    const recipes = await getRecipes();
    const catalogTags = new Set(getCatalog().map((entry) => entry.tagName));
    const failures = findUnknownUsesViolations(recipes, catalogTags);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('every shipped recipe binds data that satisfies its elements’ props schemas', async () => {
    const recipes = await getRecipes();
    const catalogByTag = new Map(getCatalog().map((entry) => [entry.tagName, entry] as const));
    const failures = findPropSchemaViolations(recipes, catalogByTag);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  // Planted violations — RED PROOF. These construct a Recipe-shaped fixture
  // held only in memory (never a shipped recipe, never written to disk) and
  // prove the predicates above actually reject the shapes they claim to.
  const catalogTags = new Set(['aui-badge']);
  const catalogByTag = new Map([
    ['aui-badge', { props: z.object({ label: z.string().describe('The badge label.') }) }],
  ]);

  function fixture(html: string, data?: Record<string, Record<string, unknown>>): RecipeLike {
    return { name: 'probe-recipe', variants: [{ name: 'default', html, ...(data ? { data } : {}) }] };
  }

  it('flags a tag that is not a registered catalog tag', () => {
    const recipe = fixture('<aui-ghost-card id="root"></aui-ghost-card>');
    expect(findUnknownTagViolations([recipe], catalogTags)).toEqual([
      'probe-recipe [default]: <aui-ghost-card> is not a registered catalog tag',
    ]);
  });

  it('accepts a tag that is a registered catalog tag', () => {
    const recipe = fixture('<aui-badge id="root"></aui-badge>', { root: { label: 'Draft' } });
    expect(findUnknownTagViolations([recipe], catalogTags)).toEqual([]);
  });

  it('flags a bound prop that fails its element’s schema', () => {
    const recipe = fixture('<aui-badge id="root"></aui-badge>', { root: { label: 42 } });
    const failures = findPropSchemaViolations([recipe], catalogByTag);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('probe-recipe');
  });

  it('flags an element with no bound data at all', () => {
    const recipe = fixture('<aui-badge id="root"></aui-badge>');
    const failures = findPropSchemaViolations([recipe], catalogByTag);
    expect(failures).toEqual(['probe-recipe [default]: id="root" (<aui-badge>) has no bound data']);
  });

  it('accepts a bound prop that satisfies its element’s schema', () => {
    const recipe = fixture('<aui-badge id="root"></aui-badge>', { root: { label: 'Draft' } });
    expect(findPropSchemaViolations([recipe], catalogByTag)).toEqual([]);
  });

  it('flags a uses[] entry naming a tag outside the catalog', () => {
    const recipe = { name: 'probe-recipe', uses: ['aui-badge', 'aui-ghost-card'] };
    expect(findUnknownUsesViolations([recipe], catalogTags)).toEqual([
      'probe-recipe: uses names "aui-ghost-card", not a registered catalog tag',
    ]);
  });
});
