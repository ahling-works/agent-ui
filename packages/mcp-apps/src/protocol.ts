import {
  MCP_APPS_PROTOCOL_VERSION,
  ProtocolError,
  type CallToolResult,
  type ContainerDimensions,
  type ContentBlock,
  type DisplayMode,
  type HostCapabilities,
  type HostContext,
  type HostActionResult,
  type InitializeResult,
  type JsonObject,
  type JsonValue,
  type ReadResourceResult,
  type RequestId,
  type ResourceCsp,
  type SafeAreaInsets,
  type SandboxPermissions,
  type SupportedContentBlockModalities,
} from './types.js';

export type ProtocolLimits = {
  readonly maxDepth: number;
  readonly maxEntries: number;
  readonly maxArrayLength: number;
  readonly maxStringLength: number;
};

export const DEFAULT_PROTOCOL_LIMITS: ProtocolLimits = Object.freeze({
  maxDepth: 32,
  maxEntries: 20_000,
  maxArrayLength: 10_000,
  maxStringLength: 2_000_000,
});

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

export type JsonRpcRequest = {
  readonly kind: 'request';
  readonly id: RequestId;
  readonly method: string;
  readonly params?: JsonObject;
};

export type JsonRpcNotification = {
  readonly kind: 'notification';
  readonly method: string;
  readonly params?: JsonObject;
};

export type JsonRpcSuccess = {
  readonly kind: 'success';
  readonly id: RequestId;
  readonly result: JsonValue;
};

export type JsonRpcFailure = {
  readonly kind: 'failure';
  readonly id: RequestId;
  readonly error: {
    readonly code: number;
    readonly message: string;
    readonly data?: JsonValue;
  };
};

export type JsonRpcMessage = JsonRpcRequest | JsonRpcNotification | JsonRpcSuccess | JsonRpcFailure;

type CloneState = { entries: number };

function ownDataEntries(value: object): readonly (readonly [string, unknown])[] | null {
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).some((key) => typeof key === 'symbol')) return null;
  const entries: Array<readonly [string, unknown]> = [];
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (!('value' in descriptor) || descriptor.get || descriptor.set) return null;
    entries.push([key, descriptor.value]);
  }
  return entries;
}

type CloneChild = (value: unknown) => JsonValue;

function clonePrimitive(value: unknown, limits: ProtocolLimits): JsonValue {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value.length > limits.maxStringLength) {
      throw new ProtocolError('JSON string exceeds maximum length.');
    }
    return value;
  }
  if (typeof value !== 'number') throw new ProtocolError('Payload is not JSON-compatible.');
  if (!Number.isFinite(value)) throw new ProtocolError('JSON numbers must be finite.');
  return value;
}

function cloneArray(value: readonly unknown[], limits: ProtocolLimits, cloneChild: CloneChild): JsonValue {
  if (value.length > limits.maxArrayLength) {
    throw new ProtocolError('JSON array exceeds maximum length.');
  }
  const entries = ownDataEntries(value);
  if (!entries) throw new ProtocolError('JSON array contains accessors or symbols.');
  const allowedKeys = new Set(Array.from({ length: value.length }, (_unused, index) => String(index)));
  allowedKeys.add('length');
  if (entries.some(([key]) => !allowedKeys.has(key))) {
    throw new ProtocolError('JSON array contains non-index properties.');
  }
  return Array.from({ length: value.length }, (_unused, index) => cloneChild(value[index]));
}

function cloneObject(value: object, cloneChild: CloneChild): JsonValue {
  const entries = ownDataEntries(value);
  if (!entries) throw new ProtocolError('JSON object contains accessors or symbols.');
  const output: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>;
  for (const [key, child] of entries) {
    // postMessage keeps a key set to undefined, and Claude sends some. JSON has no such value, so the key is absent.
    if (child === undefined) continue;
    if (FORBIDDEN_KEYS.has(key)) throw new ProtocolError(`Forbidden JSON object key: ${key}.`);
    if (key.length > 1_024) throw new ProtocolError('JSON object key exceeds maximum length.');
    output[key] = cloneChild(child);
  }
  return output;
}

function cloneJson(
  value: unknown,
  limits: ProtocolLimits,
  state: CloneState,
  depth: number,
): JsonValue {
  if (depth > limits.maxDepth) throw new ProtocolError('JSON payload exceeds maximum depth.');
  if (++state.entries > limits.maxEntries) {
    throw new ProtocolError('JSON payload exceeds maximum entry count.');
  }
  if (value === null || typeof value !== 'object') return clonePrimitive(value, limits);
  const cloneChild: CloneChild = (child) => cloneJson(child, limits, state, depth + 1);
  if (Array.isArray(value)) return cloneArray(value, limits, cloneChild);
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new ProtocolError('Payload contains a non-plain object.');
  }
  return cloneObject(value, cloneChild);
}

/**
 * Convert an untrusted value into an accessor-free, prototype-safe JSON tree.
 * Throws only a package-owned ProtocolError; proxy/getter traps are contained.
 */
export function cloneJsonValue(
  value: unknown,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): JsonValue {
  try {
    return cloneJson(value, limits, { entries: 0 }, 0);
  } catch (error) {
    if (error instanceof ProtocolError) throw error;
    throw new ProtocolError('Host payload could not be read safely.', { cause: error });
  }
}

export function cloneJsonObject(
  value: unknown,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): JsonObject {
  const cloned = cloneJsonValue(value, limits);
  if (!isJsonObject(cloned)) throw new ProtocolError('Expected a JSON object.');
  return cloned;
}

export function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRequestId(value: JsonValue | undefined): value is RequestId {
  return (
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isSafeInteger(value))
  );
}

/** Strict JSON-RPC 2.0 parser. It returns null for every malformed/hostile input. */
export function parseJsonRpcMessage(
  raw: unknown,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): JsonRpcMessage | null {
  try {
    const value = cloneJsonValue(raw, limits);
    if (!isJsonObject(value) || value['jsonrpc'] !== '2.0') return null;
    const id = value['id'];
    const method = value['method'];
    const params = value['params'];

    if (typeof method === 'string') {
      if (method.length === 0 || method.length > 256) return null;
      if (params !== undefined && !isJsonObject(params)) return null;
      if (id === undefined) {
        return params === undefined
          ? { kind: 'notification', method }
          : { kind: 'notification', method, params };
      }
      if (!isRequestId(id)) return null;
      return params === undefined
        ? { kind: 'request', id, method }
        : { kind: 'request', id, method, params };
    }

    if (!isRequestId(id)) return null;
    const hasResult = Object.hasOwn(value, 'result');
    const hasError = Object.hasOwn(value, 'error');
    if (hasResult === hasError) return null;
    if (hasResult) return { kind: 'success', id, result: value['result'] ?? null };

    const error = value['error'];
    if (!isJsonObject(error)) return null;
    const code = error['code'];
    const message = error['message'];
    if (typeof code !== 'number' || !Number.isInteger(code) || typeof message !== 'string') {
      return null;
    }
    const data = error['data'];
    return data === undefined
      ? { kind: 'failure', id, error: { code, message } }
      : { kind: 'failure', id, error: { code, message, data } };
  } catch {
    return null;
  }
}

function optionalBoolean(record: JsonObject, key: string): boolean | undefined {
  const value = record[key];
  return typeof value === 'boolean' ? value : undefined;
}

function optionalString(record: JsonObject, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function emptyCapability(value: JsonValue | undefined): Record<string, never> | undefined {
  return isJsonObject(value) ? {} : undefined;
}

function parseModalities(value: JsonValue | undefined): SupportedContentBlockModalities | undefined {
  if (!isJsonObject(value)) return undefined;
  const output: {
    text?: Record<string, never>;
    image?: Record<string, never>;
    audio?: Record<string, never>;
    resource?: Record<string, never>;
    resourceLink?: Record<string, never>;
    structuredContent?: Record<string, never>;
  } = {};
  for (const key of ['text', 'image', 'audio', 'resource', 'resourceLink', 'structuredContent'] as const) {
    if (isJsonObject(value[key])) output[key] = {};
  }
  return output;
}

export function parseDisplayMode(value: JsonValue | undefined): DisplayMode | undefined {
  return value === 'inline' || value === 'fullscreen' || value === 'pip' ? value : undefined;
}

function parseDisplayModes(value: JsonValue | undefined): readonly DisplayMode[] | undefined {
  // The wire type is `string[]`: a host may advertise a mode this revision
  // does not define. Keep the modes we understand rather than discarding the
  // whole declaration, which would silently disable every display-mode request.
  if (!Array.isArray(value)) return undefined;
  const modes = value.map(parseDisplayMode).filter((mode): mode is DisplayMode => mode !== undefined);
  return [...new Set(modes)];
}

function parsePositiveDimension(record: JsonObject, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function parseContainerDimensions(value: JsonValue | undefined): ContainerDimensions | undefined {
  if (!isJsonObject(value)) return undefined;
  const output: { height?: number; maxHeight?: number; width?: number; maxWidth?: number } = {};
  const height = parsePositiveDimension(value, 'height');
  const maxHeight = parsePositiveDimension(value, 'maxHeight');
  const width = parsePositiveDimension(value, 'width');
  const maxWidth = parsePositiveDimension(value, 'maxWidth');
  if (height !== undefined) output.height = height;
  else if (maxHeight !== undefined) output.maxHeight = maxHeight;
  if (width !== undefined) output.width = width;
  else if (maxWidth !== undefined) output.maxWidth = maxWidth;
  return Object.keys(output).length > 0 ? output : undefined;
}

function parseInsets(value: JsonValue | undefined): SafeAreaInsets | undefined {
  if (!isJsonObject(value)) return undefined;
  const top = value['top'];
  const right = value['right'];
  const bottom = value['bottom'];
  const left = value['left'];
  return typeof top === 'number' && top >= 0 &&
    typeof right === 'number' && right >= 0 &&
    typeof bottom === 'number' && bottom >= 0 &&
    typeof left === 'number' && left >= 0
    ? { top, right, bottom, left }
    : undefined;
}

function parseStringVariables(value: JsonValue | undefined): Readonly<Record<string, string>> | undefined {
  if (!isJsonObject(value)) return undefined;
  const output: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [key, entry] of Object.entries(value)) {
    if (/^--[a-z0-9-]{1,128}$/u.test(key) && typeof entry === 'string') output[key] = entry;
  }
  return output;
}

export function parseHostContext(value: JsonValue | undefined, partial = false): HostContext | null {
  if (!isJsonObject(value)) return null;
  const output: {
    toolInfo?: { id?: RequestId; tool: JsonObject };
    theme?: 'light' | 'dark';
    styles?: { variables?: Readonly<Record<string, string>>; css?: { fonts?: string } };
    displayMode?: DisplayMode;
    availableDisplayModes?: readonly DisplayMode[];
    containerDimensions?: ContainerDimensions;
    locale?: string;
    timeZone?: string;
    userAgent?: string;
    platform?: 'web' | 'desktop' | 'mobile';
    deviceCapabilities?: { touch?: boolean; hover?: boolean };
    safeAreaInsets?: SafeAreaInsets;
  } = {};

  const toolInfo = value['toolInfo'];
  if (isJsonObject(toolInfo) && isJsonObject(toolInfo['tool'])) {
    const id = toolInfo['id'];
    output.toolInfo = isRequestId(id)
      ? { id, tool: toolInfo['tool'] }
      : { tool: toolInfo['tool'] };
  }
  const theme = value['theme'];
  if (theme === 'light' || theme === 'dark') output.theme = theme;

  const styles = value['styles'];
  if (isJsonObject(styles)) {
    const parsedStyles: { variables?: Readonly<Record<string, string>>; css?: { fonts?: string } } = {};
    const variables = parseStringVariables(styles['variables']);
    if (variables) parsedStyles.variables = variables;
    const css = styles['css'];
    if (isJsonObject(css) && typeof css['fonts'] === 'string') {
      parsedStyles.css = { fonts: css['fonts'] };
    }
    if (Object.keys(parsedStyles).length > 0) output.styles = parsedStyles;
  }
  const displayMode = parseDisplayMode(value['displayMode']);
  if (displayMode) output.displayMode = displayMode;
  const availableDisplayModes = parseDisplayModes(value['availableDisplayModes']);
  if (availableDisplayModes) output.availableDisplayModes = availableDisplayModes;
  const containerDimensions = parseContainerDimensions(value['containerDimensions']);
  if (containerDimensions) output.containerDimensions = containerDimensions;
  for (const key of ['locale', 'timeZone', 'userAgent'] as const) {
    const entry = optionalString(value, key);
    if (entry !== undefined) output[key] = entry;
  }
  const platform = value['platform'];
  if (platform === 'web' || platform === 'desktop' || platform === 'mobile') output.platform = platform;
  const device = value['deviceCapabilities'];
  if (isJsonObject(device)) {
    const parsed: { touch?: boolean; hover?: boolean } = {};
    const touch = optionalBoolean(device, 'touch');
    const hover = optionalBoolean(device, 'hover');
    if (touch !== undefined) parsed.touch = touch;
    if (hover !== undefined) parsed.hover = hover;
    if (Object.keys(parsed).length > 0) output.deviceCapabilities = parsed;
  }
  const safeAreaInsets = parseInsets(value['safeAreaInsets']);
  if (safeAreaInsets) output.safeAreaInsets = safeAreaInsets;

  return partial && Object.keys(output).length === 0 ? null : output;
}

function parseDomainList(value: JsonValue | undefined): readonly string[] | undefined {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) return undefined;
  return value as string[];
}

function parseResourceCsp(value: JsonValue | undefined): ResourceCsp | undefined {
  if (!isJsonObject(value)) return undefined;
  const output: {
    connectDomains?: readonly string[];
    resourceDomains?: readonly string[];
    frameDomains?: readonly string[];
    baseUriDomains?: readonly string[];
  } = {};
  for (const key of ['connectDomains', 'resourceDomains', 'frameDomains', 'baseUriDomains'] as const) {
    const list = parseDomainList(value[key]);
    if (list) output[key] = list;
  }
  return output;
}

function parsePermissions(value: JsonValue | undefined): SandboxPermissions | undefined {
  if (!isJsonObject(value)) return undefined;
  const output: {
    camera?: Record<string, never>;
    microphone?: Record<string, never>;
    geolocation?: Record<string, never>;
    clipboardWrite?: Record<string, never>;
  } = {};
  for (const key of ['camera', 'microphone', 'geolocation', 'clipboardWrite'] as const) {
    if (isJsonObject(value[key])) output[key] = {};
  }
  return Object.keys(output).length > 0 ? output : undefined;
}

export function parseHostCapabilities(value: JsonValue | undefined): HostCapabilities | null {
  if (!isJsonObject(value)) return null;
  const output: {
    experimental?: JsonObject;
    openLinks?: Record<string, never>;
    serverTools?: { listChanged?: boolean };
    serverResources?: { listChanged?: boolean };
    logging?: Record<string, never>;
    message?: SupportedContentBlockModalities;
    updateModelContext?: SupportedContentBlockModalities;
    downloadFile?: Record<string, never>;
    sampling?: { tools?: Record<string, never> };
    sandbox?: { permissions?: SandboxPermissions; csp?: ResourceCsp };
  } = {};
  if (isJsonObject(value['experimental'])) output.experimental = value['experimental'];
  const openLinks = emptyCapability(value['openLinks']);
  if (openLinks) output.openLinks = openLinks;
  const logging = emptyCapability(value['logging']);
  if (logging) output.logging = logging;
  const message = parseModalities(value['message']);
  if (message) output.message = message;
  const updateModelContext = parseModalities(value['updateModelContext']);
  if (updateModelContext) output.updateModelContext = updateModelContext;
  const downloadFile = emptyCapability(value['downloadFile']);
  if (downloadFile) output.downloadFile = downloadFile;
  const sampling = value['sampling'];
  if (isJsonObject(sampling)) {
    const tools = emptyCapability(sampling['tools']);
    output.sampling = tools ? { tools } : {};
  }
  for (const key of ['serverTools', 'serverResources'] as const) {
    const source = value[key];
    if (isJsonObject(source)) {
      const listChanged = optionalBoolean(source, 'listChanged');
      output[key] = listChanged === undefined ? {} : { listChanged };
    }
  }
  const sandbox = value['sandbox'];
  if (isJsonObject(sandbox)) {
    const parsed: { permissions?: SandboxPermissions; csp?: ResourceCsp } = {};
    const permissions = parsePermissions(sandbox['permissions']);
    const csp = parseResourceCsp(sandbox['csp']);
    if (permissions) parsed.permissions = permissions;
    if (csp) parsed.csp = csp;
    output.sandbox = parsed;
  }
  return output;
}

export function parseInitializeResult(value: JsonValue): InitializeResult {
  if (!isJsonObject(value)) throw new ProtocolError('Initialize result must be an object.');
  if (value['protocolVersion'] !== MCP_APPS_PROTOCOL_VERSION) {
    throw new ProtocolError(`Host selected unsupported MCP Apps protocol version: ${String(value['protocolVersion'])}.`);
  }
  const hostInfo = value['hostInfo'];
  if (!isJsonObject(hostInfo) || typeof hostInfo['name'] !== 'string' || typeof hostInfo['version'] !== 'string') {
    throw new ProtocolError('Initialize result is missing valid hostInfo.');
  }
  const hostCapabilities = parseHostCapabilities(value['hostCapabilities']);
  if (!hostCapabilities) throw new ProtocolError('Initialize result is missing hostCapabilities.');
  const hostContext = parseHostContext(value['hostContext']);
  const result: {
    protocolVersion: typeof MCP_APPS_PROTOCOL_VERSION;
    hostCapabilities: HostCapabilities;
    hostInfo: { name: string; version: string };
    hostContext?: HostContext;
  } = {
    protocolVersion: MCP_APPS_PROTOCOL_VERSION,
    hostCapabilities,
    hostInfo: { name: hostInfo['name'], version: hostInfo['version'] },
  };
  if (hostContext) result.hostContext = hostContext;
  return result;
}

export function parseCallToolResult(value: JsonValue): CallToolResult {
  if (!isJsonObject(value)) throw new ProtocolError('Tool result must be an object.');
  // MCP's CallToolResult schema defaults `content` to []; a result that
  // carries only structuredContent is valid and common for UI-bound tools.
  const rawContent = value['content'] ?? [];
  if (!Array.isArray(rawContent)) throw new ProtocolError('Tool result content must be an array.');
  const content: ContentBlock[] = [];
  for (const block of rawContent) {
    if (!isJsonObject(block) || typeof block['type'] !== 'string') {
      throw new ProtocolError('Tool result contains an invalid content block.');
    }
    content.push(block as ContentBlock);
  }
  const result: {
    content: readonly ContentBlock[];
    structuredContent?: JsonValue;
    _meta?: JsonObject;
    isError?: boolean;
  } = { content };
  if (value['structuredContent'] !== undefined) result.structuredContent = value['structuredContent'];
  if (isJsonObject(value['_meta'])) result._meta = value['_meta'];
  if (typeof value['isError'] === 'boolean') result.isError = value['isError'];
  return result;
}

/** A failed result still has a state to display when it contains no content. */
export function isEmptyToolResult(result: {
  readonly content: readonly unknown[];
  readonly structuredContent?: unknown;
  readonly isError?: unknown;
}): boolean {
  return result.content.length === 0 && result.structuredContent === undefined && result.isError !== true;
}

export function parseHostActionResult(value: JsonValue): HostActionResult {
  if (!isJsonObject(value)) throw new ProtocolError('Host action response must be an object.');
  if (value['isError'] !== undefined && typeof value['isError'] !== 'boolean') {
    throw new ProtocolError('Host action isError must be boolean.');
  }
  return value as HostActionResult;
}

export function parseReadResourceResult(value: JsonValue): ReadResourceResult {
  if (!isJsonObject(value) || !Array.isArray(value['contents'])) {
    throw new ProtocolError('Resource result must contain a contents array.');
  }
  const contents = value['contents'].map((content) => {
    if (!isJsonObject(content)) throw new ProtocolError('Resource result contains invalid content.');
    return content;
  });
  return { contents };
}

export function mergeHostContext(current: HostContext | undefined, patch: HostContext): HostContext {
  // The wire type is Partial<HostContext>, not DeepPartial<HostContext>:
  // preserve omitted top-level fields and replace any top-level field the host
  // explicitly supplied. This also lets a host revoke stale style variables.
  return { ...current, ...patch };
}
