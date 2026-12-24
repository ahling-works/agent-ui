import {
  CUSTOM_RECIPE_SCHEMA_VERSION,
  flattenComposition,
  hasErrors,
  parseComposition,
  parseCustomRecipe,
  projectComposition,
  validateComposition,
  validateRecipeLook,
  withSurfaceTheme,
  type CompositionCatalogEntry,
  type CompositionIssue,
  type CompositionNode,
  type CompositionProjection,
  type CustomRecipe,
  type RecipeData,
  type RecipeLook,
  type RecipePage,
  type RecipeTheme,
} from '@ahling_dev/agent-ui-core/recipes';
import { a2uiMessages, type A2UIMessages } from './a2ui.js';
import { definedProps, placeChildren, type SurfaceChildren, type SurfaceElement } from './element.js';
import { AgentUiError } from './error.js';
import { assignIds, assignSurfaceIds, ROOT_ID } from './ids.js';

/** What a custom recipe says about itself, so it can be found later. The surface brings its own theme and page. */
export type RecipeDetails = Omit<CustomRecipe, 'schemaVersion' | 'root' | keyof RecipeLook>;

/** Rebuilds the path to every element with `id`, replacing it with what `change` returns. */
function changeElement(
  node: CompositionNode,
  id: string,
  change: (node: CompositionNode) => readonly CompositionNode[],
): readonly CompositionNode[] {
  if (node.id === id) return change(node);
  if (!node.children) return [node];
  return [{ ...node, children: node.children.flatMap((child) => changeElement(child, id, change)) }];
}

/**
 * One tree of catalog entries, open for editing. Edits change this surface and
 * return it, so they chain. Nothing is validated until you ask: `issues()`
 * reports everything, and every export throws an `AgentUiError` on an error.
 */
export class Surface {
  readonly id: string;
  /** Where the surface's look starts, and the `--aui-*` tokens that differ. `toA2UI()` and `toRecipe()` carry it. */
  theme: RecipeTheme | undefined;
  /** What a whole page around this surface says about itself. `toRecipe()` carries it. */
  page: RecipePage | undefined;
  readonly #catalog: readonly CompositionCatalogEntry[];
  #root: CompositionNode;

  constructor(id: string, root: SurfaceElement, catalog: readonly CompositionCatalogEntry[], { theme, page }: RecipeLook = {}) {
    this.id = id;
    this.theme = theme;
    this.page = page;
    this.#catalog = catalog;
    this.#root = assignSurfaceIds(root);
  }

  /** Every problem, warnings included. Empty means the surface is ready. */
  issues(): readonly CompositionIssue[] {
    const shape = parseComposition(this.#root);
    return [...(shape.ok ? validateComposition(this.#root, this.#catalog) : shape.issues), ...validateRecipeLook(this)];
  }

  /** The A2UI messages that create this surface, in the order to send them. */
  toA2UI(): A2UIMessages {
    return a2uiMessages(withSurfaceTheme(this.#project().a2ui, this.#look().theme));
  }

  /** Markup with an id on every element. Props are not in it: assign `toData()` by id. */
  toHtml(): string {
    return this.#project().html;
  }

  /** Props keyed by element id. */
  toData(): RecipeData {
    return this.#project().data;
  }

  /** Statements for the body of an `Effect.gen` that has `parent` and `mountControlled` in scope. */
  toEffect(): string {
    return this.#project().effect;
  }

  /** The custom-element tags an HTML host has to register. */
  uses(): readonly string[] {
    return this.#project().uses;
  }

  /** The composition as plain JSON, valid or not. `ui.surface(id, json)` reads it back. */
  toJSON(): CompositionNode {
    return this.#root;
  }

  /** A document to save, with this surface's theme and page details. `ui.recipes.load(document)` opens it again. */
  toRecipe(details: RecipeDetails): CustomRecipe {
    this.#assertValid();
    // Details spread from an older recipe may still hold its look. The surface's own is the current one.
    const { theme: _theme, page: _page, ...words } = details as Partial<CustomRecipe>;
    const recipe = parseCustomRecipe({ ...words, ...this.#look(), schemaVersion: CUSTOM_RECIPE_SCHEMA_VERSION, root: this.#root });
    if (!recipe.ok) throw new AgentUiError(`Surface "${this.id}" cannot be saved as a recipe.`, recipe.issues);
    return recipe.value;
  }

  get(id: string): CompositionNode | undefined {
    return flattenComposition(this.#root).find((node) => node.id === id);
  }

  /** Merges props into one element. A prop set to `undefined` is removed. */
  update(id: string, props: Readonly<Record<string, unknown>>): this {
    return this.#change(id, (node) => [{ ...node, props: definedProps({ ...node.props, ...props }) }]);
  }

  /** Adds children after an element's existing ones. */
  append(parentId: string, children: SurfaceChildren): this {
    const added = assignIds(placeChildren(children), this.#ids());
    return this.#change(parentId, (node) => [{ ...node, children: [...(node.children ?? []), ...added] }]);
  }

  /** Swaps one element and everything in it. The new one keeps the id and slot unless it brings its own. */
  replace(id: string, element: SurfaceElement): this {
    const others = this.#ids().filter((other) => other !== id);
    return this.#change(id, (node) => assignIds([{ ...(node.slot ? { slot: node.slot } : {}), ...element, id: element.id ?? id }], others));
  }

  /** Removes one element and everything in it. */
  remove(id: string): this {
    if (id === ROOT_ID) throw new Error('The root element cannot be removed. Use replace("root", element).');
    return this.#change(id, () => []);
  }

  /** A copy, so nothing exported changes with the surface. */
  #look(): RecipeLook {
    return structuredClone({ ...(this.theme ? { theme: this.theme } : {}), ...(this.page ? { page: this.page } : {}) });
  }

  #ids(): readonly string[] {
    return flattenComposition(this.#root).map((node) => node.id);
  }

  #change(id: string, change: (node: CompositionNode) => readonly CompositionNode[]): this {
    if (!this.get(id)) {
      throw new Error(`Surface "${this.id}" has no element "${id}". It has: ${this.#ids().join(', ')}.`);
    }
    this.#root = changeElement(this.#root, id, change)[0]!;
    return this;
  }

  #assertValid(): void {
    const issues = this.issues();
    if (hasErrors(issues)) {
      throw new AgentUiError(`Surface "${this.id}" is not valid.`, issues.filter((issue) => issue.severity === 'error'));
    }
  }

  #project(): CompositionProjection {
    this.#assertValid();
    return projectComposition(this.#root, this.#catalog, this.id);
  }
}
