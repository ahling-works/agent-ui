import { RECIPE_NAMED_SLOTS, type CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import type { DropTarget, DropZone, Rect } from './drop-target.js';
import type { Opening } from './motion.js';

/**
 * The recipe, drawn with the real components. An element keeps its identity
 * between edits, so typing in a setting updates one component in place and
 * nothing else flickers.
 */

export type CanvasEntry = { readonly name: string; readonly tagName: string; readonly acceptsChildren: boolean };

type Mounted = {
  node: CompositionNode;
  readonly element: HTMLElement;
  /** The element the parent holds: the component, or the frame around an overlay. */
  readonly outer: HTMLElement;
};

/** These cover the whole window. In the canvas each one gets a frame to cover instead. */
const LAYERS: ReadonlySet<string> = new Set(['Dialog', 'Drawer', 'Canvas', 'CommandPalette']);

const DEFAULT_SLOT = '';

type TopLayer = { showModal: unknown; showPopover: unknown };

/**
 * Components open dialogs and popovers above the whole page. While editing they
 * have to stay in the canvas, so the browser's top layer is taken away and each
 * component uses the in-page rendering it already has for browsers without one.
 */
export function suspendTopLayer(): () => void {
  const dialog = HTMLDialogElement.prototype as unknown as TopLayer;
  const element = HTMLElement.prototype as unknown as TopLayer;
  const { showModal } = dialog;
  const { showPopover } = element;
  dialog.showModal = undefined;
  element.showPopover = undefined;
  return () => {
    dialog.showModal = showModal;
    element.showPopover = showPopover;
  };
}

function toRect(box: DOMRect): Rect {
  return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
}

function hasArea(rect: Rect): boolean {
  return rect.right - rect.left > 1 && rect.bottom - rect.top > 1;
}

function contains(rect: Rect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

function removedProps(previous: CompositionNode, next: CompositionNode): boolean {
  return Object.keys(previous.props).some((name) => !(name in next.props));
}

export class CanvasView {
  readonly #stage: HTMLElement;
  readonly #entries: ReadonlyMap<string, CanvasEntry>;
  #mounted = new Map<string, Mounted>();
  #root: CompositionNode | undefined;

  constructor(stage: HTMLElement, entries: ReadonlyMap<string, CanvasEntry>) {
    this.#stage = stage;
    this.#entries = entries;
  }

  render(root: CompositionNode): void {
    const previous = this.#mounted;
    this.#mounted = new Map();
    const outer = this.#place(root, previous);
    if (this.#stage.firstElementChild !== outer) this.#stage.replaceChildren(outer);
    this.#root = root;
  }

  /** Throws every element away, so the next render builds them again. */
  clear(): void {
    this.#root = undefined;
    this.#mounted.clear();
    this.#stage.replaceChildren();
  }

  /** Resolves once the components have drawn themselves and can be measured. */
  async settled(): Promise<void> {
    const pending = [...this.#mounted.values()].map(({ element }) => (element as { updateComplete?: Promise<unknown> }).updateComplete);
    await Promise.all(pending);
  }

  get root(): CompositionNode | undefined {
    return this.#root;
  }

  elementOf(id: string): HTMLElement | undefined {
    return this.#mounted.get(id)?.outer;
  }

  /** The parts on either side of a drop, which step aside for it. */
  openingAt({ parentId, slot, index, shape }: DropTarget, draggedId: string | undefined): Opening {
    const siblings = (this.#mounted.get(parentId)?.node.children ?? []).filter((child) => child.id !== draggedId);
    const neighbour = (at: number): readonly HTMLElement[] => {
      const node = siblings[at];
      const element = node && (node.slot ?? DEFAULT_SLOT) === (slot ?? DEFAULT_SLOT) ? this.elementOf(node.id) : undefined;
      return element ? [element] : [];
    };
    return { before: neighbour(index - 1), after: neighbour(index), sideways: shape === 'vertical' };
  }

  rectOf(id: string): Rect | undefined {
    const mounted = this.#mounted.get(id);
    if (!mounted) return undefined;
    const own = toRect(mounted.outer.getBoundingClientRect());
    return hasArea(own) ? own : undefined;
  }

  /** The innermost element under a point. */
  idAt(x: number, y: number): string | undefined {
    const visit = (node: CompositionNode): string | undefined => {
      for (const child of [...(node.children ?? [])].reverse()) {
        const hit = visit(child);
        if (hit) return hit;
      }
      const rect = this.rectOf(node.id);
      return rect && contains(rect, x, y) ? node.id : undefined;
    };
    return this.#root ? visit(this.#root) : undefined;
  }

  /** Every region a part can be dropped in, leaving out the part being dragged and everything inside it. */
  zones(draggedId?: string): readonly DropZone[] {
    const zones: DropZone[] = [];
    const visit = (node: CompositionNode, depth: number): void => {
      if (node.id === draggedId) return;
      zones.push(...this.#zonesOf(node, depth, draggedId));
      for (const child of node.children ?? []) visit(child, depth + 1);
    };
    if (this.#root) visit(this.#root, 0);
    return zones;
  }

  /** The regions this element really draws, with the unnamed one as an empty string. */
  slotsOf(id: string): readonly string[] {
    return this.#slotElements(id).map((slot) => slot.name);
  }

  #slotElements(id: string): readonly HTMLSlotElement[] {
    const mounted = this.#mounted.get(id);
    if (!mounted || this.#entries.get(mounted.node.component)?.acceptsChildren !== true) return [];
    const slots = [...(mounted.element.shadowRoot?.querySelectorAll('slot') ?? [])];
    const usable = slots.filter((slot) => slot.name === DEFAULT_SLOT || (RECIPE_NAMED_SLOTS as readonly string[]).includes(slot.name));
    const unnamed = usable.filter((slot) => slot.name === DEFAULT_SLOT);
    // Most containers have one main area; their named regions are for hosts.
    return unnamed.length > 0 ? unnamed.slice(0, 1) : usable;
  }

  #zonesOf(node: CompositionNode, depth: number, draggedId: string | undefined): readonly DropZone[] {
    const box = this.rectOf(node.id);
    const slots = this.#slotElements(node.id);
    if (!box || slots.length === 0) return [];
    const siblings = (node.children ?? []).filter((child) => child.id !== draggedId);
    const zones = slots.map((slot): DropZone => {
      const region = slot.name === DEFAULT_SLOT ? box : toRect((slot.parentElement ?? slot).getBoundingClientRect());
      const children = siblings.flatMap((child, index) => {
        const rect = this.rectOf(child.id);
        return rect && (child.slot ?? DEFAULT_SLOT) === slot.name ? [{ index, rect }] : [];
      });
      return { parentId: node.id, ...(slot.name ? { slot: slot.name } : {}), rect: region, depth, children, end: siblings.length };
    });
    const visible = zones.filter((zone) => hasArea(zone.rect));
    // Every region is hidden while empty: the whole element stands in for the first.
    return visible.length > 0 ? visible : [{ ...zones[0]!, rect: box }];
  }

  #place(node: CompositionNode, previous: ReadonlyMap<string, Mounted>): HTMLElement {
    const existing = previous.get(node.id);
    const mounted = existing && existing.node.component === node.component && !removedProps(existing.node, node)
      ? this.#update(existing, node)
      : this.#create(node);
    this.#mounted.set(node.id, mounted);
    const children = (node.children ?? []).map((child) => this.#place(child, previous));
    this.#arrange(mounted, children);
    return mounted.outer;
  }

  #create(node: CompositionNode): Mounted {
    const entry = this.#entries.get(node.component);
    const element = document.createElement(entry?.tagName ?? 'div');
    if (!entry) element.className = 'unknown-part';
    if (!entry) element.textContent = `There is no component called ${node.component}.`;
    Object.assign(element, node.props);
    const outer = LAYERS.has(node.component) ? document.createElement('div') : element;
    if (outer !== element) {
      outer.className = 'layer-frame';
      outer.append(element);
    }
    if (node.slot) outer.slot = node.slot;
    return { node, element, outer };
  }

  #update(mounted: Mounted, node: CompositionNode): Mounted {
    if (mounted.node === node) return mounted;
    for (const [name, value] of Object.entries(node.props)) {
      if (mounted.node.props[name] !== value) (mounted.element as unknown as Record<string, unknown>)[name] = value;
    }
    if ((node.slot ?? '') !== mounted.outer.slot) mounted.outer.slot = node.slot ?? '';
    return { ...mounted, node };
  }

  #arrange({ element, node }: Mounted, children: readonly HTMLElement[]): void {
    if (!this.#entries.has(node.component)) return;
    const wanted = children.length > 0 || !this.#entries.get(node.component)!.acceptsChildren ? children : [this.#emptyHint(element)];
    wanted.forEach((child, index) => {
      if (element.children[index] !== child) element.insertBefore(child, element.children[index] ?? null);
    });
    while (element.children.length > wanted.length) element.lastElementChild!.remove();
  }

  /** An empty container would be invisible, and so impossible to drop into. */
  #emptyHint(element: HTMLElement): HTMLElement {
    const existing = element.querySelector<HTMLElement>(':scope > .empty-hint');
    if (existing) return existing;
    const hint = document.createElement('div');
    hint.className = 'empty-hint';
    hint.textContent = 'Drop parts here';
    return hint;
  }
}
