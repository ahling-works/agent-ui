import {
  createElement,
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ForwardRefExoticComponent,
  type ReactNode,
  type RefAttributes,
} from 'react';

/** What one catalog element needs from React: its tag, its module, and its declared surface. */
export interface ComponentBinding {
  /** The custom element tag, for example `aui-button`. */
  readonly tag: string;
  /** Imports the module that registers the element. Called once, on the first mount. */
  readonly load: () => Promise<unknown>;
  /** The catalog properties, set on the element as JavaScript properties. */
  readonly properties: readonly string[];
  /** React handler prop name to the browser event it listens for. */
  readonly events: Readonly<Record<string, string>>;
}

/** Attributes every wrapper forwards to the custom element itself. */
export interface HostProps {
  readonly children?: ReactNode;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly id?: string | undefined;
  readonly slot?: string | undefined;
  readonly hidden?: boolean | undefined;
  readonly title?: string | undefined;
  readonly role?: string | undefined;
  readonly tabIndex?: number | undefined;
  readonly [attribute: `data-${string}`]: string | number | boolean | undefined;
  readonly [attribute: `aria-${string}`]: string | number | boolean | undefined;
}

type Values = Readonly<Record<string, unknown>>;

const pristine = new Map<string, HTMLElement>();

/** The value a property has on a freshly made element, once the element is defined. */
function defaultValue(element: HTMLElement, tag: string, name: string): { value: unknown } | null {
  const view = element.ownerDocument.defaultView;
  if (!view?.customElements.get(tag)) return null;
  let fresh = pristine.get(tag);
  if (!fresh) {
    fresh = element.ownerDocument.createElement(tag);
    pristine.set(tag, fresh);
  }
  return { value: Reflect.get(fresh, name) };
}

function assign(element: HTMLElement, tag: string, name: string, next: Values, previous: Values): void {
  if (Object.hasOwn(next, name)) {
    if (!Object.is(Reflect.get(element, name), next[name])) Reflect.set(element, name, next[name]);
    return;
  }
  if (!Object.hasOwn(previous, name)) return;
  const fallback = defaultValue(element, tag, name);
  if (fallback) Reflect.set(element, name, fallback.value);
  else Reflect.deleteProperty(element, name);
}

function split(binding: ComponentBinding, props: Values) {
  const values: Record<string, unknown> = {};
  const host: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    if (binding.properties.includes(name)) values[name] = value;
    else if (name === 'className') host['class'] = value;
    else if (!Object.hasOwn(binding.events, name)) host[name] = value;
  }
  return { values, host };
}

function setRef<Element>(ref: unknown, element: Element | null): void {
  if (typeof ref === 'function') ref(element);
  else if (ref && typeof ref === 'object') (ref as { current: Element | null }).current = element;
}

/**
 * Wraps one catalog element as a React component.
 *
 * Catalog properties are assigned as JavaScript properties, so arrays and
 * objects reach the element whole. Catalog events arrive through `on…` handler
 * props. Everything else is forwarded to the element as an attribute. The
 * element's module is imported on the first mount, in the browser only, so a
 * server render emits the bare tag and the element upgrades after hydration.
 */
export function createComponent<Element extends HTMLElement, Props extends object>(
  binding: ComponentBinding,
): ForwardRefExoticComponent<Props & HostProps & RefAttributes<Element>> {
  const component = forwardRef<Element, Props & HostProps>((props, forwarded) => {
    const node = useRef<Element | null>(null);
    const latest = useRef<Values>(props as Values);
    const applied = useRef<Values>({});
    const { values, host } = split(binding, props as Values);
    latest.current = props as Values;

    useEffect(() => {
      let mounted = true;
      // An element that upgrades after its first render runs its constructor
      // then, and a plain class field initializer overwrites what was assigned.
      void binding.load().then(() => {
        const element = node.current;
        if (!mounted || !element) return;
        for (const [name, value] of Object.entries(applied.current)) Reflect.set(element, name, value);
      });
      return () => {
        mounted = false;
      };
    }, []);

    useLayoutEffect(() => {
      const element = node.current;
      if (!element) return;
      for (const name of binding.properties) assign(element, binding.tag, name, values, applied.current);
      applied.current = values;
    });

    useLayoutEffect(() => {
      const element = node.current;
      if (!element) return;
      const listening = new AbortController();
      for (const [prop, type] of Object.entries(binding.events)) {
        element.addEventListener(
          type,
          (event) => {
            const handler = latest.current[prop];
            if (typeof handler === 'function') handler(event);
          },
          { signal: listening.signal },
        );
      }
      return () => listening.abort();
    }, []);

    return createElement(binding.tag, {
      ...host,
      ref: (element: Element | null) => {
        node.current = element;
        setRef(forwarded, element);
      },
    });
  });
  component.displayName = binding.tag;
  return component as ForwardRefExoticComponent<Props & HostProps & RefAttributes<Element>>;
}
