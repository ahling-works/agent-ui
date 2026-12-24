import type { CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import type { SurfaceElement } from './element.js';

export const ROOT_ID = 'root';

/** `StatTile` becomes `stat-tile`. A name no id can be made from becomes `element`. */
function idBase(component: string): string {
  const kebab = component.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  return /^[a-z][a-z0-9-]{0,55}$/.test(kebab) ? kebab : 'element';
}

function explicitIds(element: SurfaceElement): readonly string[] {
  return [...(element.id === undefined ? [] : [element.id]), ...(element.children ?? []).flatMap(explicitIds)];
}

function idAllocator(taken: Set<string>): (component: string) => string {
  const counts = new Map<string, number>();
  return (component) => {
    const base = idBase(component);
    let count = counts.get(base) ?? 0;
    let id: string;
    do {
      count += 1;
      id = count === 1 ? base : `${base}-${count}`;
    } while (taken.has(id));
    counts.set(base, count);
    taken.add(id);
    return id;
  };
}

/**
 * Gives every element without an id one derived from its component and its
 * position in the tree, so the same tree always gets the same ids. An explicit
 * id is never changed: two equal ones stay equal, and validation reports them.
 */
export function assignIds(elements: readonly SurfaceElement[], existing: readonly string[] = []): readonly CompositionNode[] {
  const allocate = idAllocator(new Set([ROOT_ID, ...existing, ...elements.flatMap(explicitIds)]));
  const visit = ({ id, children, ...element }: SurfaceElement): CompositionNode => ({
    id: id ?? allocate(element.component),
    ...element,
    ...(children ? { children: children.map(visit) } : {}),
  });
  return elements.map(visit);
}

/** The same, for a whole surface: its top element is `root`. */
export function assignSurfaceIds(root: SurfaceElement): CompositionNode {
  const [node] = assignIds([{ ...root, id: root.id ?? ROOT_ID }]);
  return node!;
}
