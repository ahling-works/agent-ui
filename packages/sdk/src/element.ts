import type { RecipeNamedSlot } from '@ahling_dev/agent-ui-core/recipes';

/** The named slots a composition can address. Everything else goes to the default slot. */
export type SlotName = RecipeNamedSlot;

/**
 * One element before it joins a surface: a composition node whose `id` may be
 * absent. A saved composition is therefore already a valid element.
 */
export type SurfaceElement = {
  readonly id?: string;
  readonly component: string;
  readonly slot?: SlotName;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children?: readonly SurfaceElement[];
};

/** Falsy children are skipped, so `ready && ui.Badge(...)` works. */
export type SurfaceChild = SurfaceElement | false | null | undefined;

/** Children for the default slot, or a record of slot name to children. */
export type SurfaceChildren<Slot extends SlotName = SlotName> =
  | readonly SurfaceChild[]
  | { readonly [Name in Slot | 'default']?: readonly SurfaceChild[] };

type WithId<Props> = Props & {
  /** Optional. Generated from the component name when absent. */
  readonly id?: string;
};

export type ComponentFactory<Props> = (props: WithId<Props>) => SurfaceElement;

export type ContainerFactory<Props, Slot extends SlotName = SlotName> = (
  props: WithId<Props>,
  children?: SurfaceChildren<Slot>,
) => SurfaceElement;

function isPresent(child: SurfaceChild): child is SurfaceElement {
  return Boolean(child);
}

function placeInSlot(slot: string, children: readonly SurfaceChild[]): readonly SurfaceElement[] {
  if (!Array.isArray(children)) throw new TypeError(`Slot "${slot}" takes an array of elements.`);
  return children.filter(isPresent).map(({ slot: _previous, ...child }) => (
    slot === 'default' ? child : { ...child, slot: slot as SlotName }
  ));
}

/** Flattens both forms of children into one list, each child carrying its own slot. */
export function placeChildren(children: SurfaceChildren): readonly SurfaceElement[] {
  if (Array.isArray(children)) return children.filter(isPresent);
  return Object.entries(children)
    .filter(([, placed]) => placed !== undefined)
    .flatMap(([slot, placed]) => placeInSlot(slot, placed));
}

/** An optional prop passed as `undefined` means "not set", as it does in JSON. */
export function definedProps(props: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  return Object.fromEntries(Object.entries(props).filter(([, value]) => value !== undefined));
}

export function createElement(
  component: string,
  { id, ...props }: Readonly<Record<string, unknown>> & { readonly id?: string },
  children: SurfaceChildren = [],
): SurfaceElement {
  const placed = placeChildren(children);
  return {
    ...(id === undefined ? {} : { id }),
    component,
    props: definedProps(props),
    ...(placed.length > 0 ? { children: placed } : {}),
  };
}
