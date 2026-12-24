import { loadRuntimeCatalog, type CatalogSource, type RecipeRecord } from '@ahling_dev/agent-ui-core/mcp-server';
import {
  compositionFromVariant,
  hasErrors,
  projectComposition,
  validateComposition,
  withSurfaceTheme,
  type CompositionCatalogEntry,
  type CompositionIssue,
  type CompositionNode,
  type CompositionProjection,
} from '@ahling_dev/agent-ui-core/recipes';
import { fitName, type RecipeDraft } from '../draft/draft.js';
import { COMMUNITY_NOTICE, type CommunityRecipe } from './community.js';
import { withTheme } from './look.js';
import type { RecipeStore, SavedRecipe, StoreFailure } from './recipe-store.js';

/** Who contributed a recipe, and how to read its text. */
export type CommunityCredit = { readonly author: string; readonly notice: string };
export type CommunityEntry = CommunityRecipe & { readonly record: RecipeRecord & { readonly community: CommunityCredit } };

/** The shipped cookbook, the user's own recipes and the community's, read as one library. */
export interface RecipeLibrary {
  /** The catalog source with saved and community recipes listed beside the shipped ones. */
  readonly source: () => CatalogSource;
  /** Community recipes that still fit the catalog, without those the user has a recipe of the same name for. */
  readonly community: () => readonly CommunityEntry[];
  readonly validate: (root: CompositionNode) => readonly CompositionIssue[];
  readonly project: (root: CompositionNode, surfaceId: string) => CompositionProjection;
  readonly isShipped: (name: string) => boolean;
  readonly open: (name: string, variant?: string) => OpenedRecipe | { readonly ok: false; readonly message: string };
}

export type OpenedRecipe = { readonly ok: true; readonly draft: RecipeDraft; readonly saved?: SavedRecipe; readonly community?: CommunityCredit };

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

function recordFor({ recipe }: Pick<SavedRecipe, 'recipe'>, entries: readonly CompositionCatalogEntry[]): RecipeRecord | undefined {
  if (hasErrors(validateComposition(recipe.root, entries))) return undefined;
  const { html, data, uses, ...projection } = projectComposition(recipe.root, entries, recipe.name);
  const a2ui = withSurfaceTheme(projection.a2ui, recipe.theme);
  const effect = withTheme(projection.effect, recipe.theme);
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

/** A recipe someone else made is a starting point, so the copy gets its own name. */
const copyName = (name: string) => fitName(`my-${name}`);

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * A community recipe as the catalog's own tools return it. They know nothing of
 * authors, so the credit and the notice travel in the record itself.
 */
function communityEntry(contributed: CommunityRecipe, entries: readonly CompositionCatalogEntry[]): readonly CommunityEntry[] {
  const record = recordFor(contributed, entries);
  if (!record) return [];
  const { author } = contributed;
  return [{
    ...contributed,
    record: {
      ...record,
      title: oneLine(record.title),
      summary: `Community sample by ${author}: ${oneLine(record.summary)}`,
      whenToUse: record.whenToUse.map(oneLine),
      variants: record.variants.map((variant) => ({ ...variant, name: 'community-sample' })),
      community: { author, notice: COMMUNITY_NOTICE },
    },
  }];
}

function openShipped(record: RecipeRecord, variantName: string | undefined, entries: readonly CompositionCatalogEntry[]): OpenedRecipe | { readonly ok: false; readonly message: string } {
  const variant = variantName === undefined ? record.variants[0] : record.variants.find(({ name }) => name === variantName);
  if (!variant) {
    return { ok: false, message: `"${record.name}" has no variant "${variantName}". It has: ${record.variants.map(({ name }) => name).join(', ')}.` };
  }
  return {
    ok: true,
    draft: {
      name: copyName(record.name),
      title: record.title,
      summary: record.summary,
      category: record.category,
      whenToUse: record.whenToUse,
      root: compositionFromVariant(variant, entries),
    },
  };
}

export async function createRecipeLibrary(source: CatalogSource, store: RecipeStore, contributed: readonly CommunityRecipe[] = []): Promise<RecipeLibrary> {
  const entries = await readEntries(source);
  const shipped = source.recipes?.recipes ?? [];
  const shippedByName = new Map(shipped.map((recipe) => [recipe.name, recipe]));
  const community = contributed.filter(({ recipe }) => !shippedByName.has(recipe.name)).flatMap((entry) => communityEntry(entry, entries));

  /** The user's own recipe wins over a community one with the same name. */
  function communityBeside(saved: readonly SavedRecipe[]): readonly CommunityEntry[] {
    const names = new Set(saved.map(({ recipe }) => recipe.name));
    return community.filter(({ recipe }) => !names.has(recipe.name));
  }

  function openCommunity(name: string): OpenedRecipe | undefined {
    const entry = community.find(({ recipe }) => recipe.name === name);
    if (!entry) return undefined;
    const { schemaVersion: _version, ...draft } = entry.recipe;
    return { ok: true, draft: { ...draft, name: copyName(name) }, community: entry.record.community };
  }

  function openFailure(failure: StoreFailure, name: string) {
    const message = failure.reason === 'not-found'
      ? `There is no recipe called "${name}". Use list_recipes to see them all.`
      : failure.message;
    return { ok: false, message } as const;
  }

  return {
    source() {
      if (!source.recipes) return source;
      const saved = store.list().recipes;
      const own = saved
        .filter(({ recipe }) => !shippedByName.has(recipe.name))
        .flatMap((entry) => recordFor(entry, entries) ?? []);
      const contributedRecords = communityBeside(saved).map(({ record }) => record);
      const recipes = [...shipped, ...own, ...contributedRecords].sort((left, right) => left.name.localeCompare(right.name));
      return { ...source, recipes: { ...source.recipes, count: recipes.length, recipes } };
    },
    community: () => communityBeside(store.list().recipes),
    validate: (root) => validateComposition(root, entries),
    project: (root, surfaceId) => projectComposition(root, entries, surfaceId),
    isShipped: (name) => shippedByName.has(name),
    open(name, variant) {
      const record = shippedByName.get(name);
      if (record) return openShipped(record, variant, entries);
      const saved = store.read(name);
      if (!saved.ok) return (saved.reason === 'not-found' ? openCommunity(name) : undefined) ?? openFailure(saved, name);
      const { schemaVersion: _version, ...draft } = saved.value.recipe;
      return { ok: true, draft, saved: saved.value };
    },
  };
}
