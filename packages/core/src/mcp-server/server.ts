import { CATALOG_TOOLS, callTool, type JsonObject, type ToolDefinition, type ToolOutcome } from './tools.js';
import { listResources, readResource, type ResourceContents, type ResourceDescriptor } from './resources.js';
import { MCP_PROMPTS, renderPrompt, type PromptDefinition } from './prompts.js';
import type { CatalogSource } from './source.js';
import { oversizedArguments } from './validation.js';

/**
 * A read-only Model Context Protocol server over the installed catalog.
 *
 * Written against the wire directly, with no MCP SDK: this repository ships no
 * `@modelcontextprotocol` dependency and adding one would put a second, larger
 * protocol runtime inside a package whose whole boundary discipline (P2, see
 * docs/mcp-apps/architecture.md) is that no SDK type crosses into it. The
 * surface answered here is small and entirely read-only — six methods, five
 * tools, four resource shapes — so the SDK would be carried for its transport
 * alone, and the transport is newline-delimited JSON on stdio.
 *
 * `handle` is a pure function of one parsed message: the transport in
 * `stdio.ts` owns the bytes, this file owns the protocol, and a test can drive
 * every method without a process. A notification returns `null` — JSON-RPC
 * forbids answering one, including with an error.
 */

/**
 * The base-protocol revision this server speaks. Kept separate from
 * `MCP_APPS_PROTOCOL_VERSION` in `@ahling_dev/agent-ui-mcp-apps`, which is the
 * date of the MCP APPS extension, not of the base protocol: the two version
 * independently and conflating them would make an extension revision look like
 * a base-protocol one.
 */
export const CATALOG_MCP_PROTOCOL_VERSION = '2025-06-18';

export const SUPPORTED_MCP_PROTOCOL_VERSIONS: readonly string[] = [CATALOG_MCP_PROTOCOL_VERSION];

/**
 * Renamed from `agent-ui-kit-catalog` for U-166: the server outgrew "the
 * read-only catalog reader" the moment it gained recipes, scaffolding,
 * validation, theming and embed tools. The bin gains the matching name
 * (`agent-ui-kit-mcp`) and keeps the old one as an alias; this identifier
 * has no installed alias to preserve, so it moves outright.
 */
export const CATALOG_MCP_SERVER_NAME = 'agent-ui-kit';

export const JSON_RPC_ERROR = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const;

export type JsonRpcId = string | number | null;

export interface JsonRpcResponse {
  readonly jsonrpc: '2.0';
  readonly id: JsonRpcId;
  readonly result?: JsonObject;
  readonly error?: { readonly code: number; readonly message: string };
}

export interface CatalogMcpServer {
  /**
   * Answers one already-parsed message. `null` means "this was a
   * notification". Almost every method answers synchronously; `tools/call`
   * answers a `Promise` only for the one or two tools that genuinely need to
   * await something (a lazily-loaded built module, a dynamic import of a
   * package that may not be installed) — every other call keeps returning its
   * response directly, so a caller that only ever exercises the synchronous
   * tools sees no behavior change at all.
   */
  readonly handle: (message: unknown) => JsonRpcResponse | Promise<JsonRpcResponse> | null;
  /** Answers one line of newline-delimited JSON, reporting a parse failure on the wire. */
  readonly handleLine: (line: string) => JsonRpcResponse | Promise<JsonRpcResponse> | null;
}

function ok(id: JsonRpcId, result: JsonObject): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function fail(id: JsonRpcId, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function paramsOf(message: Record<string, unknown>): JsonObject {
  const params = message['params'];
  return typeof params === 'object' && params !== null && !Array.isArray(params)
    ? (params as JsonObject)
    : {};
}

const INSTRUCTIONS = [
  'Read-only access to the Agent UI Kit component catalog installed beside this server.',
  'Start with search_components for a plain-language intent, or list_components to see everything.',
  'Then get_component_schema for the contract and get_component_examples for props that were actually rendered.',
  'get_tokens returns the --aui-* contract; import @ahling_dev/agent-ui-tokens/root.css once before any component.',
].join(' ');

/**
 * What a host package adds to the catalog server: its own tools, resources and
 * prompts, answered beside the catalog's on one connection. The catalog wins a
 * name collision, so an extension can add to the read-only surface but never
 * replace a part of it.
 */
export interface CatalogMcpExtension {
  readonly tools: readonly (ToolDefinition & { readonly _meta?: JsonObject; readonly annotations?: JsonObject })[];
  readonly callTool: (name: string, args: JsonObject) => ToolOutcome | Promise<ToolOutcome>;
  readonly listResources?: () => readonly (ResourceDescriptor & { readonly _meta?: JsonObject })[];
  readonly readResource?: (uri: string) => (ResourceContents & { readonly _meta?: JsonObject }) | undefined;
  readonly prompts?: readonly PromptDefinition[];
  readonly renderPrompt?: (name: string, args: JsonObject) => JsonObject | undefined;
  /** Appended to the catalog's own instructions at `initialize`. */
  readonly instructions?: string;
  /** Told what a client says about itself when it connects, such as the protocol extensions it supports. */
  readonly onInitialize?: (params: JsonObject) => void;
}

/**
 * `source` may be a function when what the server answers from can change while
 * it runs, as it does once a host lists saved recipes beside the shipped ones.
 */
export function createCatalogMcpServer(
  source: CatalogSource | (() => CatalogSource),
  extension?: CatalogMcpExtension,
): CatalogMcpServer {
  const currentSource = typeof source === 'function' ? source : () => source;
  const catalogToolNames = new Set(CATALOG_TOOLS.map((tool) => tool.name));
  const extensionTools = (extension?.tools ?? []).filter((tool) => !catalogToolNames.has(tool.name));
  const extensionToolNames = new Set(extensionTools.map((tool) => tool.name));
  const prompts = [...MCP_PROMPTS, ...(extension?.prompts ?? [])];

  function initialize(id: JsonRpcId, params: JsonObject): JsonRpcResponse {
    extension?.onInitialize?.(params);
    const requested = params['protocolVersion'];
    // The spec's rule for a version we do not know: answer with one we do,
    // and let the client decide whether it can live with that.
    const agreed =
      typeof requested === 'string' && SUPPORTED_MCP_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : CATALOG_MCP_PROTOCOL_VERSION;
    return ok(id, {
      protocolVersion: agreed,
      capabilities: {
        // Both false and stated: the catalog is a build artifact frozen inside
        // the installed tarball, so nothing it serves can change while the
        // process lives. A client that sees `listChanged` absent has to guess.
        tools: { listChanged: false },
        resources: { listChanged: false, subscribe: false },
        prompts: { listChanged: false },
      },
      serverInfo: {
        name: CATALOG_MCP_SERVER_NAME,
        title: 'Agent UI Kit catalog',
        version: currentSource().catalog.packageVersion,
      },
      instructions: extension?.instructions ? `${INSTRUCTIONS} ${extension.instructions}` : INSTRUCTIONS,
    });
  }

  function toolCallResponse(id: JsonRpcId, outcome: Awaited<ReturnType<typeof callTool>>): JsonRpcResponse {
    if (!outcome.ok && outcome.invalidParams) {
      return fail(id, JSON_RPC_ERROR.invalidParams, outcome.message);
    }
    if (!outcome.ok) {
      return ok(id, { content: [{ type: 'text', text: outcome.message }], isError: true });
    }
    return ok(id, {
      content: [{ type: 'text', text: JSON.stringify(outcome.payload, null, 2) }],
      structuredContent: outcome.payload,
    });
  }

  function toolsCall(id: JsonRpcId, params: JsonObject): JsonRpcResponse | Promise<JsonRpcResponse> {
    const name = params['name'];
    if (typeof name !== 'string') {
      return fail(id, JSON_RPC_ERROR.invalidParams, 'tools/call requires a string "name".');
    }
    const rawArguments = params['arguments'];
    const args: JsonObject =
      typeof rawArguments === 'object' && rawArguments !== null && !Array.isArray(rawArguments)
        ? (rawArguments as JsonObject)
        : {};

    const outcome = extension && extensionToolNames.has(name)
      ? oversizedArguments(args) ?? extension.callTool(name, args)
      : callTool(currentSource(), name, args);
    if (outcome instanceof Promise) return outcome.then((resolved) => toolCallResponse(id, resolved));
    return toolCallResponse(id, outcome);
  }

  function promptsGet(id: JsonRpcId, params: JsonObject): JsonRpcResponse {
    const name = params['name'];
    if (typeof name !== 'string') {
      return fail(id, JSON_RPC_ERROR.invalidParams, 'prompts/get requires a string "name".');
    }
    const rawArguments = params['arguments'];
    const args: JsonObject =
      typeof rawArguments === 'object' && rawArguments !== null && !Array.isArray(rawArguments)
        ? (rawArguments as JsonObject)
        : {};
    const rendered = renderPrompt(name, args) ?? extension?.renderPrompt?.(name, args);
    if (!rendered) {
      return fail(
        id,
        JSON_RPC_ERROR.invalidParams,
        `No prompt named "${name}". Available: ${prompts.map((prompt) => prompt.name).join(', ')}.`,
      );
    }
    return ok(id, rendered);
  }

  function resourcesRead(id: JsonRpcId, params: JsonObject): JsonRpcResponse {
    const uri = params['uri'];
    if (typeof uri !== 'string') {
      return fail(id, JSON_RPC_ERROR.invalidParams, 'resources/read requires a string "uri".');
    }
    const contents = readResource(currentSource(), uri) ?? extension?.readResource?.(uri);
    if (!contents) {
      return fail(id, JSON_RPC_ERROR.invalidParams, `No resource is published at "${uri}".`);
    }
    return ok(id, { contents: [contents] });
  }

  function answer(id: JsonRpcId, method: string, params: JsonObject): JsonRpcResponse | Promise<JsonRpcResponse> {
    if (method === 'initialize') return initialize(id, params);
    if (method === 'ping') return ok(id, {});
    if (method === 'tools/list') return ok(id, { tools: [...CATALOG_TOOLS, ...extensionTools] });
    if (method === 'tools/call') return toolsCall(id, params);
    if (method === 'resources/list') return ok(id, { resources: [...listResources(currentSource()), ...(extension?.listResources?.() ?? [])] });
    if (method === 'resources/read') return resourcesRead(id, params);
    if (method === 'resources/templates/list') return ok(id, { resourceTemplates: [] });
    if (method === 'prompts/list') return ok(id, { prompts });
    if (method === 'prompts/get') return promptsGet(id, params);
    return fail(id, JSON_RPC_ERROR.methodNotFound, `Method "${method}" is not implemented.`);
  }

  function handle(message: unknown): JsonRpcResponse | Promise<JsonRpcResponse> | null {
    if (Array.isArray(message)) {
      // Batching was removed from the protocol at 2025-06-18. Refusing it is
      // clearer than half-answering it.
      return fail(null, JSON_RPC_ERROR.invalidRequest, 'JSON-RPC batches are not supported.');
    }
    if (typeof message !== 'object' || message === null) {
      return fail(null, JSON_RPC_ERROR.invalidRequest, 'A JSON-RPC message must be an object.');
    }
    const record = message as Record<string, unknown>;
    const method = record['method'];
    const rawId = record['id'];
    const isNotification =
      !('id' in record) ||
      rawId === undefined ||
      (typeof rawId !== 'string' && typeof rawId !== 'number' && rawId !== null);
    const id: JsonRpcId = isNotification ? null : (rawId as JsonRpcId);

    if (record['jsonrpc'] !== '2.0' || typeof method !== 'string') {
      // A malformed notification is still a notification: answering it would
      // put an unsolicited response on a stream the client is not reading for
      // one.
      return isNotification
        ? null
        : fail(id, JSON_RPC_ERROR.invalidRequest, 'Expected jsonrpc "2.0" and a string "method".');
    }

    // notifications/initialized, notifications/cancelled and anything else a
    // client announces: acknowledged by doing nothing, which is the protocol's
    // own answer for a notification.
    if (isNotification) return null;

    return answer(id, method, paramsOf(record));
  }

  function handleLine(line: string): JsonRpcResponse | Promise<JsonRpcResponse> | null {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return fail(null, JSON_RPC_ERROR.parse, 'Message was not valid JSON.');
    }
    return handle(parsed);
  }

  return { handle, handleLine };
}
