import type { CatalogEntry } from '@ahling_dev/agent-ui-core';
import { buildAgentUi, type AgentUi } from './agent-ui.js';
import type { RecipeSource } from './recipes.js';

export const PACKAGE_NAME = '@ahling_dev/agent-ui-sdk';

export type AgentUiOptions = {
  /** Loaded entries, such as `getCatalog()` in a browser. Node reads the installed catalog when absent. */
  readonly catalog?: readonly CatalogEntry[];
  /** Shipped recipes, such as `await getRecipes()`. Node reads the installed ones when `catalog` is absent too. */
  readonly recipes?: readonly RecipeSource[];
};

/** Opens the SDK. Outside Node, `catalog` is required. */
export async function createAgentUi(options: AgentUiOptions = {}): Promise<AgentUi> {
  if (!options.catalog) {
    throw new Error('createAgentUi() needs a loaded catalog here: createAgentUi({ catalog: getCatalog() }). Only Node can read the installed one.');
  }
  return buildAgentUi(options.catalog, options.recipes ?? []);
}

export { AgentUiError } from './error.js';
export { COMPONENT_NAMES } from './generated/components.js';
export type * from './generated/components.js';
export type { A2UIMessage, A2UIMessages } from './a2ui.js';
export type { AgentUi } from './agent-ui.js';
export type { ComponentCollection } from './components.js';
export type { ComponentFactory, ContainerFactory, SlotName, SurfaceChild, SurfaceChildren, SurfaceElement } from './element.js';
export type { RecipeCollection, RecipeSource, RecipeSummary } from './recipes.js';
export type { RecipeDetails, Surface } from './surface.js';
export type { CompositionIssue, CompositionNode, CustomRecipe, RecipePage, RecipeTheme } from '@ahling_dev/agent-ui-core/recipes';
