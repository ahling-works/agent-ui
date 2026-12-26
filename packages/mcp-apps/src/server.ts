import { cloneJsonObject, isJsonObject } from './protocol.js';
import {
  MCP_APPS_EXTENSION_ID,
  MCP_APP_MIME_TYPE,
  ProtocolError,
  type JsonObject,
  type ResourceCsp,
  type SandboxPermissions,
} from './types.js';

export type ToolVisibility = 'model' | 'app';
export type SandboxPermissionName = 'camera' | 'microphone' | 'geolocation' | 'clipboardWrite';

export type UiResourceMetadata = {
  readonly csp?: ResourceCsp;
  readonly permissions?: SandboxPermissions;
  readonly domain?: string;
  readonly prefersBorder?: boolean;
};

export type UiResourceDescriptor = {
  readonly uri: string;
  readonly name: string;
  readonly description?: string;
  readonly mimeType: typeof MCP_APP_MIME_TYPE;
  readonly _meta?: { readonly ui: UiResourceMetadata };
};

export type UiResourceContent = {
  readonly uri: string;
  readonly mimeType: typeof MCP_APP_MIME_TYPE;
  readonly text?: string;
  readonly blob?: string;
  readonly _meta?: { readonly ui: UiResourceMetadata };
};

export type CreateUiResourceOptions = {
  readonly uri: string;
  readonly name: string;
  readonly description?: string;
  readonly text?: string;
  readonly blob?: string;
  readonly csp?: ResourceCsp;
  readonly permissions?: SandboxPermissions;
  readonly domain?: string;
  readonly prefersBorder?: boolean;
};

export type UiToolMetadata = {
  readonly resourceUri?: string;
  readonly visibility?: readonly ToolVisibility[];
};

export type McpAppsExtensionCapability = {
  readonly mimeTypes: readonly string[];
  readonly features?: readonly string[];
  readonly sandboxPolicies?: readonly string[];
};

function assertBoundedString(value: unknown, name: string, maximum = 2_000_000): asserts value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > maximum) {
    throw new ProtocolError(`${name} must be a non-empty string no longer than ${maximum} characters.`);
  }
}

export function validateUiUri(uri: unknown): string {
  assertBoundedString(uri, 'UI resource URI', 2_048);
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch (error) {
    throw new ProtocolError('UI resource URI is not a valid URL.', { cause: error });
  }
  if (parsed.protocol !== 'ui:' || !parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new ProtocolError('UI resource URI must use ui:// with a host and no credentials, query, or fragment.');
  }
  return uri;
}

function validateOrigin(
  raw: unknown,
  field: keyof ResourceCsp,
  allowWebSocket: boolean,
): string {
  assertBoundedString(raw, `CSP ${field} entry`, 2_048);
  const wildcard = /^(https?|wss?):\/\/\*\.([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::([1-9][0-9]{0,4}))?$/iu.exec(raw);
  if (wildcard) {
    const scheme = wildcard[1]?.toLowerCase();
    if (!allowWebSocket && scheme !== 'http' && scheme !== 'https') {
      throw new ProtocolError(`${field} does not allow WebSocket origins.`);
    }
    const host = wildcard[2] ?? '';
    if (!host.includes('.') || host.includes('..')) {
      throw new ProtocolError(`${field} wildcard must cover subdomains of a concrete domain.`);
    }
    return raw;
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch (error) {
    throw new ProtocolError(`${field} contains an invalid origin.`, { cause: error });
  }
  const allowedProtocols = allowWebSocket
    ? new Set(['http:', 'https:', 'ws:', 'wss:'])
    : new Set(['http:', 'https:']);
  if (
    !allowedProtocols.has(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    raw.endsWith('/')
  ) {
    throw new ProtocolError(`${field} entries must be bare HTTP(S)${allowWebSocket ? ' or WS(S)' : ''} origins.`);
  }
  return raw;
}

function validateDomainList(
  value: unknown,
  field: keyof ResourceCsp,
  allowWebSocket: boolean,
): readonly string[] {
  if (!Array.isArray(value) || value.length > 64) {
    throw new ProtocolError(`${field} must be an array of at most 64 origins.`);
  }
  return [...new Set(value.map((entry) => validateOrigin(entry, field, allowWebSocket)))];
}

export function validateResourceCsp(value: unknown): ResourceCsp {
  if (value === undefined) return {};
  const record = cloneJsonObject(value);
  const allowed = new Set(['connectDomains', 'resourceDomains', 'frameDomains', 'baseUriDomains']);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) throw new ProtocolError(`Unknown MCP Apps CSP field: ${key}.`);
  }
  const output: {
    connectDomains?: readonly string[];
    resourceDomains?: readonly string[];
    frameDomains?: readonly string[];
    baseUriDomains?: readonly string[];
  } = {};
  for (const field of allowed as Set<keyof ResourceCsp>) {
    if (record[field] !== undefined) {
      output[field] = validateDomainList(record[field], field, field === 'connectDomains');
    }
  }
  return output;
}

export function validatePermissions(value: unknown): SandboxPermissions {
  if (value === undefined) return {};
  const record = cloneJsonObject(value);
  const allowed = new Set<SandboxPermissionName>([
    'camera',
    'microphone',
    'geolocation',
    'clipboardWrite',
  ]);
  const output: {
    camera?: Record<string, never>;
    microphone?: Record<string, never>;
    geolocation?: Record<string, never>;
    clipboardWrite?: Record<string, never>;
  } = {};
  for (const [key, permission] of Object.entries(record)) {
    if (!allowed.has(key as SandboxPermissionName)) {
      throw new ProtocolError(`Unknown MCP Apps sandbox permission: ${key}.`);
    }
    if (!isJsonObject(permission) || Object.keys(permission).length !== 0) {
      throw new ProtocolError(`Sandbox permission ${key} must use the spec's empty-object marker.`);
    }
    output[key as SandboxPermissionName] = {};
  }
  return output;
}

function validateDedicatedDomain(value: unknown): string {
  assertBoundedString(value, 'Dedicated sandbox domain', 253);
  if (
    !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu.test(value)
  ) {
    throw new ProtocolError('Dedicated sandbox domain must be a hostname, not a URL or wildcard.');
  }
  return value;
}

function buildMetadata(options: CreateUiResourceOptions): UiResourceMetadata | undefined {
  const metadata: {
    csp?: ResourceCsp;
    permissions?: SandboxPermissions;
    domain?: string;
    prefersBorder?: boolean;
  } = {};
  if (options.csp !== undefined) metadata.csp = validateResourceCsp(options.csp);
  if (options.permissions !== undefined) metadata.permissions = validatePermissions(options.permissions);
  if (options.domain !== undefined) metadata.domain = validateDedicatedDomain(options.domain);
  if (options.prefersBorder !== undefined) {
    if (typeof options.prefersBorder !== 'boolean') throw new ProtocolError('prefersBorder must be boolean.');
    metadata.prefersBorder = options.prefersBorder;
  }
  return Object.keys(metadata).length > 0 ? metadata : undefined;
}

function assertHtml5Document(value: string): void {
  if (!/<(?:!doctype\s+html|html)(?:\s|>)/iu.test(value.slice(0, 1_024))) {
    throw new ProtocolError('UI resource must be an HTML5 document.');
  }
}

function decodeBase64Html(value: string): string {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(value)) {
    throw new ProtocolError('UI resource blob must be valid base64.');
  }
  try {
    const binary = globalThis.atob(value);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (error) {
    throw new ProtocolError('UI resource blob must be valid base64-encoded UTF-8.', { cause: error });
  }
}

/** Create matching resources/list and resources/read records for one MCP App. */
export function createUiResource(options: CreateUiResourceOptions): {
  readonly resource: UiResourceDescriptor;
  readonly content: UiResourceContent;
} {
  const uri = validateUiUri(options.uri);
  assertBoundedString(options.name, 'UI resource name', 256);
  if (options.description !== undefined) assertBoundedString(options.description, 'UI resource description', 4_096);
  const hasText = options.text !== undefined;
  const hasBlob = options.blob !== undefined;
  if (hasText === hasBlob) throw new ProtocolError('Provide exactly one of text or blob for a UI resource.');
  if (hasText) {
    assertBoundedString(options.text, 'UI resource HTML');
    assertHtml5Document(options.text);
  }
  if (hasBlob) {
    assertBoundedString(options.blob, 'UI resource blob');
    assertHtml5Document(decodeBase64Html(options.blob));
  }

  const metadata = buildMetadata(options);
  const resource: {
    uri: string;
    name: string;
    description?: string;
    mimeType: typeof MCP_APP_MIME_TYPE;
    _meta?: { ui: UiResourceMetadata };
  } = { uri, name: options.name, mimeType: MCP_APP_MIME_TYPE };
  if (options.description !== undefined) resource.description = options.description;
  if (metadata) resource._meta = { ui: metadata };

  const content: {
    uri: string;
    mimeType: typeof MCP_APP_MIME_TYPE;
    text?: string;
    blob?: string;
    _meta?: { ui: UiResourceMetadata };
  } = { uri, mimeType: MCP_APP_MIME_TYPE };
  if (options.text !== undefined) content.text = options.text;
  if (options.blob !== undefined) content.blob = options.blob;
  if (metadata) content._meta = { ui: metadata };
  return { resource, content };
}

/** Resolve a tool's UI resource, including the legacy flat metadata key. */
export function getToolUiResourceUri(tool: { readonly _meta?: unknown }): string | undefined {
  if (tool._meta === undefined) return undefined;
  const meta = cloneJsonObject(tool._meta);
  const ui = meta['ui'];
  const nested = isJsonObject(ui) ? ui['resourceUri'] : undefined;
  if (nested !== undefined) return validateUiUri(nested);
  return Object.hasOwn(meta, 'ui/resourceUri') ? validateUiUri(meta['ui/resourceUri']) : undefined;
}

export type UiToolMetadataOptions = {
  /**
   * Also write the flat `ui/resourceUri` key that hosts built before the
   * nested `ui` object read. Needs a `resourceUri`.
   */
  readonly legacyResourceUriKey?: boolean;
};

export function createUiToolMetadata(
  resourceUri?: string,
  visibility?: readonly ToolVisibility[],
  options: UiToolMetadataOptions = {},
): { readonly ui: UiToolMetadata; readonly 'ui/resourceUri'?: string } {
  const ui: { resourceUri?: string; visibility?: readonly ToolVisibility[] } = {};
  if (resourceUri !== undefined) ui.resourceUri = validateUiUri(resourceUri);
  if (visibility !== undefined) {
    if (
      !Array.isArray(visibility) ||
      visibility.length === 0 ||
      visibility.some((entry) => entry !== 'model' && entry !== 'app')
    ) {
      throw new ProtocolError('Tool visibility must contain model and/or app.');
    }
    ui.visibility = [...new Set(visibility)];
  }
  if (Object.keys(ui).length === 0) throw new ProtocolError('UI tool metadata must declare a resource or visibility.');
  if (options.legacyResourceUriKey !== true) return { ui };
  if (ui.resourceUri === undefined) throw new ProtocolError('The legacy ui/resourceUri key needs a resource URI.');
  return { ui, 'ui/resourceUri': ui.resourceUri };
}

export function withUiToolMetadata<T extends { readonly _meta?: JsonObject }>(
  tool: T,
  resourceUri?: string,
  visibility?: readonly ToolVisibility[],
): T & { readonly _meta: JsonObject & { readonly ui: UiToolMetadata } } {
  const safeTool = cloneJsonObject(tool);
  const existingMeta = safeTool['_meta'];
  const existing = existingMeta === undefined ? {} : cloneJsonObject(existingMeta);
  const metadata = createUiToolMetadata(resourceUri, visibility);
  return {
    ...safeTool,
    _meta: { ...existing, ui: metadata.ui } as JsonObject & { readonly ui: UiToolMetadata },
  } as unknown as T & { readonly _meta: JsonObject & { readonly ui: UiToolMetadata } };
}

export function createMcpAppsClientCapabilities(): JsonObject {
  return {
    extensions: {
      [MCP_APPS_EXTENSION_ID]: { mimeTypes: [MCP_APP_MIME_TYPE] },
    },
  };
}

export function getMcpAppsCapability(capabilities: unknown): McpAppsExtensionCapability | null {
  try {
    const root = cloneJsonObject(capabilities);
    const extensions = root['extensions'];
    if (!isJsonObject(extensions)) return null;
    const extension = extensions[MCP_APPS_EXTENSION_ID];
    if (!isJsonObject(extension) || !Array.isArray(extension['mimeTypes'])) return null;
    const mimeTypes = extension['mimeTypes'];
    if (mimeTypes.some((entry) => typeof entry !== 'string')) return null;
    const output: {
      mimeTypes: readonly string[];
      features?: readonly string[];
      sandboxPolicies?: readonly string[];
    } = { mimeTypes: mimeTypes as string[] };
    for (const key of ['features', 'sandboxPolicies'] as const) {
      const value = extension[key];
      if (Array.isArray(value) && value.every((entry) => typeof entry === 'string')) {
        output[key] = value as string[];
      }
    }
    return output;
  } catch {
    return null;
  }
}

export function supportsMcpApps(capabilities: unknown): boolean {
  return getMcpAppsCapability(capabilities)?.mimeTypes.includes(MCP_APP_MIME_TYPE) ?? false;
}

/**
 * Host-side choices about the CSP that the resource itself cannot make.
 *
 * These are never read from the resource's `_meta.ui.csp`: a server cannot
 * widen its own policy past what the spec allows. Only the host opts in.
 */
export type McpAppCspOptions = {
  /**
   * Adds `data:` to `font-src`, so a view can bundle its fonts inline
   * (`@font-face { src: url(data:font/woff2;base64,...) }`) without
   * declaring a remote resource domain. Off by default.
   */
  readonly allowDataFonts?: boolean;
};

/** Build the restrictive host CSP required by the stable MCP Apps spec. */
export function buildMcpAppCsp(value?: ResourceCsp, options: McpAppCspOptions = {}): string {
  const csp = value === undefined ? undefined : validateResourceCsp(value);
  const resources = csp?.resourceDomains ?? [];
  const connect = csp?.connectDomains?.length
    ? ["'self'", ...csp.connectDomains]
    : ["'none'"];
  const frame = csp?.frameDomains?.length ? csp.frameDomains : ["'none'"];
  const base = csp?.baseUriDomains?.length ? csp.baseUriDomains : ["'self'"];
  return [
    "default-src 'none'",
    `script-src 'self' 'unsafe-inline' ${resources.join(' ')}`.trim(),
    `style-src 'self' 'unsafe-inline' ${resources.join(' ')}`.trim(),
    `img-src 'self' data: ${resources.join(' ')}`.trim(),
    `media-src 'self' data: ${resources.join(' ')}`.trim(),
    `font-src 'self' ${options.allowDataFonts === true ? 'data: ' : ''}${resources.join(' ')}`.trim(),
    `connect-src ${connect.join(' ')}`,
    `frame-src ${frame.join(' ')}`,
    "object-src 'none'",
    `base-uri ${base.join(' ')}`,
  ].join('; ');
}

export function buildIframeAllow(value?: SandboxPermissions): string {
  const permissions = validatePermissions(value);
  const names: string[] = [];
  if (permissions.camera) names.push('camera');
  if (permissions.microphone) names.push('microphone');
  if (permissions.geolocation) names.push('geolocation');
  if (permissions.clipboardWrite) names.push('clipboard-write');
  return names.join('; ');
}
