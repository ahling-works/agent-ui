// Reads the catalog through the package's OWN bare specifier (a Node
// self-reference — the package.json "exports" map resolves it back to this
// same package), not a relative "../manifest.js" import. Every catalog entry
// module (`packages/core/src/components/*/*.ts`) registers itself the same
// way, and under Vitest only the bare specifier is aliased to source
// (`vitest.config.ts`) — a relative import here would read an entirely
// separate, permanently-empty registry instance instead of the one
// `tools/guards/load-real-components.ts` actually populates.
import { getCatalog } from '@ahling_dev/agent-ui-core';
import { SURFACE_STATES, type SurfaceState } from '../states.js';
import { flattenRecipeMarkup, parseRecipeMarkup, tagsOf, type RecipeNode } from './markup.js';
import { findTreeIssues, type RecipeData } from './tree-issues.js';
import { recipeFitSchema, type RecipeFit } from './placement.js';
import { generateRecipeEffect } from './effect.js';
import { deriveRecipeA2UI, type RecipeA2UIPayload } from './a2ui.js';

/**
 * A recipe is an authored composition of catalog entries — markup and bound
 * data, guarded, but not a component of its own (see
 * docs/superpowers/specs/2026-09-03-explore-gallery-design.md, "Recipes: the
 * unit Explore shows"). `defineRecipe` is `defineComponent`'s sibling for
 * this shape: it validates once, at the definition site, and hands back the
 * exact object `dist/recipes.json` and the Explore site read.
 *
 * Deliberately reads `getCatalog()` at CALL TIME, not at module load — every
 * `.recipe.ts` file is imported lazily by `getRecipes()` (see `./index.ts`)
 * so the catalog is already fully registered by the time any recipe module's
 * top-level `defineRecipe(...)` call actually runs.
 */

export const RECIPE_GROUPS = ['agent', 'application', 'documentation'] as const;
export type RecipeGroup = (typeof RECIPE_GROUPS)[number];

export type RecipeVariantInput = {
  readonly name: string;
  readonly html: string;
  readonly fit?: RecipeFit;
  readonly data?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
};

export type RecipeVariant = {
  readonly name: string;
  readonly html: string;
  readonly fit?: RecipeFit;
  readonly data?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  /** Derived from this variant's own tree and data; absent in older packages. */
  readonly a2ui?: RecipeA2UIPayload;
  readonly effect?: string;
};

export type RecipeInput = {
  readonly name: string;
  readonly title: string;
  readonly summary: string;
  readonly group: RecipeGroup;
  readonly category: string;
  /** Catalog tags (custom-element `tagName`s) this recipe composes, sorted and unique. */
  readonly uses: readonly string[];
  readonly variants: readonly RecipeVariantInput[];
  /** Which designed states the recipe demonstrates. At least "ready" plus one other. */
  readonly states: readonly SurfaceState[];
  readonly whenToUse: readonly string[];
  readonly alternatives?: readonly string[];
};

export type Recipe = {
  readonly name: string;
  readonly title: string;
  readonly summary: string;
  readonly group: RecipeGroup;
  readonly category: string;
  readonly uses: readonly string[];
  readonly variants: readonly RecipeVariant[];
  readonly a2ui: RecipeA2UIPayload;
  readonly effect: string;
  readonly states: readonly SurfaceState[];
  readonly whenToUse: readonly string[];
  readonly alternatives?: readonly string[];
};

const NAME_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

function fail(name: string, message: string): never {
  throw new Error(`recipe "${name}": ${message}`);
}

function requireNonEmpty(name: string, field: string, value: string): void {
  if (!value.trim()) fail(name, `${field} must not be blank.`);
}

function assertSortedUnique(name: string, field: string, values: readonly string[]): void {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) fail(name, `${field} has a duplicate entry "${value}".`);
    seen.add(value);
  }
  const sorted = [...values].sort();
  if (values.some((value, index) => value !== sorted[index])) {
    fail(name, `${field} must be sorted (expected ${JSON.stringify(sorted)}).`);
  }
}

/** Holds one variant's tree to the real catalog, stopping at the first error. */
function validateVariantTree(
  recipeName: string,
  variantName: string,
  root: RecipeNode,
  data: RecipeData | undefined,
  entryByTag: ReadonlyMap<string, ReturnType<typeof getCatalog>[number]>,
): void {
  const issue = findTreeIssues(root, (node) => data?.[node.id], entryByTag).find(({ severity }) => severity === 'error');
  if (issue) fail(recipeName, `variant "${variantName}": ${issue.message}`);
  const ids = new Set(flattenRecipeMarkup(root).map((node) => node.id));
  const stray = Object.keys(data ?? {}).find((id) => !ids.has(id));
  if (stray !== undefined) {
    fail(recipeName, `variant "${variantName}": data has an entry for id="${stray}", which no element carries.`);
  }
}

function validateRecipeHeader(input: RecipeInput) {
  const { name } = input;
  if (!NAME_PATTERN.test(name)) {
    throw new Error(`recipe name "${name}" must be kebab-case (e.g. "approval-checkpoint").`);
  }
  requireNonEmpty(name, 'title', input.title);
  requireNonEmpty(name, 'summary', input.summary);
  if (!RECIPE_GROUPS.includes(input.group)) {
    fail(name, `group "${input.group}" must be one of ${RECIPE_GROUPS.join(', ')}.`);
  }
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(input.category)) {
    fail(name, `category "${input.category}" must be kebab-case.`);
  }

  if (input.uses.length === 0) fail(name, 'uses must list at least one catalog tag.');
  assertSortedUnique(name, 'uses', input.uses);
}

function parseVariants(input: RecipeInput, entryByTag: ReadonlyMap<string, ReturnType<typeof getCatalog>[number]>) {
  const { name } = input;
  if (input.variants.length === 0) fail(name, 'must declare at least one variant.');
  const variantNames = new Set<string>();
  const usedTags = new Set<string>();
  const parsedVariants: { input: RecipeVariantInput; tree: RecipeNode }[] = [];
  for (const variant of input.variants) {
    requireNonEmpty(name, `variant name`, variant.name);
    if (variantNames.has(variant.name)) {
      fail(name, `has more than one variant named "${variant.name}".`);
    }
    variantNames.add(variant.name);
    requireNonEmpty(name, `variant "${variant.name}" html`, variant.html);

    let tree: RecipeNode;
    try {
      tree = parseRecipeMarkup(variant.html);
    } catch (error) {
      fail(name, `variant "${variant.name}": ${(error as Error).message}`);
    }
    validateVariantTree(name, variant.name, tree, variant.data, entryByTag);
    if (variant.fit && !recipeFitSchema.safeParse(variant.fit).success) {
      fail(name, `variant "${variant.name}" has invalid placement metadata.`);
    }
    for (const tag of tagsOf(tree)) usedTags.add(tag);
    parsedVariants.push({ input: variant, tree });
  }
  return { usedTags, parsedVariants };
}

function validateRecipeUses(input: RecipeInput, usedTags: Set<string>) {
  const { name } = input;
  const declaredUses = new Set(input.uses);
  const missingFromUses = [...usedTags].filter((tag) => !declaredUses.has(tag)).sort();
  if (missingFromUses.length > 0) {
    fail(name, `uses is missing tag(s) actually composed: ${missingFromUses.join(', ')}.`);
  }
  const unusedInUses = [...declaredUses].filter((tag) => !usedTags.has(tag)).sort();
  if (unusedInUses.length > 0) {
    fail(name, `uses declares tag(s) no variant actually composes: ${unusedInUses.join(', ')}.`);
  }
}

function validateRecipeStates(input: RecipeInput) {
  const { name } = input;
  if (input.states.length === 0) fail(name, 'must declare at least one state.');
  const stateSet = new Set<string>();
  for (const state of input.states) {
    if (!(SURFACE_STATES as readonly string[]).includes(state)) {
      fail(name, `declares unknown state "${state}".`);
    }
    if (stateSet.has(state)) fail(name, `declares duplicate state "${state}".`);
    stateSet.add(state);
  }
  if (!stateSet.has('ready')) fail(name, 'states must include "ready".');
  if (stateSet.size < 2) fail(name, 'states must include "ready" plus at least one other state.');
}

function validateRecipeGuidance(input: RecipeInput) {
  const { name } = input;
  if (input.whenToUse.length === 0) fail(name, 'whenToUse must list at least one sentence.');
  for (const sentence of input.whenToUse) requireNonEmpty(name, 'whenToUse entry', sentence);

  if (input.alternatives !== undefined) {
    if (input.alternatives.length === 0) fail(name, 'alternatives, if present, must not be empty.');
    const seen = new Set<string>();
    for (const alternative of input.alternatives) {
      requireNonEmpty(name, 'alternatives entry', alternative);
      if (alternative === name) fail(name, 'names itself as an alternative.');
      if (seen.has(alternative)) fail(name, `has a duplicate alternative "${alternative}".`);
      seen.add(alternative);
    }
  }
}

export function defineRecipe(input: RecipeInput): Recipe {
  const { name } = input;
  validateRecipeHeader(input);
  const catalog = getCatalog();
  if (catalog.length === 0) {
    fail(
      name,
      'the real catalog has no registered entries yet — defineRecipe must run after ' +
        'the catalog is loaded (see getRecipes() in ./index.ts).',
    );
  }
  const entryByTag = new Map<string, (typeof catalog)[number]>(catalog.map((entry) => [entry.tagName, entry]));
  const tagToEntryName = new Map<string, string>(catalog.map((entry) => [entry.tagName, entry.name]));

  for (const tag of input.uses) {
    if (!entryByTag.has(tag)) fail(name, `uses names "${tag}", which is not a registered catalog tag.`);
  }

  const { usedTags, parsedVariants } = parseVariants(input, entryByTag);
  validateRecipeUses(input, usedTags);
  validateRecipeStates(input);
  validateRecipeGuidance(input);

  const preview = parsedVariants[0]!;
  const effect = generateRecipeEffect(preview.tree, preview.input.data);
  const a2ui = deriveRecipeA2UI(preview.tree, preview.input.data, tagToEntryName, name);

  const recipe: Recipe = {
    name,
    title: input.title,
    summary: input.summary,
    group: input.group,
    category: input.category,
    uses: [...input.uses],
    variants: parsedVariants.map(({ input: variant, tree }) => ({
      name: variant.name,
      html: variant.html,
      ...(variant.fit ? { fit: variant.fit } : {}),
      ...(variant.data ? { data: variant.data } : {}),
      a2ui: deriveRecipeA2UI(tree, variant.data, tagToEntryName, name),
      effect: generateRecipeEffect(tree, variant.data),
    })),
    a2ui,
    effect,
    states: [...input.states],
    whenToUse: [...input.whenToUse],
    ...(input.alternatives ? { alternatives: [...input.alternatives] } : {}),
  };
  return Object.freeze(recipe);
}
