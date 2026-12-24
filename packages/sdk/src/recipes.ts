import {
  compositionFromVariant,
  parseCustomRecipe,
  type CompositionCatalogEntry,
} from '@ahling_dev/agent-ui-core/recipes';
import { DEFAULT_SEARCH_LIMIT, rankRecipes, type RecipeSearchHit, type SearchableRecipe } from '@ahling_dev/agent-ui-core/search';
import { AgentUiError } from './error.js';
import { Surface } from './surface.js';

/** What the SDK reads from a shipped recipe. `getRecipes()` and `recipes.json` both provide it. */
export type RecipeSource = SearchableRecipe & {
  readonly group: string;
  readonly category: string;
  readonly variants: readonly {
    readonly name: string;
    readonly html: string;
    readonly data?: Readonly<Record<string, unknown>>;
  }[];
};

export type RecipeSummary = Omit<RecipeSource, 'variants'> & {
  /** Variant names. The first is the one `open` uses by default. */
  readonly variants: readonly string[];
};

export interface RecipeCollection {
  list(): readonly RecipeSummary[];
  /** Ranks recipes against a plain-language intent, best first. */
  search(intent: string, limit?: number): readonly RecipeSearchHit[];
  /** Opens a shipped recipe as an editable surface. `surfaceId` defaults to the recipe name. */
  open(name: string, variant?: string, surfaceId?: string): Surface;
  /** Opens a saved custom recipe with its theme and page details. Throws an `AgentUiError` when the document is not one. */
  load(document: unknown, surfaceId?: string): Surface;
}

function summarize({ name, title, summary, group, category, uses, whenToUse, variants }: RecipeSource): RecipeSummary {
  return { name, title, summary, group, category, uses, whenToUse, variants: variants.map((variant) => variant.name) };
}

function findRecipe(recipes: readonly RecipeSource[], name: string): RecipeSource {
  if (recipes.length === 0) throw new Error('No recipes are loaded. Pass `recipes` to createAgentUi().');
  const recipe = recipes.find((entry) => entry.name === name);
  if (!recipe) throw new Error(`No recipe named "${name}". ui.recipes.list() and ui.recipes.search() return the names.`);
  return recipe;
}

function findVariant({ name, variants }: RecipeSource, variantName: string | undefined): RecipeSource['variants'][number] {
  const variant = variantName === undefined ? variants[0] : variants.find((entry) => entry.name === variantName);
  if (!variant) {
    throw new Error(`Recipe "${name}" has no variant "${variantName}". It has: ${variants.map((entry) => entry.name).join(', ')}.`);
  }
  return variant;
}

export function createRecipeCollection(
  recipes: readonly RecipeSource[],
  catalog: readonly CompositionCatalogEntry[],
): RecipeCollection {
  return {
    list: () => recipes.map(summarize),
    search: (intent, limit = DEFAULT_SEARCH_LIMIT) => rankRecipes(recipes, intent).slice(0, limit),
    open: (name, variantName, surfaceId = name) => {
      const variant = findVariant(findRecipe(recipes, name), variantName);
      return new Surface(surfaceId, compositionFromVariant(variant, catalog), catalog);
    },
    load: (document, surfaceId) => {
      const recipe = parseCustomRecipe(document);
      if (!recipe.ok) throw new AgentUiError('This document is not a custom recipe.', recipe.issues);
      return new Surface(surfaceId ?? recipe.value.name, recipe.value.root, catalog, recipe.value);
    },
  };
}
