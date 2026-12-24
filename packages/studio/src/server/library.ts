import { loadRuntimeCatalog, type CatalogSource, type RecipeRecord } from '@ahling_dev/agent-ui-core/mcp-server';
import {
  compositionFromVariant,
  hasErrors,
  projectComposition,
  validateComposition,
  type CompositionCatalogEntry,
  type CompositionIssue,
  type CompositionNode,
  type CompositionProjection,
} from '@ahling_dev/agent-ui-core/recipes';
import type { RecipeDraft } from '../draft/draft.js';
import type { RecipeStore, SavedRecipe, StoreFailure } from './recipe-store.js';

/** The shipped cookbook and the user's own recipes, read as one library. */
export interface RecipeLibrary {
  /** The catalog source with saved recipes listed beside the shipped ones. */
  readonly source: () => CatalogSource;
  readonly validate: (root: CompositionNode) => readonly CompositionIssue[];
  readonly project: (root: CompositionNode, surfaceId: string) => CompositionProjection;
  readonly isShipped: (name: string) => boolean;
  readonly open: (name: string, variant?: string) => OpenedRecipe | { readonly ok: false; readonly message: string };
}

export type OpenedRecipe = { readonly ok: true; readonly draft: RecipeDraft; readonly saved?: SavedRecipe };

/** The live schemas joined to the published slots, which is all validation reads. */
async function readEntries(source: CatalogSource): Promise<readonly CompositionCatalogEntry[]> {
  const runtime = await loadRuntimeCatalog(source);
  return source.catalog.components.map((component) => {
    const live = runtime.get(component.name);
    if (!live) throw new Error(`"${component.name}" is in the published catalog but its built module did not load.`);
    return {
      name: component.name,
      tagName: component.tagName,
      acceptsChildren: component.acceptsChildren,
      ...(component.slots ? { slots: component.slots } : {}),
      props: live.props,
    };
  });
}

function recordFor(saved: SavedRecipe, entries: readonly CompositionCatalogEntry[]): RecipeRecord | undefined {
  const { recipe } = saved;
  if (hasErrors(validateComposition(recipe.root, entries))) return undefined;
  const { html, data, uses, a2ui, effect } = projectComposition(recipe.root, entries, recipe.name);
  return {
    name: recipe.name,
    title: recipe.title,
    summary: recipe.summary,
    group: 'application',
    category: recipe.category,
    uses,
    variants: [{ name: 'default', html, data, a2ui, effect }],
    a2ui,
    effect,
    states: ['ready'],
    whenToUse: recipe.whenToUse,
  };
}

function openShipped(record: RecipeRecord, variantName: string | undefined, entries: readonly CompositionCatalogEntry[]): OpenedRecipe | { readonly ok: false; readonly message: string } {
  const variant = variantName === undefined ? record.variants[0] : record.variants.find(({ name }) => name === variantName);
  if (!variant) {
    return { ok: false, message: `"${record.name}" has no variant "${variantName}". It has: ${record.variants.map(({ name }) => name).join(', ')}.` };
  }
  return {
    ok: true,
    // A shipped recipe is a starting point, so the copy gets its own name.
    draft: {
      name: `my-${record.name}`,
      title: record.title,
      summary: record.summary,
      category: record.category,
      whenToUse: record.whenToUse,
      root: compositionFromVariant(variant, entries),
    },
  };
}

export async function createRecipeLibrary(source: CatalogSource, store: RecipeStore): Promise<RecipeLibrary> {
  const entries = await readEntries(source);
  const shipped = source.recipes?.recipes ?? [];
  const shippedByName = new Map(shipped.map((recipe) => [recipe.name, recipe]));

  function openFailure(failure: StoreFailure, name: string) {
    const message = failure.reason === 'not-found'
      ? `No recipe is named "${name}". Call search_recipes or list_recipes to find one.`
      : failure.message;
    return { ok: false, message } as const;
  }

  return {
    source() {
      if (!source.recipes) return source;
      const own = store.list().recipes
        .filter(({ recipe }) => !shippedByName.has(recipe.name))
        .flatMap((saved) => recordFor(saved, entries) ?? []);
      const recipes = [...shipped, ...own].sort((left, right) => left.name.localeCompare(right.name));
      return { ...source, recipes: { ...source.recipes, count: recipes.length, recipes } };
    },
    validate: (root) => validateComposition(root, entries),
    project: (root, surfaceId) => projectComposition(root, entries, surfaceId),
    isShipped: (name) => shippedByName.has(name),
    open(name, variant) {
      const record = shippedByName.get(name);
      if (record) return openShipped(record, variant, entries);
      const saved = store.read(name);
      if (!saved.ok) return openFailure(saved, name);
      const { schemaVersion: _version, ...draft } = saved.value.recipe;
      return { ok: true, draft, saved: saved.value };
    },
  };
}
