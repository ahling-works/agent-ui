import {
  createElement,
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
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
}

/**
 * Host attributes that are also DOM properties. React 19 assigns those on a
 * custom element, so dropping `id` would leave `id="undefined"`, and React 18
 * renders `hidden={false}` as a present attribute. The wrapper owns them.
 */
const HOST_ATTRIBUTES = ['id', 'slot', 'title', 'role', 'tabIndex', 'hidden'] as const;

function split(binding: ComponentBinding, props: Values) {
  const values: Record<string, unknown> = {};
  const owned: Record<string, unknown> = {};
  const host: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    if (binding.properties.includes(name)) {
      // `undefined` means "not passed", as it does for a React default prop.
      if (value !== undefined) values[name] = value;
    } else if ((HOST_ATTRIBUTES as readonly string[]).includes(name)) {
      if (value !== undefined && value !== null && value !== false) owned[name] = value;
    } else if (name === 'className') host['class'] = value;
    else if (!Object.hasOwn(binding.events, name)) host[name] = value;
  }
  return { values, owned, host };
}

function applyHostAttributes(element: HTMLElement, next: Values, previous: Values): void {
  for (const name of HOST_ATTRIBUTES) {
    if (Object.hasOwn(next, name)) {
      const value = next[name] === true ? '' : String(next[name]);
      if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    } else if (Object.hasOwn(previous, name)) element.removeAttribute(name);
  }
}

/** Points a ref at the element. Returns the cleanup a React 19 callback ref may give back. */
function setRef<Element>(ref: unknown, element: Element | null): (() => void) | undefined {
  if (typeof ref === 'function') {
    const cleanup: unknown = ref(element);
    return typeof cleanup === 'function' ? (cleanup as () => void) : undefined;
  }
  if (ref && typeof ref === 'object') (ref as { current: Element | null }).current = element;
  return undefined;
}

/** React 18 warns about a layout effect on every server render; there is no layout to run it for. */
const useBrowserLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Wraps one catalog element as a React component.
 *
 * Catalog properties are assigned as JavaScript properties, so arrays and
 * objects reach the element whole. Catalog events arrive through `on…` handler
 * props. Everything else is forwarded to the element as an attribute. The
 * element's module is imported on the first mount, in the browser only, so a
 * server render emits the bare tag and the element upgrades after hydration.
 * A module that fails to import throws to the nearest error boundary.
 */
export function createComponent<Element extends HTMLElement, Props extends object>(
  binding: ComponentBinding,
): ForwardRefExoticComponent<Props & HostProps & RefAttributes<Element>> {
  const component = forwardRef<Element, Props & HostProps>((props, forwarded) => {
    const node = useRef<Element | null>(null);
    const latest = useRef<Values>(props as Values);
    const applied = useRef<Values>({});
    const { values, owned, host } = split(binding, props as Values);
    const appliedHost = useRef<Values>({});
    // React renders the first values, for a server render, and never sees them change.
    const firstHost = useRef(owned);
    const [failure, setFailure] = useState<{ readonly error: unknown }>();
    if (failure) throw failure.error;

    useEffect(() => {
      let mounted = true;
      binding.load().then(
        () => {
          const element = node.current;
          if (!mounted || !element) return;
          for (const [name, value] of Object.entries(applied.current)) Reflect.set(element, name, value);
        },
        (error: unknown) => {
          if (mounted) setFailure({ error });
        },
      );
      return () => {
        mounted = false;
      };
    }, []);

    useBrowserLayoutEffect(() => {
      // Committed props only: a render React abandons must not swap in its handlers.
      latest.current = props as Values;
      const element = node.current;
      if (!element) return;
      applyHostAttributes(element, owned, appliedHost.current);
      appliedHost.current = owned;
      // Before the element is defined, `title` is the native property and would
      // leave a stale attribute. The load effect assigns these once it is.
      if (element.ownerDocument.defaultView?.customElements.get(binding.tag)) {
        for (const name of binding.properties) assign(element, binding.tag, name, values, applied.current);
      }
      applied.current = values;
    });

    useBrowserLayoutEffect(() => {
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

    const ref = useCallback(
      (element: Element | null) => {
        node.current = element;
        const cleanup = setRef(forwarded, element);
        if (!cleanup) return undefined;
        return () => {
          node.current = null;
          cleanup();
        };
      },
      [forwarded],
    );

    return createElement(binding.tag, { ...host, ...firstHost.current, ref });
  });
  component.displayName = binding.tag;
  return component as ForwardRefExoticComponent<Props & HostProps & RefAttributes<Element>>;
}
