import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { recipeThemeSchema, type RecipeTheme } from '../recipes/appearance.js';
import { recipeFitSchema, type RecipeFit } from '../recipes/placement.js';
import { checkValue } from '../check-value.js';
import { MAX_JSON_VALUES, exceedsJsonValues } from '../json-size.js';

/**
 * The shape of `dist/recipes.json`, shared verbatim between the recipes
 * group (U-164, builds the file) and this server (U-166, reads it).
 *
 * Declared independently of whatever authoring type the recipes group uses
 * internally, exactly like `catalog-document.ts` declares its own type over
 * `catalog.json`: this file is a type over the PUBLISHED projection, so a
 * recipes build that changes its authoring shape degrades this server only if
 * the wire contract itself changes.
 */

export interface RecipeVariant {
  readonly name: string;
  readonly fit?: RecipeFit;
  /** Controlled-mode markup of catalog elements only, plus plain HTML structure. */
  readonly html: string;
  /** Props bound by element id or tag, when the markup needs them supplied separately. */
  readonly data?: Readonly<Record<string, unknown>>;
  /** Per-variant projections, absent in packages that only projected the preview. */
  readonly a2ui?: RecipeA2ui;
  readonly effect?: string;
  /** The look a saved or community recipe carries. The projections above hold it; html cannot. */
  readonly theme?: RecipeTheme;
}

export interface RecipeA2ui {
  readonly createSurface: Readonly<Record<string, unknown>>;
  readonly updateComponents: Readonly<Record<string, unknown>>;
}

export type RecipeGroup = 'agent' | 'application' | 'documentation';

export interface RecipeRecord {
  readonly name: string;
  readonly title: string;
  readonly summary: string;
  readonly group: RecipeGroup;
  readonly category: string;
  readonly uses: readonly string[];
  /** The first variant is the preview. */
  readonly variants: readonly RecipeVariant[];
  readonly a2ui: RecipeA2ui;
  /** Generated from the first variant's html by the Blazor catalog mapping, never hand-written. */
  readonly effect: string;
  readonly states: readonly string[];
  readonly whenToUse: readonly string[];
  readonly alternatives?: readonly string[];
}

export interface RecipesDocument {
  readonly catalogId: string;
  readonly packageVersion: string;
  readonly count: number;
  readonly recipes: readonly RecipeRecord[];
}

/**
 * A runtime check of the RECIPES.JSON CONTRACT, independent of the
 * hand-written `RecipesDocument` type above (which only constrains this
 * module's own compiler, not the bytes a separate build produced).
 *
 * `dist/recipes.json` is built by a group other than this one (U-164), on
 * its own schedule; a JSON file crossing that boundary gets no static check
 * at all, so a field renamed, a nesting changed, or a `group` value outside
 * the three this contract names would otherwise flow straight into
 * `list_recipes`/`get_recipe`/`search_recipes`/`render_recipe` as silently
 * wrong data. Every field this schema checks is one those four tools
 * actually read.
 */
const recipeA2uiSchema = z.object({
  createSurface: z.record(z.string(), z.unknown()),
  updateComponents: z.record(z.string(), z.unknown()),
});

const recipeVariantSchema = z.object({
  name: z.string(),
  html: z.string(),
  fit: recipeFitSchema.optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  a2ui: recipeA2uiSchema.optional(),
  effect: z.string().optional(),
  theme: recipeThemeSchema.optional(),
});

const recipeGroupSchema: z.ZodType<RecipeGroup> = z.enum(['agent', 'application', 'documentation']);

const recipeStateSchema = z.enum(['ready', 'loading', 'streaming', 'empty', 'error', 'offline']);

const recipeRecordSchema = z.object({
  name: z.string(),
  title: z.string(),
  summary: z.string(),
  group: recipeGroupSchema,
  category: z.string(),
  uses: z.array(z.string()),
  variants: z.array(recipeVariantSchema).min(1, 'a recipe needs at least one variant (the first is its preview)'),
  a2ui: recipeA2uiSchema,
  effect: z.string(),
  states: z.array(recipeStateSchema).min(2, 'a recipe needs "ready" plus at least one other state'),
  whenToUse: z.array(z.string()),
  alternatives: z.array(z.string()).optional(),
});

/** The kit ships a few dozen. Past a list's limit Zod reads none of it. */
const MAX_RECIPES = 1_000;

export const recipesDocumentSchema = z.object({
  catalogId: z.string(),
  packageVersion: z.string(),
  count: wholeNumber(),
  recipes: z.array(recipeRecordSchema).max(MAX_RECIPES),
});

/**
 * Parses and validates a `dist/recipes.json` payload against the contract.
 * Throws one message naming every issue by its path, rather than letting a
 * malformed document flow into the recipe tools as data that merely looks
 * right until a specific field is touched.
 */
export function parseRecipesDocument(value: unknown, sourceDescription: string): RecipesDocument {
  if (exceedsJsonValues(value)) throw new Error(`${sourceDescription} holds more than ${MAX_JSON_VALUES} values.`);
  const result = checkValue(recipesDocumentSchema, value);
  if (!result.success) {
    const issues = result.issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ');
    throw new Error(`${sourceDescription} does not match the recipes.json contract (${issues}).`);
  }
  // `zod`'s inferred output makes every optional field `X | undefined`
  // rather than "present-as-X-or-absent", which this repo's
  // `exactOptionalPropertyTypes` treats as a different (stricter) shape than
  // `RecipesDocument`'s own `data?:`/`alternatives?:` declare. The runtime
  // check above is what actually guards the contract; this cast only
  // reconciles two type-level spellings of the same validated value.
  return result.data as RecipesDocument;
}
