import { checkValue, exceedsJsonValues, MAX_JSON_VALUES } from '@ahling_dev/agent-ui-core';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import {
  COMPOSITION_LIMITS,
  RECIPE_NAMED_SLOTS,
  RECIPE_THEME_BASES,
  flattenComposition,
  isRecipeTokenName,
  isRecipeTokenValue,
  parseComposition,
  parseCustomRecipe,
} from '@ahling_dev/agent-ui-core/recipes';
import * as z from 'zod';
import { EMPTY_DRAFT, named, type RecipeDraft } from './draft.js';
import {
  assignIds,
  assignRootIds,
  contains,
  findNode,
  findParent,
  insertNode,
  removeNode,
  updateNode,
  withSlot,
  type LooseNode,
} from './tree.js';

/**
 * Every way a draft can change. The builder and the model send the same
 * operations, so a change made by either merges with the other's instead of
 * replacing it.
 */

const slotSchema = z.enum(RECIPE_NAMED_SLOTS);
const idSchema = limitedText().min(1).max(64);
const indexSchema = wholeNumber().min(0).max(COMPOSITION_LIMITS.nodes);

const nodeSchema: z.ZodType<LooseNode> = z.lazy(() => z.object({
  id: idSchema.optional(),
  component: limitedText().min(1).max(64),
  slot: slotSchema.optional(),
  props: z.record(z.string(), z.unknown()).optional(),
  children: z.array(nodeSchema).max(COMPOSITION_LIMITS.nodes).optional(),
}).strict()) as z.ZodType<LooseNode>;

const operationSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('insert'), parentId: idSchema, index: indexSchema.optional(), slot: slotSchema.optional(), node: nodeSchema }).strict(),
  z.object({ op: z.literal('remove'), id: idSchema }).strict(),
  z.object({ op: z.literal('move'), id: idSchema, parentId: idSchema, index: indexSchema.optional(), slot: slotSchema.nullable().optional() }).strict(),
  z.object({ op: z.literal('set-props'), id: idSchema, props: z.record(z.string(), z.unknown()).optional(), unset: z.array(limitedText().max(64)).max(64).optional() }).strict(),
  z.object({ op: z.literal('replace'), id: idSchema, node: nodeSchema }).strict(),
  z.object({
    op: z.literal('set-details'),
    name: limitedText().max(64).optional(),
    title: limitedText().max(120).optional(),
    summary: limitedText().max(300).optional(),
    category: limitedText().max(64).optional(),
    whenToUse: z.array(limitedText().max(500)).max(10).optional(),
  }).strict(),
  z.object({ op: z.literal('rename'), id: idSchema, to: idSchema }).strict(),
  z.object({
    op: z.literal('set-theme'),
    base: z.enum(RECIPE_THEME_BASES).nullable().optional(),
    tokens: z.record(
      z.string().refine(isRecipeTokenName, 'must be an --aui-* token name'),
      z.string().refine(isRecipeTokenValue, 'must be one plain CSS value, without url()').nullable(),
    ).optional(),
    replace: z.boolean().optional(),
  }).strict(),
  z.object({
    op: z.literal('set-page'),
    title: limitedText().max(120).nullable().optional(),
    description: limitedText().max(300).nullable().optional(),
    language: limitedText().max(35).nullable().optional(),
    direction: z.enum(['ltr', 'rtl']).nullable().optional(),
    image: limitedText().max(2000).nullable().optional(),
    replace: z.boolean().optional(),
  }).strict(),
]);

export type DraftOperation = z.infer<typeof operationSchema>;
type OperationOf<Op extends DraftOperation['op']> = Extract<DraftOperation, { op: Op }>;

export const MAX_OPERATIONS = 100;
/** The kit has a few hundred tokens, and a change may clear any of them. */
const MAX_TOKEN_CHANGES = 1_000;

export type OperationsResult =
  | { readonly ok: true; readonly draft: RecipeDraft; readonly touched: readonly string[] }
  | { readonly ok: false; readonly message: string };

type Step = { readonly draft: RecipeDraft; readonly touched?: string };

class OperationError extends Error {}

function requireNode(draft: RecipeDraft, id: string) {
  const node = findNode(draft.root, id);
  if (!node) throw new OperationError(`No element has the id "${id}".`);
  return node;
}

function ids(draft: RecipeDraft): readonly string[] {
  return flattenComposition(draft.root).map((node) => node.id);
}

function clampIndex(index: number | undefined, length: number): number {
  return index === undefined ? length : Math.min(index, length);
}

function insert(draft: RecipeDraft, operation: OperationOf<'insert'>): Step {
  const parent = requireNode(draft, operation.parentId);
  const slot = operation.slot ?? operation.node.slot;
  const node = withSlot(assignIds(operation.node, ids(draft)), slot);
  const index = clampIndex(operation.index, parent.children?.length ?? 0);
  return { draft: { ...draft, root: insertNode(draft.root, parent.id, index, node) }, touched: node.id };
}

function remove(draft: RecipeDraft, { id }: OperationOf<'remove'>): Step {
  if (id === 'root') throw new OperationError('The top element cannot be removed. Replace it instead.');
  requireNode(draft, id);
  const parent = findParent(draft.root, id);
  return { draft: { ...draft, root: removeNode(draft.root, id) }, touched: parent?.id ?? 'root' };
}

function move(draft: RecipeDraft, operation: OperationOf<'move'>): Step {
  const { id, parentId, index, slot } = operation;
  if (id === 'root') throw new OperationError('The top element cannot be moved.');
  const node = requireNode(draft, id);
  requireNode(draft, parentId);
  if (contains(draft.root, id, parentId)) throw new OperationError('An element cannot be moved inside itself.');
  // `index` counts the parent's children without the moved element, so moving
  // down within one parent lands where the caller pointed.
  const root = removeNode(draft.root, id);
  const length = findNode(root, parentId)?.children?.length ?? 0;
  const samePlace = findParent(draft.root, id)?.id === parentId;
  const nextSlot = slot === undefined && samePlace ? node.slot : slot ?? undefined;
  return {
    draft: { ...draft, root: insertNode(root, parentId, clampIndex(index, length), withSlot(node, nextSlot)) },
    touched: id,
  };
}

function setProps(draft: RecipeDraft, { id, props, unset }: OperationOf<'set-props'>): Step {
  requireNode(draft, id);
  const dropped = new Set(unset ?? []);
  const root = updateNode(draft.root, id, (node) => ({
    ...node,
    props: Object.fromEntries(Object.entries({ ...node.props, ...props }).filter(([name]) => !dropped.has(name))),
  }));
  return { draft: { ...draft, root }, touched: id };
}

function replace(draft: RecipeDraft, { id, node }: OperationOf<'replace'>): Step {
  if (id === 'root') return { draft: { ...draft, root: assignRootIds(node) }, touched: 'root' };
  const current = requireNode(draft, id);
  const inside = new Set(flattenComposition(current).map((entry) => entry.id));
  const next = assignIds({ ...node, id: node.id ?? id }, ids(draft).filter((entry) => !inside.has(entry)));
  const root = updateNode(draft.root, id, () => withSlot(next, node.slot ?? current.slot));
  return { draft: { ...draft, root }, touched: next.id };
}

function setDetails(draft: RecipeDraft, { op: _op, ...details }: OperationOf<'set-details'>): Step {
  const given = Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined));
  return { draft: named({ ...draft, ...given }) };
}

function rename(draft: RecipeDraft, { id, to }: OperationOf<'rename'>): Step {
  if (id === 'root') throw new OperationError('The top element is always called "root".');
  requireNode(draft, id);
  if (id === to) return { draft, touched: id };
  if (findNode(draft.root, to)) throw new OperationError(`Another element already has the id "${to}".`);
  return { draft: { ...draft, root: updateNode(draft.root, id, (node) => ({ ...node, id: to })) }, touched: to };
}

/** Values merged into what is there, where null takes one away. Undefined when nothing is left. */
function merged<T extends object>(current: T | undefined, changes: Readonly<Record<string, unknown>>): T | undefined {
  const entries = Object.entries({ ...current, ...changes }).filter(([, value]) => value !== null && value !== undefined && value !== '');
  return entries.length > 0 ? Object.fromEntries(entries) as T : undefined;
}

function withPart(draft: RecipeDraft, part: 'theme' | 'page', value: object | undefined): RecipeDraft {
  const { [part]: _previous, ...rest } = draft;
  return value ? { ...rest, [part]: value } : rest;
}

function setTheme(draft: RecipeDraft, { base, tokens, replace: fresh }: OperationOf<'set-theme'>): Step {
  const current = fresh ? undefined : draft.theme;
  const next = merged(current, { ...(base === undefined ? {} : { base }), tokens: merged(current?.tokens, tokens ?? {}) });
  return { draft: checkedLook(withPart(draft, 'theme', next)) };
}

function setPage(draft: RecipeDraft, { op: _op, replace: fresh, ...changes }: OperationOf<'set-page'>): Step {
  return { draft: checkedLook(withPart(draft, 'page', merged(fresh ? undefined : draft.page, changes))) };
}

/** The saved recipe's own rules, asked with everything else filled in. */
function checkedLook(draft: RecipeDraft): RecipeDraft {
  const { theme, page } = draft;
  const checked = parseCustomRecipe({ schemaVersion: 1, name: 'draft', title: 'Draft', summary: 'Draft', category: 'custom', whenToUse: ['Draft'], theme, page, root: EMPTY_DRAFT.root });
  if (!checked.ok) throw new OperationError(`${checked.issues[0]!.message.replace(/^(theme|page)\.([^:]+):/, "The $1's $2")}.`);
  return draft;
}

function applyOne(draft: RecipeDraft, operation: DraftOperation): Step {
  switch (operation.op) {
    case 'insert': return insert(draft, operation);
    case 'remove': return remove(draft, operation);
    case 'move': return move(draft, operation);
    case 'set-props': return setProps(draft, operation);
    case 'replace': return replace(draft, operation);
    case 'set-details': return setDetails(draft, operation);
    case 'rename': return rename(draft, operation);
    case 'set-theme': return setTheme(draft, operation);
    case 'set-page': return setPage(draft, operation);
  }
}

/** Nesting an untrusted node can reach before the recursive schema reads it. */
function tooDeep(value: unknown): boolean {
  const pending: { readonly value: unknown; readonly depth: number }[] = [{ value, depth: 1 }];
  let visited = 0;
  while (pending.length > 0) {
    const item = pending.pop()!;
    visited += 1;
    if (item.depth > COMPOSITION_LIMITS.depth || visited > COMPOSITION_LIMITS.nodes) return true;
    const children = typeof item.value === 'object' && item.value !== null
      ? (item.value as { children?: unknown }).children
      : undefined;
    if (!Array.isArray(children)) continue;
    if (children.length > COMPOSITION_LIMITS.nodes) return true;
    for (const child of children) pending.push({ value: child, depth: item.depth + 1 });
  }
  return false;
}

function tooManyTokens(entry: unknown): boolean {
  const tokens = typeof entry === 'object' && entry !== null && 'tokens' in entry ? entry.tokens : undefined;
  return typeof tokens === 'object' && tokens !== null && Object.keys(tokens).length > MAX_TOKEN_CHANGES;
}

export function parseOperations(value: unknown):
  | { readonly ok: true; readonly operations: readonly DraftOperation[] }
  | { readonly ok: false; readonly message: string } {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_OPERATIONS) {
    return { ok: false, message: `"operations" must be a list of 1 to ${MAX_OPERATIONS} changes.` };
  }
  if (value.some((entry) => tooDeep((entry as { node?: unknown } | null)?.node))) {
    return { ok: false, message: `A change may add at most ${COMPOSITION_LIMITS.nodes} elements in ${COMPOSITION_LIMITS.depth} levels.` };
  }
  if (value.some(tooManyTokens)) return { ok: false, message: `A change may set at most ${MAX_TOKEN_CHANGES} tokens.` };
  if (exceedsJsonValues(value)) return { ok: false, message: `The changes hold more than ${MAX_JSON_VALUES} values.` };
  const result = checkValue(z.array(operationSchema), value);
  if (result.success) return { ok: true, operations: result.data };
  const issues = result.issues.slice(0, 5).map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`);
  return { ok: false, message: `The changes are not valid: ${issues.join('; ')}` };
}

/** Applies every operation or none of them. */
export function applyOperations(draft: RecipeDraft, operations: readonly DraftOperation[]): OperationsResult {
  let current = draft;
  const touched = new Set<string>();
  for (const [index, operation] of operations.entries()) {
    try {
      const step = applyOne(current, operation);
      current = step.draft;
      if (step.touched) touched.add(step.touched);
    } catch (error) {
      if (!(error instanceof OperationError)) throw error;
      return { ok: false, message: `${operations.length > 1 ? `Change ${index + 1} (${operation.op}) failed: ` : ''}${error.message} Nothing was changed.` };
    }
  }
  if (exceedsJsonValues(current.root)) return { ok: false, message: `A recipe holds at most ${MAX_JSON_VALUES} values. Nothing was changed.` };
  const shape = parseComposition(current.root);
  if (!shape.ok) return { ok: false, message: `${shape.issues[0]!.message} Nothing was changed.` };
  return { ok: true, draft: current, touched: [...touched].filter((id) => findNode(current.root, id)) };
}
