import { Cause, Data, Deferred, Effect } from 'effect';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { inspectSurfaceMessage, type SurfaceMessageLimits } from './browser/security.js';
import { readA2UIDataPointer } from './runtime.js';
import type { A2UISurfaceSnapshot } from './runtime.js';

const identifier = limitedText().min(1).max(256).regex(/^[^\u0000-\u001f\u007f]+$/u);
const functionName = limitedText().min(1).max(128).regex(/^(?:_|\p{ID_Start})(?:_|\p{ID_Continue})*$/u);
const functionArgs = z.record(z.string(), z.unknown());
const wireFunctionName = z.union([functionName, z.literal('@index')]);
const callFields = z.object({
  '@call': wireFunctionName.optional(),
  call: wireFunctionName.optional(),
  catalogId: limitedText().min(1).max(2048).optional(),
  args: functionArgs.optional(),
}).strict();
const call = callFields.required({ catalogId: true });
const responseError = z.object({ code: identifier, message: limitedText().max(4096) }).strict();
const functionResult = z.union([
  z.object({ functionCallId: identifier, value: z.unknown().refine(value => value !== undefined) }).strict(),
  z.object({ functionCallId: identifier, error: responseError }).strict(),
]);
const envelope = z.union([
  z.object({
    version: z.literal('1.0'),
    callRendererFunction: z.object({ surfaceId: identifier.optional(), functionCallId: identifier, callFunction: call }).strict(),
  }).strict(),
  z.object({ version: z.literal('1.0'), agentFunctionResponse: functionResult }).strict(),
]);

type ParsedEnvelope = z.infer<typeof envelope>;
type RendererCall = Extract<ParsedEnvelope, { callRendererFunction: unknown }>['callRendererFunction'];
type AgentResponse = Extract<ParsedEnvelope, { agentFunctionResponse: unknown }>['agentFunctionResponse'];

export type A2UIRendererFunctionResponse = {
  readonly version: '1.0';
  readonly rendererFunctionResponse: {
    readonly functionCallId: string;
  } & ({ readonly value: unknown } | { readonly error: { readonly code: string; readonly message: string } });
};

export type A2UIAgentFunctionCall = {
  readonly version: '1.0';
  readonly callAgentFunction: {
    readonly surfaceId: string;
    readonly functionCallId: string;
    readonly callFunction: { readonly '@call': string; readonly catalogId: string; readonly args: Readonly<Record<string, unknown>> };
  };
};

type RendererFunction = (input: {
  readonly args: Readonly<Record<string, unknown>>;
  readonly surfaceId?: string;
}) => Effect.Effect<unknown, unknown>;

/** Mount-owned grants keyed by catalog ID and then by function name. */
export type A2UIFunctionRpcOptions = {
  readonly rendererFunctions?: Readonly<Record<string, Readonly<Record<string, RendererFunction>>>>;
  readonly agentFunctions?: Readonly<Record<string, readonly string[]>>;
  readonly send?: (message: A2UIAgentFunctionCall) => Effect.Effect<void, unknown>;
  readonly timeoutMs?: number;
};

export class A2UIFunctionRpcError extends Data.TaggedError('A2UIFunctionRpcError')<{
  readonly code: string;
  readonly message: string;
}> {}

type RpcInput = { readonly catalogId?: string; readonly name: string; readonly args: Readonly<Record<string, unknown>> };
type RpcResult =
  | { readonly kind: 'accepted'; readonly response?: A2UIRendererFunctionResponse }
  | { readonly kind: 'rejected'; readonly message: string };

const noActions = new Set<string>();
const maxPending = 64;
const maxRendererCalls = 10_000;

function error(code: string, message: string) {
  return new A2UIFunctionRpcError({ code, message });
}

function assertExpandedJsonBudget(value: unknown, limits: SurfaceMessageLimits) {
  let values = 0;
  let characters = 0;
  const visit = (entry: unknown, depth: number): void => {
    values += 1;
    if (depth > limits.maxMessageDepth || values > limits.maxMessageValues) {
      throw error('INVALID_FUNCTION_CALL', 'Function data exceeds the JSON depth or value limit.');
    }
    addCharacters(typeof entry === 'string' ? entry.length : 1);
    if (Array.isArray(entry)) {
      for (const child of entry) visit(child, depth + 1);
    } else if (typeof entry === 'object' && entry !== null) {
      visitFields(entry, depth);
    }
  };
  const addCharacters = (count: number) => {
    characters += count;
    if (characters > limits.maxMessageBytes) {
      throw error('INVALID_FUNCTION_CALL', 'Function data exceeds the expanded JSON byte limit.');
    }
  };
  const visitFields = (entry: object, depth: number) => {
    for (const key of Object.keys(entry)) {
      addCharacters(key.length);
      const child = Object.getOwnPropertyDescriptor(entry, key);
      if (child === undefined || !('value' in child)) {
        throw error('INVALID_FUNCTION_CALL', 'Function data must use plain JSON properties.');
      }
      visit(child.value, depth + 1);
    }
  };
  visit(value, 0);
}

function assertJson(value: unknown, limits: SurfaceMessageLimits, surfaceId: string) {
  // Pointers and handler results may share references. Count every occurrence
  // before JSON.stringify expands them into a contiguous string.
  assertExpandedJsonBudget(value, limits);
  const problems = inspectSurfaceMessage(value, limits, noActions, surfaceId, 'rpc');
  const first = problems[0];
  if (first) throw error('INVALID_FUNCTION_CALL', first.message);
}

function copyGrants<T>(registry: Readonly<Record<string, Readonly<Record<string, T>>>> | undefined) {
  return new Map(Object.entries(registry ?? {}).map(([catalog, entries]) => [catalog, new Map(Object.entries(entries))]));
}

export function isFunctionRpc(message: unknown): boolean {
  return typeof message === 'object' && message !== null
    && (Object.hasOwn(message, 'callRendererFunction') || Object.hasOwn(message, 'agentFunctionResponse'));
}

function response(id: string, result: { readonly value: unknown } | { readonly error: A2UIFunctionRpcError }): RpcResult {
  const payload = 'error' in result
    ? { error: { code: result.error.code, message: result.error.message } }
    : result;
  return { kind: 'accepted', response: { version: '1.0', rendererFunctionResponse: { functionCallId: id, ...payload } } };
}

type RendererPlan = Effect.Effect<unknown, unknown>;
type RendererInvocation = {
  readonly surfaceId?: string;
  readonly defaultCatalog?: string;
  readonly data: unknown;
  readonly lookup: (catalogId: string, name: string) => RendererFunction | undefined;
  readonly assertBounded: (value: unknown) => void;
};

function resolveArgs(fields: Readonly<Record<string, unknown>>, invocation: RendererInvocation) {
  const entries = Object.entries(fields).map(([key, value]) => [key, resolveArg(value, invocation)] as const);
  return Effect.map(Effect.forEach(entries, ([key, plan]) => Effect.map(plan, value => [key, value] as const)), Object.fromEntries);
}

function resolveCall(call: z.infer<typeof callFields>, invocation: RendererInvocation): RendererPlan {
  const name = call['@call'] ?? call.call;
  if (name === undefined || (call.call !== undefined && call.call !== name)) {
    throw error('INVALID_FUNCTION_CALL', 'Expected one unambiguous function name.');
  }
  if (name === '@index') throw error('EXECUTION_ERROR', '@index requires a list template context.');
  const catalog = call.catalogId ?? invocation.defaultCatalog;
  const handler = catalog === undefined ? undefined : invocation.lookup(catalog, name);
  if (!handler) throw error('INVALID_FUNCTION_CALL', 'Renderer function is outside its catalog grant.');

  return resolveArgs(call.args ?? {}, invocation).pipe(Effect.flatMap(args => {
    invocation.assertBounded(args);
    return handler({
      args: structuredClone(args),
      ...(invocation.surfaceId === undefined ? {} : { surfaceId: invocation.surfaceId }),
    });
  }), Effect.map(value => {
    const result = value ?? null;
    invocation.assertBounded(result);
    return structuredClone(result);
  }));
}

function resolveArg(value: unknown, invocation: RendererInvocation): RendererPlan {
  if (Array.isArray(value)) {
    const plans = value.map(child => resolveArg(child, invocation));
    return Effect.all(plans);
  }
  if (typeof value !== 'object' || value === null) return Effect.succeed(value);
  const fields = Object.fromEntries(Object.entries(value));
  if (Object.hasOwn(fields, '@call') || Object.hasOwn(fields, 'call')) {
    const decoded = callFields.safeParse(fields);
    if (!decoded.success) throw error('INVALID_FUNCTION_CALL', 'Invalid nested renderer function.');
    return resolveCall(decoded.data, invocation);
  }
  const entries = Object.entries(fields);
  const pointer = entries[0];
  if (entries.length === 1 && (pointer?.[0] === '@path' || pointer?.[0] === 'path') && typeof pointer[1] === 'string') {
    return Effect.succeed(readA2UIDataPointer(invocation.data, pointer[1]) ?? null);
  }
  return resolveArgs(fields, invocation);
}

export function createFunctionRpc(options: A2UIFunctionRpcOptions, context: {
  readonly surfaceId: string;
  readonly surface: () => A2UISurfaceSnapshot | undefined;
  readonly catalogIds: ReadonlySet<string>;
  readonly limits: SurfaceMessageLimits;
  readonly lifetime: AbortSignal;
  readonly enabled: boolean;
}) {
  const renderer = copyGrants(options.rendererFunctions);
  const agent = new Map(Object.entries(options.agentFunctions ?? {}).map(([catalog, names]) => [catalog, new Set(names)]));
  const pending = new Map<string, Deferred.Deferred<unknown, A2UIFunctionRpcError>>();
  const seen = new Set<string>();
  const timeout = options.timeoutMs ?? 30_000;
  const send = options.send;
  let serial = 0;
  const nonce = options.send === undefined ? '' : globalThis.crypto.randomUUID();
  let activeRendererCalls = 0;
  if (!Number.isSafeInteger(timeout) || timeout < 1) throw new RangeError('Invalid A2UI function timeout.');

  const cancel = () => {
    for (const deferred of pending.values()) {
      Effect.runSync(Deferred.fail(deferred, error('CANCELLED', 'The A2UI surface closed.')));
    }
    pending.clear();
  };

  function execute(request: RendererCall) {
    return Effect.gen(function* () {
      const { surfaceId, functionCallId, callFunction } = request;
      const surface = context.surface();
      if (surfaceId !== undefined && (surfaceId !== surface?.id || surface.version !== '1.0')) {
        return response(functionCallId, { error: error('INVALID_FUNCTION_CALL', 'Unknown final-wire surface.') });
      }
      const scopedSurface = surfaceId === undefined ? undefined : surface;
      const invocation: RendererInvocation = {
        ...(scopedSurface === undefined ? {} : { surfaceId: scopedSurface.id, defaultCatalog: scopedSurface.catalog }),
        data: scopedSurface?.data ?? {},
        lookup: (catalog, name) => context.catalogIds.has(catalog) ? renderer.get(catalog)?.get(name) : undefined,
        assertBounded: value => assertJson(value, context.limits, context.surfaceId),
      };
      // Resolve every static grant before executing any effect.
      const plan = yield* Effect.try({
        try: () => resolveCall(callFunction, invocation),
        catch: failure => failure instanceof A2UIFunctionRpcError
          ? failure
          : error('INVALID_FUNCTION_CALL', 'Invalid renderer function expression.'),
      });
      const value = yield* plan.pipe(Effect.timeout(timeout), Effect.catchCause(cause => Cause.hasInterrupts(cause)
        ? Effect.interrupt
        : Effect.fail(error('EXECUTION_ERROR', 'Renderer function failed.'))));
      return response(functionCallId, { value });
    }).pipe(Effect.catch(failure => Effect.succeed(response(request.functionCallId, { error: failure }))));
  }

  function receive(reply: AgentResponse): Effect.Effect<RpcResult> {
    const slot = pending.get(reply.functionCallId);
    if (!slot) return Effect.succeed<RpcResult>({ kind: 'rejected', message: 'No pending agent function has this ID.' });
    pending.delete(reply.functionCallId);
    const result = 'error' in reply ? Deferred.fail(slot, error(reply.error.code, reply.error.message)) : Deferred.succeed(slot, reply.value);
    return Effect.as(result, { kind: 'accepted' } satisfies RpcResult);
  }

  function apply(message: unknown): Effect.Effect<RpcResult> {
    return Effect.suspend(() => {
      if (!context.enabled) return Effect.succeed<RpcResult>({ kind: 'rejected', message: 'A2UI 1.0 function RPC is disabled.' });
      assertJson(message, context.limits, context.surfaceId);
      const decoded = envelope.safeParse(message);
      if (!decoded.success) return Effect.succeed<RpcResult>({ kind: 'rejected', message: 'Invalid A2UI 1.0 function envelope.' });
      if ('agentFunctionResponse' in decoded.data) return receive(decoded.data.agentFunctionResponse);
      const request = decoded.data.callRendererFunction;
      if (seen.has(request.functionCallId) || seen.size >= maxRendererCalls) {
        return Effect.succeed<RpcResult>({ kind: 'rejected', message: 'Duplicate renderer function ID or invocation limit reached.' });
      }
      seen.add(request.functionCallId);
      if (activeRendererCalls >= maxPending) {
        return Effect.succeed(response(request.functionCallId, { error: error('EXECUTION_ERROR', 'Renderer is at capacity.') }));
      }
      activeRendererCalls += 1;
      return execute(request).pipe(Effect.ensuring(Effect.sync(() => { activeRendererCalls -= 1; })));
    }).pipe(Effect.catchDefect(() => Effect.succeed<RpcResult>({ kind: 'rejected', message: 'Invalid A2UI 1.0 function payload.' })));
  }

  function callAgent(input: RpcInput): Effect.Effect<unknown, A2UIFunctionRpcError> {
    return Effect.gen(function* () {
      const surface = context.surface();
      if (!context.enabled || !send || surface?.version !== '1.0' || context.lifetime.aborted) {
        return yield* error('INVALID_FUNCTION_CALL', 'No active A2UI 1.0 function session.');
      }
      const catalogId = input.catalogId ?? surface.catalog;
      if (!context.catalogIds.has(catalogId) || !functionName.safeParse(input.name).success || !agent.get(catalogId)?.has(input.name)) {
        return yield* error('INVALID_FUNCTION_CALL', 'Agent function is outside its catalog grant.');
      }
      const args = yield* Effect.try({
        try: () => {
          assertJson(input.args, context.limits, context.surfaceId);
          return functionArgs.parse(structuredClone(input.args));
        },
        catch: () => error('INVALID_FUNCTION_CALL', 'Agent function arguments must be a bounded JSON object.'),
      });
      if (pending.size >= maxPending) return yield* error('INVALID_FUNCTION_CALL', 'Too many pending agent functions.');
      const functionCallId = `${nonce}:${++serial}`;
      const slot = yield* Deferred.make<unknown, A2UIFunctionRpcError>();
      pending.set(functionCallId, slot);
      return yield* Effect.suspend(() => send({
        version: '1.0',
        callAgentFunction: {
          surfaceId: surface.id, functionCallId,
          callFunction: { '@call': input.name, catalogId, args },
        },
      })).pipe(
        Effect.catchCause(cause => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.fail(error('SEND_FAILED', 'Agent function request could not be sent.'))),
        Effect.flatMap(() => Deferred.await(slot)),
        Effect.timeoutOrElse({ duration: timeout, orElse: () => Effect.fail(error('TIMEOUT', 'Agent function response timed out.')) }),
        Effect.ensuring(Effect.sync(() => { pending.delete(functionCallId); })),
      );
    });
  }

  return { apply, callAgent, cancel };
}
