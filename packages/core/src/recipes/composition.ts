import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { MAX_JSON_VALUES, exceedsJsonValues } from '../json-size.js';
import { checkValue } from '../check-value.js';
import { recipeLookSchema, type RecipeLook, type RecipePage, type RecipeTheme } from './appearance.js';
import { deriveRecipeA2UI, type RecipeA2UIPayload } from './a2ui.js';
import { generateRecipeEffect } from './effect.js';
import { RECIPE_NAMED_SLOTS, parseRecipeMarkup, tagsOf, type RecipeNamedSlot, type RecipeNode } from './markup.js';
import { findTreeIssues, type CompositionCatalogEntry, type CompositionIssue, type RecipeData } from './tree-issues.js';

/**
 * A composition is a recipe as plain JSON: one tree of catalog entries, each
 * node carrying its own props. It is the format the SDKs build, the recipe
 * builder edits and a custom recipe is saved in. Every delivery form (HTML,
 * A2UI, Effect) is projected from it by the same code that projects a shipped
 * recipe, so there is one way for a tree to become a surface.
 *
 * Nothing here reads the global registry: the caller passes the catalog, which
 * is what lets this run in a browser, in Node and against a fixture.
 */

export const CUSTOM_RECIPE_SCHEMA_VERSION = 1;
export const COMPOSITION_LIMITS = { nodes: 500, depth: 32 } as const;

export type CompositionNode = {
  /** Unique in the tree. The top node is always "root". */
  readonly id: string;
  /** The catalog entry name, e.g. "ToolCallCard". */
  readonly component: string;
  /** Which named slot of the parent this node fills. Absent means the default slot. */
  readonly slot?: RecipeNamedSlot;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children?: readonly CompositionNode[];
};

export type CustomRecipe = {
  readonly schemaVersion: typeof CUSTOM_RECIPE_SCHEMA_VERSION;
  readonly name: string;
  readonly title: string;
  readonly summary: string;
  readonly category: string;
  readonly whenToUse: readonly string[];
  readonly theme?: RecipeTheme;
  readonly page?: RecipePage;
  readonly root: CompositionNode;
};

export type CompositionProjection = {
  readonly html: string;
  readonly data: RecipeData;
  readonly uses: readonly string[];
  readonly a2ui: RecipeA2UIPayload;
  readonly effect: string;
};

const KEBAB = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

const nodeSchema: z.ZodType<CompositionNode> = z.lazy(() => z.object({
  id: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/, 'must start with a letter and use only letters, digits, "-" and "_"'),
  component: limitedText().min(1).max(64),
  slot: z.enum(RECIPE_NAMED_SLOTS).optional(),
  props: z.record(z.string(), z.unknown()),
  children: z.array(nodeSchema).optional(),
}).strict()) as z.ZodType<CompositionNode>;

const customRecipeSchema = z.object({
  schemaVersion: z.literal(CUSTOM_RECIPE_SCHEMA_VERSION),
  name: limitedText().max(64).regex(KEBAB, 'must be kebab-case, e.g. "release-approval"'),
  title: limitedText().trim().min(1).max(120),
  summary: limitedText().trim().min(1).max(300),
  category: limitedText().max(64).regex(KEBAB, 'must be kebab-case'),
  whenToUse: z.array(limitedText().trim().min(1).max(500)).min(1).max(10),
  root: nodeSchema,
}).merge(recipeLookSchema).strict();

export type ParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly CompositionIssue[] };

function shapeIssue(message: string, path?: string): CompositionIssue {
  return { code: 'invalid-shape', severity: 'error', nodeId: '', ...(path ? { path } : {}), message };
}

/**
 * Bounds the tree before any recursive code sees it. Written as a loop because
 * the input is untrusted: a deep enough document would otherwise exhaust the
 * stack inside the schema that is meant to reject it.
 */
function sizeIssue(root: unknown): CompositionIssue | undefined {
  const pending: { readonly value: unknown; readonly depth: number }[] = [{ value: root, depth: 1 }];
  const tooMany = shapeIssue(`A composition holds at most ${COMPOSITION_LIMITS.nodes} elements.`);
  let count = 0;
  while (pending.length > 0) {
    const { value, depth } = pending.pop()!;
    count += 1;
    if (count > COMPOSITION_LIMITS.nodes) return tooMany;
    if (depth > COMPOSITION_LIMITS.depth) return shapeIssue(`A composition nests at most ${COMPOSITION_LIMITS.depth} levels.`);
    const children = typeof value === 'object' && value !== null ? (value as { children?: unknown }).children : undefined;
    if (!Array.isArray(children)) continue;
    if (children.length > COMPOSITION_LIMITS.nodes) return tooMany;
    for (const child of children) pending.push({ value: child, depth: depth + 1 });
  }
  return undefined;
}

/** Bounds what the elements hold: their props, and the look around them. */
function valuesIssue(document: unknown): CompositionIssue | undefined {
  return exceedsJsonValues(document) ? shapeIssue(`A recipe holds at most ${MAX_JSON_VALUES} values.`) : undefined;
}

function parseWith<T>(schema: z.ZodType<T>, value: unknown): ParseResult<T> {
  const result = checkValue(schema, value);
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    issues: result.issues.map((issue) => {
      const path = issue.path.join('.') || '<root>';
      return shapeIssue(`${path}: ${issue.message}`, path);
    }),
  };
}

/** Reads an untrusted composition tree. Checks its shape, not the catalog. */
export function parseComposition(value: unknown): ParseResult<CompositionNode> {
  const tooLarge = sizeIssue(value) ?? valuesIssue(value);
  return tooLarge ? { ok: false, issues: [tooLarge] } : parseWith(nodeSchema, value);
}

/** Reads an untrusted custom recipe document. Checks its shape, not the catalog. */
export function parseCustomRecipe(value: unknown): ParseResult<CustomRecipe> {
  const root = typeof value === 'object' && value !== null ? (value as { root?: unknown }).root : undefined;
  const tooLarge = sizeIssue(root) ?? valuesIssue(value);
  if (tooLarge) return { ok: false, issues: [tooLarge] };
  return parseWith(customRecipeSchema as unknown as z.ZodType<CustomRecipe>, value);
}

/** Every reason a recipe could not be saved with this theme and these page details. */
export function validateRecipeLook({ theme, page }: RecipeLook): readonly CompositionIssue[] {
  const tooLarge = valuesIssue({ theme, page });
  if (tooLarge) return [tooLarge];
  const result = parseWith(recipeLookSchema, { theme, page });
  return result.ok ? [] : result.issues;
}

type Lowered = {
  readonly tree: RecipeNode;
  readonly propsByNode: ReadonlyMap<RecipeNode, Readonly<Record<string, unknown>>>;
};

/** Turns a composition into the markup tree, keeping the props each element was given. */
function lower(root: CompositionNode, tagByName: ReadonlyMap<string, string>): Lowered {
  const propsByNode = new Map<RecipeNode, Readonly<Record<string, unknown>>>();
  const visit = (node: CompositionNode): RecipeNode => {
    const lowered: RecipeNode = {
      id: node.id,
      // An unknown name stays recognizable in the "unknown-component" message.
      tag: tagByName.get(node.component) ?? node.component,
      ...(node.slot ? { slot: node.slot } : {}),
      children: (node.children ?? []).map(visit),
    };
    propsByNode.set(lowered, node.props);
    return lowered;
  };
  return { tree: visit(root), propsByNode };
}

function tagsByName(catalog: readonly CompositionCatalogEntry[]): ReadonlyMap<string, string> {
  return new Map(catalog.map((entry) => [entry.name, entry.tagName]));
}

/** Every reason this composition would not render, plus warnings. Empty means it is ready. */
export function validateComposition(
  root: CompositionNode,
  catalog: readonly CompositionCatalogEntry[],
): readonly CompositionIssue[] {
  const { tree, propsByNode } = lower(root, tagsByName(catalog));
  const rootIssue: CompositionIssue[] = [];
  if (root.id !== 'root') {
    rootIssue.push({ code: 'root-id', severity: 'error', nodeId: root.id, message: `The top element must have id "root", found "${root.id}".` });
  }
  if (root.slot) {
    rootIssue.push({ code: 'unknown-slot', severity: 'error', nodeId: root.id, message: 'The top element cannot fill a slot.' });
  }
  return [...rootIssue, ...findTreeIssues(tree, (node) => propsByNode.get(node), new Map(catalog.map((entry) => [entry.tagName, entry])))];
}

export function hasErrors(issues: readonly CompositionIssue[]): boolean {
  return issues.some((issue) => issue.severity === 'error');
}

function serializeMarkup(node: RecipeNode, indent = ''): string {
  const open = `${indent}<${node.tag} id="${node.id}"${node.slot ? ` slot="${node.slot}"` : ''}>`;
  if (node.children.length === 0) return `${open}</${node.tag}>`;
  const children = node.children.map((child) => serializeMarkup(child, `${indent}  `));
  return [open, ...children, `${indent}</${node.tag}>`].join('\n');
}

/**
 * Keeps only the props each entry declares. An undeclared one is a warning, not
 * an error, so it must not reach a payload: a stray `component` or `children`
 * prop would otherwise overwrite the wire field that was just validated.
 */
function declaredData(root: CompositionNode, catalog: readonly CompositionCatalogEntry[]): RecipeData {
  const shapes = new Map(catalog.map((entry) => [entry.name, entry.props.shape]));
  const data: Record<string, Readonly<Record<string, unknown>>> = {};
  const visit = (node: CompositionNode): void => {
    const shape = shapes.get(node.component);
    data[node.id] = shape
      ? Object.fromEntries(Object.entries(node.props).filter(([key]) => Object.hasOwn(shape, key)))
      : node.props;
    node.children?.forEach(visit);
  };
  visit(root);
  return data;
}

/** Projects a valid composition into every delivery form. Throws on the first error otherwise. */
export function projectComposition(
  root: CompositionNode,
  catalog: readonly CompositionCatalogEntry[],
  surfaceId: string,
): CompositionProjection {
  const failure = validateComposition(root, catalog).find((issue) => issue.severity === 'error');
  if (failure) throw new Error(`composition: ${failure.message}`);
  const { tree } = lower(root, tagsByName(catalog));
  const data = declaredData(root, catalog);
  const nameByTag = new Map(catalog.map((entry) => [entry.tagName, entry.name]));
  return {
    html: serializeMarkup(tree),
    data,
    uses: [...tagsOf(tree)].sort(),
    a2ui: deriveRecipeA2UI(tree, data, nameByTag, surfaceId),
    effect: generateRecipeEffect(tree, data),
  };
}

/** Reads a shipped recipe variant back into an editable composition. */
export function compositionFromVariant(
  variant: { readonly html: string; readonly data?: Readonly<Record<string, unknown>> },
  catalog: readonly Pick<CompositionCatalogEntry, 'name' | 'tagName'>[],
): CompositionNode {
  const nameByTag = new Map(catalog.map((entry) => [entry.tagName, entry.name]));
  const visit = (node: RecipeNode): CompositionNode => ({
    id: node.id,
    component: nameByTag.get(node.tag) ?? node.tag,
    ...(node.slot ? { slot: node.slot } : {}),
    props: (variant.data?.[node.id] ?? {}) as Readonly<Record<string, unknown>>,
    ...(node.children.length > 0 ? { children: node.children.map(visit) } : {}),
  });
  return visit(parseRecipeMarkup(variant.html));
}

/** Every node in a composition, parent before children. */
export function flattenComposition(root: CompositionNode): readonly CompositionNode[] {
  return [root, ...(root.children ?? []).flatMap(flattenComposition)];
}

