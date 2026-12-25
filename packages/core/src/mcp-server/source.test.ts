import { describe, expect, it, afterEach } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseRecipesDocument, type RecipesDocument } from './recipes-document.js';
import { readRecipes } from './source.js';

/**
 * `dist/recipes.json` is built by a different group (U-164) than reads it
 * here (U-166), on its own schedule, so a shape drift is invisible to this
 * package's own typecheck — see the doc comment on `parseRecipesDocument`.
 * This file proves the runtime check actually catches drift, and that a
 * malformed file degrades the way a missing one does rather than either
 * crashing catalog start-up or handing the recipe tools silently-wrong data.
 */

const FIXTURE_PATH = join(import.meta.dirname, 'fixtures/recipes.json');
const FIXTURE: RecipesDocument = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

describe('parseRecipesDocument', () => {
  it('refuses an oversized document for its size alone', () => {
    expect(() => parseRecipesDocument({ ...FIXTURE, recipes: Array(300_000).fill({}) }, 'recipes.json'))
      .toThrow(/^recipes\.json holds more than 100000 values\.$/);
    expect(() => parseRecipesDocument({ ...FIXTURE, recipes: Array(1_001).fill({}) }, 'recipes.json'))
      .toThrow('(recipes: Array must contain at most 1000 element(s))');
  });

  it('accepts the real fixture unchanged', () => {
    expect(parseRecipesDocument(FIXTURE, FIXTURE_PATH)).toEqual(FIXTURE);
  });

  it('keeps a variant\'s theme, and refuses one that could load something', () => {
    const [recipe, ...others] = FIXTURE.recipes;
    const themed = (accent: string) => {
      const theme = { base: 'dark' as const, tokens: { '--aui-color-accent': accent } };
      return { ...FIXTURE, recipes: [{ ...recipe!, variants: recipe!.variants.map((variant) => ({ ...variant, theme })) }, ...others] };
    };
    expect(parseRecipesDocument(themed('red'), 'recipes.json')).toEqual(themed('red'));
    expect(() => parseRecipesDocument(themed('url(https://example.com/a.png)'), 'recipes.json')).toThrow(/theme/);
  });

  it('rejects a document missing a required top-level field', () => {
    const { catalogId: _drop, ...withoutCatalogId } = FIXTURE;
    expect(() => parseRecipesDocument(withoutCatalogId, 'recipes.json')).toThrow(/catalogId/);
  });

  it('rejects a recipe whose "group" is outside the three the contract names', () => {
    const broken = { ...FIXTURE, recipes: [{ ...FIXTURE.recipes[0], group: 'widget' }, ...FIXTURE.recipes.slice(1)] };
    expect(() => parseRecipesDocument(broken, 'recipes.json')).toThrow(/group/);
  });

  it('rejects a recipe with no variants', () => {
    const broken = { ...FIXTURE, recipes: [{ ...FIXTURE.recipes[0], variants: [] }, ...FIXTURE.recipes.slice(1)] };
    expect(() => parseRecipesDocument(broken, 'recipes.json')).toThrow(/variants/);
  });

  it('rejects a recipe whose "states" is only "ready" (needs at least one other)', () => {
    const broken = { ...FIXTURE, recipes: [{ ...FIXTURE.recipes[0], states: ['ready'] }, ...FIXTURE.recipes.slice(1)] };
    expect(() => parseRecipesDocument(broken, 'recipes.json')).toThrow(/states/);
  });

  it('rejects an a2ui payload missing updateComponents', () => {
    const { updateComponents: _drop, ...withoutUpdate } = FIXTURE.recipes[0]!.a2ui;
    const broken = { ...FIXTURE, recipes: [{ ...FIXTURE.recipes[0], a2ui: withoutUpdate }, ...FIXTURE.recipes.slice(1)] };
    expect(() => parseRecipesDocument(broken, 'recipes.json')).toThrow(/a2ui/);
  });

  it('names the file in the thrown message', () => {
    expect(() => parseRecipesDocument({}, '/some/dist/recipes.json')).toThrow('/some/dist/recipes.json');
  });
});

describe('readRecipes — reading dist/recipes.json off disk', () => {
  let distDir: string | undefined;

  afterEach(() => {
    if (distDir) rmSync(distDir, { recursive: true, force: true });
    distDir = undefined;
  });

  it('returns undefined when no recipes.json is present', () => {
    distDir = mkdtempSync(join(tmpdir(), 'aui-recipes-source-'));
    expect(readRecipes(distDir)).toBeUndefined();
  });

  it('reads and returns a recipes.json that matches the contract', () => {
    distDir = mkdtempSync(join(tmpdir(), 'aui-recipes-source-'));
    cpSync(FIXTURE_PATH, join(distDir, 'recipes.json'));
    expect(readRecipes(distDir)).toEqual(FIXTURE);
  });

  // The RED proof for this whole slice: a real, on-disk recipes.json that
  // parses as JSON but violates the contract must not reach the recipe
  // tools as data, and must not take the rest of the catalog server down
  // with it — it degrades exactly like a missing file.
  it('degrades a malformed recipes.json to undefined instead of throwing or returning bad data', () => {
    distDir = mkdtempSync(join(tmpdir(), 'aui-recipes-source-'));
    writeFileSync(join(distDir, 'recipes.json'), JSON.stringify({ catalogId: 'x' }), 'utf8');
    const originalWrite = process.stderr.write.bind(process.stderr);
    let stderr = '';
    process.stderr.write = ((chunk: string) => {
      stderr += chunk;
      return true;
    }) as typeof process.stderr.write;
    try {
      expect(readRecipes(distDir)).toBeUndefined();
    } finally {
      process.stderr.write = originalWrite;
    }
    expect(stderr).toContain('recipes.json');
    expect(stderr).toMatch(/contract/);
  });

  it('degrades recipes.json that is present but not even valid JSON', () => {
    distDir = mkdtempSync(join(tmpdir(), 'aui-recipes-source-'));
    writeFileSync(join(distDir, 'recipes.json'), '{ not json', 'utf8');
    const originalWrite = process.stderr.write.bind(process.stderr);
    process.stderr.write = (() => true) as typeof process.stderr.write;
    try {
      expect(readRecipes(distDir)).toBeUndefined();
    } finally {
      process.stderr.write = originalWrite;
    }
  });
});
