import { checkValue } from '@ahling_dev/agent-ui-core';
import type { A2UIComponentDefinition } from './catalog.js';
import { A2UI_NAMED_CHILD_SLOTS, type A2UIProtocolVersion, type A2UIRuntimeNodeInput } from './protocol.js';
import type { A2UICatalogRegistry, A2UIComponentCatalog, A2UIRuntimeAction, A2UIUnknownComponentMode } from './runtime.js';
import { assertDynamicVersion, parseAccessibility, parseAction, parseChildren, parseSlot, type StoredChildren, type StoredSlot } from './runtime-node-fields.js';
import { cloneRecord, escapePointer, freeze, isAsciiControl, isBinding, isFunctionCall, isNodeId, isRecord, missing, readPointer, RuntimeFault, scopedPath, type JsonLimits } from './runtime-values.js';

export type StoredNode = {
  readonly id: string;
  readonly type: string;
  readonly catalog?: string;
  readonly fallbackFor?: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly accessibility?: Readonly<Record<string, unknown>>;
  readonly child?: string;
  readonly children?: StoredChildren;
  readonly slots: Readonly<Record<string, StoredSlot>>;
  readonly action?: A2UIRuntimeAction;
};

const FALLBACK_COMPONENT = 'HonestState';

/**
 * Bounds on the text a degraded node may carry. They are deliberately below
 * `HonestState`'s own schema maxima (200 for `label`, 2000 for the copy
 * fields), so truncation, not a validation failure, is what a long hostile
 * string meets. The substituted props are still parsed by the catalog entry's
 * own schema before anything is stored.
 */
const FALLBACK_TEXT_LIMITS = {
  label: 128,
  componentType: 64,
  propName: 48,
  propValue: 96,
  props: 8,
  copy: 1_000,
} as const;

/**
 * One line of plain text, bounded.
 *
 * Control characters — newlines and NUL included — collapse to spaces so the
 * text stays a single readable line, and the result is never longer than
 * `maxLength`. The output is only ever bound as text by the component, so
 * markup in a hostile prop stays inert characters.
 */
function boundedText(value: string, maxLength: number): string {
  const flattened = value.replaceAll(/\p{Cc}/gu, character =>
    isAsciiControl(character.charCodeAt(0)) ? ' ' : character).trim();
  if (flattened.length <= maxLength) return flattened;
  return `${flattened.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

/**
 * The text equivalent of an unrenderable node: its component name and the
 * string-valued props it carried.
 *
 * Only literal strings are described. A binding is `{ path }` and a function
 * call is `{ call }` — neither is a string, so neither is read, resolved, or
 * echoed. Nothing here is markup: the caller hands it to a catalog component
 * that binds it as text.
 */
function describeUnknownNode(
  componentType: string,
  props: Readonly<Record<string, unknown>>,
): string {
  const described: string[] = [];
  const slots = new Set<string>(A2UI_NAMED_CHILD_SLOTS);
  for (const [key, value] of Object.entries(props)) {
    if (described.length >= FALLBACK_TEXT_LIMITS.props) break;
    // A named slot holds a component ID, which is structure, not content.
    if (typeof value !== 'string' || slots.has(key)) continue;
    described.push(
      `${boundedText(key, FALLBACK_TEXT_LIMITS.propName)}: ${boundedText(value, FALLBACK_TEXT_LIMITS.propValue)}`,
    );
  }
  const type = boundedText(componentType, FALLBACK_TEXT_LIMITS.componentType);
  const summary =
    described.length === 0
      ? `The payload asked for a component named "${type}", which this catalog does not register. It carried no text to show instead.`
      : `The payload asked for a component named "${type}", which this catalog does not register. It carried this text: ${described.join('; ')}.`;
  return boundedText(summary, FALLBACK_TEXT_LIMITS.copy);
}

/**
 * The degraded stand-in for a component this catalog does not register.
 *
 * Returns `undefined` — meaning "fail closed, as before" — unless the host
 * opted into `text-fallback` AND the surface's own catalog registers a
 * `HonestState` whose schema accepts the substituted props. `HonestState` is
 * the entry for this because its whole subject is a reading that could not be
 * taken: `status: 'unavailable'` says the thing exists and could not be read,
 * which is exactly the truth about an unregistered component, and it is a
 * leaf (`acceptsChildren: false`), so the unknown node's subtree has nowhere
 * to go. `EmptyState` would assert the opposite — that there is nothing here
 * — which is the dishonest reading this catalog exists to prevent.
 *
 * Everything else the unknown node carried is dropped, not translated: no
 * children, no slots, no action, no accessibility, no per-component catalog
 * override. Only literal strings survive, as text.
 */
function fallbackNode(
  input: A2UIRuntimeNodeInput,
  path: string,
  catalog: A2UIComponentCatalog,
  options: PreparationOptions,
): StoredNode | undefined {
  if (options.onUnknownComponent !== 'text-fallback') return undefined;
  const fallback = Object.hasOwn(catalog, FALLBACK_COMPONENT)
    ? catalog.HonestState
    : undefined;
  if (fallback === undefined) return undefined;
  const original = cloneRecord(input.props, `${path}/props`, options.limits);
  const props = freeze({
    label: boundedText(`Unsupported component: ${input.type}`, FALLBACK_TEXT_LIMITS.label),
    state: 'ready',
    status: 'unavailable',
    unavailableCopy: describeUnknownNode(input.type, original),
  });
  if (!fallback.props.safeParse(props).success) return undefined;
  return freeze({
    id: input.id,
    type: FALLBACK_COMPONENT,
    fallbackFor: boundedText(input.type, FALLBACK_TEXT_LIMITS.componentType),
    props,
    slots: freeze({}),
  });
}

function componentCatalog(
  input: A2UIRuntimeNodeInput, surfaceCatalog: string, version: A2UIProtocolVersion,
  surfaceId: string, path: string,
): string {
  if (input.catalog !== undefined && (version === 'v0.9' || version === 'v0.9.1')) {
    throw new RuntimeFault(
      'CATALOG_NOT_ALLOWED',
      `${path}/catalogId`,
      'per-component catalogId requires protocol v1.0',
      surfaceId,
      input.id,
    );
  }
  if (version !== '1.0' && input.catalog !== undefined && input.catalog !== surfaceCatalog) {
    throw new RuntimeFault(
      'CATALOG_NOT_ALLOWED',
      `${path}/catalogId`,
      'per-component catalog overrides require a separately mapped catalog',
      surfaceId,
      input.id,
    );
  }
  return input.catalog ?? surfaceCatalog;
}

type ValidationResolution = {
  readonly value: unknown;
  readonly dynamicPaths: readonly (readonly (string | number)[])[];
};

function resolveForValidation(
  value: unknown,
  data: unknown,
  basePath: string,
  path: readonly (string | number)[] = [],
): ValidationResolution {
  if (isBinding(value)) {
    const resolved = readPointer(data, scopedPath(value.path, basePath));
    return { value: resolved === missing ? undefined : resolved, dynamicPaths: [path] };
  }
  if (isFunctionCall(value)) return { value: undefined, dynamicPaths: [path] };
  if (Array.isArray(value)) {
    const output: unknown[] = [];
    const dynamicPaths: (readonly (string | number)[])[] = [];
    value.forEach((entry, index) => {
      const resolved = resolveForValidation(entry, data, basePath, [...path, index]);
      output.push(resolved.value);
      dynamicPaths.push(...resolved.dynamicPaths);
    });
    return { value: output, dynamicPaths };
  }
  if (isRecord(value)) {
    const output: [string, unknown][] = [];
    const dynamicPaths: (readonly (string | number)[])[] = [];
    for (const [key, entry] of Object.entries(value)) {
      const resolved = resolveForValidation(entry, data, basePath, [...path, key]);
      output.push([key, resolved.value]);
      dynamicPaths.push(...resolved.dynamicPaths);
    }
    return { value: Object.fromEntries(output), dynamicPaths };
  }
  return { value, dynamicPaths: [] };
}

function issueTouchesDynamic(
  issuePath: readonly PropertyKey[],
  dynamicPaths: readonly (readonly (string | number)[])[],
): boolean {
  return dynamicPaths.some((dynamicPath) => {
    const common = Math.min(issuePath.length, dynamicPath.length);
    for (let index = 0; index < common; index += 1) {
      if (issuePath.at(index) !== dynamicPath.at(index)) return false;
    }
    return true;
  });
}


type SurfaceNodes = {
  readonly id: string;
  readonly catalog: string;
  readonly version: A2UIProtocolVersion;
  readonly data: Readonly<Record<string, unknown>>;
  readonly nodes?: ReadonlyMap<string, StoredNode>;
};

type PreparationOptions = {
  readonly catalogs: A2UICatalogRegistry;
  readonly limits: JsonLimits & { readonly components: number };
  readonly onUnknownComponent: A2UIUnknownComponentMode;
};

export function requireRuntimeCatalog(
  catalogs: A2UICatalogRegistry, catalog: string, surfaceId: string,
): A2UIComponentCatalog {
  const definitions: A2UIComponentCatalog | undefined = Object.hasOwn(catalogs, catalog)
    ? Reflect.get(catalogs, catalog)
    : undefined;
  if (definitions === undefined) {
    throw new RuntimeFault('CATALOG_NOT_ALLOWED', '/catalog', `catalog ${catalog} is not allowlisted`, surfaceId);
  }
  return definitions;
}

export function prepareNodes(
  inputs: readonly A2UIRuntimeNodeInput[],
  surface: SurfaceNodes,
  options: PreparationOptions,
): Map<string, StoredNode> {
  const next = new Map(surface.nodes);
  const incoming = new Set<string>();
  for (const input of inputs) {
    if (incoming.has(input.id)) {
      throw new RuntimeFault(
        'DUPLICATE_COMPONENT',
        `/components/${escapePointer(input.id)}`,
        'component ID is duplicated in the update',
        surface.id,
        input.id,
      );
    }
    incoming.add(input.id);
    next.set(input.id, prepareNode(input, surface, options));
  }
  if (next.size > options.limits.components) {
    throw new RuntimeFault(
      'COMPONENT_LIMIT', '/components',
      `surface exceeds ${options.limits.components} components`, surface.id,
    );
  }
  return next;
}

function prepareNode(
  input: A2UIRuntimeNodeInput,
  surface: SurfaceNodes,
  options: PreparationOptions,
): StoredNode {
  const path = `/components/${escapePointer(input.id)}`;
  const catalogId = componentCatalog(input, surface.catalog, surface.version, surface.id, path);
  const catalogOverride = catalogId === surface.catalog ? {} : { catalog: catalogId };
  const catalog = requireRuntimeCatalog(options.catalogs, catalogId, surface.id);
  const definition = Object.hasOwn(catalog, input.type) ? catalog[input.type] : undefined;
  if (definition === undefined) {
    const fallback = fallbackNode(input, path, catalog, options);
    if (fallback !== undefined) return freeze({ ...fallback, ...catalogOverride });
    throw new RuntimeFault(
      'INVALID_COMPONENT', `${path}/component`, `component ${input.type} is not registered`, surface.id, input.id,
    );
  }

  const candidates = cloneRecord(input.props, `${path}/props`, options.limits);
  assertDynamicVersion(candidates, surface.version, path);
  assertDynamicVersion(input.accessibility, surface.version, `${path}/accessibility`);
  const allowedProps = new Set(Object.keys(definition.props.shape));
  const props = readProps(candidates, input, allowedProps, path, surface, definition);
  const { child, slots } = readChildReferences(input, allowedProps, definition, path, surface.id);
  const action = readNodeAction(input, surface, options, path, catalogId);
  const accessibility = parseAccessibility(input.accessibility, `${path}/accessibility`, options.limits);
  const children = input.children === undefined ? undefined : parseChildren(input.children, `${path}/children`);
  return freeze({
    id: input.id,
    type: input.type,
    ...catalogOverride,
    props,
    ...(accessibility === undefined ? {} : { accessibility }),
    ...(child === undefined ? {} : { child }),
    ...(children === undefined ? {} : { children }),
    slots: freeze(slots),
    ...(action === undefined ? {} : { action }),
  });
}

function readProps(
  candidates: Readonly<Record<string, unknown>>,
  input: A2UIRuntimeNodeInput,
  allowed: ReadonlySet<string>,
  path: string,
  surface: SurfaceNodes,
  definition: A2UIComponentDefinition,
): Readonly<Record<string, unknown>> {
  const props = Object.fromEntries(Object.entries(candidates)
    .filter(([key]) => allowed.has(key) || !Object.hasOwn(input.slots, key)));
  const unknown = Object.keys(props).sort().find(key => !allowed.has(key));
  if (unknown !== undefined) {
    throw new RuntimeFault(
      'INVALID_COMPONENT', `${path}/${escapePointer(unknown)}`, `unknown prop ${unknown}`, surface.id, input.id,
    );
  }

  const validation = resolveForValidation(props, surface.data, '/');
  const result = checkValue(definition.props, validation.value);
  if (result.success) return props;
  const first = result.issues.find(entry => !issueTouchesDynamic(entry.path, validation.dynamicPaths));
  if (first !== undefined) {
    throw new RuntimeFault(
      'INVALID_COMPONENT', `${path}/${first.path.map(String).map(escapePointer).join('/')}`,
      first.message, surface.id, input.id,
    );
  }
  return props;
}

function readChildReferences(
  input: A2UIRuntimeNodeInput,
  allowedProps: ReadonlySet<string>,
  definition: A2UIComponentDefinition,
  path: string,
  surfaceId: string,
) {
  const child = input.child;
  if (child !== undefined && !isNodeId(child)) {
    throw new RuntimeFault('INVALID_COMPONENT', `${path}/child`, 'child must be a component ID');
  }
  const slots = new Map<string, StoredSlot>();
  for (const [slot, value] of Object.entries(input.slots)) {
    if (!allowedProps.has(slot)) slots.set(slot, parseSlot(value, `${path}/${escapePointer(slot)}`));
  }
  if (!definition.acceptsChildren &&
      (child !== undefined || input.children !== undefined || slots.size > 0)) {
    throw new RuntimeFault(
      'INVALID_COMPONENT', `${path}/children`, `component ${input.type} does not accept declarative children`,
      surfaceId, input.id,
    );
  }
  return { child, slots: Object.fromEntries(slots) };
}

function readNodeAction(
  input: A2UIRuntimeNodeInput,
  surface: SurfaceNodes,
  options: PreparationOptions,
  path: string,
  catalogId: string,
): A2UIRuntimeAction | undefined {
  const action = parseAction(input.action, `${path}/action`, options.limits, surface.version);
  if (action?.kind === 'function' && action.call.catalog !== undefined && action.call.catalog !== catalogId) {
    throw new RuntimeFault(
      'CATALOG_NOT_ALLOWED', `${path}/action/functionCall/catalogId`,
      'function catalog override is not mapped for this surface', surface.id, input.id,
    );
  }
  return action;
}
