import { RECIPE_PLACEMENTS, type SurfaceContext } from '../recipes/placement.js';
import type { RecipeRecord, RecipeVariant } from './recipes-document.js';

export const SURFACE_CONTEXT_INPUT = {
  type: 'object',
  description: 'Where the recipe will render. Omit to use the existing preview selection.',
  properties: {
    placement: { type: 'string', enum: [...RECIPE_PLACEMENTS] },
    widthPx: { type: 'number', exclusiveMinimum: 0, description: 'Available content width in CSS pixels after surrounding chrome.' },
  },
  required: ['placement'],
  additionalProperties: false,
};

type RankedRecipe = {
  readonly name: string;
  readonly score: number;
  readonly why: string;
};

type FitCandidate = RankedRecipe & { readonly variants: readonly string[] };

type FitResult =
  | { readonly kind: 'selected'; readonly name: string; readonly variant: string; readonly why: string; readonly candidates: readonly FitCandidate[] }
  | { readonly kind: 'needs-selection'; readonly candidates: readonly FitCandidate[]; readonly excluded: readonly FitCandidate[] };

function hasProjection(recipe: RecipeRecord, variant: RecipeVariant, mode: string): boolean {
  if (mode === 'html' || variant === recipe.variants[0]) return true;
  return mode === 'a2ui' ? variant.a2ui !== undefined : variant.effect !== undefined;
}

function variantFit({ recipe, variant, context, mode }: {
  recipe: RecipeRecord;
  variant: RecipeVariant;
  context: SurfaceContext;
  mode: string;
}): string | undefined {
  if (!hasProjection(recipe, variant, mode)) return `No ${mode} projection is available.`;
  if (!variant.fit) return 'Placement has not been declared.';
  if (!variant.fit.placements.includes(context.placement)) return `Does not support ${context.placement} placement.`;
  const minWidth = variant.fit.minWidthPx;
  if (minWidth === undefined) return undefined;
  if (context.widthPx === undefined) return `Needs a measured width of at least ${minWidth} CSS pixels.`;
  return context.widthPx < minWidth ? `Needs at least ${minWidth} CSS pixels.` : undefined;
}

export function selectFittingRecipe({ recipes, ranked, name, variantName, context, mode }: {
  recipes: readonly RecipeRecord[];
  ranked: readonly RankedRecipe[];
  name: string | undefined;
  variantName: string | undefined;
  context: SurfaceContext;
  mode: string;
}): FitResult {
  const byName = new Map(recipes.map((recipe) => [recipe.name, recipe]));
  const input = name ? [{ name, score: 0, why: 'Caller selected this recipe.' }] : ranked;
  const matches = input.flatMap((hit) => {
    const recipe = byName.get(hit.name);
    return recipe ? [collectFit({ recipe, hit, variantName, context, mode })] : [];
  });
  const candidates = matches.map((match) => match.candidate).filter((hit) => hit.variants.length > 0).slice(0, 5);
  const first = candidates.at(0);
  if (first !== undefined && first.score === input.at(0)?.score && first.score !== candidates.at(1)?.score) {
    const variant = first.variants.at(0);
    if (variant !== undefined && first.variants.length === 1) {
      return { kind: 'selected', name: first.name, variant, why: first.why, candidates };
    }
  }
  const excluded = matches.flatMap((match) => match.excluded).slice(0, 5);
  return { kind: 'needs-selection', candidates, excluded };
}

function collectFit({ recipe, hit, variantName, context, mode }: {
  recipe: RecipeRecord;
  hit: RankedRecipe;
  variantName: string | undefined;
  context: SurfaceContext;
  mode: string;
}) {
  const eligible: string[] = [];
  const excluded: FitCandidate[] = [];
  for (const variant of recipe.variants) {
    if (variantName && variant.name !== variantName) continue;
    const reason = variantFit({ recipe, variant, context, mode });
    if (reason) excluded.push({ ...hit, variants: [variant.name], why: reason });
    else eligible.push(variant.name);
  }
  return { candidate: { ...hit, variants: eligible }, excluded };
}
