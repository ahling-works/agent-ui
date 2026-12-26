import {
  assertTimeout,
  normalizeContent,
  safeExternalUrl,
  validateContentBlock,
  validateToolName,
} from './wire-validation.js';
import { readMcpMessage } from './message-intake.js';
import {
  cloneJsonObject,
  cloneJsonValue,
  isJsonObject,
  mergeHostContext,
  parseCallToolResult,
  parseDisplayMode,
  parseHostContext,
  parseHostActionResult,
  parseInitializeResult,
  parseReadResourceResult,
  type JsonRpcFailure,
  type JsonRpcRequest,
  type JsonRpcSuccess,
  type ProtocolLimits,
} from './protocol.js';
import {
  compileJsonSchema,
  type InferAppToolArguments,
  type JsonSchemaValidator,
  type ReadonlyJsonObject,
} from './json-schema.js';
import {
  CapabilityUnavailableError,
  DisconnectedError,
  MCP_APPS_PROTOCOL_VERSION,
  ProtocolError,
  RequestTimeoutError,
  RpcError,
  type AppCapabilities,
  type AppEventMap,
  type AppInfo,
  type AppTool,
  type AppToolCallContext,
  type AppToolDefinition,
  type AppToolDiagnostic,
  type CallToolResult,
  type ContentBlock,
  type DisplayMode,
  type HostContext,
  type HostActionResult,
  type InitializeResult,
  type JsonObject,
  type JsonValue,
  type ReadResourceResult,
  type RequestId,
  type SamplingResult,
} from './types.js';

export type PostMessageTarget = {
  postMessage(message: unknown, targetOrigin: string): void;
};

export type MessageEventLike = {
  readonly data: unknown;
  readonly source: unknown;
  readonly origin: string;
};

export type MessageEventSource = {
  addEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEventLike) => void): void;
};

export type BridgeOptions = {
  readonly target: PostMessageTarget;
  readonly source: MessageEventSource;
  readonly appInfo: AppInfo;
  readonly appCapabilities?: AppCapabilities;
  /** Defaults to target; every inbound MessageEvent.source must match exactly. */
  readonly expectedSource?: unknown;
  readonly allowedOrigins?: readonly string[] | ((origin: string) => boolean);
  /** `*` is required when the sandbox proxy's origin is unknown. */
  readonly targetOrigin?: string;
  readonly requestTimeoutMs?: number;
  readonly initializeTimeoutMs?: number;
  /** Maximum app-tool handlers running at once. Defaults to 4. */
  readonly maxConcurrentAppToolCalls?: number;
  /** Maximum app-tool calls waiting for a handler slot. Defaults to 32. */
  readonly maxQueuedAppToolCalls?: number;
  /** Per-call app-tool handler budget. Defaults to `requestTimeoutMs`. */
  readonly appToolTimeoutMs?: number;
  readonly protocolLimits?: ProtocolLimits;
  readonly onTeardown?: (reason: string) => void | Promise<void>;
};

export type BridgeRequestOptions = {
  /** Aborts the local request and asks the host to cancel a pending tool call. */
  readonly signal?: AbortSignal;
  /** Budget for this one tool call, in place of `requestTimeoutMs`; past it the host is asked to cancel. Read by `callTool` only. */
  readonly timeoutMs?: number;
};

/** A person may have to approve the request, and then a model has to write the answer. */
const SAMPLING_TIMEOUT_MS = 120_000;

type PendingRequest = {
  readonly method: string;
  readonly cleanup: () => void;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly parse: (value: JsonValue) => unknown;
};

export type BridgeState = 'idle' | 'connecting' | 'connected' | 'tearing-down' | 'destroyed';

const EMPTY_RESULT = (value: JsonValue): undefined => {
  if (!isJsonObject(value)) throw new ProtocolError('Expected an empty result object.');
  if (Object.keys(value).some((key) => key !== '_meta') ||
    (value['_meta'] !== undefined && !isJsonObject(value['_meta']))) {
    throw new ProtocolError('Empty result may contain only object _meta.');
  }
  return undefined;
};
/** MCP `notifications/message` severity levels (RFC 5424 order). */
export type LogLevel =
  | 'debug'
  | 'info'
  | 'notice'
  | 'warning'
  | 'error'
  | 'critical'
  | 'alert'
  | 'emergency';
const LOG_LEVELS: ReadonlySet<LogLevel> = new Set<LogLevel>([
  'debug', 'info', 'notice', 'warning', 'error', 'critical', 'alert', 'emergency',
]);
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;
const NOT_INITIALIZED = -32002;
const APP_TOOL_CAPACITY_EXHAUSTED = -32000;
/** Implementation-defined JSON-RPC code reserved here for an app-tool handler budget. */
const APP_TOOL_TIMED_OUT = -32001;
const MAX_ABANDONED_REQUEST_IDS = 128;

type RegisteredAppTool = {
  readonly tool: AppTool;
  readonly validateInput: JsonSchemaValidator;
  readonly validateOutput?: JsonSchemaValidator;
};

type AppToolCall = {
  readonly request: JsonRpcRequest;
  readonly name: string;
  readonly arguments: JsonObject;
  readonly registered: RegisteredAppTool;
  readonly generation: number;
  readonly controller: AbortController;
  timer: ReturnType<typeof setTimeout> | undefined;
};

/**
 * App-tool registration whose handler argument is inferred from `inputSchema`.
 * A schema literal narrowed with `as const` types the handler; anything else keeps
 * the untyped `JsonObject` argument, so existing registrations stay valid.
 */
export type TypedAppTool<TSchema extends ReadonlyJsonObject> = {
  readonly name: string;
  readonly description?: string;
  readonly inputSchema: TSchema;
  readonly outputSchema?: ReadonlyJsonObject;
  readonly annotations?: ReadonlyJsonObject;
  readonly handler: (
    arguments_: InferAppToolArguments<TSchema>,
    context?: AppToolCallContext,
  ) => CallToolResult | Promise<CallToolResult>;
};

function assertAppInfo(info: AppInfo): AppInfo {
  if (
    typeof info.name !== 'string' ||
    info.name.length === 0 ||
    info.name.length > 256 ||
    typeof info.version !== 'string' ||
    info.version.length === 0 ||
    info.version.length > 128
  ) {
    throw new ProtocolError('appInfo requires bounded, non-empty name and version strings.');
  }
  return { name: info.name, version: info.version };
}

function normalizeCapabilities(value: AppCapabilities | undefined): AppCapabilities {
  if (value === undefined) return { availableDisplayModes: ['inline'] };
  const output: {
    experimental?: JsonObject;
    tools?: { listChanged?: boolean };
    availableDisplayModes?: readonly DisplayMode[];
  } = {};
  if (value.experimental !== undefined) output.experimental = cloneJsonObject(value.experimental);
  if (value.tools !== undefined) {
    if (value.tools.listChanged !== undefined && typeof value.tools.listChanged !== 'boolean') {
      throw new ProtocolError('appCapabilities.tools.listChanged must be boolean.');
    }
    output.tools = value.tools.listChanged === undefined ? {} : { listChanged: value.tools.listChanged };
  }
  if (value.availableDisplayModes !== undefined) {
    if (
      !Array.isArray(value.availableDisplayModes) ||
      value.availableDisplayModes.length === 0 ||
      value.availableDisplayModes.some(
        (mode) => mode !== 'inline' && mode !== 'fullscreen' && mode !== 'pip',
      )
    ) {
      throw new ProtocolError('availableDisplayModes contains an unsupported mode.');
    }
    output.availableDisplayModes = [...new Set(value.availableDisplayModes)];
  } else {
    output.availableDisplayModes = ['inline'];
  }
  return output;
}

function assertIntegerLimit(
  value: number | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
  label: string,
): number {
  const limit = value ?? fallback;
  if (!Number.isSafeInteger(limit) || limit < minimum || limit > maximum) {
    throw new ProtocolError(`${label} must be an integer between ${minimum} and ${maximum}.`);
  }
  return limit;
}

function requestKey(id: RequestId): string {
  return `${typeof id}:${String(id)}`;
}

function abortError(signal: AbortSignal | undefined): Error {
  const reason: unknown = signal?.reason;
  return reason instanceof Error ? reason : new DOMException('MCP Apps request was aborted.', 'AbortError');
}

function serializeCapabilities(capabilities: AppCapabilities): JsonObject {
  const output: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>;
  if (capabilities.experimental) output['experimental'] = capabilities.experimental;
  if (capabilities.tools) {
    output['tools'] = capabilities.tools.listChanged === undefined
      ? {}
      : { listChanged: capabilities.tools.listChanged };
  }
  if (capabilities.availableDisplayModes) {
    output['availableDisplayModes'] = [...capabilities.availableDisplayModes];
  }
  return output;
}

/**
 * View-side MCP Apps client and app-tool server over authenticated postMessage.
 * It is UI-framework agnostic and does not touch global window/document state.
 */
export class McpAppBridge {
  readonly #options: BridgeOptions;
  readonly #appInfo: AppInfo;
  #appCapabilities: AppCapabilities;
  readonly #expectedSource: unknown;
  readonly #requestTimeoutMs: number;
  readonly #initializeTimeoutMs: number;
  readonly #maxConcurrentAppToolCalls: number;
  readonly #maxQueuedAppToolCalls: number;
  readonly #appToolTimeoutMs: number;
  readonly #targetOrigin: string;
  readonly #pending = new Map<string, PendingRequest>();
  readonly #abandonedRequests = new Map<string, PendingRequest['parse'] | undefined>();
  readonly #listeners = new Map<keyof AppEventMap, Set<(payload: unknown) => void>>();
  readonly #tools = new Map<string, RegisteredAppTool>();
  readonly #activeAppToolCalls = new Set<AppToolCall>();
  readonly #queuedAppToolCalls: AppToolCall[] = [];
  readonly #handler: (event: MessageEventLike) => void;
  #state: BridgeState = 'idle';
  #listening = false;
  #nextId = 1;
  #connectPromise: Promise<InitializeResult> | undefined;
  #initializeResult: InitializeResult | undefined;
  #hostContext: HostContext | undefined;
  #lastSize: string | undefined;
  #generation = 0;

  constructor(options: BridgeOptions) {
    this.#options = options;
    this.#appInfo = assertAppInfo(options.appInfo);
    this.#appCapabilities = normalizeCapabilities(options.appCapabilities);
    this.#expectedSource = options.expectedSource === undefined ? options.target : options.expectedSource;
    this.#requestTimeoutMs = assertTimeout(options.requestTimeoutMs, 15_000);
    this.#initializeTimeoutMs = assertTimeout(options.initializeTimeoutMs, this.#requestTimeoutMs);
    this.#maxConcurrentAppToolCalls = assertIntegerLimit(
      options.maxConcurrentAppToolCalls,
      4,
      1,
      32,
      'maxConcurrentAppToolCalls',
    );
    this.#maxQueuedAppToolCalls = assertIntegerLimit(
      options.maxQueuedAppToolCalls,
      32,
      0,
      1_024,
      'maxQueuedAppToolCalls',
    );
    this.#appToolTimeoutMs = assertTimeout(options.appToolTimeoutMs, this.#requestTimeoutMs);
    this.#targetOrigin = options.targetOrigin ?? '*';
    if (this.#targetOrigin !== '*') {
      let origin: URL;
      try {
        origin = new URL(this.#targetOrigin);
      } catch (error) {
        throw new ProtocolError('targetOrigin must be * or a valid origin.', { cause: error });
      }
      if (origin.origin !== this.#targetOrigin) {
        throw new ProtocolError('targetOrigin must not contain a path, query, or fragment.');
      }
    }
    this.#handler = (event) => this.#receiveEvent(event);
  }

  get state(): BridgeState {
    return this.#state;
  }

  get initializeResult(): InitializeResult | undefined {
    return this.#initializeResult;
  }

  get hostContext(): HostContext | undefined {
    return this.#hostContext;
  }

  /** Public definitions of the registered app tools, in registration order. */
  get appTools(): readonly AppToolDefinition[] {
    return [...this.#tools.values()].map(({ tool }) => this.#publicDefinition(tool));
  }

  on<K extends keyof AppEventMap>(
    event: K,
    listener: (payload: AppEventMap[K]) => void,
  ): () => void {
    const listeners = this.#listeners.get(event) ?? new Set<(payload: unknown) => void>();
    listeners.add(listener as (payload: unknown) => void);
    this.#listeners.set(event, listeners);
    return () => void listeners.delete(listener as (payload: unknown) => void);
  }

  connect(): Promise<InitializeResult> {
    if (this.#state === 'destroyed') return Promise.reject(new DisconnectedError('Bridge was destroyed.'));
    if (this.#state === 'tearing-down') return Promise.reject(new DisconnectedError('Bridge is tearing down.'));
    if (this.#initializeResult && this.#state === 'connected') return Promise.resolve(this.#initializeResult);
    if (this.#connectPromise) return this.#connectPromise;
    this.#attach();
    this.#state = 'connecting';
    const generation = ++this.#generation;
    const params: JsonObject = {
      appInfo: { ...this.#appInfo },
      appCapabilities: serializeCapabilities(this.#appCapabilities),
      protocolVersion: MCP_APPS_PROTOCOL_VERSION,
    };
    const base = this.#request<InitializeResult>(
      'ui/initialize',
      params,
      parseInitializeResult,
      undefined,
      this.#initializeTimeoutMs,
      true,
    ).then((result) => {
      if (generation !== this.#generation || this.#state !== 'connecting') {
        throw new DisconnectedError('Connection attempt was superseded.');
      }
      this.#initializeResult = result;
      this.#hostContext = result.hostContext;
      this.#state = 'connected';
      this.#notify('ui/notifications/initialized');
      this.#emit('initialized', result);
      if (result.hostContext) this.#emit('hostContextChanged', result.hostContext);
      return result;
    }).catch((error: unknown) => {
      if (generation === this.#generation && this.#state === 'connecting') {
        this.#state = 'idle';
        this.#detach();
      }
      throw error;
    });
    let owned: Promise<InitializeResult>;
    owned = base.finally(() => {
      if (this.#connectPromise === owned) this.#connectPromise = undefined;
    });
    this.#connectPromise = owned;
    return owned;
  }

  disconnect(reason = 'Bridge disconnected.'): void {
    if (this.#state === 'destroyed') return;
    if (this.#state === 'tearing-down') {
      this.#initializeResult = undefined;
      this.#hostContext = undefined;
      this.#lastSize = undefined;
      this.#detach();
      this.#rejectPending(new DisconnectedError(reason));
      this.#cancelAppToolCalls('disconnect');
      return;
    }
    ++this.#generation;
    this.#state = 'idle';
    this.#initializeResult = undefined;
    this.#hostContext = undefined;
    this.#connectPromise = undefined;
    this.#lastSize = undefined;
    this.#detach();
    this.#rejectPending(new DisconnectedError(reason));
    this.#cancelAppToolCalls('disconnect');
  }

  destroy(): void {
    this.disconnect('Bridge destroyed.');
    ++this.#generation;
    this.#state = 'destroyed';
    this.#listeners.clear();
    this.#tools.clear();
  }

  registerAppTool<TSchema extends ReadonlyJsonObject>(tool: TypedAppTool<TSchema>): () => void {
    const name = validateToolName(tool.name);
    if (this.#tools.has(name)) throw new ProtocolError(`App tool is already registered: ${name}.`);
    if (typeof tool.handler !== 'function') throw new ProtocolError('App tool requires a handler function.');
    if (
      tool.description !== undefined &&
      (typeof tool.description !== 'string' || tool.description.length > 4_096)
    ) {
      throw new ProtocolError('App tool description must be a string no longer than 4096 characters.');
    }
    if (!this.#appCapabilities.tools) {
      if (this.#state !== 'idle') throw new CapabilityUnavailableError('appCapabilities.tools');
      this.#appCapabilities = { ...this.#appCapabilities, tools: { listChanged: true } };
    }
    const inputSchema = cloneJsonObject(tool.inputSchema);
    if (inputSchema['type'] !== 'object') {
      throw new ProtocolError(`${name}.inputSchema top-level type must be object.`);
    }
    const validateInput = compileJsonSchema(inputSchema, `${name}.inputSchema`);
    const outputSchema = tool.outputSchema === undefined ? undefined : cloneJsonObject(tool.outputSchema);
    if (outputSchema !== undefined && outputSchema['type'] !== 'object') {
      throw new ProtocolError(`${name}.outputSchema top-level type must be object.`);
    }
    const validateOutput = outputSchema === undefined
      ? undefined
      : compileJsonSchema(outputSchema, `${name}.outputSchema`);
    const normalized: AppTool = {
      name,
      inputSchema,
      handler: tool.handler as AppTool['handler'],
      ...(tool.description === undefined ? {} : { description: tool.description }),
      ...(outputSchema === undefined ? {} : { outputSchema }),
      ...(tool.annotations === undefined ? {} : { annotations: cloneJsonObject(tool.annotations) }),
    };
    this.#tools.set(name, { tool: normalized, validateInput, ...(validateOutput ? { validateOutput } : {}) });
    this.#notifyToolsListChanged();
    return () => {
      if (this.#tools.delete(name)) this.#notifyToolsListChanged();
    };
  }

  /** Drops every registered app tool and advertises the change once. */
  unregisterAllAppTools(): void {
    if (this.#tools.size === 0) return;
    this.#tools.clear();
    this.#notifyToolsListChanged();
  }

  async callTool(name: string, arguments_: JsonObject = {}, options?: BridgeRequestOptions): Promise<CallToolResult> {
    this.#requireConnected();
    if (!this.#initializeResult?.hostCapabilities.serverTools) {
      throw new CapabilityUnavailableError('serverTools');
    }
    return this.#request(
      'tools/call',
      { name: validateToolName(name), arguments: cloneJsonObject(arguments_) },
      parseCallToolResult,
      options?.signal,
      assertTimeout(options?.timeoutMs, this.#requestTimeoutMs),
    );
  }

  async readResource(uri: string, options?: BridgeRequestOptions): Promise<ReadResourceResult> {
    this.#requireConnected();
    if (!this.#initializeResult?.hostCapabilities.serverResources) {
      throw new CapabilityUnavailableError('serverResources');
    }
    if (typeof uri !== 'string' || uri.length === 0 || uri.length > 2_048) {
      throw new ProtocolError('Resource URI must be a bounded non-empty string.');
    }
    return this.#request('resources/read', { uri }, parseReadResourceResult, options?.signal);
  }

  async ping(options?: BridgeRequestOptions): Promise<void> {
    this.#requireConnected();
    await this.#request('ping', {}, EMPTY_RESULT, options?.signal);
  }

  async openLink(url: string, options?: BridgeRequestOptions): Promise<HostActionResult> {
    this.#requireConnected();
    if (!this.#initializeResult?.hostCapabilities.openLinks) {
      throw new CapabilityUnavailableError('openLinks');
    }
    return this.#request('ui/open-link', { url: safeExternalUrl(url) }, parseHostActionResult, options?.signal);
  }

  async sendMessage(content: string | readonly ContentBlock[], options?: BridgeRequestOptions): Promise<HostActionResult> {
    this.#requireConnected();
    const modalities = this.#initializeResult?.hostCapabilities.message;
    if (!modalities) throw new CapabilityUnavailableError('message');
    let blocks: readonly ContentBlock[];
    if (typeof content === 'string') {
      if (content.length === 0 || content.length > 100_000) {
        throw new ProtocolError('Message text must be non-empty and no longer than 100000 characters.');
      }
      blocks = [{ type: 'text', text: content }];
    } else {
      blocks = content;
    }
    const safeContent = normalizeContent(blocks, modalities, 'message');
    return this.#request(
      'ui/message',
      { role: 'user', content: safeContent },
      parseHostActionResult,
      options?.signal,
    );
  }

  async updateModelContext(update: {
    readonly content?: readonly ContentBlock[];
    readonly structuredContent?: JsonObject;
  }, options?: BridgeRequestOptions): Promise<void> {
    this.#requireConnected();
    const modalities = this.#initializeResult?.hostCapabilities.updateModelContext;
    if (!modalities) throw new CapabilityUnavailableError('updateModelContext');
    if (update.content === undefined && update.structuredContent === undefined) {
      throw new ProtocolError('Model context update must include content or structuredContent.');
    }
    const params: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>;
    if (update.content !== undefined) {
      params['content'] = normalizeContent(update.content, modalities, 'updateModelContext');
    }
    if (update.structuredContent !== undefined) {
      if (!modalities.structuredContent) {
        throw new CapabilityUnavailableError('updateModelContext.structuredContent');
      }
      params['structuredContent'] = cloneJsonObject(update.structuredContent);
    }
    await this.#request('ui/update-model-context', params, EMPTY_RESULT, options?.signal);
  }

  async downloadFile(contents: readonly ContentBlock[], options?: BridgeRequestOptions): Promise<HostActionResult> {
    this.#requireConnected();
    if (!this.#initializeResult?.hostCapabilities.downloadFile) {
      throw new CapabilityUnavailableError('downloadFile');
    }
    if (!Array.isArray(contents) || contents.length === 0) {
      throw new ProtocolError('downloadFile contents must be a non-empty array.');
    }
    const safeContents = contents.map((content) => {
      const parsed = cloneJsonObject(content) as ContentBlock;
      if (parsed.type !== 'resource' && parsed.type !== 'resource_link') {
        throw new ProtocolError('downloadFile accepts only resource and resource_link blocks.');
      }
      validateContentBlock(parsed, `downloadFile.${parsed.type}`);
      return parsed;
    });
    return this.#request('ui/download-file', { contents: safeContents }, parseHostActionResult, options?.signal);
  }

  async createSamplingMessage(params: JsonObject, options?: BridgeRequestOptions): Promise<SamplingResult> {
    this.#requireConnected();
    const sampling = this.#initializeResult?.hostCapabilities.sampling;
    if (!sampling) throw new CapabilityUnavailableError('sampling');
    const safeParams = cloneJsonObject(params);
    if (!Array.isArray(safeParams['messages']) || safeParams['messages'].length === 0) {
      throw new ProtocolError('Sampling requires a non-empty messages array.');
    }
    const maxTokens = safeParams['maxTokens'];
    if (typeof maxTokens !== 'number' || !Number.isSafeInteger(maxTokens) || maxTokens <= 0) {
      throw new ProtocolError('Sampling maxTokens must be a positive integer.');
    }
    if (safeParams['tools'] !== undefined && !sampling.tools) {
      throw new CapabilityUnavailableError('sampling.tools');
    }
    return this.#request('sampling/createMessage', safeParams, (value) => {
      if (!isJsonObject(value)) throw new ProtocolError('Sampling response must be an object.');
      return value;
    }, options?.signal, Math.max(this.#requestTimeoutMs, SAMPLING_TIMEOUT_MS));
  }

  async requestDisplayMode(mode: DisplayMode, options?: BridgeRequestOptions): Promise<DisplayMode> {
    this.#requireConnected();
    if (!this.#appCapabilities.availableDisplayModes?.includes(mode)) {
      throw new CapabilityUnavailableError(`app display mode: ${mode}`);
    }
    // Spec, Display Modes: the view MUST check the requested mode against
    // `availableDisplayModes` from host context before requesting it. A host
    // that declared none therefore cannot be asked; the check has nothing to
    // pass. Unknown modes in a host's list were already filtered by the parser.
    if (!this.#hostContext?.availableDisplayModes?.includes(mode)) {
      throw new CapabilityUnavailableError(`host display mode: ${mode}`);
    }
    return this.#request('ui/request-display-mode', { mode }, (value) => {
      if (!isJsonObject(value)) throw new ProtocolError('Display mode response must be an object.');
      const actual = parseDisplayMode(value['mode']);
      if (!actual) throw new ProtocolError('Host returned an invalid display mode.');
      // The reply reports the mode the host applied by the time it sent the message.
      this.#updateHostContext({ displayMode: actual });
      return actual;
    }, options?.signal);
  }

  reportSize(width: number, height: number): void {
    this.#requireConnected();
    if (!Number.isFinite(width) || width < 0 || !Number.isFinite(height) || height < 0) {
      throw new ProtocolError('Reported size must use finite, non-negative dimensions.');
    }
    const key = `${width}x${height}`;
    if (key === this.#lastSize) return;
    this.#lastSize = key;
    this.#notify('ui/notifications/size-changed', { width, height });
  }

  log(level: LogLevel, data: JsonValue, logger?: string): void {
    this.#requireConnected();
    if (!this.#initializeResult?.hostCapabilities.logging) {
      throw new CapabilityUnavailableError('logging');
    }
    if (
      logger !== undefined &&
      (typeof logger !== 'string' || logger.length === 0 || logger.length > 256)
    ) {
      throw new ProtocolError('Logger name must be between 1 and 256 characters.');
    }
    if (!LOG_LEVELS.has(level)) {
      throw new ProtocolError('Unknown MCP log level.');
    }
    const params: Record<string, JsonValue> = { level, data: cloneJsonValue(data) };
    if (logger !== undefined) params['logger'] = logger;
    this.#notify('notifications/message', params);
  }

  #requireConnected(): void {
    if (this.#state !== 'connected') throw new DisconnectedError();
  }

  #attach(): void {
    if (this.#listening) return;
    this.#options.source.addEventListener('message', this.#handler);
    this.#listening = true;
  }

  #detach(): void {
    if (!this.#listening) return;
    this.#options.source.removeEventListener('message', this.#handler);
    this.#listening = false;
  }

  #receiveEvent(event: MessageEventLike): void {
    const intake = readMcpMessage(event, this.#expectedSource, this.#options.allowedOrigins, this.#options.protocolLimits);
    if (intake.kind === 'unreadable') {
      this.#emitProtocolError(new ProtocolError('MessageEvent could not be authenticated.', { cause: intake.cause }));
      return;
    }
    if (intake.kind === 'malformed') {
      this.#emitProtocolError(new ProtocolError('Host sent malformed JSON-RPC.'), intake.data);
      return;
    }
    if (intake.kind === 'ignored') return;
    const { message } = intake;
    if (message.kind === 'success' || message.kind === 'failure') {
      this.#receiveResponse(message);
      return;
    }
    if (message.kind === 'request') {
      void this.#receiveRequest(message);
      return;
    }
    this.#receiveNotification(message.method, message.params);
  }

  #receiveResponse(message: JsonRpcSuccess | JsonRpcFailure): void {
    const key = requestKey(message.id);
    if (this.#receiveAbandonedResponse(key, message)) return;
    const pending = this.#takePending(key);
    if (!pending) {
      this.#emitProtocolError(new ProtocolError(`Host responded with unknown request id ${String(message.id)}.`));
      return;
    }
    if (message.kind === 'failure') {
      pending.reject(new RpcError(message.error.code, message.error.message, message.error.data));
      return;
    }
    try {
      pending.resolve(pending.parse(message.result));
    } catch (error) {
      pending.reject(
        error instanceof Error
          ? error
          : new ProtocolError(`Invalid response to ${pending.method}.`),
      );
    }
  }

  #receiveAbandonedResponse(key: string, message: JsonRpcSuccess | JsonRpcFailure): boolean {
    const parse = this.#abandonedRequests.get(key);
    if (!this.#abandonedRequests.delete(key)) return false;
    if (parse && message.kind === 'success') {
      try {
        parse(message.result);
      } catch {
        // The caller has already received the interruption.
      }
    }
    return true;
  }

  #updateHostContext(patch: HostContext): void {
    this.#hostContext = mergeHostContext(this.#hostContext, patch);
    this.#emit('hostContextChanged', this.#hostContext);
  }

  #receiveHostContext(params: JsonObject | undefined): void {
    if (params && Object.keys(params).length === 0) return;
    const patch = parseHostContext(params, true);
    if (!patch) throw new ProtocolError('Host context patch has no valid fields.');
    this.#updateHostContext(patch);
  }

  #receiveToolInput(method: string, params: JsonObject | undefined): void {
    const arguments_ = params?.['arguments'];
    if (arguments_ !== undefined && !isJsonObject(arguments_)) {
      throw new ProtocolError(`${method} arguments must be an object when supplied.`);
    }
    this.#emit(
      method.endsWith('-partial') ? 'toolInputPartial' : 'toolInput',
      arguments_ === undefined ? {} : { arguments: arguments_ },
    );
  }

  #receiveNotification(method: string, params: JsonObject | undefined): void {
    if (this.#state !== 'connected') {
      this.#emitProtocolError(new ProtocolError(`Host sent ${method} before initialization completed.`));
      return;
    }
    try {
      switch (method) {
        case 'ui/notifications/host-context-changed':
          this.#receiveHostContext(params);
          break;
        case 'ui/notifications/tool-input-partial':
        case 'ui/notifications/tool-input':
          this.#receiveToolInput(method, params);
          break;
        case 'ui/notifications/tool-result':
          this.#emit('toolResult', parseCallToolResult(params ?? {}));
          break;
        case 'ui/notifications/tool-cancelled': {
          const reason = params?.['reason'];
          if (reason !== undefined && typeof reason !== 'string') {
            throw new ProtocolError('Tool cancellation reason must be a string when supplied.');
          }
          this.#emit('toolCancelled', reason === undefined ? {} : { reason });
          break;
        }
        case 'notifications/tools/list_changed':
          this.#emit('toolsListChanged', {});
          break;
        case 'notifications/resources/list_changed':
          this.#emit('resourcesListChanged', {});
          break;
        default:
          // Other negotiated MCP extensions can share the same channel.
          break;
      }
    } catch (error) {
      this.#emitProtocolError(
        error instanceof Error ? error : new ProtocolError(`Invalid ${method} notification.`),
        params,
      );
    }
  }

  async #receiveRequest(request: JsonRpcRequest): Promise<void> {
    if (request.method === 'ui/resource-teardown') {
      await this.#handleTeardown(request);
      return;
    }
    if (this.#state !== 'connected') {
      this.#respondError(request.id, NOT_INITIALIZED, 'MCP App has not initialized.');
      return;
    }
    switch (request.method) {
      case 'ping':
        this.#respondResult(request.id, {});
        return;
      case 'tools/list':
        if (!this.#appCapabilities.tools) {
          this.#respondError(request.id, METHOD_NOT_FOUND, 'App tools were not negotiated.');
          return;
        }
        this.#respondResult(request.id, {
          tools: [...this.#tools.values()].map(({ tool }) => this.#publicTool(tool)),
        });
        return;
      case 'tools/call':
        await this.#handleAppToolCall(request);
        return;
      default:
        this.#respondError(request.id, METHOD_NOT_FOUND, 'Method not found.');
    }
  }

  #handleAppToolCall(request: JsonRpcRequest): void {
    if (!this.#appCapabilities.tools) {
      this.#respondError(request.id, METHOD_NOT_FOUND, 'App tools were not negotiated.');
      return;
    }
    const name = request.params?.['name'];
    const arguments_ = request.params?.['arguments'] ?? {};
    if (typeof name !== 'string' || !isJsonObject(arguments_)) {
      this.#respondError(request.id, INVALID_PARAMS, 'tools/call requires name and object arguments.');
      return;
    }
    const registered = this.#tools.get(name);
    if (!registered) {
      this.#respondError(request.id, METHOD_NOT_FOUND, `Unknown app tool: ${name}.`);
      return;
    }
    try {
      const inputError = registered.validateInput(arguments_);
      if (inputError) {
        this.#emitAppToolDiagnostic(name, 'rejected', 'invalid-input');
        this.#respondError(request.id, INVALID_PARAMS, 'App tool arguments do not match inputSchema.');
        return;
      }
      const call: AppToolCall = {
        request,
        name,
        arguments: arguments_,
        registered,
        generation: this.#generation,
        controller: new AbortController(),
        timer: undefined,
      };
      if (this.#activeAppToolCalls.size < this.#maxConcurrentAppToolCalls) {
        this.#startAppToolCall(call);
        return;
      }
      if (this.#queuedAppToolCalls.length >= this.#maxQueuedAppToolCalls) {
        this.#emitAppToolDiagnostic(name, 'rejected', 'capacity');
        this.#respondError(request.id, APP_TOOL_CAPACITY_EXHAUSTED, 'App tool capacity is exhausted.');
        return;
      }
      this.#queuedAppToolCalls.push(call);
    } catch (error) {
      this.#respondError(request.id, INTERNAL_ERROR, 'App tool failed.');
    }
  }

  #startAppToolCall(call: AppToolCall): void {
    this.#activeAppToolCalls.add(call);
    call.timer = setTimeout(() => this.#timeOutAppToolCall(call), this.#appToolTimeoutMs);
    void this.#runAppToolCall(call);
  }

  /** Fences a handler that overran its budget: answer once, then abort its signal. */
  #timeOutAppToolCall(call: AppToolCall): void {
    call.timer = undefined;
    if (!this.#canRespondToAppToolCall(call)) return;
    this.#emitAppToolDiagnostic(call.name, 'failed', 'timeout');
    this.#respondError(call.request.id, APP_TOOL_TIMED_OUT, 'App tool timed out.');
    call.controller.abort(new RequestTimeoutError(`tools/call ${call.name}`, this.#appToolTimeoutMs));
    // The call is answered, so its slot is free now — not when a handler that
    // ignores its signal eventually settles (if ever). The aborted, removed
    // call can no longer respond, so the late settlement stays silent.
    this.#activeAppToolCalls.delete(call);
    this.#drainAppToolQueue();
  }

  async #runAppToolCall(call: AppToolCall): Promise<void> {
    try {
      const raw = await call.registered.tool.handler(
        call.arguments,
        { signal: call.controller.signal },
      );
      if (!this.#canRespondToAppToolCall(call)) return;
      const result = parseCallToolResult(cloneJsonValue(raw));
      if (call.registered.validateOutput && !result.isError) {
        if (
          result.structuredContent === undefined ||
          call.registered.validateOutput(result.structuredContent)
        ) {
          this.#emitAppToolDiagnostic(call.name, 'failed', 'invalid-output');
          this.#respondError(call.request.id, INTERNAL_ERROR, 'App tool result does not match outputSchema.');
          return;
        }
      }
      this.#respondResult(call.request.id, result as unknown as JsonObject);
    } catch (error) {
      if (!this.#canRespondToAppToolCall(call)) return;
      this.#emitAppToolDiagnostic(call.name, 'failed', 'handler-error');
      if (error instanceof RpcError) {
        this.#respondError(call.request.id, error.code, error.message, error.data);
      } else {
        this.#respondError(call.request.id, INTERNAL_ERROR, 'App tool failed.');
      }
    } finally {
      clearTimeout(call.timer);
      call.timer = undefined;
      this.#activeAppToolCalls.delete(call);
      this.#drainAppToolQueue();
    }
  }

  #canRespondToAppToolCall(call: AppToolCall): boolean {
    return (
      !call.controller.signal.aborted &&
      call.generation === this.#generation &&
      this.#state === 'connected' &&
      this.#activeAppToolCalls.has(call)
    );
  }

  #drainAppToolQueue(): void {
    while (
      this.#state === 'connected' &&
      this.#activeAppToolCalls.size < this.#maxConcurrentAppToolCalls
    ) {
      const call = this.#queuedAppToolCalls.shift();
      if (!call) return;
      if (call.generation !== this.#generation || call.controller.signal.aborted) continue;
      this.#startAppToolCall(call);
    }
  }

  #cancelAppToolCalls(reason: 'disconnect' | 'teardown'): void {
    const calls = [...this.#activeAppToolCalls, ...this.#queuedAppToolCalls];
    this.#queuedAppToolCalls.length = 0;
    for (const call of calls) {
      clearTimeout(call.timer);
      call.timer = undefined;
      if (call.controller.signal.aborted) continue;
      call.controller.abort(new DisconnectedError(`App tool call cancelled during ${reason}.`));
      this.#emitAppToolDiagnostic(call.name, 'cancelled', reason);
    }
  }

  #emitAppToolDiagnostic(
    toolName: string,
    outcome: AppToolDiagnostic['outcome'],
    reason: AppToolDiagnostic['reason'],
  ): void {
    this.#emit('appToolDiagnostic', {
      toolName,
      outcome,
      reason,
      activeCalls: this.#activeAppToolCalls.size,
      queuedCalls: this.#queuedAppToolCalls.length,
    });
  }

  async #handleTeardown(request: JsonRpcRequest): Promise<void> {
    if (this.#state === 'tearing-down') {
      this.#respondError(request.id, NOT_INITIALIZED, 'MCP App teardown is already in progress.');
      return;
    }
    const reasonValue = request.params?.['reason'];
    const reason = typeof reasonValue === 'string' ? reasonValue : 'Host requested teardown.';
    const generation = ++this.#generation;
    this.#state = 'tearing-down';
    this.#connectPromise = undefined;
    this.#rejectPending(new DisconnectedError(`Host requested teardown: ${reason}`));
    this.#cancelAppToolCalls('teardown');
    try {
      await this.#options.onTeardown?.(reason);
      this.#emit('teardown', { reason });
      this.#respondResult(request.id, {});
    } catch {
      this.#respondError(request.id, INTERNAL_ERROR, 'Teardown failed.');
    } finally {
      if (generation === this.#generation) {
        this.#initializeResult = undefined;
        this.#hostContext = undefined;
        this.#detach();
        this.#state = 'idle';
      }
    }
  }

  #publicDefinition(tool: AppTool): AppToolDefinition {
    return {
      name: tool.name,
      inputSchema: cloneJsonObject(tool.inputSchema),
      ...(tool.description === undefined ? {} : { description: tool.description }),
      ...(tool.outputSchema === undefined ? {} : { outputSchema: cloneJsonObject(tool.outputSchema) }),
      ...(tool.annotations === undefined ? {} : { annotations: cloneJsonObject(tool.annotations) }),
    };
  }

  #publicTool(tool: AppTool): JsonObject {
    const definition = this.#publicDefinition(tool);
    const result: Record<string, JsonValue> = {
      name: definition.name,
      inputSchema: definition.inputSchema,
    };
    if (definition.description !== undefined) result['description'] = definition.description;
    if (definition.outputSchema !== undefined) result['outputSchema'] = definition.outputSchema;
    if (definition.annotations !== undefined) result['annotations'] = definition.annotations;
    return result;
  }

  #notifyToolsListChanged(): void {
    if (this.#state === 'connected' && this.#appCapabilities.tools?.listChanged) {
      this.#notify('notifications/tools/list_changed');
    }
  }

  #request<T>(
    method: string,
    params: JsonObject,
    parse: (value: JsonValue) => T,
    signal?: AbortSignal,
    timeoutMs = this.#requestTimeoutMs,
    allowConnecting = false,
  ): Promise<T> {
    if (!allowConnecting && this.#state !== 'connected') {
      return Promise.reject(new DisconnectedError());
    }
    if (signal?.aborted) return Promise.reject(abortError(signal));
    const safeParams = cloneJsonObject(params, this.#options.protocolLimits);
    const id = this.#nextId++;
    return new Promise<T>((resolve, reject) => {
      const key = requestKey(id);
      const timer = setTimeout(() => {
        interrupt(new RequestTimeoutError(method, timeoutMs));
      }, timeoutMs);
      // An abort or a timeout: a late answer is expected, not a protocol error.
      const interrupt = (error: Error) => {
        if (!this.#takePending(key)) return;
        // A display reply can reflect a layout the host already applied.
        this.#rememberAbandonedRequest(key, method === 'ui/request-display-mode' ? parse : undefined);
        reject(error);
        if (method === 'tools/call') this.#notifyToolCancellation(id);
      };
      const abort = () => interrupt(abortError(signal));
      this.#pending.set(key, {
        method,
        cleanup: () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', abort);
        },
        resolve: (value) => resolve(value as T),
        reject,
        parse,
      });
      signal?.addEventListener('abort', abort, { once: true });
      try {
        this.#post({ jsonrpc: '2.0', id, method, params: safeParams });
      } catch (error) {
        this.#takePending(key)?.reject(
          error instanceof Error ? error : new ProtocolError(`Failed to post ${method}.`),
        );
      }
    });
  }

  #notifyToolCancellation(id: RequestId): void {
    try {
      this.#notify('notifications/cancelled', { requestId: id });
    } catch {
      // Local interruption already settled the request if the transport closed.
    }
  }

  #notify(method: string, params?: JsonObject): void {
    if (this.#state === 'destroyed') throw new DisconnectedError('Bridge was destroyed.');
    const payload: Record<string, unknown> = { jsonrpc: '2.0', method };
    if (params !== undefined) payload['params'] = cloneJsonObject(params, this.#options.protocolLimits);
    this.#post(payload);
  }

  #respondResult(id: RequestId, result: JsonValue): void {
    this.#post({ jsonrpc: '2.0', id, result: cloneJsonValue(result, this.#options.protocolLimits) });
  }

  #respondError(id: RequestId, code: number, message: string, data?: JsonValue): void {
    const error: Record<string, unknown> = { code, message };
    if (data !== undefined) error['data'] = cloneJsonValue(data, this.#options.protocolLimits);
    this.#post({ jsonrpc: '2.0', id, error });
  }

  #post(message: unknown): void {
    this.#options.target.postMessage(message, this.#targetOrigin);
  }

  #rejectPending(error: Error): void {
    for (const key of this.#pending.keys()) this.#takePending(key)?.reject(error);
    this.#abandonedRequests.clear();
  }

  #takePending(key: string): PendingRequest | undefined {
    const pending = this.#pending.get(key);
    this.#pending.delete(key);
    pending?.cleanup();
    return pending;
  }

  #rememberAbandonedRequest(key: string, parse: PendingRequest['parse'] | undefined): void {
    this.#abandonedRequests.set(key, parse);
    if (this.#abandonedRequests.size <= MAX_ABANDONED_REQUEST_IDS) return;
    const oldest = this.#abandonedRequests.keys().next();
    if (!oldest.done) this.#abandonedRequests.delete(oldest.value);
  }

  #emit<K extends keyof AppEventMap>(event: K, payload: AppEventMap[K]): void {
    for (const listener of this.#listeners.get(event) ?? []) {
      try {
        listener(payload);
      } catch {
        // A consumer listener must not break protocol processing or other listeners.
      }
    }
  }

  #emitProtocolError(error: Error, raw?: unknown): void {
    this.#emit('protocolError', raw === undefined ? { error } : { error, raw });
  }
}

export type { AppToolDefinition };
export type {
  InferAppToolArguments,
  InferJsonSchema,
  ReadonlyJsonObject,
  ReadonlyJsonValue,
} from './json-schema.js';
