import type { CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import type { DraftOperation } from '../draft/operations.js';
import { findNode, findParent, type LooseNode } from '../draft/tree.js';

/** What each action in the builder does to the recipe, whether it came from a drag, a key or a button. */

export type Place = { readonly parentId: string; readonly index: number; readonly slot?: string };

type InsertOperation = Extract<DraftOperation, { op: 'insert' }>;
type Slot = NonNullable<InsertOperation['slot']>;

export function insertAt(node: LooseNode, { parentId, index, slot }: Place): DraftOperation {
  return { op: 'insert', parentId, index, ...(slot ? { slot: slot as Slot } : {}), node: node as InsertOperation['node'] };
}

/** Undefined when the part is already there, so letting go in place is not an edit. */
export function moveTo(root: CompositionNode, id: string, { parentId, index, slot }: Place): DraftOperation | undefined {
  const parent = findParent(root, id);
  const node = findNode(root, id);
  if (!parent || !node) return undefined;
  const current = parent.children!.findIndex((child) => child.id === id);
  if (parent.id === parentId && current === index && (node.slot ?? '') === (slot ?? '')) return undefined;
  return { op: 'move', id, parentId, index, slot: (slot as Slot | undefined) ?? null };
}

/** Where a part goes when it is added without dragging: inside the selected container, or after the selected part. */
export function placeForNew(root: CompositionNode, selectedId: string | undefined, slotsOf: (id: string) => readonly string[]): Place {
  const selected = selectedId ? findNode(root, selectedId) : undefined;
  const container = selected && slotsOf(selected.id).length > 0 ? selected : undefined;
  if (container) {
    const slot = freeSlot(container, slotsOf(container.id));
    return { parentId: container.id, index: container.children?.length ?? 0, ...(slot ? { slot } : {}) };
  }
  const parent = selected && findParent(root, selected.id);
  if (!parent) return { parentId: root.id, index: root.children?.length ?? 0 };
  const after = parent.children!.findIndex((child) => child.id === selected.id) + 1;
  return { parentId: parent.id, index: after, ...(selected.slot ? { slot: selected.slot } : {}) };
}

function freeSlot(container: CompositionNode, slots: readonly string[]): string | undefined {
  const used = new Set<string>((container.children ?? []).map((child) => child.slot ?? ''));
  return slots.find((slot) => !used.has(slot)) ?? slots[0];
}

export function nudge(root: CompositionNode, id: string, by: -1 | 1): DraftOperation | undefined {
  const parent = findParent(root, id);
  if (!parent) return undefined;
  const index = parent.children!.findIndex((child) => child.id === id) + by;
  if (index < 0 || index >= parent.children!.length) return undefined;
  return { op: 'move', id, parentId: parent.id, index };
}

function withoutIds({ component, props, slot, children }: CompositionNode): LooseNode {
  return { component, props, ...(slot ? { slot } : {}), ...(children ? { children: children.map(withoutIds) } : {}) };
}

export function duplicate(root: CompositionNode, id: string): DraftOperation | undefined {
  const node = findNode(root, id);
  const parent = findParent(root, id);
  if (!node || !parent) return undefined;
  const index = parent.children!.findIndex((child) => child.id === id) + 1;
  return insertAt(withoutIds(node), { parentId: parent.id, index, ...(node.slot ? { slot: node.slot } : {}) });
}
