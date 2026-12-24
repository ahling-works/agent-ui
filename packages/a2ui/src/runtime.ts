import { CATALOG_ID, checkValue } from '@ahling_dev/agent-ui-core';
import type { A2UIComponentDefinition, A2UIRenderContext } from './catalog.js';
import { validateA2UICatalog } from './wire.js';
import {
  createA2UIActionEnvelope,
  createA2UIActionTransportMetadata,
  createA2UIFunctionResponseEnvelope,
  DEFAULT_A2UI_PROTOCOL_VERSION,
  parseA2UIMessage,
  type A2UIActionEnvelope,
  type A2UIActionTransportMetadata,
  type A2UIFunctionResponseEnvelope,
  type A2UIProtocolVersion,
  type A2UIRuntimeOperation,
} from './protocol.js';
import { prepareNodes, requireRuntimeCatalog, type StoredNode } from './runtime-nodes.js';
import {
  cloneJson, cloneRecord, escapePointer, freeze, isBinding, isFunctionCall, isNodeId, isRecord,
  missing, parsePointer, readPointer, RuntimeFault, scopedPath,
} from './runtime-values.js';

export type A2UIRuntimeErrorCode =
  | 'INVALID_CATALOG'
  | 'INVALID_MESSAGE'
  | 'INVALID_JSON'
  | 'INVALID_PATH'
  | 'INVALID_COMPONENT'
  | 'DUPLICATE_COMPONENT'
  | 'SURFACE_EXISTS'
  | 'SURFACE_NOT_FOUND'
  | 'CATALOG_NOT_ALLOWED'
  | 'COMPONENT_LIMIT'
  | 'SURFACE_LIMIT'
  | 'RETAINED_VALUE_LIMIT'
  | 'RETAINED_STRING_LIMIT'
  | 'MISSING_ROOT'
  | 'MISSING_CHILD'
  | 'CYCLIC_CHILDREN'
  | 'MAX_DEPTH'
  | 'ACTION_NOT_DECLARED'
  | 'ACTION_NOT_ALLOWED'
  | 'ACTION_REJECTED';

export type A2UIRuntimeError = {
  readonly code: A2UIRuntimeErrorCode;
  readonly message: string;
  readonly path: string;
  readonly surfaceId?: string;
  readonly componentId?: string;
};

export type A2UIRuntimeNodeSnapshot = {
  readonly id: string;
  readonly type: string;
  readonly catalog?: string;
  /**
   * Present only on a node substituted by `onUnknownComponent: 'text-fallback'`:
   * the unregistered component name the payload asked for. The node itself is a
   * registered catalog component; this field is the audit trail, never a type.
   */
  readonly fallbackFor?: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly accessibility?: Readonly<Record<string, unknown>>;
  readonly child?: string;
  readonly children?:
    | readonly string[]
    | { readonly componentId: string; readonly path: string };
  readonly slots: Readonly<Record<string, string | readonly string[] | { readonly componentId: string; readonly path: string }>>;
  readonly action?: A2UIRuntimeAction;
};

export type A2UISurfaceSnapshot = {
  readonly id: string;
  readonly version: A2UIProtocolVersion;
  readonly catalog: string;
  readonly sendData: boolean;
  readonly theme?: unknown;
  readonly data: Readonly<Record<string, unknown>>;
  readonly nodes: readonly A2UIRuntimeNodeSnapshot[];
  readonly errors: readonly A2UIRuntimeError[];
};

export type A2UIRuntimeSnapshot = {
  readonly revision: number;
  readonly surfaces: readonly A2UISurfaceSnapshot[];
};

export type A2UIResolvedNode = {
  readonly id: string;
  readonly type: string;
  readonly basePath: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly accessibility?: Readonly<Record<string, unknown>>;
  readonly children: readonly A2UIResolvedNode[];
};

export type A2UIApplyResult =
  | { readonly ok: true; readonly snapshot: A2UIRuntimeSnapshot }
  | {
      readonly ok: false;
      readonly snapshot: A2UIRuntimeSnapshot;
      readonly errors: readonly A2UIRuntimeError[];
    };

export type A2UIActionHandler = (
  action: A2UIActionEnvelope,
) => unknown | Promise<unknown>;

export type A2UIActionPolicy = (
  action: A2UIActionEnvelope,
) => boolean | { readonly allowed: boolean; readonly reason?: string };

export type A2UIActionRouteResult =
  | {
      readonly ok: true;
      readonly kind: 'event';
      readonly envelope: A2UIActionEnvelope;
      readonly transportMetadata?: A2UIActionTransportMetadata;
      readonly output: unknown;
    }
  | {
      readonly ok: true;
      readonly kind: 'function';
      readonly function: string;
      readonly output: unknown;
    }
  | { readonly ok: false; readonly error: A2UIRuntimeError };

export type A2UIFunctionInvocation = {
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly catalog: string;
  readonly origin: 'binding' | 'action' | 'agent';
  readonly surfaceId?: string;
  readonly componentId?: string;
  readonly returnType?: A2UIFunctionReturnType;
};

export type A2UIFunctionHandler = (invocation: A2UIFunctionInvocation) => unknown;
export type A2UIFunctionPolicy = (
  invocation: A2UIFunctionInvocation,
) => boolean | { readonly allowed: boolean; readonly reason?: string };

export type A2UIComponentCatalog = Readonly<Record<string, A2UIComponentDefinition>>;

/**
 * Explicit catalog-version registry. Every ID owns its definition map; IDs are
 * never aliases for another version's component semantics.
 */
export type A2UICatalogRegistry = Readonly<Record<string, A2UIComponentCatalog>>;

type A2UIRuntimeBaseOptions = {
  readonly catalogId?: string;
  /** Additional catalog IDs accepted only for explicitly allowlisted host functions. */
  readonly acceptedCatalogIds?: readonly string[];
  readonly acceptedVersions?: readonly A2UIProtocolVersion[];
  /** Named handlers are the only executable host capabilities reachable from a payload. */
  readonly actions?: Readonly<Record<string, A2UIActionHandler>>;
  readonly actionPolicy?: A2UIActionPolicy;
  readonly functions?: Readonly<Record<string, A2UIFunctionHandler>>;
  readonly functionPolicy?: A2UIFunctionPolicy;
  /**
   * Resolves person-owned preferences outside the model-authored payload.
   * The component schema validates the result and supplies safe defaults.
   */
  readonly personalizationResolver?: A2UIPersonalizationResolver;
  /**
   * Who announces component state changes. Use `host` only when the composed
   * host supplies one equivalent conditional live region for the surface.
   */
  readonly liveRegionOwnership?: A2UILiveRegionOwnership;
  readonly now?: () => Date;
  readonly nextActionId?: () => string;
  readonly maxSurfaces?: number;
  readonly maxComponentsPerSurface?: number;
  readonly maxTotalComponents?: number;
  readonly maxTreeDepth?: number;
  readonly maxJsonDepth?: number;
  readonly maxJsonValues?: number;
  readonly maxRetainedJsonValues?: number;
  /** Aggregate UTF-8 bytes retained by all untrusted surface strings and JSON keys. */
  readonly maxRetainedStringBytes?: number;
  /** Lifetime-unique surface IDs are retained until this fail-closed bound is reached. */
  readonly maxSeenSurfaceIds?: number;
  /** Lifetime-unique action IDs are retained until this fail-closed bound is reached. */
  readonly maxSeenActionIds?: number;
  readonly maxPendingActions?: number;
  readonly pendingActionTtlMs?: number;
  /**
   * What to do with a component name the surface's catalog does not register.
   *
   * `'error'` (the default) fails the whole message closed. `'text-fallback'`
   * substitutes the catalog's own `HonestState` entry carrying a bounded text
   * equivalent of the unknown node, drops that node's children, actions and
   * accessibility, and still records the `INVALID_COMPONENT` diagnostic on the
   * surface snapshot. It never renders an undeclared component: if the catalog
   * has no usable `HonestState`, the message fails closed as before.
   */
  readonly onUnknownComponent?: A2UIUnknownComponentMode;
};

export type A2UILiveRegionOwnership = 'component' | 'host';

export type A2UIUnknownComponentMode = 'error' | 'text-fallback';

export type A2UIRuntimeOptions = A2UIRuntimeBaseOptions &
  (
    | {
        /** Backward-compatible single-catalog construction. */
        readonly catalog: A2UIComponentCatalog;
        readonly catalogs?: never;
      }
    | {
        /** Versioned catalogs resolved by each surface's declared catalog ID. */
        readonly catalog?: never;
        readonly catalogs: A2UICatalogRegistry;
      }
  );

export type A2UIPersonalizationRequest = {
  readonly surfaceId: string;
  readonly componentId: string;
  readonly componentType: string;
  readonly catalogId: string;
  readonly basePath: string;
};

export type A2UIPersonalizationResolver = (
  request: A2UIPersonalizationRequest,
) => Readonly<Record<string, unknown>> | undefined;

export type A2UIFunctionReturnType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'any'
  | 'void';

export type A2UIRuntimeFunctionCall = {
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly catalog?: string;
  readonly returnType?: A2UIFunctionReturnType;
};
export type A2UIRuntimeAction =
  | {
      readonly kind: 'event';
      readonly name: string;
      readonly context: Readonly<Record<string, unknown>>;
      readonly wantResponse: boolean;
      readonly userMessage?: unknown;
      readonly responsePath?: string;
    }
  | { readonly kind: 'function'; readonly call: A2UIRuntimeFunctionCall };
type StoredFunctionCall = A2UIRuntimeFunctionCall;
type StoredSurface = {
  readonly id: string;
  readonly version: A2UIProtocolVersion;
  readonly catalog: string;
  readonly sendData: boolean;
  readonly theme?: unknown;
  readonly nodes: Map<string, StoredNode>;
  readonly data: Readonly<Record<string, unknown>>;
};

function isChildTemplate(
  value: NonNullable<StoredNode['children']>,
): value is { readonly componentId: string; readonly path: string } {
  return !Array.isArray(value);
}

type Limits = {
  readonly surfaces: number;
  readonly components: number;
  readonly totalComponents: number;
  readonly treeDepth: number;
  readonly jsonDepth: number;
  readonly jsonValues: number;
  readonly retainedJsonValues: number;
  readonly retainedStringBytes: number;
  readonly seenSurfaceIds: number;
  readonly seenActionIds: number;
  readonly pendingActions: number;
  readonly pendingActionTtlMs: number;
};

function issue(error: RuntimeFault): A2UIRuntimeError {
  return freeze({
    code: error.code,
    message: error.message,
    path: error.path,
    ...(error.surfaceId === undefined ? {} : { surfaceId: error.surfaceId }),
    ...(error.componentId === undefined ? {} : { componentId: error.componentId }),
  });
}

/** Reads a root binding in a host-owned function invocation. */
export function readA2UIDataPointer(root: unknown, path: string): unknown {
  const value = readPointer(root, scopedPath(path, '/'));
  return value === missing ? undefined : value;
}

function setPointer(
  root: Readonly<Record<string, unknown>>,
  path: string,
  value: unknown,
  deleting: boolean,
): Readonly<Record<string, unknown>> {
  const segments = parsePointer(path);
  if (segments.length === 0) {
    if (deleting) return freeze({});
    if (!isRecord(value)) {
      throw new RuntimeFault('INVALID_PATH', path, 'the root data model must remain an object');
    }
    return value;
  }

  const write = (current: unknown, index: number): unknown => {
    const segment = segments[index]!;
    const terminal = index === segments.length - 1;
    if (Array.isArray(current)) {
      if (!/^(?:0|[1-9]\d*)$/u.test(segment)) {
        throw new RuntimeFault('INVALID_PATH', path, 'array path segment must be an index');
      }
      const position = Number(segment);
      if (position > current.length) {
        throw new RuntimeFault('INVALID_PATH', path, 'array index may not create sparse values');
      }
      const next = [...current];
      if (terminal) {
        if (deleting) {
          if (position < next.length) next.splice(position, 1);
        } else if (position === next.length) next.push(value);
        else next[position] = value;
      } else {
        const child = position < next.length ? next[position] : {};
        const updated = write(child ?? {}, index + 1);
        if (position === next.length) next.push(updated);
        else next[position] = updated;
      }
      return freeze(next);
    }

    if (current !== undefined && current !== null && !isRecord(current)) {
      throw new RuntimeFault('INVALID_PATH', path, 'path traverses a scalar value');
    }
    const next: Record<string, unknown> = { ...(current as Record<string, unknown> | null) };
    if (terminal) {
      if (deleting) delete next[segment];
      else next[segment] = value;
    } else {
      next[segment] = write(next[segment] ?? {}, index + 1);
    }
    return freeze(next);
  };

  return write(root, 0) as Readonly<Record<string, unknown>>;
}

function containsFunctionCall(value: unknown): boolean {
  if (isFunctionCall(value)) return true;
  if (Array.isArray(value)) return value.some(containsFunctionCall);
  return isRecord(value) && Object.values(value).some(containsFunctionCall);
}

type InvokeFunction = (call: StoredFunctionCall) => unknown | typeof missing;

function resolveValue(
  value: unknown,
  data: unknown,
  basePath: string,
  invoke: InvokeFunction,
): unknown | typeof missing {
  if (isBinding(value)) return readPointer(data, scopedPath(value.path, basePath));
  if (isFunctionCall(value)) {
    const args = resolveValue(value.args ?? {}, data, basePath, invoke);
    if (args === missing || !isRecord(args)) return missing;
    return invoke({
      name: value.call,
      args,
      ...(value.catalogId === undefined ? {} : { catalog: value.catalogId }),
      ...(value.returnType === undefined ? {} : { returnType: value.returnType }),
    });
  }
  if (Array.isArray(value)) {
    const result: unknown[] = [];
    for (const entry of value) {
      const resolved = resolveValue(entry, data, basePath, invoke);
      if (resolved === missing) return missing;
      result.push(resolved);
    }
    return freeze(result);
  }
  if (isRecord(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      const resolved = resolveValue(entry, data, basePath, invoke);
      if (resolved === missing) return missing;
      result[key] = resolved;
    }
    return freeze(result);
  }
  return value;
}

function countJsonValues(value: unknown): number {
  if (Array.isArray(value)) return 1 + value.reduce((total, entry) => total + countJsonValues(entry), 0);
  if (isRecord(value)) {
    let total = 1;
    for (const entry of Object.values(value)) total += countJsonValues(entry);
    return total;
  }
  return 1;
}

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const character of value) {
    const codePoint = character.codePointAt(0)!;
    bytes += codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
  }
  return bytes;
}

function countJsonStringBytes(value: unknown): number {
  if (typeof value === 'string') return utf8ByteLength(value);
  if (Array.isArray(value)) {
    return value.reduce((total, entry) => total + countJsonStringBytes(entry), 0);
  }
  if (!isRecord(value)) return 0;
  let total = 0;
  for (const [key, entry] of Object.entries(value)) {
    total += utf8ByteLength(key) + countJsonStringBytes(entry);
  }
  return total;
}

/** The one catalog entry a degraded node may become: a designed, honest state. */
function sortedErrors(errors: readonly A2UIRuntimeError[]): readonly A2UIRuntimeError[] {
  return freeze(
    [...errors].sort(
      (left, right) =>
        left.path.localeCompare(right.path) ||
        left.code.localeCompare(right.code) ||
        left.message.localeCompare(right.message),
    ),
  );
}

function copyOwnMap<T>(source: Readonly<Record<string, T>>): Readonly<Record<string, T>> {
  const result = Object.create(null) as Record<string, T>;
  for (const key of Object.keys(source)) {
    Object.defineProperty(result, key, {
      value: source[key]!,
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }
  return Object.freeze(result);
}

function copyCatalog(source: A2UIComponentCatalog): A2UIComponentCatalog {
  const result = Object.create(null) as Record<string, A2UIComponentDefinition>;
  for (const key of Object.keys(source)) {
    Object.defineProperty(result, key, {
      value: Object.freeze({ ...source[key]! }),
      enumerable: true,
      configurable: false,
      writable: false,
    });
  }
  return Object.freeze(result);
}

function positiveInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive safe integer`);
  }
  return value;
}

export class A2UIRuntime {
  readonly #catalogs: A2UICatalogRegistry;
  readonly #catalogId: string;
  readonly #acceptedCatalogIds: ReadonlySet<string>;
  readonly #acceptedVersions: readonly A2UIProtocolVersion[];
  readonly #actions: Readonly<Record<string, A2UIActionHandler>>;
  readonly #actionPolicy: A2UIActionPolicy | undefined;
  readonly #functions: Readonly<Record<string, A2UIFunctionHandler>>;
  readonly #functionPolicy: A2UIFunctionPolicy | undefined;
  readonly #personalizationResolver: A2UIPersonalizationResolver | undefined;
  readonly #liveRegionOwnership: A2UILiveRegionOwnership;
  readonly #now: () => Date;
  readonly #nextActionId: () => string;
  readonly #limits: Limits;
  readonly #onUnknownComponent: A2UIUnknownComponentMode;
  readonly #surfaces = new Map<string, StoredSurface>();
  readonly #seenSurfaceIds = new Set<string>();
  readonly #seenActionIds = new Set<string>();
  readonly #pendingActions = new Map<
    string,
    {
      readonly surfaceId: string;
      readonly responsePath?: string;
      readonly expiresAt: number;
    }
  >();
  readonly #listeners = new Set<(snapshot: A2UIRuntimeSnapshot) => void>();
  readonly #errorListeners = new Set<(errors: readonly A2UIRuntimeError[]) => void>();
  readonly #actionListeners = new Set<
    (action: A2UIActionEnvelope, transportMetadata?: A2UIActionTransportMetadata) => void
  >();
  readonly #functionResponseListeners = new Set<(response: A2UIFunctionResponseEnvelope) => void>();
  #revision = 0;
  #snapshot: A2UIRuntimeSnapshot | undefined;
  #errors: readonly A2UIRuntimeError[] = freeze([]);

  constructor(options: A2UIRuntimeOptions) {
    const hasCatalog = options.catalog !== undefined;
    const hasCatalogs = options.catalogs !== undefined;
    if (hasCatalog === hasCatalogs) {
      throw new Error('provide exactly one of catalog or catalogs');
    }
    this.#catalogId = options.catalogId ?? CATALOG_ID;
    if (!this.#catalogId.trim()) throw new Error('catalogId must not be empty');
    const inputCatalogs: A2UICatalogRegistry =
      options.catalogs === undefined
        ? { [this.#catalogId]: options.catalog }
        : options.catalogs;
    if (Object.keys(inputCatalogs).length === 0) {
      throw new Error('catalogs must contain at least one catalog');
    }
    const catalogs = Object.create(null) as Record<string, A2UIComponentCatalog>;
    for (const catalogId of Object.keys(inputCatalogs)) {
      if (!catalogId.trim()) throw new Error('catalog ID must not be empty');
      const catalog = inputCatalogs[catalogId]!;
      const catalogProblems = validateA2UICatalog(catalog);
      if (catalogProblems.length > 0) {
        throw new Error(`Invalid A2UI catalog ${catalogId}:\n${catalogProblems.join('\n')}`);
      }
      for (const name of Object.keys(catalog)) {
        if (!/^(?:_|\p{ID_Start})(?:_|\p{ID_Continue})*$/u.test(name)) {
          throw new Error(`Invalid A2UI catalog component name in ${catalogId}: ${name}`);
        }
      }
      Object.defineProperty(catalogs, catalogId, {
        value: copyCatalog(catalog),
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
    this.#catalogs = Object.freeze(catalogs);
    if (!Object.hasOwn(this.#catalogs, this.#catalogId)) {
      throw new Error(`catalogId ${this.#catalogId} is not registered`);
    }
    this.#acceptedCatalogIds = new Set([
      ...Object.keys(this.#catalogs),
      ...(options.acceptedCatalogIds ?? []),
    ]);
    this.#acceptedVersions = freeze([
      ...(options.acceptedVersions ?? [DEFAULT_A2UI_PROTOCOL_VERSION, 'v0.9.1']),
    ]);
    if (this.#acceptedVersions.length === 0) throw new Error('acceptedVersions must not be empty');
    this.#actions = copyOwnMap(options.actions ?? {});
    this.#actionPolicy = options.actionPolicy;
    this.#functions = copyOwnMap(options.functions ?? {});
    this.#functionPolicy = options.functionPolicy;
    this.#personalizationResolver = options.personalizationResolver;
    this.#liveRegionOwnership = options.liveRegionOwnership ?? 'component';
    if (!['component', 'host'].includes(this.#liveRegionOwnership)) {
      throw new Error("liveRegionOwnership must be 'component' or 'host'");
    }
    this.#onUnknownComponent = options.onUnknownComponent ?? 'error';
    if (!['error', 'text-fallback'].includes(this.#onUnknownComponent)) {
      throw new Error("onUnknownComponent must be 'error' or 'text-fallback'");
    }
    this.#now = options.now ?? (() => new Date());
    let actionSequence = 0;
    this.#nextActionId = options.nextActionId ?? (() => `aui-action-${++actionSequence}`);
    this.#limits = freeze({
      surfaces: positiveInteger(options.maxSurfaces ?? 100, 'maxSurfaces'),
      components: positiveInteger(options.maxComponentsPerSurface ?? 1_000, 'maxComponentsPerSurface'),
      totalComponents: positiveInteger(options.maxTotalComponents ?? 10_000, 'maxTotalComponents'),
      treeDepth: positiveInteger(options.maxTreeDepth ?? 64, 'maxTreeDepth'),
      jsonDepth: positiveInteger(options.maxJsonDepth ?? 64, 'maxJsonDepth'),
      jsonValues: positiveInteger(options.maxJsonValues ?? 100_000, 'maxJsonValues'),
      retainedJsonValues: positiveInteger(
        options.maxRetainedJsonValues ?? 1_000_000,
        'maxRetainedJsonValues',
      ),
      retainedStringBytes: positiveInteger(
        options.maxRetainedStringBytes ?? 8_388_608,
        'maxRetainedStringBytes',
      ),
      seenSurfaceIds: positiveInteger(options.maxSeenSurfaceIds ?? 10_000, 'maxSeenSurfaceIds'),
      seenActionIds: positiveInteger(options.maxSeenActionIds ?? 100_000, 'maxSeenActionIds'),
      pendingActions: positiveInteger(options.maxPendingActions ?? 1_000, 'maxPendingActions'),
      pendingActionTtlMs: positiveInteger(options.pendingActionTtlMs ?? 300_000, 'pendingActionTtlMs'),
    });
  }

  getSnapshot(): A2UIRuntimeSnapshot {
    if (this.#snapshot !== undefined) return this.#snapshot;
    const surfaces = [...this.#surfaces.values()]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((surface) => this.#surfaceSnapshot(surface));
    this.#snapshot = freeze({ revision: this.#revision, surfaces });
    return this.#snapshot;
  }

  getErrors(): readonly A2UIRuntimeError[] {
    return this.#errors;
  }

  subscribe(listener: (snapshot: A2UIRuntimeSnapshot) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  subscribeErrors(listener: (errors: readonly A2UIRuntimeError[]) => void): () => void {
    this.#errorListeners.add(listener);
    return () => this.#errorListeners.delete(listener);
  }

  subscribeActions(
    listener: (
      action: A2UIActionEnvelope,
      transportMetadata?: A2UIActionTransportMetadata,
    ) => void,
  ): () => void {
    this.#actionListeners.add(listener);
    return () => this.#actionListeners.delete(listener);
  }

  subscribeFunctionResponses(
    listener: (response: A2UIFunctionResponseEnvelope) => void,
  ): () => void {
    this.#functionResponseListeners.add(listener);
    return () => this.#functionResponseListeners.delete(listener);
  }

  apply(input: unknown): A2UIApplyResult {
    return this.#apply(input, true);
  }

  applyAll(inputs: readonly unknown[]): readonly A2UIApplyResult[] {
    let changed = false;
    const results = inputs.map((input) => {
      const before = this.#revision;
      const result = this.#apply(input, false);
      changed ||= before !== this.#revision;
      return result;
    });
    if (changed) this.#notify();
    return freeze(results);
  }

  resolveSurface(surfaceId: string): A2UIResolvedNode | undefined {
    const surface = this.#surfaces.get(surfaceId);
    if (surface === undefined || !surface.nodes.has('root')) return undefined;
    return this.#resolveNode(surface, 'root', '/', new Set(), 0);
  }

  renderSurface(surfaceId: string): unknown {
    const surface = this.#surfaces.get(surfaceId);
    if (surface === undefined) return undefined;
    return this.#renderNode(surface, 'root', '/', new Set(), 0);
  }

  async dispatchNodeAction(
    surfaceId: string,
    componentId: string,
    eventDetail?: unknown,
  ): Promise<A2UIActionRouteResult> {
    return this.#dispatchNodeAction(surfaceId, componentId, '/', eventDetail);
  }

  async #dispatchNodeAction(
    surfaceId: string,
    componentId: string,
    basePath: string,
    eventDetail?: unknown,
  ): Promise<A2UIActionRouteResult> {
    const surface = this.#surfaces.get(surfaceId);
    if (surface === undefined) {
      return { ok: false, error: issue(new RuntimeFault('SURFACE_NOT_FOUND', '/', 'surface does not exist', surfaceId)) };
    }
    const node = surface.nodes.get(componentId);
    if (node === undefined || node.action === undefined) {
      return {
        ok: false,
        error: issue(
          new RuntimeFault(
            'ACTION_NOT_DECLARED',
            `/components/${escapePointer(componentId)}/action`,
            'component has no declarative action',
            surfaceId,
            componentId,
          ),
        ),
      };
    }
    if (node.action.kind === 'function') {
      try {
        const args = this.#resolveDynamic(
          surface,
          node.action.call.args,
          basePath,
          node.id,
          'action',
        );
        if (args === missing || !isRecord(args)) {
          throw new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, 'function arguments do not resolve');
        }
        const output = this.#invokeFunction({
          name: node.action.call.name,
          args,
          catalog: node.action.call.catalog ?? node.catalog ?? surface.catalog,
          origin: 'action',
          surfaceId,
          componentId,
          ...(node.action.call.returnType === undefined
            ? {}
            : { returnType: node.action.call.returnType }),
        });
        return { ok: true, kind: 'function', function: node.action.call.name, output };
      } catch (error) {
        const fault = error instanceof RuntimeFault
          ? error
          : new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, error instanceof Error ? error.message : 'function action failed', surfaceId, componentId);
        return { ok: false, error: issue(fault) };
      }
    }
    const handler = Object.hasOwn(this.#actions, node.action.name)
      ? this.#actions[node.action.name]
      : undefined;
    if (handler === undefined) {
      return {
        ok: false,
        error: issue(
          new RuntimeFault(
            'ACTION_NOT_ALLOWED',
            `/components/${escapePointer(componentId)}/action/event/name`,
            `action ${node.action.name} is not allowlisted`,
            surfaceId,
            componentId,
          ),
        ),
      };
    }
    try {
      const resolved = this.#resolveDynamic(surface, node.action.context, basePath, node.id, 'binding');
      const context = resolved === missing || !isRecord(resolved) ? {} : resolved;
      const safeDetail = eventDetail === undefined ? undefined : cloneJson(eventDetail, '/event', this.#limits);
      const userMessage = node.action.userMessage === undefined
        ? undefined
        : this.#resolveDynamic(surface, node.action.userMessage, basePath, node.id, 'binding');
      const now = this.#now();
      const nowMs = now.getTime();
      if (!Number.isFinite(nowMs)) {
        throw new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, 'runtime clock returned an invalid date', surfaceId, componentId);
      }
      this.#expirePendingActions(nowMs);
      const actionId = node.action.wantResponse ? this.#nextActionId() : undefined;
      if (actionId !== undefined) {
        if (!isNodeId(actionId) || this.#seenActionIds.has(actionId)) {
          throw new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, 'action ID must be new and valid', surfaceId, componentId);
        }
        if (this.#seenActionIds.size >= this.#limits.seenActionIds) {
          throw new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, 'lifetime action ID capacity is exhausted', surfaceId, componentId);
        }
        if (this.#pendingActions.size >= this.#limits.pendingActions) {
          throw new RuntimeFault('ACTION_REJECTED', `/components/${escapePointer(componentId)}/action`, 'too many actions are awaiting responses', surfaceId, componentId);
        }
      }
      const envelope = createA2UIActionEnvelope({
        version: surface.version,
        name: node.action.name,
        surfaceId,
        sourceComponentId: componentId,
        timestamp: now.toISOString(),
        ...(typeof userMessage === 'string' ? { userMessage } : {}),
        context: freeze({
          ...context,
          ...(safeDetail === undefined ? {} : { event: safeDetail }),
        }),
        ...(node.action.wantResponse ? { wantResponse: true, actionId: actionId! } : {}),
      });
      const transportMetadata = surface.sendData
        ? createA2UIActionTransportMetadata({
            version: surface.version,
            surfaceId,
            dataModel: surface.data,
          })
        : undefined;
      const decision = this.#actionPolicy?.(envelope) ?? true;
      const allowed = typeof decision === 'boolean' ? decision : decision.allowed;
      if (!allowed) {
        const reason = typeof decision === 'boolean' ? 'action policy rejected the event' : decision.reason ?? 'action policy rejected the event';
        return {
          ok: false,
          error: issue(
            new RuntimeFault(
              'ACTION_REJECTED',
              `/components/${escapePointer(componentId)}/action`,
              reason,
              surfaceId,
              componentId,
            ),
          ),
        };
      }
      if (actionId !== undefined) {
        this.#seenActionIds.add(actionId);
        this.#pendingActions.set(actionId, {
          surfaceId,
          ...(node.action.responsePath === undefined
            ? {}
            : { responsePath: scopedPath(node.action.responsePath, basePath) }),
          expiresAt: nowMs + this.#limits.pendingActionTtlMs,
        });
      }
      for (const listener of this.#actionListeners) {
        try {
          listener(envelope, transportMetadata);
        } catch {
          // A subscriber is observational. It cannot change routing or starve later subscribers.
        }
      }
      try {
        const output = await handler(envelope);
        return {
          ok: true,
          kind: 'event',
          envelope,
          ...(transportMetadata === undefined ? {} : { transportMetadata }),
          output,
        };
      } catch (error) {
        if (actionId !== undefined) this.#pendingActions.delete(actionId);
        throw error;
      }
    } catch (error) {
      const fault =
        error instanceof RuntimeFault
          ? error
          : new RuntimeFault(
              'ACTION_REJECTED',
              `/components/${escapePointer(componentId)}/action`,
              error instanceof Error ? error.message : 'action handler failed',
              surfaceId,
              componentId,
            );
      return { ok: false, error: issue(fault) };
    }
  }

  #nodeCatalog(surface: StoredSurface, componentId: string | undefined): string {
    if (componentId === undefined) return surface.catalog;
    return surface.nodes.get(componentId)?.catalog ?? surface.catalog;
  }

  #resolveDynamic(
    surface: StoredSurface,
    value: unknown,
    basePath: string,
    componentId: string | undefined,
    origin: A2UIFunctionInvocation['origin'],
  ): unknown | typeof missing {
    return resolveValue(value, surface.data, basePath, (call) => {
      if (call.name === '@index') {
        const segments = parsePointer(basePath);
        const index = Number(segments.at(-1));
        if (!Number.isSafeInteger(index)) return missing;
        const offset = call.args.offset ?? 0;
        if (typeof offset !== 'number' || !Number.isFinite(offset)) return missing;
        return index + offset;
      }
      try {
        return this.#invokeFunction({
          name: call.name,
          args: call.args,
          catalog: call.catalog ?? this.#nodeCatalog(surface, componentId),
          origin,
          surfaceId: surface.id,
          ...(componentId === undefined ? {} : { componentId }),
          ...(call.returnType === undefined ? {} : { returnType: call.returnType }),
        });
      } catch {
        return missing;
      }
    });
  }

  #invokeFunction(invocation: A2UIFunctionInvocation): unknown {
    if (invocation.catalog !== this.#catalogId && !this.#acceptedCatalogIds.has(invocation.catalog)) {
      throw new RuntimeFault('CATALOG_NOT_ALLOWED', '/function/catalog', 'function catalog is not mapped');
    }
    const handler = Object.hasOwn(this.#functions, invocation.name)
      ? this.#functions[invocation.name]
      : undefined;
    if (handler === undefined) {
      throw new RuntimeFault('ACTION_NOT_ALLOWED', '/function/call', `function ${invocation.name} is not allowlisted`);
    }
    const decision = this.#functionPolicy?.(invocation) ?? true;
    const allowed = typeof decision === 'boolean' ? decision : decision.allowed;
    if (!allowed) {
      throw new RuntimeFault(
        'ACTION_REJECTED',
        '/function/call',
        typeof decision === 'boolean' ? 'function policy rejected the call' : decision.reason ?? 'function policy rejected the call',
      );
    }
    const output = handler(freeze({ ...invocation }));
    if (output instanceof Promise) {
      throw new RuntimeFault('ACTION_REJECTED', '/function/call', 'asynchronous renderer functions are not valid in synchronous bindings');
    }
    return output === undefined ? undefined : cloneJson(output, '/function/result', this.#limits);
  }

  #expirePendingActions(nowMs: number): void {
    for (const [actionId, pending] of this.#pendingActions) {
      if (pending.expiresAt <= nowMs) this.#pendingActions.delete(actionId);
    }
  }

  #apply(input: unknown, notify: boolean): A2UIApplyResult {
    let safeInput: unknown;
    try {
      safeInput = cloneJson(input, '', this.#limits);
    } catch (error) {
      const fault =
        error instanceof RuntimeFault
          ? error
          : new RuntimeFault('INVALID_JSON', '/', 'payload must be JSON');
      const errors = sortedErrors([issue(fault)]);
      this.#recordErrors(errors);
      return { ok: false, snapshot: this.getSnapshot(), errors };
    }
    const parsed = parseA2UIMessage(safeInput, this.#acceptedVersions, this.#limits.jsonValues);
    if (!parsed.success) {
      const errors = sortedErrors(
        parsed.problems.map((problem) =>
          issue(new RuntimeFault('INVALID_MESSAGE', problem.path, problem.message)),
        ),
      );
      this.#recordErrors(errors);
      return { ok: false, snapshot: this.getSnapshot(), errors };
    }
    try {
      const changed = this.#applyOperation(parsed.operation);
      if (changed) {
        this.#revision += 1;
        this.#snapshot = undefined;
      }
      this.#recordErrors([]);
      if (notify && changed) this.#notify();
      return { ok: true, snapshot: this.getSnapshot() };
    } catch (error) {
      const fault =
        error instanceof RuntimeFault
          ? error
          : new RuntimeFault('INVALID_MESSAGE', '/', error instanceof Error ? error.message : 'invalid message');
      const errors = sortedErrors([issue(fault)]);
      this.#recordErrors(errors);
      return { ok: false, snapshot: this.getSnapshot(), errors };
    }
  }

  #applyOperation(operation: A2UIRuntimeOperation): boolean {
    if (operation.kind === 'create') return this.#createSurface(operation);
    if (operation.kind === 'call') return this.#applyFunctionCall(operation);
    if (operation.kind === 'action-response') return this.#applyActionResponse(operation);

    const surface = this.#surfaces.get(operation.surfaceId);
    if (surface === undefined) {
      throw new RuntimeFault('SURFACE_NOT_FOUND', '/', 'surface does not exist', operation.surfaceId);
    }
    if (surface.version !== operation.version) {
      throw new RuntimeFault('INVALID_MESSAGE', '/version', 'message version does not match surface', operation.surfaceId);
    }
    if (operation.kind === 'delete') {
      this.#surfaces.delete(operation.surfaceId);
      for (const [actionId, pending] of this.#pendingActions) {
        if (pending.surfaceId === operation.surfaceId) this.#pendingActions.delete(actionId);
      }
      return true;
    }
    if (operation.kind === 'nodes') {
      const nodes = prepareNodes(operation.nodes, surface, this.#nodePreparationOptions());
      const candidate = freeze({ ...surface, nodes });
      this.#assertAggregateBudget(candidate, surface.id);
      this.#surfaces.set(operation.surfaceId, candidate);
      return true;
    }
    const cloned = operation.delete
      ? undefined
      : cloneJson(operation.value, `/dataModel${operation.path === '/' ? '' : operation.path}`, this.#limits);
    const data = setPointer(surface.data, operation.path, cloned, operation.delete);
    const candidate = freeze({ ...surface, data });
    this.#assertAggregateBudget(candidate, surface.id);
    this.#surfaces.set(operation.surfaceId, candidate);
    return true;
  }

  #createSurface(operation: Extract<A2UIRuntimeOperation, { kind: 'create' }>): boolean {
    if (this.#seenSurfaceIds.has(operation.surfaceId)) {
      throw new RuntimeFault('SURFACE_EXISTS', '/', 'surface ID was already used during this runtime lifetime', operation.surfaceId);
    }
    if (this.#seenSurfaceIds.size >= this.#limits.seenSurfaceIds) {
      throw new RuntimeFault('SURFACE_LIMIT', '/', 'lifetime surface ID capacity is exhausted', operation.surfaceId);
    }
    if (this.#surfaces.size >= this.#limits.surfaces) {
      throw new RuntimeFault('SURFACE_LIMIT', '/', `runtime exceeds ${this.#limits.surfaces} surfaces`, operation.surfaceId);
    }
    const catalog = operation.catalog ?? this.#catalogId;
    requireRuntimeCatalog(this.#catalogs, catalog, operation.surfaceId);
    const data = cloneRecord(operation.data, '/dataModel', this.#limits);
    const nodes = prepareNodes(operation.nodes, { id: operation.surfaceId, catalog, data, version: operation.version },
      this.#nodePreparationOptions());
    const candidate = freeze({
      id: operation.surfaceId,
      version: operation.version,
      catalog,
      sendData: operation.sendData,
      ...(operation.theme === undefined ? {} : { theme: cloneJson(operation.theme, '/theme', this.#limits) }),
      nodes,
      data,
    });
    this.#assertAggregateBudget(candidate);
    this.#seenSurfaceIds.add(operation.surfaceId);
    this.#surfaces.set(operation.surfaceId, candidate);
    return true;
  }

  #applyFunctionCall(operation: Extract<A2UIRuntimeOperation, { kind: 'call' }>): boolean {
    const output = this.#invokeFunction({
      name: operation.call.name,
      args: operation.call.args,
      catalog: operation.call.catalog ?? this.#catalogId,
      origin: 'agent',
    });
    if (operation.wantResponse) {
      if (output === undefined) {
        throw new RuntimeFault('ACTION_REJECTED', '/callFunction', 'a requested function response must contain a JSON value');
      }
      const response = createA2UIFunctionResponseEnvelope({
        functionCallId: operation.functionCallId,
        call: operation.call.name,
        value: output,
      });
      for (const listener of this.#functionResponseListeners) {
        try { listener(response); } catch { /* observers cannot alter execution */ }
      }
    }
    return false;
  }

  #applyActionResponse(operation: Extract<A2UIRuntimeOperation, { kind: 'action-response' }>): boolean {
    const nowMs = this.#now().getTime();
    if (Number.isFinite(nowMs)) this.#expirePendingActions(nowMs);
    const pending = this.#pendingActions.get(operation.actionId);
    if (pending === undefined) {
      throw new RuntimeFault('INVALID_MESSAGE', '/actionId', 'action response does not match a pending action');
    }
    const surface = this.#surfaces.get(pending.surfaceId);
    if (surface === undefined) {
      throw new RuntimeFault('SURFACE_NOT_FOUND', '/actionId', 'action surface no longer exists', pending.surfaceId);
    }
    if (operation.error !== undefined || pending.responsePath === undefined) {
      this.#pendingActions.delete(operation.actionId);
      return false;
    }
    const cloned = cloneJson(operation.value, `/actionResponse/value`, this.#limits);
    const data = setPointer(surface.data, pending.responsePath, cloned, false);
    const candidate = freeze({ ...surface, data });
    this.#assertAggregateBudget(candidate, surface.id);
    this.#surfaces.set(surface.id, candidate);
    this.#pendingActions.delete(operation.actionId);
    return true;
  }

  #assertAggregateBudget(candidate: StoredSurface, replacingId?: string): void {
    let components = candidate.nodes.size;
    let retainedValues = this.#surfaceRetainedValues(candidate);
    let retainedStringBytes = this.#surfaceRetainedStringBytes(candidate);
    for (const surface of this.#surfaces.values()) {
      if (surface.id === replacingId) continue;
      components += surface.nodes.size;
      retainedValues += this.#surfaceRetainedValues(surface);
      retainedStringBytes += this.#surfaceRetainedStringBytes(surface);
    }
    if (components > this.#limits.totalComponents) {
      throw new RuntimeFault('COMPONENT_LIMIT', '/components', `runtime exceeds ${this.#limits.totalComponents} retained components`, candidate.id);
    }
    if (retainedValues > this.#limits.retainedJsonValues) {
      throw new RuntimeFault('RETAINED_VALUE_LIMIT', '/', `runtime exceeds ${this.#limits.retainedJsonValues} retained JSON values`, candidate.id);
    }
    if (retainedStringBytes > this.#limits.retainedStringBytes) {
      throw new RuntimeFault(
        'RETAINED_STRING_LIMIT',
        '/',
        `runtime exceeds ${this.#limits.retainedStringBytes} retained UTF-8 string bytes`,
        candidate.id,
      );
    }
  }

  #surfaceRetainedValues(surface: StoredSurface): number {
    let total = countJsonValues(surface.data) + countJsonValues(surface.theme);
    for (const node of surface.nodes.values()) {
      total += countJsonValues(node.props);
      total += countJsonValues(node.accessibility);
      total += countJsonValues(node.action);
      total += countJsonValues(node.slots);
    }
    return total;
  }

  #surfaceRetainedStringBytes(surface: StoredSurface): number {
    let total =
      utf8ByteLength(surface.id) +
      utf8ByteLength(surface.version) +
      utf8ByteLength(surface.catalog) +
      countJsonStringBytes(surface.data) +
      countJsonStringBytes(surface.theme);
    for (const [id, node] of surface.nodes) {
      total +=
        utf8ByteLength(id) +
        utf8ByteLength(node.id) +
        utf8ByteLength(node.type) +
        countJsonStringBytes(node.catalog) +
        countJsonStringBytes(node.fallbackFor) +
        countJsonStringBytes(node.props) +
        countJsonStringBytes(node.accessibility) +
        countJsonStringBytes(node.child) +
        countJsonStringBytes(node.children) +
        countJsonStringBytes(node.action) +
        countJsonStringBytes(node.slots);
    }
    return total;
  }

  #nodePreparationOptions() {
    return { catalogs: this.#catalogs, limits: this.#limits, onUnknownComponent: this.#onUnknownComponent };
  }

  #surfaceSnapshot(surface: StoredSurface): A2UISurfaceSnapshot {
    const nodes = [...surface.nodes.values()]
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((node) => freeze({ ...node }));
    return freeze({
      id: surface.id,
      version: surface.version,
      catalog: surface.catalog,
      sendData: surface.sendData,
      ...(surface.theme === undefined ? {} : { theme: surface.theme }),
      data: surface.data,
      nodes,
      errors: this.#surfaceErrors(surface),
    });
  }

  #surfaceErrors(surface: StoredSurface): readonly A2UIRuntimeError[] {
    const errors: A2UIRuntimeError[] = [];
    const basePaths = this.#nodeBasePaths(surface);
    if (!surface.nodes.has('root')) {
      errors.push(
        issue(new RuntimeFault('MISSING_ROOT', '/components/root', 'surface has not received a root component', surface.id)),
      );
    }
    for (const node of [...surface.nodes.values()].sort((a, b) => a.id.localeCompare(b.id))) {
      if (node.fallbackFor !== undefined) {
        // The degraded node renders, but the payload's mistake is never
        // swallowed: the diagnostic rides every snapshot the host reads.
        errors.push(
          issue(
            new RuntimeFault(
              'INVALID_COMPONENT',
              `/components/${escapePointer(node.id)}/component`,
              `component ${node.fallbackFor} is not registered; a text fallback was rendered instead`,
              surface.id,
              node.id,
            ),
          ),
        );
      }
      const contexts = basePaths.get(node.id) ?? new Set(['/']);
      for (const basePath of contexts) {
        const resolved = resolveValue(node.props, surface.data, basePath, () => missing);
        if (resolved === missing) {
          if (!containsFunctionCall(node.props)) {
            errors.push(
              issue(
                new RuntimeFault(
                  'INVALID_COMPONENT',
                  `/components/${escapePointer(node.id)}/props`,
                  'a data binding path does not resolve',
                  surface.id,
                  node.id,
                ),
              ),
            );
          }
        } else {
          const result = checkValue(this.#catalogs[node.catalog ?? surface.catalog]![node.type]!.props, resolved);
          if (!result.success) {
            for (const validation of result.issues) {
              errors.push(
                issue(
                  new RuntimeFault(
                    'INVALID_COMPONENT',
                    `/components/${escapePointer(node.id)}/${validation.path.map(String).map(escapePointer).join('/')}`,
                    validation.message,
                    surface.id,
                    node.id,
                  ),
                ),
              );
            }
          }
        }
      }
      for (const child of this.#childReferences(node, surface.data, '/')) {
        if (!surface.nodes.has(child.id)) {
          errors.push(
            issue(
              new RuntimeFault(
                'MISSING_CHILD',
                `/components/${escapePointer(node.id)}/${child.field}`,
                `child ${child.id} has not been received`,
                surface.id,
                node.id,
              ),
            ),
          );
        }
      }
    }
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (id: string, depth: number): void => {
      if (visiting.has(id)) {
        errors.push(
          issue(
            new RuntimeFault(
              'CYCLIC_CHILDREN',
              `/components/${escapePointer(id)}`,
              'component graph contains a cycle',
              surface.id,
              id,
            ),
          ),
        );
        return;
      }
      if (visited.has(id)) return;
      if (depth > this.#limits.treeDepth) {
        errors.push(
          issue(
            new RuntimeFault(
              'MAX_DEPTH',
              `/components/${escapePointer(id)}`,
              `component graph exceeds depth ${this.#limits.treeDepth}`,
              surface.id,
              id,
            ),
          ),
        );
        return;
      }
      const node = surface.nodes.get(id);
      if (node === undefined) return;
      visiting.add(id);
      for (const child of this.#childReferences(node, surface.data, '/')) visit(child.id, depth + 1);
      visiting.delete(id);
      visited.add(id);
    };
    for (const id of [...surface.nodes.keys()].sort()) visit(id, 0);
    return sortedErrors(errors);
  }

  #nodeBasePaths(surface: StoredSurface): Map<string, Set<string>> {
    const result = new Map<string, Set<string>>();
    const seen = new Set<string>();
    const visit = (id: string, basePath: string, depth: number): void => {
      if (depth > this.#limits.treeDepth) return;
      const key = `${id}\u0000${basePath}`;
      if (seen.has(key)) return;
      seen.add(key);
      const node = surface.nodes.get(id);
      if (node === undefined) return;
      const paths = result.get(id) ?? new Set<string>();
      paths.add(basePath);
      result.set(id, paths);
      for (const child of this.#childReferences(node, surface.data, basePath)) {
        visit(child.id, child.basePath, depth + 1);
      }
    };
    visit('root', '/', 0);
    return result;
  }

  #resolveAccessibility(
    surface: StoredSurface,
    node: StoredNode,
    basePath: string,
  ): Readonly<Record<string, unknown>> {
    if (node.accessibility === undefined) return freeze({});
    const resolved = this.#resolveDynamic(
      surface,
      node.accessibility,
      basePath,
      node.id,
      'binding',
    );
    if (resolved === missing || !isRecord(resolved)) return freeze({});
    const result: Record<string, unknown> = {};
    if (typeof resolved.label === 'string') result.label = resolved.label;
    if (typeof resolved.description === 'string') result.description = resolved.description;
    if (typeof resolved.hidden === 'boolean') result.hidden = resolved.hidden;
    if (['off', 'polite', 'assertive'].includes(String(resolved.live))) result.live = resolved.live;
    return freeze(result);
  }

  #renderContext(
    surface: StoredSurface,
    node: StoredNode,
    basePath: string,
  ): A2UIRenderContext {
    const accessibility = this.#resolveAccessibility(surface, node, basePath);
    const attributes: Record<string, string> = {};
    if (typeof accessibility.label === 'string') attributes['aria-label'] = accessibility.label;
    if (typeof accessibility.description === 'string') {
      attributes['aria-description'] = accessibility.description;
    }
    if (typeof accessibility.hidden === 'boolean') {
      attributes['aria-hidden'] = String(accessibility.hidden);
    }
    if (typeof accessibility.live === 'string') attributes['aria-live'] = accessibility.live;
    return freeze({
      surfaceId: surface.id,
      componentId: node.id,
      basePath,
      ...(surface.theme === undefined ? {} : { theme: surface.theme }),
      personalization: this.#resolvePersonalization(surface, node, basePath),
      accessibility,
      attributes: freeze(attributes),
      liveRegionMode: this.#liveRegionOwnership === 'host' ? 'delegated' : 'standalone',
    });
  }

  #resolvePersonalization(
    surface: StoredSurface,
    node: StoredNode,
    basePath: string,
  ): Readonly<Record<string, unknown>> {
    const schema = this.#catalogs[node.catalog ?? surface.catalog]?.[node.type]?.personalization;
    if (schema === undefined || schema === null) return freeze({});

    let preference: Readonly<Record<string, unknown>> | undefined;
    try {
      preference = this.#personalizationResolver?.(
        freeze({
          surfaceId: surface.id,
          componentId: node.id,
          componentType: node.type,
          catalogId: node.catalog ?? surface.catalog,
          basePath,
        }),
      );
    } catch {
      // A preference provider cannot make an otherwise valid surface unrenderable.
    }

    const resolved = schema.safeParse(preference ?? {});
    if (resolved.success && isRecord(resolved.data)) return freeze(resolved.data);

    const defaults = schema.safeParse({});
    return defaults.success && isRecord(defaults.data) ? freeze(defaults.data) : freeze({});
  }

  #childReferences(
    node: StoredNode,
    data: Readonly<Record<string, unknown>>,
    basePath: string,
  ): readonly { readonly id: string; readonly field: string; readonly basePath: string }[] {
    const references: { id: string; field: string; basePath: string }[] = [];
    if (node.child !== undefined) references.push({ id: node.child, field: 'child', basePath });
    if (Array.isArray(node.children)) {
      for (const id of node.children) references.push({ id, field: 'children', basePath });
    } else if (node.children !== undefined && isChildTemplate(node.children)) {
      const collectionPath = scopedPath(node.children.path, basePath);
      const collection = readPointer(data, collectionPath);
      if (Array.isArray(collection)) {
        for (let index = 0; index < collection.length; index += 1) {
          references.push({
            id: node.children.componentId,
            field: 'children',
            basePath: `${collectionPath}/${index}`,
          });
        }
      }
    }
    for (const [field, slot] of Object.entries(node.slots)) {
      if (typeof slot === 'string') references.push({ id: slot, field, basePath });
      else if (Array.isArray(slot)) {
        for (const id of slot) references.push({ id, field, basePath });
      } else if (isChildTemplate(slot)) {
        const collectionPath = scopedPath(slot.path, basePath);
        const collection = readPointer(data, collectionPath);
        if (Array.isArray(collection)) {
          for (let index = 0; index < collection.length; index += 1) {
            references.push({ id: slot.componentId, field, basePath: `${collectionPath}/${index}` });
          }
        }
      }
    }
    return references;
  }

  #resolveNode(
    surface: StoredSurface,
    id: string,
    basePath: string,
    ancestors: Set<string>,
    depth: number,
  ): A2UIResolvedNode | undefined {
    if (depth > this.#limits.treeDepth || ancestors.has(id)) return undefined;
    const node = surface.nodes.get(id);
    if (node === undefined) return undefined;
    ancestors.add(id);
    const resolvedProps = this.#resolveDynamic(surface, node.props, basePath, node.id, 'binding');
    const children: A2UIResolvedNode[] = [];
    for (const reference of this.#childReferences(node, surface.data, basePath)) {
      const child = this.#resolveNode(surface, reference.id, reference.basePath, ancestors, depth + 1);
      if (child !== undefined) children.push(child);
    }
    ancestors.delete(id);
    return freeze({
      id: node.id,
      type: node.type,
      basePath,
      props: isRecord(resolvedProps) ? resolvedProps : {},
      ...(node.accessibility === undefined
        ? {}
        : { accessibility: this.#resolveAccessibility(surface, node, basePath) }),
      children,
    });
  }

  #renderNode(
    surface: StoredSurface,
    id: string,
    basePath: string,
    ancestors: Set<string>,
    depth: number,
  ): unknown {
    if (depth > this.#limits.treeDepth || ancestors.has(id)) return undefined;
    const node = surface.nodes.get(id);
    if (node === undefined) return undefined;
    const definition = this.#catalogs[node.catalog ?? surface.catalog]?.[node.type];
    if (definition === undefined) return undefined;
    const resolved = this.#resolveDynamic(surface, node.props, basePath, node.id, 'binding');
    if (!isRecord(resolved) || !definition.props.safeParse(resolved).success) return undefined;
    ancestors.add(id);
    const renderReference = (fieldOrId: string, overrideBasePath?: string): unknown => {
      let references: readonly { id: string; field: string; basePath: string }[];
      if (fieldOrId === 'child' || fieldOrId === 'children' || Object.hasOwn(node.slots, fieldOrId)) {
        references = this.#childReferences(node, surface.data, basePath).filter(
          (reference) => reference.field === fieldOrId,
        );
      } else {
        references = [{ id: fieldOrId, field: fieldOrId, basePath: overrideBasePath ?? basePath }];
      }
      const outputs = references
        .map((reference) =>
          this.#renderNode(
            surface,
            reference.id,
            overrideBasePath ?? reference.basePath,
            ancestors,
            depth + 1,
          ),
        )
        .filter((output) => output !== undefined);
      return outputs.length <= 1 ? outputs[0] : outputs;
    };
    try {
      return definition.render({
        props: resolved,
        children: renderReference,
        context: this.#renderContext(surface, node, basePath),
        dispatch: (detail) => {
          void this.#dispatchNodeAction(surface.id, node.id, basePath, detail);
        },
      });
    } finally {
      ancestors.delete(id);
    }
  }

  #recordErrors(errors: readonly A2UIRuntimeError[]): void {
    this.#errors = sortedErrors(errors);
    for (const listener of this.#errorListeners) {
      try {
        listener(this.#errors);
      } catch {
        // Error observers cannot convert a valid operation into a failed one.
      }
    }
  }

  #notify(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.#listeners) {
      try {
        listener(snapshot);
      } catch {
        // Store observers are isolated so every subscriber sees the same committed snapshot.
      }
    }
  }
}

export function createA2UIRuntime(options: A2UIRuntimeOptions): A2UIRuntime {
  return new A2UIRuntime(options);
}
