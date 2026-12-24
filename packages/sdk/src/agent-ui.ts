import type { CatalogEntry } from '@ahling_dev/agent-ui-core';
import { createComponentCollection, type ComponentCollection } from './components.js';
import { createElement, type SurfaceChildren, type SurfaceElement } from './element.js';
import { COMPONENT_NAMES, type ComponentFactories } from './generated/components.js';
import { createRecipeCollection, type RecipeCollection, type RecipeSource } from './recipes.js';
import { Surface } from './surface.js';

export interface AgentUi extends ComponentFactories {
  /** Starts a surface from an element, or from a composition saved with `toJSON()`. */
  surface(surfaceId: string, root: SurfaceElement): Surface;
  readonly recipes: RecipeCollection;
  readonly components: ComponentCollection;
}

/**
 * A factory only records what it was given, so every typed one exists even when
 * the loaded catalog is smaller. The missing entry is then a validation issue.
 */
function createFactories(): ComponentFactories {
  return Object.fromEntries(COMPONENT_NAMES.map((name) => [
    name,
    (props: Readonly<Record<string, unknown>>, children?: SurfaceChildren) => createElement(name, props, children),
  ])) as unknown as ComponentFactories;
}

export function buildAgentUi(catalog: readonly CatalogEntry[], recipes: readonly RecipeSource[]): AgentUi {
  return {
    ...createFactories(),
    surface: (surfaceId, root) => new Surface(surfaceId, root, catalog),
    recipes: createRecipeCollection(recipes, catalog),
    components: createComponentCollection(catalog),
  };
}
