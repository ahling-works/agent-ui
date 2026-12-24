import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { CATALOG_ID, resetCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { REPO_ROOT } from './source-scan.js';
import { getRecipes, RECIPE_MODULES } from '../../packages/core/src/recipes/index.js';
import { stableRecipesJson } from '../../scripts/recipes-json.mts';
import { findIndexDriftViolations } from './recipe-predicates.js';

/**
 * Guard 5 of 5: `recipes.json` is deterministic (`verify:packages` proves it
 * is also present in the packed tarball), and the recipe index committed in
 * `recipes/index.ts` matches the `recipes/<group>/*.recipe.ts` files
 * actually on disk, in both directions.
 */

const RECIPES_ROOT = join(REPO_ROOT, 'packages/core/src/recipes');
const GROUPS = ['agent', 'application', 'documentation'] as const;

function recipeFilesOnDisk(): string[] {
  const paths: string[] = [];
  for (const group of GROUPS) {
    const dir = join(RECIPES_ROOT, group);
    for (const entry of readdirSync(dir)) {
      if (entry.endsWith('.recipe.ts')) {
        paths.push(`${group}/${entry.slice(0, -'.recipe.ts'.length)}`);
      }
    }
  }
  return paths.sort();
}

describe('recipe guard: determinism', () => {
  beforeAll(async () => {
    resetCatalog();
    await loadRealCatalog();
  });

  it('has recipes to check — a vacuous sweep passes forever', async () => {
    expect((await getRecipes()).length).toBe(35);
  });

  it('the committed recipe index matches the recipes/<group>/*.recipe.ts files on disk', () => {
    const onDisk = recipeFilesOnDisk();
    expect(onDisk.length).toBeGreaterThan(0); // vacuity pin
    const failures = findIndexDriftViolations(RECIPE_MODULES, onDisk);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('building recipes.json twice yields byte-identical output', async () => {
    const first = stableRecipesJson(await getRecipes(), CATALOG_ID, '0.6.0');
    const second = stableRecipesJson(await getRecipes(), CATALOG_ID, '0.6.0');
    expect(first).toBe(second);
    expect(first.length).toBeGreaterThan(1000);
  });

  it('recipes.json is sorted by name and carries every shipped recipe once', async () => {
    const recipes = await getRecipes();
    const names = recipes.map((r) => r.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBe(35);
  });

  // Planted violations — RED PROOF, against constructed path lists held only
  // in memory (never the real committed index or a real directory listing).
  it('flags a file on disk that the index does not name', () => {
    expect(findIndexDriftViolations(['agent/a'], ['agent/a', 'agent/b'])).toEqual([
      'on disk but not indexed: agent/b',
    ]);
  });

  it('flags an indexed path with no file on disk', () => {
    expect(findIndexDriftViolations(['agent/a', 'agent/ghost'], ['agent/a'])).toEqual([
      'indexed but missing on disk: agent/ghost',
    ]);
  });

  it('flags a path indexed more than once', () => {
    expect(findIndexDriftViolations(['agent/a', 'agent/a'], ['agent/a'])).toEqual([
      'indexed more than once: agent/a',
    ]);
  });

  it('accepts a matching index and directory', () => {
    expect(findIndexDriftViolations(['agent/a', 'agent/b'], ['agent/a', 'agent/b'])).toEqual([]);
  });
});
