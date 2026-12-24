import { checkValue } from '../check-value.js';
import type { validationMessage } from '../validation-messages.js';
import { flattenRecipeMarkup, type RecipeNode } from './markup.js';

/**
 * The checks every composition of catalog entries has to pass, whether it is an
 * authored recipe (`define.ts`, which stops at the first issue) or a custom one
 * (`composition.ts`, which reports all of them). One implementation, so a
 * custom recipe is held to exactly the contract a shipped recipe is.
 */

export type CompositionIssueCode =
  | 'invalid-shape'
  | 'root-id'
  | 'duplicate-id'
  | 'unknown-component'
  | 'children-not-allowed'
  | 'unknown-slot'
  | 'missing-props'
  | 'invalid-props'
  | 'unknown-prop';

export type CompositionIssue = {
  readonly code: CompositionIssueCode;
  /** A warning still renders. Props the entry does not declare are dropped, not rejected. */
  readonly severity: 'error' | 'warning';
  /** The element the issue is about, or an empty string when it is about the document. */
  readonly nodeId: string;
  /** Dotted path inside that element's props, when the issue is about one. */
  readonly path?: string;
  readonly message: string;
};

type PropsIssue = { readonly path: readonly PropertyKey[]; readonly message: string };

/** The structural slice of a manifest entry these checks read. */
export type CompositionCatalogEntry = {
  readonly name: string;
  readonly tagName: string;
  readonly acceptsChildren: boolean;
  readonly slots?: readonly { readonly name: string }[];
  readonly props: {
    readonly shape?: Readonly<Record<string, unknown>>;
    readonly safeParse: (value: unknown, options?: { readonly error: typeof validationMessage }) =>
      | { readonly success: true }
      | { readonly success: false; readonly error: { readonly issues: readonly PropsIssue[] } };
  };
};

export type RecipeData = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

function error(code: CompositionIssueCode, nodeId: string, message: string, path?: string): CompositionIssue {
  return { code, severity: 'error', nodeId, ...(path === undefined ? {} : { path }), message };
}

function slotIssues(parent: RecipeNode, entry: CompositionCatalogEntry): CompositionIssue[] {
  const slots = entry.slots;
  if (!slots) return [];
  return parent.children
    .filter((child) => child.slot && !slots.some((slot) => slot.name === child.slot))
    .map((child) => error(
      'unknown-slot',
      child.id,
      `child id="${child.id}" uses slot="${child.slot}", which <${parent.tag}> (id="${parent.id}") does not declare.`,
    ));
}

function propsIssues(
  node: RecipeNode,
  entry: CompositionCatalogEntry,
  bound: Readonly<Record<string, unknown>> | undefined,
): CompositionIssue[] {
  if (bound === undefined) {
    return [error(
      'missing-props',
      node.id,
      `element id="${node.id}" (<${node.tag}>) has no bound data. ` +
        'Every element needs a data entry, even one that only sets "state".',
    )];
  }
  const shape = entry.props.shape;
  const unknown: CompositionIssue[] = shape
    ? Object.keys(bound).filter((key) => !Object.hasOwn(shape, key)).map((key) => ({
        code: 'unknown-prop',
        severity: 'warning',
        nodeId: node.id,
        path: key,
        message: `<${node.tag}> (id="${node.id}") does not declare a prop named "${key}".`,
      }))
    : [];
  const result = checkValue(entry.props, bound);
  if (result.success) return unknown;
  const invalid = result.issues.map((issue) => {
    const path = issue.path.join('.') || '<root>';
    return error(
      'invalid-props',
      node.id,
      `data for id="${node.id}" (<${node.tag}>) fails its props schema: ${path}: ${issue.message}`,
      path,
    );
  });
  return [...invalid, ...unknown];
}

function nodeIssues(
  node: RecipeNode,
  entry: CompositionCatalogEntry | undefined,
  bound: Readonly<Record<string, unknown>> | undefined,
): CompositionIssue[] {
  if (!entry) {
    return [error('unknown-component', node.id, `uses <${node.tag}>, which is not a registered catalog tag.`)];
  }
  const children = node.children.length > 0 && !entry.acceptsChildren
    ? [error('children-not-allowed', node.id, `<${node.tag}> (id="${node.id}") does not accept children.`)]
    : [];
  return [...children, ...slotIssues(node, entry), ...propsIssues(node, entry, bound)];
}

/**
 * Every issue in one tree, in document order. An empty array means it renders.
 *
 * Props are looked up per node, not per id: two nodes that wrongly share an id
 * must still each be judged on their own props.
 */
export function findTreeIssues(
  root: RecipeNode,
  propsOf: (node: RecipeNode) => Readonly<Record<string, unknown>> | undefined,
  entryByTag: ReadonlyMap<string, CompositionCatalogEntry>,
): readonly CompositionIssue[] {
  const issues: CompositionIssue[] = [];
  const seenIds = new Set<string>();
  for (const node of flattenRecipeMarkup(root)) {
    if (seenIds.has(node.id)) {
      issues.push(error('duplicate-id', node.id, `has a duplicate element id "${node.id}".`));
    }
    seenIds.add(node.id);
    issues.push(...nodeIssues(node, entryByTag.get(node.tag), propsOf(node)));
  }
  return issues;
}
