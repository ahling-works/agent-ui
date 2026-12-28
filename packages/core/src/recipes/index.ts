import type { Recipe } from './define.js';

export { defineRecipe, RECIPE_GROUPS } from './define.js';
export type { Recipe, RecipeGroup, RecipeVariant, RecipeVariantInput, RecipeInput } from './define.js';
export { RECIPE_THEME_BASES, isRecipeTokenName, isRecipeTokenValue } from './appearance.js';
export type { RecipeLook, RecipePage, RecipeTheme, RecipeThemeBase } from './appearance.js';
export { withSurfaceTheme } from './a2ui.js';
export type { RecipeA2UIPayload } from './a2ui.js';
export { parseRecipeMarkup, flattenRecipeMarkup, tagsOf, RECIPE_NAMED_SLOTS } from './markup.js';
export type { RecipeNode, RecipeNamedSlot } from './markup.js';
export {
  COMPOSITION_LIMITS,
  CUSTOM_RECIPE_SCHEMA_VERSION,
  compositionFromVariant,
  flattenComposition,
  hasErrors,
  parseComposition,
  parseCustomRecipe,
  projectComposition,
  validateComposition,
  validateRecipeLook,
} from './composition.js';
export type { CompositionNode, CompositionProjection, CustomRecipe, ParseResult } from './composition.js';
export type { CompositionCatalogEntry, CompositionIssue, CompositionIssueCode, RecipeData } from './tree-issues.js';

type RecipeModule = { readonly recipe: Recipe };

/**
 * The explicit, hand-maintained index of every recipe module.
 *
 * Each loader is its own literal `import('./exact/path.recipe.js')` — not a
 * computed template-literal specifier — for two reasons at once: it defers
 * evaluation to CALL time (a dynamic `import()`, never a static one), which
 * is what lets every recipe file's top-level `defineRecipe(...)` run only
 * after the real catalog is already fully registered (see `./define.ts`'s
 * header comment); and a literal specifier is one both a bundler's static
 * analysis and plain Node's ESM loader can resolve, where a single
 * two-segment computed path (`` `./${group}/${name}.recipe.js` ``) is not —
 * Vite's dynamic-import analysis rejects it outright ("variables only
 * represent file names one level deep").
 *
 * `tools/guards/recipes-determinism.test.ts` asserts the paths below match
 * the `recipes/<group>/*.recipe.ts` files actually on disk, both ways:
 * nothing here is missing from the directory, and nothing in the directory
 * is missing from here.
 */
const RECIPE_LOADERS: readonly { readonly path: string; readonly load: () => Promise<RecipeModule> }[] = [
  { path: 'agent/approval-checkpoint', load: () => import('./agent/approval-checkpoint.recipe.js') },
  { path: 'agent/code-and-preview', load: () => import('./agent/code-and-preview.recipe.js') },
  { path: 'agent/declined-with-reason', load: () => import('./agent/declined-with-reason.recipe.js') },
  { path: 'agent/interrupt-with-choices', load: () => import('./agent/interrupt-with-choices.recipe.js') },
  { path: 'agent/offline-with-stale-content', load: () => import('./agent/offline-with-stale-content.recipe.js') },
  { path: 'agent/prompt-centered-empty', load: () => import('./agent/prompt-centered-empty.recipe.js') },
  { path: 'agent/prompt-with-actions', load: () => import('./agent/prompt-with-actions.recipe.js') },
  { path: 'agent/run-with-error-retry', load: () => import('./agent/run-with-error-retry.recipe.js') },
  { path: 'agent/run-with-host-controls', load: () => import('./agent/run-with-host-controls.recipe.js') },
  { path: 'agent/streaming-reply', load: () => import('./agent/streaming-reply.recipe.js') },
  { path: 'agent/tool-run-timeline', load: () => import('./agent/tool-run-timeline.recipe.js') },
  { path: 'agent/transcript-with-artifacts', load: () => import('./agent/transcript-with-artifacts.recipe.js') },
  { path: 'agent/transcript-with-reasoning-panel', load: () => import('./agent/transcript-with-reasoning-panel.recipe.js') },
  { path: 'application/access-review', load: () => import('./application/access-review.recipe.js') },
  { path: 'application/api-keys', load: () => import('./application/api-keys.recipe.js') },
  { path: 'application/appearance', load: () => import('./application/appearance.recipe.js') },
  { path: 'application/automation-run', load: () => import('./application/automation-run.recipe.js') },
  { path: 'application/budget-variance', load: () => import('./application/budget-variance.recipe.js') },
  { path: 'application/care-plan', load: () => import('./application/care-plan.recipe.js') },
  { path: 'application/checklist', load: () => import('./application/checklist.recipe.js') },
  { path: 'application/clause-review', load: () => import('./application/clause-review.recipe.js') },
  { path: 'application/dashboard', load: () => import('./application/dashboard.recipe.js') },
  { path: 'application/data-quality-report', load: () => import('./application/data-quality-report.recipe.js') },
  { path: 'application/decision-log-panel', load: () => import('./application/decision-log-panel.recipe.js') },
  { path: 'application/delivery-proof', load: () => import('./application/delivery-proof.recipe.js') },
  { path: 'application/document-review', load: () => import('./application/document-review.recipe.js') },
  { path: 'application/evidence-list', load: () => import('./application/evidence-list.recipe.js') },
  { path: 'application/filtered-list', load: () => import('./application/filtered-list.recipe.js') },
  { path: 'application/form-builder', load: () => import('./application/form-builder.recipe.js') },
  { path: 'application/handoff-brief', load: () => import('./application/handoff-brief.recipe.js') },
  { path: 'application/import-results', load: () => import('./application/import-results.recipe.js') },
  { path: 'application/integration-health', load: () => import('./application/integration-health.recipe.js') },
  { path: 'application/invoice-review', load: () => import('./application/invoice-review.recipe.js') },
  { path: 'application/jobsite-daily-log', load: () => import('./application/jobsite-daily-log.recipe.js') },
  { path: 'application/knowledge-search', load: () => import('./application/knowledge-search.recipe.js') },
  { path: 'application/matter-overview', load: () => import('./application/matter-overview.recipe.js') },
  { path: 'application/medication-list', load: () => import('./application/medication-list.recipe.js') },
  { path: 'application/meeting-agenda', load: () => import('./application/meeting-agenda.recipe.js') },
  { path: 'application/notification-preferences', load: () => import('./application/notification-preferences.recipe.js') },
  { path: 'application/org-directory', load: () => import('./application/org-directory.recipe.js') },
  { path: 'application/page-header-with-actions', load: () => import('./application/page-header-with-actions.recipe.js') },
  { path: 'application/patient-summary', load: () => import('./application/patient-summary.recipe.js') },
  { path: 'application/policy-acknowledgment', load: () => import('./application/policy-acknowledgment.recipe.js') },
  { path: 'application/portfolio-overview', load: () => import('./application/portfolio-overview.recipe.js') },
  { path: 'application/profile', load: () => import('./application/profile.recipe.js') },
  { path: 'application/project-status', load: () => import('./application/project-status.recipe.js') },
  { path: 'application/punch-list', load: () => import('./application/punch-list.recipe.js') },
  { path: 'application/quota-usage', load: () => import('./application/quota-usage.recipe.js') },
  { path: 'application/record-detail', load: () => import('./application/record-detail.recipe.js') },
  { path: 'application/research-brief', load: () => import('./application/research-brief.recipe.js') },
  { path: 'application/review-queue', load: () => import('./application/review-queue.recipe.js') },
  { path: 'application/route-plan', load: () => import('./application/route-plan.recipe.js') },
  { path: 'application/safety-checklist', load: () => import('./application/safety-checklist.recipe.js') },
  { path: 'application/shipment-tracker', load: () => import('./application/shipment-tracker.recipe.js') },
  { path: 'application/sidebar-with-groups', load: () => import('./application/sidebar-with-groups.recipe.js') },
  { path: 'application/split-shell-master-detail', load: () => import('./application/split-shell-master-detail.recipe.js') },
  { path: 'application/step-with-cards', load: () => import('./application/step-with-cards.recipe.js') },
  { path: 'application/step-with-selection-chips', load: () => import('./application/step-with-selection-chips.recipe.js') },
  { path: 'application/team-members', load: () => import('./application/team-members.recipe.js') },
  { path: 'application/tray-empty', load: () => import('./application/tray-empty.recipe.js') },
  { path: 'application/tray-filled', load: () => import('./application/tray-filled.recipe.js') },
  { path: 'application/tray-with-filter', load: () => import('./application/tray-with-filter.recipe.js') },
  { path: 'application/vitals-panel', load: () => import('./application/vitals-panel.recipe.js') },
  { path: 'application/work-order-card', load: () => import('./application/work-order-card.recipe.js') },
  { path: 'documentation/code-block-with-copy', load: () => import('./documentation/code-block-with-copy.recipe.js') },
  { path: 'documentation/example-preview', load: () => import('./documentation/example-preview.recipe.js') },
  { path: 'documentation/parameter-field', load: () => import('./documentation/parameter-field.recipe.js') },
];

/** The recipe module paths above, for the determinism guard to diff against disk. */
export const RECIPE_MODULES: readonly string[] = RECIPE_LOADERS.map((entry) => entry.path);

/**
 * Every recipe, sorted by name — the same order `dist/recipes.json` ships in
 * (`scripts/build-packages.mts`).
 *
 * Callers MUST have already registered the real catalog (every
 * `packages/core/src/components/**\/*.ts` module's `registerComponent` side
 * effect) before calling this — `defineRecipe` validates `uses` and every
 * bound prop against `getCatalog()`, so an empty registry fails every recipe
 * at once. `tools/guards/load-real-components.ts` is how the guard suite does
 * that; `scripts/build-packages.mts` does it by importing the BUILT
 * component bundles first.
 */
export async function getRecipes(): Promise<readonly Recipe[]> {
  const recipes = await Promise.all(
    RECIPE_LOADERS.map(async ({ path, load }) => {
      const module = await load();
      if (!module.recipe) {
        throw new Error(`recipes/${path}.recipe.ts does not export "recipe".`);
      }
      return module.recipe;
    }),
  );
  return [...recipes].sort((left, right) => left.name.localeCompare(right.name));
}
