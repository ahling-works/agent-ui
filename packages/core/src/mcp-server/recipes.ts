import type { RecipeRecord, RecipeVariant, RecipeA2ui } from './recipes-document.js';
import { surfaceContextSchema, type SurfaceContext } from '../recipes/placement.js';
import { selectFittingRecipe, SURFACE_CONTEXT_INPUT } from './recipe-fit.js';
import { flattenRecipeMarkup, parseRecipeMarkup } from '../recipes/markup.js';
import { importSpecifier } from './catalog-document.js';
import { THEMING_HANDLERS, THEMING_TOOLS } from './theming.js';
import { rankRecipes } from './search.js';
import { readString, type JsonObject, type ToolDefinition, type ToolOutcome } from './types.js';
import type { CatalogSource } from './source.js';

/**
 * `list_recipes`, `get_recipe`, `search_recipes`, `render_recipe` — read from
 * `dist/recipes.json` (U-164), which this package's own `source.ts` loads as
 * `source.recipes` when the recipes build step has produced one. That file is
 * built by a separate group against the CONTRACT in
 * `packages/core/src/mcp-server/recipes-document.ts`; these tools read only
 * that contract, never anything the recipes group's own authoring code
 * exposes, so the two land independently.
 */

const RECIPES_UNAVAILABLE =
  'No recipes.json was built into this package. Recipes ship from U-164; until then, list_components and get_component_schema cover single entries.';

const RECIPE_GROUPS = ['agent', 'application', 'documentation'] as const;
const RENDER_MODES = ['html', 'a2ui', 'effect'] as const;

const RECIPE_SELECTOR: JsonObject = {
  type: 'object',
  properties: { name: { type: 'string', description: 'The recipe name, e.g. "approval-request".' } },
  required: ['name'],
  additionalProperties: false,
};

export const RECIPE_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'prepare_surface',
    title: 'Prepare an agent UI handoff',
    description:
      'Start here to build UI without browsing a gallery. From an intent and delivery mode, reuse recipe search, render the selected design and derive theme tokens in one read-only call. Returns versioned usage, selection reasons, host requirements and validation calls. Equal-ranked or unmatched intents require an explicit recipe choice; nothing is executed or deployed.',
    inputSchema: {
      type: 'object',
      properties: {
        intent: { type: 'string', minLength: 1, maxLength: 2000, description: 'The job this UI must help a person complete.' },
        mode: { type: 'string', enum: [...RENDER_MODES], description: 'Choose the format the consuming host supports.' },
        name: { type: 'string', description: 'An explicit recipe choice, when already known or resolving an ambiguous intent.' },
        variant: { type: 'string', description: 'An authored variant. Omit to select by context, or use the preview when no context is given.' },
        surfaceId: { type: 'string', minLength: 1, maxLength: 128, description: 'A host-owned A2UI instance id, unique within its runtime.' },
        context: SURFACE_CONTEXT_INPUT,
        preferences: { ...THEMING_TOOLS[0]!.inputSchema, description: 'Visual preferences, applied independently of the UI data.' },
      },
      required: ['intent', 'mode'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['prepared', 'needs-selection'] },
        intent: { type: 'string' },
        catalogId: { type: 'string' },
        packageVersion: { type: 'string' },
      },
      required: ['status', 'intent', 'catalogId', 'packageVersion'],
    },
  },
  {
    name: 'list_recipes',
    title: 'List authored recipes',
    description:
      'List every authored recipe: name, title, one-sentence summary, group, category and the catalog tags it uses. Optionally filter by group or category.',
    inputSchema: {
      type: 'object',
      properties: {
        group: { type: 'string', enum: [...RECIPE_GROUPS] },
        category: { type: 'string', description: 'e.g. "approvals", "settings".' },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        count: { type: 'integer' },
        recipes: { type: 'array', items: { type: 'object' } },
      },
      required: ['count', 'recipes'],
    },
  },
  {
    name: 'get_recipe',
    title: 'Get one recipe',
    description: 'Return the full record for one recipe by name: every variant, its A2UI payload, its Effect host code, and when to reach for it.',
    inputSchema: RECIPE_SELECTOR,
    outputSchema: { type: 'object' },
  },
  {
    name: 'search_recipes',
    title: 'Search recipes by intent',
    description:
      'Rank recipes against a plain-language intent, over title, summary, whenToUse and the catalog tags they use. Every hit says which fields and words earned its rank, the same shape search_components uses.',
    inputSchema: {
      type: 'object',
      properties: {
        intent: { type: 'string', description: 'What the surface needs to do, in plain language.' },
        limit: { type: 'integer', minimum: 1, maximum: 25 },
      },
      required: ['intent'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { intent: { type: 'string' }, hits: { type: 'array', items: { type: 'object' } } },
      required: ['intent', 'hits'],
    },
  },
  {
    name: 'render_recipe',
    title: 'Render one recipe',
    description:
      'Render an authored recipe variant as html, a2ui, or effect. Pass surfaceId in a2ui mode to mount multiple instances independently. Returns the installed package version and imports alongside the design.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'The recipe name, e.g. "approval-request".' },
        variant: { type: 'string', description: 'A variant name from get_recipe. Defaults to the first (preview) variant in every mode.' },
        mode: { type: 'string', enum: [...RENDER_MODES] },
        surfaceId: { type: 'string', minLength: 1, maxLength: 128, description: 'Host-owned instance id, unique within the A2UI runtime. Applies to mode "a2ui" only.' },
      },
      required: ['name', 'mode'],
      additionalProperties: false,
    },
    outputSchema: { type: 'object' },
  },
];

function requireRecipes(source: CatalogSource): readonly RecipeRecord[] | ToolOutcome {
  if (!source.recipes) return { ok: false, invalidParams: false, message: RECIPES_UNAVAILABLE };
  return source.recipes.recipes;
}

function isOutcome<T>(value: T | ToolOutcome): value is ToolOutcome {
  return typeof value === 'object' && value !== null && 'ok' in value;
}

function findRecipe(recipes: readonly RecipeRecord[], name: string): RecipeRecord | undefined {
  return recipes.find((recipe) => recipe.name === name);
}

function listRecipes(source: CatalogSource, args: JsonObject): ToolOutcome {
  const recipes = requireRecipes(source);
  if (isOutcome(recipes)) return recipes;
  const group = readString(args, 'group');
  if (group !== undefined && !RECIPE_GROUPS.includes(group as (typeof RECIPE_GROUPS)[number])) {
    return { ok: false, invalidParams: true, message: `"group" must be one of ${RECIPE_GROUPS.join(', ')}.` };
  }
  const category = readString(args, 'category');
  const filtered = recipes
    .filter((recipe) => group === undefined || recipe.group === group)
    .filter((recipe) => category === undefined || recipe.category === category)
    .map((recipe) => ({
      name: recipe.name,
      title: recipe.title,
      summary: recipe.summary,
      group: recipe.group,
      category: recipe.category,
      uses: recipe.uses,
    }));
  return { ok: true, payload: { count: filtered.length, recipes: filtered } };
}

function getRecipe(source: CatalogSource, args: JsonObject): ToolOutcome {
  const recipes = requireRecipes(source);
  if (isOutcome(recipes)) return recipes;
  const name = readString(args, 'name');
  if (!name) return { ok: false, invalidParams: true, message: '"name" is required.' };
  const recipe = findRecipe(recipes, name);
  if (!recipe) {
    return {
      ok: false,
      invalidParams: false,
      message: `No recipe named "${name}". Call list_recipes or search_recipes to find the right name.`,
    };
  }
  return { ok: true, payload: recipe as unknown as JsonObject };
}

function searchRecipes(source: CatalogSource, args: JsonObject): ToolOutcome {
  const recipes = requireRecipes(source);
  if (isOutcome(recipes)) return recipes;
  const intent = readString(args, 'intent');
  if (!intent) return { ok: false, invalidParams: true, message: '"intent" is required and must be a non-empty string.' };
  const rawLimit = args['limit'];
  if (rawLimit !== undefined && (typeof rawLimit !== 'number' || !Number.isInteger(rawLimit))) {
    return { ok: false, invalidParams: true, message: '"limit" must be an integer.' };
  }
  const limit = Math.min(Math.max(typeof rawLimit === 'number' ? rawLimit : 5, 1), 25);
  const hits = rankRecipes(recipes, intent).slice(0, limit);
  return {
    ok: true,
    payload: {
      intent,
      hits,
      ...(hits.length === 0 ? { note: 'Nothing matched. Try list_recipes, or name the surface rather than the interaction.' } : {}),
    },
  };
}

function resolveRecipeVariant(recipe: RecipeRecord, name: string | undefined): RecipeVariant | ToolOutcome {
  const selected = name ? recipe.variants.find((entry) => entry.name === name) : recipe.variants[0];
  if (selected) return selected;
  return {
    ok: false,
    invalidParams: false,
    message: `Recipe "${recipe.name}" has no variant "${name}". Known variants: ${recipe.variants.map((entry) => entry.name).join(', ')}.`,
  };
}

function resolveNamedRecipe(recipes: readonly RecipeRecord[], name: string): RecipeRecord | ToolOutcome {
  return findRecipe(recipes, name) ?? {
    ok: false,
    invalidParams: false,
    message: `No recipe named "${name}". Call list_recipes or search_recipes to find the right name.`,
  };
}

function renderRecipe(source: CatalogSource, args: JsonObject): ToolOutcome {
  const recipes = requireRecipes(source);
  if (isOutcome(recipes)) return recipes;
  const name = readString(args, 'name');
  const mode = readString(args, 'mode');
  if (!name || !mode) return { ok: false, invalidParams: true, message: '"name" and "mode" are both required.' };
  if (!RENDER_MODES.includes(mode as (typeof RENDER_MODES)[number])) {
    return { ok: false, invalidParams: true, message: `"mode" must be one of ${RENDER_MODES.join(', ')}.` };
  }
  const recipe = resolveNamedRecipe(recipes, name);
  if (isOutcome(recipe)) return recipe;
  const variantName = readString(args, 'variant');
  if (args['variant'] !== undefined && !variantName) {
    return { ok: false, invalidParams: true, message: '"variant" must be a non-empty string.' };
  }
  const variant = resolveRecipeVariant(recipe, variantName);
  if (isOutcome(variant)) return variant;
  return projectVariantForCall(source, recipe, variant, mode, args);
}

function projectVariantForCall(
  source: CatalogSource,
  recipe: RecipeRecord,
  variant: RecipeVariant,
  mode: string,
  args: JsonObject,
): ToolOutcome {
  const surfaceId = readString(args, 'surfaceId');
  if (args['surfaceId'] !== undefined && (mode !== 'a2ui' || !surfaceId || surfaceId.length > 128 || /[\u0000-\u001f\u007f]/.test(surfaceId))) {
    return { ok: false, invalidParams: true, message: '"surfaceId" must be a non-empty string of at most 128 characters without control characters, in mode "a2ui" only.' };
  }
  return projectVariant(source, recipe, variant, mode, surfaceId);
}

function projectSurfaceId(payload: RecipeA2ui, surfaceId: string, metadata: JsonObject): ToolOutcome {
  const create = payload.createSurface['createSurface'];
  const update = payload.updateComponents['updateComponents'];
  if (!create || typeof create !== 'object' || Array.isArray(create) || !update || typeof update !== 'object' || Array.isArray(update)) {
    return { ok: false, invalidParams: false, message: 'The recipe does not contain v0.9 surface messages that can be assigned an instance id.' };
  }
  return { ok: true, payload: {
    ...metadata,
    createSurface: { ...payload.createSurface, createSurface: { ...create, surfaceId } },
    updateComponents: { ...payload.updateComponents, updateComponents: { ...update, surfaceId } },
  } };
}

function projectVariant(source: CatalogSource, recipe: RecipeRecord, variant: RecipeVariant, mode: string, surfaceId: string | undefined): ToolOutcome {
  const metadata = {
    name: recipe.name,
    mode,
    variant: variant.name,
    catalogId: source.catalog.catalogId,
    packageVersion: source.catalog.packageVersion,
    stylesheet: '@ahling_dev/agent-ui-tokens/root.css',
    stylesheets: ['@ahling_dev/agent-ui-tokens/root.css'],
    imports: mode === 'effect' ? ['@ahling_dev/agent-ui-core/controlled']
      : source.catalog.components.filter((entry) => recipe.uses.includes(entry.tagName)).map(importSpecifier).sort(),
  };
  // Older packages project only the first variant. Never silently substitute
  // that preview when an agent explicitly asks for another designed state.
  const isPreview = variant === recipe.variants[0];
  if (mode === 'a2ui') {
    const payload = variant.a2ui ?? (isPreview ? recipe.a2ui : undefined);
    if (!payload) return { ok: false, invalidParams: false, message: `Variant "${variant.name}" has no A2UI projection in this package. Use mode "html" or upgrade the package.` };
    if (!surfaceId) return { ok: true, payload: { ...metadata, ...payload } };
    return projectSurfaceId(payload, surfaceId, metadata);
  }
  if (mode === 'effect') {
    const effect = variant.effect ?? (isPreview ? recipe.effect : undefined);
    if (effect === undefined) return { ok: false, invalidParams: false, message: `Variant "${variant.name}" has no Effect projection in this package. Use mode "html" or upgrade the package.` };
    return { ok: true, payload: { ...metadata, effect } };
  }
  return {
    ok: true,
    payload: { ...metadata, html: variant.html, ...(variant.data ? { data: variant.data } : {}), ...(variant.theme ? { theme: variant.theme } : {}) },
  };
}

function surfacePreferences(args: JsonObject): { preferences: JsonObject } | Extract<ToolOutcome, { ok: false }> {
  const rawPreferences = args['preferences'];
  if (rawPreferences !== undefined && (!rawPreferences || typeof rawPreferences !== 'object' || Array.isArray(rawPreferences))) {
    return { ok: false, invalidParams: true, message: '"preferences" must be an object.' };
  }
  const preferences = (rawPreferences ?? {}) as JsonObject;
  const preferenceProperties = THEMING_TOOLS[0]!.inputSchema['properties'] as JsonObject;
  if (Object.keys(preferences).some((key) => !Object.hasOwn(preferenceProperties, key))) {
    return { ok: false, invalidParams: true, message: 'Use only the preference axes declared by theme_overrides.' };
  }
  for (const [key, value] of Object.entries(preferences)) {
    if (!validPreference(value, preferenceProperties[key] as JsonObject)) {
      return { ok: false, invalidParams: true, message: `Preference "${key}" does not satisfy the theme_overrides contract.` };
    }
  }
  return { preferences };
}

function validPreference(value: unknown, rule: JsonObject): boolean {
  if (typeof value !== rule['type']) return false;
  if (Array.isArray(rule['enum']) && !rule['enum'].includes(value)) return false;
  if (typeof value !== 'number') return true;
  if (!Number.isFinite(value)) return false;
  if (typeof rule['minimum'] === 'number' && value < rule['minimum']) return false;
  return typeof rule['maximum'] !== 'number' || value <= rule['maximum'];
}

function prepareSurface(source: CatalogSource, args: JsonObject): ToolOutcome {
  const intent = readString(args, 'intent');
  const mode = readString(args, 'mode');
  if (!intent || intent.length > 2000 || !mode || !RENDER_MODES.includes(mode as (typeof RENDER_MODES)[number])) {
    return { ok: false, invalidParams: true, message: 'Pass "intent" (1–2000 characters) and "mode" (html, a2ui, or effect).' };
  }
  const name = readString(args, 'name');
  if (args['name'] !== undefined && !name) return { ok: false, invalidParams: true, message: '"name" must be a non-empty string.' };
  const parsed = surfacePreferences(args);
  if ('ok' in parsed) return parsed;
  const { preferences } = parsed;
  const themed = Object.keys(preferences).length > 0
    ? THEMING_HANDLERS['theme_overrides']!(source, preferences)
    : { ok: true as const, payload: { overrides: {}, css: '', selector: ':root' } };
  if (!themed.ok) return themed;
  const context = surfaceContextSchema.optional().safeParse(args['context']);
  if (!context.success) {
    return { ok: false, invalidParams: true, message: 'Pass a supported context placement and, if known, a positive widthPx.' };
  }
  const metadata = { intent, catalogId: source.catalog.catalogId, packageVersion: source.catalog.packageVersion };
  const recipes = requireRecipes(source);
  if (isOutcome(recipes)) return recipes;
  const variant = readString(args, 'variant');
  if (args['variant'] !== undefined && !variant) {
    return { ok: false, invalidParams: true, message: '"variant" must be a non-empty string.' };
  }
  const selection = chooseRecipe(recipes, intent, name, variant, context.data, mode);
  if (isOutcome(selection)) {
    return selection.ok ? { ok: true, payload: { ...metadata, ...selection.payload } } : selection;
  }
  return renderPreparedSelection({ source, recipes, mode, selection, args, preferences, metadata, theme: themed.payload });
}

function renderPreparedSelection({ source, recipes, mode, selection, args, preferences, metadata, theme }: {
  source: CatalogSource;
  recipes: readonly RecipeRecord[];
  mode: string;
  selection: RecipeSelection;
  args: JsonObject;
  preferences: JsonObject;
  metadata: JsonObject;
  theme: JsonObject;
}): ToolOutcome {
  const recipe = resolveNamedRecipe(recipes, selection.name);
  if (isOutcome(recipe)) return recipe;
  const variant = resolveRecipeVariant(recipe, selection.variant);
  if (isOutcome(variant)) return variant;
  const rendered = projectVariantForCall(source, recipe, variant, mode, args);
  if (!rendered.ok) return rendered;
  return preparedSurface({ source, mode, recipe, variant, selection, preferences, metadata, usage: rendered.payload, theme });
}

type RecipeSelection = {
  readonly name: string;
  readonly variant: string | undefined;
  readonly strategy: 'explicit' | 'lexical-intent' | 'placement-and-intent';
  readonly why: string;
  readonly candidates: readonly { readonly name: string; readonly score: number; readonly why: string }[];
};

function chooseRecipe(
  recipes: readonly RecipeRecord[],
  intent: string,
  name: string | undefined,
  variant: string | undefined,
  context: SurfaceContext | undefined,
  mode: string,
): RecipeSelection | ToolOutcome {
  const ranked = rankRecipes(recipes, intent);
  if (context) return chooseFittingRecipe({ recipes, ranked, name, variant, context, mode });
  const candidates = ranked.slice(0, 5);
  if (name) return { name, variant, candidates, strategy: 'explicit', why: 'Caller selected this recipe.' };
  const first = candidates.at(0);
  if (first !== undefined && first.score !== candidates.at(1)?.score) {
    return { name: first.name, variant, candidates, strategy: 'lexical-intent', why: first.why };
  }
  return { ok: true, payload: {
    status: 'needs-selection', candidates,
    nextStep: 'Read candidates with get_recipe, or use list_recipes/search_components when none match. Call prepare_surface again with an explicit name after checking whenToUse.',
  } };
}

function chooseFittingRecipe({ recipes, ranked, name, variant, context, mode }: {
  recipes: readonly RecipeRecord[];
  ranked: RecipeSelection['candidates'];
  name: string | undefined;
  variant: string | undefined;
  context: SurfaceContext;
  mode: string;
}): RecipeSelection | ToolOutcome {
  const explicitError = contextualNameError(recipes, ranked, name, variant);
  if (explicitError) return explicitError;
  const result = selectFittingRecipe({ recipes, ranked, name, variantName: variant, context, mode });
  if (result.kind === 'needs-selection') {
    return { ok: true, payload: {
      status: 'needs-selection', context, candidates: result.candidates, excluded: result.excluded,
      nextStep: 'Supply the measured pane width if needed, or choose an eligible name and variant after reading get_recipe. Use render_recipe if you need to verify placement yourself.',
    } };
  }
  return {
    name: result.name, variant: result.variant, candidates: result.candidates,
    strategy: 'placement-and-intent',
    why: `Variant "${result.variant}" declares ${context.placement} placement and fits the known delivery and size constraints. ${result.why}`,
  };
}

function contextualNameError(
  recipes: readonly RecipeRecord[],
  ranked: RecipeSelection['candidates'],
  name: string | undefined,
  variant: string | undefined,
): ToolOutcome | undefined {
  const first = ranked.at(0);
  const second = ranked.at(1);
  const strongest = first !== undefined && first.score !== second?.score ? first.name : undefined;
  const target = name ?? (variant ? strongest : undefined);
  if (!target) return undefined;
  const recipe = resolveNamedRecipe(recipes, target);
  if (isOutcome(recipe)) return recipe;
  const requested = resolveRecipeVariant(recipe, variant);
  return isOutcome(requested) ? requested : undefined;
}

function preparedSurface({ source, mode, recipe, variant, selection, preferences, metadata, usage, theme }: {
  source: CatalogSource; mode: string;
  recipe: RecipeRecord; variant: RecipeVariant; selection: RecipeSelection;
  preferences: JsonObject; metadata: JsonObject; usage: JsonObject; theme: JsonObject;
}): ToolOutcome {
  const nodes = flattenRecipeMarkup(parseRecipeMarkup(variant.html));
  const packages = ['@ahling_dev/agent-ui-core', '@ahling_dev/agent-ui-tokens', ...(mode === 'a2ui' ? ['@ahling_dev/agent-ui-a2ui'] : [])];
  return { ok: true, payload: {
    ...metadata, status: 'prepared',
    selection: {
      name: recipe.name, variant: usage['variant'],
      status: 'candidate',
      acceptOnlyIf: 'The usage contract and host requirements fit the requested outcome. Search ranking alone does not establish fit.',
      strategy: selection.strategy,
      why: selection.why,
      ...(variant.fit ? { fit: variant.fit } : {}),
      whenToUse: recipe.whenToUse, alternatives: recipe.alternatives ?? [],
    },
    candidates: selection.candidates,
    usage,
    theme: {
      ...theme, preferences,
      hostAttributes: preferences['theme'] ? { 'data-theme': preferences['theme'] } : {},
    },
    dependencies: packages.map((packageName) => ({ name: packageName, version: source.catalog.packageVersion })),
    events: source.catalog.components.filter((entry) => recipe.uses.includes(entry.tagName) && entry.events.length > 0)
      .map((entry) => ({ tag: entry.tagName, events: entry.events })),
    validation: {
      status: 'not-run',
      calls: [
        ...nodes.map((node) => ({ name: 'validate_props', arguments: { tag: node.tag, props: variant.data?.[node.id] ?? {} } })),
        ...(mode === 'a2ui' ? [usage['createSurface'], usage['updateComponents']]
          .map((payload) => ({ name: 'validate_a2ui_payload', arguments: { payload } })) : []),
      ],
      data: 'These calls validate the selected fixture only. Replace props with the final bound data and revalidate before claiming the implementation works.',
      required: 'Render in the consuming host; verify actions, keyboard access, contrast and the required UI states.',
    },
    requirements: {
      sampleData: true, actionsConnected: false,
      data: 'Replace sample data with host-owned bindings. Preserve input when changing visual preferences.',
      actions: 'Inspect whenToUse and wire catalog events to explicit application handlers.',
      layout: 'Size the composition against the actual content pane after sidebars. Verify at narrow pane widths; companion previews must not cover inputs or actions.',
      styling: 'The host owns layout width; a component root and its inner control own one control box. Avoid adding padding or borders to both layers. Inherit the real application root reading and text-size tokens. Use public parts for component styling and preserve input when changing visual preferences.',
      host: mode === 'a2ui'
        ? 'Register this catalog in an A2UI runtime. Use distinct surfaceId values for simultaneous instances. MCP Apps additionally requires a negotiated widget resource that mounts the runtime.'
        : mode === 'effect' ? 'Run the generated mounts in an Effect scope owned by the host.'
          : 'Import the returned stylesheet and component modules, then bind the returned data to element ids.',
      fallback: 'If the host cannot render this delivery mode, return usage code and a text description.',
    },
  } };
}

export const RECIPE_HANDLERS: Readonly<Record<string, (source: CatalogSource, args: JsonObject) => ToolOutcome>> = {
  prepare_surface: prepareSurface,
  list_recipes: listRecipes,
  get_recipe: getRecipe,
  search_recipes: searchRecipes,
  render_recipe: renderRecipe,
};
