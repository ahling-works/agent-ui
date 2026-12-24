import { flattenComposition, type CompositionNode } from '@ahling_dev/agent-ui-core/recipes';

/** Read and rebuild helpers over an immutable composition tree. */

export function findNode(root: CompositionNode, id: string): CompositionNode | undefined {
  return flattenComposition(root).find((node) => node.id === id);
}

export function findParent(root: CompositionNode, id: string): CompositionNode | undefined {
  return flattenComposition(root).find((node) => node.children?.some((child) => child.id === id));
}

export function contains(root: CompositionNode, ancestorId: string, id: string): boolean {
  const ancestor = findNode(root, ancestorId);
  return ancestor !== undefined && findNode(ancestor, id) !== undefined;
}

export function withChildren(node: CompositionNode, children: readonly CompositionNode[]): CompositionNode {
  const { children: _previous, ...rest } = node;
  return children.length > 0 ? { ...rest, children } : rest;
}

export function withSlot(node: CompositionNode, slot: CompositionNode['slot']): CompositionNode {
  const { slot: _previous, ...rest } = node;
  return slot ? { ...rest, slot } : rest;
}

/** Rebuilds only the path to `id`. Every untouched subtree keeps its identity. */
export function updateNode(
  root: CompositionNode,
  id: string,
  update: (node: CompositionNode) => CompositionNode,
): CompositionNode {
  if (root.id === id) return update(root);
  if (!root.children) return root;
  const children = root.children.map((child) => updateNode(child, id, update));
  return children.some((child, index) => child !== root.children![index]) ? { ...root, children } : root;
}

export function removeNode(root: CompositionNode, id: string): CompositionNode {
  const parent = findParent(root, id);
  if (!parent) return root;
  return updateNode(root, parent.id, (node) => withChildren(node, node.children!.filter((child) => child.id !== id)));
}

export function insertNode(root: CompositionNode, parentId: string, index: number, node: CompositionNode): CompositionNode {
  return updateNode(root, parentId, (parent) => {
    const children = [...(parent.children ?? [])];
    children.splice(index, 0, node);
    return withChildren(parent, children);
  });
}

function baseId(component: string): string {
  return component.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function claimId(wanted: string, taken: Set<string>): string {
  let id = wanted;
  for (let suffix = 2; taken.has(id); suffix += 1) id = `${wanted}-${suffix}`;
  taken.add(id);
  return id;
}

/** A node as a caller writes it: ids are optional, and may clash with the tree it joins. */
export type LooseNode = Omit<CompositionNode, 'id' | 'props' | 'children'> & {
  readonly id?: string | undefined;
  readonly props?: Readonly<Record<string, unknown>> | undefined;
  readonly children?: readonly LooseNode[] | undefined;
};

/** Gives every node a unique, readable id such as `badge` or `badge-2`. */
export function assignIds(node: LooseNode, takenIds: Iterable<string>): CompositionNode {
  const taken = new Set(takenIds);
  const visit = (loose: LooseNode): CompositionNode => {
    const wanted = loose.id ?? baseId(loose.component);
    const id = claimId(wanted === 'root' ? baseId(loose.component) : wanted, taken);
    const children = (loose.children ?? []).map(visit);
    return {
      id,
      component: loose.component,
      ...(loose.slot ? { slot: loose.slot } : {}),
      props: loose.props ?? {},
      ...(children.length > 0 ? { children } : {}),
    };
  };
  return visit(node);
}

/** The same, for a whole tree: the top node is always `root` and fills no slot. */
export function assignRootIds(node: LooseNode): CompositionNode {
  const { slot: _slot, ...top } = node;
  const children = (top.children ?? []);
  const taken = new Set(['root']);
  const placed = children.map((child) => {
    const assigned = assignIds(child, taken);
    for (const { id } of flattenComposition(assigned)) taken.add(id);
    return assigned;
  });
  return withChildren({ id: 'root', component: top.component, props: top.props ?? {} }, placed);
}

/** A plain-text outline, so a model can read a tree without parsing its JSON. */
export function outline(node: CompositionNode, depth = 0): string {
  const slot = node.slot ? ` [${node.slot}]` : '';
  const line = `${'  '.repeat(depth)}- ${node.component} #${node.id}${slot}`;
  return [line, ...(node.children ?? []).map((child) => outline(child, depth + 1))].join('\n');
}
