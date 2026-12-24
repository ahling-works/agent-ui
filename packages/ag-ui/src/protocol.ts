import { EventType } from '@ag-ui/core';
import {
  EventSchema,
  InterruptSchema,
  MessageSchema,
  ResumeEntrySchema,
  RunAgentInputSchema,
} from '@ag-ui/core/schemas';
import * as z from 'zod';
import { validationMessage } from './validation-messages.js';

/**
 * The one protocol boundary in this package. The official SDK is intentionally
 * confined to this file; reducers and UI-facing models use only Agent UI Kit-owned
 * structural types exported below.
 */
export const OFFICIAL_AG_UI_CORE_VERSION = '1.0.5' as const;

const legacyThinkingTypes = [
  'THINKING_START', 'THINKING_END', 'THINKING_TEXT_MESSAGE_START',
  'THINKING_TEXT_MESSAGE_CONTENT', 'THINKING_TEXT_MESSAGE_END',
] as const;
export type AgUiEventType = `${EventType}` | (typeof legacyThinkingTypes)[number];
export const AG_UI_EVENT_TYPES: readonly AgUiEventType[] = [...Object.values(EventType), ...legacyThinkingTypes];
export const AgUiEventTypeSchema = z.custom<AgUiEventType>(value => AG_UI_EVENT_TYPES.some(type => type === value));

const legacyBase = { timestamp: z.number().optional(), rawEvent: z.unknown().optional() };
const legacyThinkingSchema = z.discriminatedUnion('type', [
  z.object({ ...legacyBase, type: z.literal('THINKING_START'), title: z.string().optional() }),
  z.object({ ...legacyBase, type: z.literal('THINKING_END') }),
  z.object({ ...legacyBase, type: z.literal('THINKING_TEXT_MESSAGE_START') }),
  z.object({ ...legacyBase, type: z.literal('THINKING_TEXT_MESSAGE_CONTENT'), delta: z.string() }),
  z.object({ ...legacyBase, type: z.literal('THINKING_TEXT_MESSAGE_END') }),
]);

export const AgUiMessageSchema = MessageSchema;
export const AgUiInterruptSchema = InterruptSchema;
export const AgUiResumeEntrySchema = ResumeEntrySchema;
export const AgUiRunInputSchema = RunAgentInputSchema;
export interface AgUiFunctionCall {
  readonly name: string;
  readonly arguments: string;
}

export interface AgUiToolCall {
  readonly id: string;
  readonly type: 'function';
  readonly function: AgUiFunctionCall;
  readonly encryptedValue?: string | undefined;
}

export type AgUiInputContentSource =
  | { readonly type: 'data'; readonly value: string; readonly mimeType: string }
  | { readonly type: 'url'; readonly value: string; readonly mimeType?: string | undefined }
  | { readonly type: 'file'; readonly value: string; readonly mimeType?: string | undefined; readonly provider?: string | undefined };

export type AgUiInputContent =
  | { readonly type: 'text'; readonly text: string }
  | {
      readonly type: 'image' | 'audio' | 'video' | 'document';
      readonly source: AgUiInputContentSource;
      readonly metadata?: unknown;
    }
  | {
      readonly type: 'binary';
      readonly mimeType: string;
      readonly id?: string | undefined;
      readonly url?: string | undefined;
      readonly data?: string | undefined;
      readonly filename?: string | undefined;
    };

export type AgUiContentPart = Exclude<AgUiInputContent, { type: 'binary' }> & {
  readonly id?: string | undefined;
};

interface AgUiMessageBase {
  readonly id: string;
  readonly encryptedValue?: string | undefined;
}

export type AgUiMessage =
  | (AgUiMessageBase & {
      readonly role: 'developer' | 'system';
      readonly content: string;
      readonly name?: string | undefined;
    })
  | (AgUiMessageBase & {
      readonly role: 'assistant';
      readonly content?: string | undefined;
      readonly name?: string | undefined;
      readonly toolCalls?: readonly AgUiToolCall[] | undefined;
    })
  | (AgUiMessageBase & {
      readonly role: 'user';
      readonly content: string | readonly AgUiInputContent[];
      readonly name?: string | undefined;
    })
  | (AgUiMessageBase & {
      readonly role: 'tool';
      readonly content: string | readonly AgUiContentPart[];
      readonly toolCallId: string;
      readonly error?: string | undefined;
    })
  | {
      readonly id: string;
      readonly role: 'activity';
      readonly activityType: string;
      readonly content: Readonly<Record<string, unknown>>;
    }
  | (AgUiMessageBase & {
      readonly role: 'reasoning';
      readonly content: string;
    });

export interface AgUiInterrupt {
  readonly id: string;
  readonly reason: string;
  readonly message?: string | undefined;
  readonly toolCallId?: string | undefined;
  readonly responseSchema?: Readonly<Record<string, unknown>> | undefined;
  readonly expiresAt?: string | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export interface AgUiResumeEntry {
  readonly interruptId: string;
  readonly status: 'resolved' | 'cancelled';
  readonly payload?: unknown;
}

export interface AgUiRunInput {
  readonly threadId: string;
  readonly runId: string;
  readonly parentRunId?: string | undefined;
  readonly state?: unknown;
  readonly messages: readonly AgUiMessage[];
  readonly tools: readonly {
    readonly name: string;
    readonly description: string;
    readonly parameters?: unknown;
    readonly metadata?: Readonly<Record<string, unknown>> | undefined;
  }[];
  readonly context: readonly { readonly description: string; readonly value: string }[];
  readonly forwardedProps?: unknown;
  readonly resume?: readonly AgUiResumeEntry[] | undefined;
}

interface AgUiBaseEvent {
  readonly subagentRunId?: string | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
  readonly timestamp?: number | undefined;
  readonly rawEvent?: unknown;
}

type E<Type extends AgUiEventType, Fields = Record<never, never>> = AgUiBaseEvent &
  Fields & { readonly type: Type };

export interface AgUiTokenUsage {
  readonly provider?: string | undefined;
  readonly model?: string | undefined;
  readonly inputTokens?: number | undefined;
  readonly outputTokens?: number | undefined;
  readonly totalTokens?: number | undefined;
  readonly reasoningTokens?: number | undefined;
  readonly cachedInputTokens?: number | undefined;
}

export type AgUiEvent =
  | E<'TEXT_MESSAGE_START', { readonly messageId: string; readonly role: 'developer' | 'system' | 'assistant' | 'user'; readonly name?: string | undefined }>
  | E<'TEXT_MESSAGE_CONTENT', { readonly messageId: string; readonly delta: string }>
  | E<'TEXT_MESSAGE_END', { readonly messageId: string }>
  | E<'TEXT_MESSAGE_CHUNK', { readonly messageId?: string | undefined; readonly role?: 'developer' | 'system' | 'assistant' | 'user' | undefined; readonly delta?: string | undefined; readonly name?: string | undefined }>
  | E<'TOOL_CALL_START', { readonly toolCallId: string; readonly toolCallName: string; readonly parentMessageId?: string | undefined }>
  | E<'TOOL_CALL_ARGS', { readonly toolCallId: string; readonly delta: string }>
  | E<'TOOL_CALL_END', { readonly toolCallId: string }>
  | E<'TOOL_CALL_CHUNK', { readonly toolCallId?: string | undefined; readonly toolCallName?: string | undefined; readonly parentMessageId?: string | undefined; readonly delta?: string | undefined }>
  | E<'TOOL_CALL_RESULT', { readonly messageId: string; readonly toolCallId: string; readonly content: string | readonly AgUiContentPart[]; readonly role?: 'tool' | undefined }>
  | E<'THINKING_START', { readonly title?: string | undefined }>
  | E<'THINKING_END'>
  | E<'THINKING_TEXT_MESSAGE_START'>
  | E<'THINKING_TEXT_MESSAGE_CONTENT', { readonly delta: string }>
  | E<'THINKING_TEXT_MESSAGE_END'>
  | E<'STATE_SNAPSHOT', { readonly snapshot: unknown }>
  | E<'STATE_DELTA', { readonly delta: readonly JsonPatchOperation[] }>
  | E<'MESSAGES_SNAPSHOT', { readonly messages: readonly AgUiMessage[] }>
  | E<'ACTIVITY_SNAPSHOT', { readonly messageId: string; readonly activityType: string; readonly content: Readonly<Record<string, unknown>>; readonly replace: boolean }>
  | E<'ACTIVITY_DELTA', { readonly messageId: string; readonly activityType: string; readonly patch: readonly JsonPatchOperation[] }>
  | E<'RAW', { readonly event: unknown; readonly source?: string | undefined }>
  | E<'CUSTOM', { readonly name: string; readonly value: unknown }>
  | E<'RUN_STARTED', { readonly threadId: string; readonly runId: string; readonly parentRunId?: string | undefined; readonly input?: AgUiRunInput | undefined }>
  | E<'RUN_FINISHED', { readonly threadId: string; readonly runId: string; readonly result?: unknown; readonly outcome?: { readonly type: 'success'; readonly pendingToolCallIds?: readonly string[] | undefined } | { readonly type: 'cancelled' } | { readonly type: 'interrupt'; readonly interrupts: readonly AgUiInterrupt[] } | undefined; readonly usage?: readonly AgUiTokenUsage[] | undefined }>
  | E<'RUN_ERROR', { readonly message: string; readonly code?: string | undefined; readonly usage?: readonly AgUiTokenUsage[] | undefined }>
  | E<'STEP_STARTED', { readonly stepName: string }>
  | E<'STEP_FINISHED', { readonly stepName: string }>
  | E<'REASONING_START', { readonly messageId: string }>
  | E<'REASONING_MESSAGE_START', { readonly messageId: string; readonly role: 'reasoning' }>
  | E<'REASONING_MESSAGE_CONTENT', { readonly messageId: string; readonly delta: string }>
  | E<'REASONING_MESSAGE_END', { readonly messageId: string }>
  | E<'REASONING_MESSAGE_CHUNK', { readonly messageId?: string | undefined; readonly delta?: string | undefined }>
  | E<'REASONING_END', { readonly messageId: string }>
  | E<'SUBAGENT_STARTED', { readonly subagentRunId: string; readonly name: string; readonly description?: string | undefined; readonly parentSubagentRunId?: string | undefined; readonly parentToolCallId?: string | undefined; readonly parentMessageId?: string | undefined }>
  | E<'SUBAGENT_FINISHED', { readonly subagentRunId: string; readonly result?: unknown; readonly outcome?: { readonly type: 'success' } | { readonly type: 'suspended'; readonly interruptIds?: readonly string[] | undefined } | undefined }>
  | E<'SUBAGENT_ERROR', { readonly subagentRunId: string; readonly message: string; readonly code?: string | undefined }>
  | E<'REASONING_ENCRYPTED_VALUE', { readonly subtype: 'tool-call' | 'message'; readonly entityId: string; readonly encryptedValue: string }>;

const MESSAGES = { error: validationMessage };

/** Zod names every event type there is when the type is unknown. The path already says which value is wrong. */
function shortUnionMessage(issue: z.core.$ZodRawIssue): string | undefined {
  return issue.code === 'invalid_union' ? 'Invalid input' : undefined;
}

/** Zod's own paths may hold a symbol. JSON has none, so a wire path never does. */
function wirePath(path: readonly PropertyKey[]): (string | number)[] {
  return path.map((segment) => (typeof segment === 'symbol' ? String(segment) : segment));
}

export const AgUiEventSchema = z.unknown().transform((input, context): AgUiEvent => {
  const tooLarge = sizeProblem(input);
  if (tooLarge) {
    context.addIssue({ code: 'custom', message: tooLarge.message, path: tooLarge.path === undefined ? [] : [tooLarge.path] });
    return z.NEVER;
  }
  const legacy = legacyThinkingSchema.safeParse(input);
  if (legacy.success) return legacy.data;
  const result = EventSchema.safeParse(normalizeLegacyToolParent(input), { error: shortUnionMessage });
  if (result.success) return normalizeSdkEvent(result.data);
  for (const issue of result.error.issues) {
    context.addIssue({ code: 'custom', message: issue.message, path: wirePath(issue.path) });
  }
  return z.NEVER;
});

function normalizeSdkEvent(event: typeof EventSchema._output): AgUiEvent {
  if (event.type === EventType.TEXT_MESSAGE_START) {
    return { ...event, role: event.role ?? 'assistant' };
  }
  if (event.type === EventType.ACTIVITY_SNAPSHOT) {
    return { ...event, replace: event.replace ?? true };
  }
  // The SDK carries arbitrary JSON in message parts and event metadata. The
  // runtime validates those values and applies limits before reduction.
  return event as AgUiEvent;
}

function normalizeLegacyToolParent(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || !('type' in input)) return input;
  if (input.type !== EventType.TOOL_CALL_START && input.type !== EventType.TOOL_CALL_CHUNK) return input;
  if (!('parentMessageId' in input) || input.parentMessageId !== null) return input;
  return { ...input, parentMessageId: undefined };
}
export type AgUiEventOf<T extends AgUiEventType> = Extract<AgUiEvent, { type: T }>;

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export const AG_UI_LIMITS = {
  maxJsonFrameCharacters: 1_000_000,
  maxJsonDepth: 64,
  maxJsonNodes: 100_000,
  maxJsonStringCharacters: 1_000_000,
  maxCollectionItems: 1_000,
  maxEventBatchSize: 10_000,
  maxMessages: 1_000,
  maxPatchOperations: 1_000,
  maxDeltaCharacters: 262_144,
  maxRetainedTextCharacters: 1_000_000,
  maxValidationIssues: 256,
} as const;
export const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number().finite(),
    z.string(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ]),
);

export const JsonPatchOperationSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), path: z.string(), value: JsonValueSchema }),
  z.object({ op: z.literal('remove'), path: z.string() }),
  z.object({ op: z.literal('replace'), path: z.string(), value: JsonValueSchema }),
  z.object({ op: z.literal('move'), from: z.string(), path: z.string() }),
  z.object({ op: z.literal('copy'), from: z.string(), path: z.string() }),
  z.object({ op: z.literal('test'), path: z.string(), value: JsonValueSchema }),
]);
export type JsonPatchOperation = z.infer<typeof JsonPatchOperationSchema>;

export interface AgUiValidationIssue {
  readonly code: 'invalid-json' | 'invalid-event' | 'invalid-sequence' | 'invalid-patch';
  readonly message: string;
  readonly path: readonly (string | number)[];
  readonly eventType?: string;
}

export type AgUiParseResult =
  | { readonly success: true; readonly event: AgUiEvent }
  | { readonly success: false; readonly issues: readonly AgUiValidationIssue[] };

export class JsonValueError extends Error {
  readonly path: readonly (string | number)[];

  constructor(message: string, path: readonly (string | number)[] = []) {
    super(message);
    this.name = 'JsonValueError';
    this.path = path;
  }
}

/** Validates and clones JSON data without invoking JSON.stringify. */
export function cloneJsonValue(
  value: unknown,
  path: readonly (string | number)[] = [],
  ancestors = new WeakSet<object>(),
  budget = { nodes: 0 },
): JsonValue {
  budget.nodes += 1;
  if (budget.nodes > AG_UI_LIMITS.maxJsonNodes) throw new JsonValueError('JSON payload is too large.', path);
  if (path.length > AG_UI_LIMITS.maxJsonDepth) throw new JsonValueError('JSON payload is too deeply nested.', path);
  if (typeof value === 'string' && value.length > AG_UI_LIMITS.maxJsonStringCharacters) {
    throw new JsonValueError('JSON string payload is too large.', path);
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return value;
    throw new JsonValueError('JSON numbers must be finite.', path);
  }
  if (typeof value !== 'object') {
    throw new JsonValueError(`Unsupported JSON value type "${typeof value}".`, path);
  }
  if (ancestors.has(value)) throw new JsonValueError('Cyclic values are not valid JSON.', path);
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > AG_UI_LIMITS.maxCollectionItems) {
        throw new JsonValueError('JSON array exceeds its supported item limit.', path);
      }
      return value.map((entry, index) => cloneJsonValue(entry, [...path, index], ancestors, budget));
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new JsonValueError('Only plain objects are valid JSON objects.', path);
    }
    const result: Record<string, JsonValue> = {};
    for (const key of Object.keys(value)) {
      Object.defineProperty(result, key, {
        value: cloneJsonValue((value as Record<string, unknown>)[key], [...path, key], ancestors, budget),
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    return result;
  } finally {
    ancestors.delete(value);
  }
}

function cloneMessage(message: AgUiMessage, path: readonly (string | number)[]): AgUiMessage {
  if (message.role === 'user' && typeof message.content !== 'string') {
    return { ...message, content: cloneJsonValue(message.content, [...path, 'content']) as unknown as readonly AgUiInputContent[] };
  }
  if (message.role === 'tool' && typeof message.content !== 'string') {
    cloneJsonValue(message.content, [...path, 'content']);
    return { ...message, content: structuredClone(message.content) };
  }
  if (message.role === 'activity') {
    return { ...message, content: cloneJsonValue(message.content, [...path, 'content']) as Record<string, unknown> };
  }
  return { ...message };
}

function cloneMessages(messages: readonly AgUiMessage[], path: readonly (string | number)[]) {
  return messages.map((message, index) => cloneMessage(message, [...path, index]));
}

/** Converts all protocol-owned arbitrary payloads to immutable JSON data exactly once. */
function normalizeAgUiEvent(event: AgUiEvent): AgUiEvent {
  let normalized: AgUiEvent;
  switch (event.type) {
    case 'TOOL_CALL_RESULT':
      if (typeof event.content !== 'string') cloneJsonValue(event.content, ['content']);
      normalized = { ...event, content: structuredClone(event.content) };
      break;
    case 'SUBAGENT_FINISHED':
      normalized = { ...event, ...(event.result === undefined ? {} : { result: cloneJsonValue(event.result, ['result']) }) };
      break;
    case 'STATE_SNAPSHOT':
      normalized = { ...event, snapshot: cloneJsonValue(event.snapshot, ['snapshot']) };
      break;
    case 'STATE_DELTA': {
      const parsed = z.array(JsonPatchOperationSchema).parse(event.delta, MESSAGES);
      normalized = { ...event, delta: parsed };
      break;
    }
    case 'ACTIVITY_DELTA': {
      const parsed = z.array(JsonPatchOperationSchema).parse(event.patch, MESSAGES);
      normalized = { ...event, patch: parsed };
      break;
    }
    case 'ACTIVITY_SNAPSHOT':
      normalized = {
        ...event,
        content: cloneJsonValue(event.content, ['content']) as Record<string, unknown>,
      };
      break;
    case 'MESSAGES_SNAPSHOT':
      normalized = { ...event, messages: cloneMessages(event.messages, ['messages']) };
      break;
    case 'CUSTOM':
      normalized = { ...event, value: cloneJsonValue(event.value, ['value']) };
      break;
    case 'RAW':
      normalized = { ...event, event: cloneJsonValue(event.event, ['event']) };
      break;
    case 'RUN_STARTED': {
      if (event.input === undefined) {
        normalized = { ...event };
        break;
      }
      const input = event.input;
      normalized = {
        ...event,
        input: {
          ...input,
          ...(input.state === undefined ? {} : { state: cloneJsonValue(input.state, ['input', 'state']) }),
          messages: cloneMessages(input.messages, ['input', 'messages']),
          tools: input.tools.map((tool, index) => ({
            ...tool,
            ...(tool.parameters === undefined
              ? {}
              : { parameters: cloneJsonValue(tool.parameters, ['input', 'tools', index, 'parameters']) }),
            ...(tool.metadata === undefined
              ? {}
              : { metadata: cloneJsonValue(tool.metadata, ['input', 'tools', index, 'metadata']) as Record<string, unknown> }),
          })),
          ...(input.forwardedProps === undefined
            ? {}
            : { forwardedProps: cloneJsonValue(input.forwardedProps, ['input', 'forwardedProps']) }),
          ...(input.resume === undefined
            ? {}
            : {
                resume: input.resume.map((entry, index) => ({
                  ...entry,
                  ...(entry.payload === undefined
                    ? {}
                    : { payload: cloneJsonValue(entry.payload, ['input', 'resume', index, 'payload']) }),
                })),
              }),
        },
      };
      break;
    }
    case 'RUN_FINISHED':
      normalized = {
        ...event,
        ...(event.result === undefined ? {} : { result: cloneJsonValue(event.result, ['result']) }),
        ...(event.outcome?.type !== 'interrupt'
          ? {}
          : {
              outcome: {
                type: 'interrupt' as const,
                interrupts: event.outcome.interrupts.map((interrupt, index) => ({
                  ...interrupt,
                  ...(interrupt.responseSchema === undefined
                    ? {}
                    : {
                        responseSchema: cloneJsonValue(
                          interrupt.responseSchema,
                          ['outcome', 'interrupts', index, 'responseSchema'],
                        ) as Record<string, unknown>,
                      }),
                  ...(interrupt.metadata === undefined
                    ? {}
                    : {
                        metadata: cloneJsonValue(
                          interrupt.metadata,
                          ['outcome', 'interrupts', index, 'metadata'],
                        ) as Record<string, unknown>,
                      }),
                })),
              },
            }),
      };
      break;
    default:
      normalized = { ...event };
  }
  if (event.metadata !== undefined) cloneJsonValue(event.metadata, ['metadata']);
  return {
    ...normalized,
    ...(event.metadata === undefined ? {} : { metadata: structuredClone(event.metadata) }),
    ...(event.rawEvent === undefined ? {} : { rawEvent: cloneJsonValue(event.rawEvent, ['rawEvent']) }),
  };
}

/** What an own key holds, without running a getter. */
function held(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
}

const MESSAGE_LIST = { limit: AG_UI_LIMITS.maxMessages, message: 'AG-UI message collection exceeds its supported limit.', path: 'messages' };
const PATCH_LIST = { limit: AG_UI_LIMITS.maxPatchOperations, message: 'AG-UI patch exceeds its supported operation limit.', path: 'delta' };
/** The list each event type may fill from outside. */
const MAIN_LISTS: Readonly<Record<string, typeof MESSAGE_LIST & { readonly read: (event: unknown) => unknown }>> = {
  MESSAGES_SNAPSHOT: { ...MESSAGE_LIST, read: (event) => held(event, 'messages') },
  RUN_STARTED: { ...MESSAGE_LIST, read: (event) => held(held(event, 'input'), 'messages') },
  STATE_DELTA: { ...PATCH_LIST, read: (event) => held(event, 'delta') },
  ACTIVITY_DELTA: { ...PATCH_LIST, read: (event) => held(event, 'patch') },
};

/** Why an event is too large for a schema to read. A schema describes every bad item, which costs far more than sending one. */
function sizeProblem(event: unknown): { readonly message: string; readonly path?: string } | undefined {
  if (exceedsNodeLimit(event)) return { message: 'AG-UI event exceeds its supported node limit.' };
  const type = held(event, 'type');
  const main = typeof type === 'string' && Object.hasOwn(MAIN_LISTS, type) ? MAIN_LISTS[type] : undefined;
  const list = main?.read(event);
  return main && Array.isArray(list) && list.length > main.limit ? main : undefined;
}

function enforceEventLimits(event: AgUiEvent): void {
  const messages =
    event.type === 'MESSAGES_SNAPSHOT'
      ? event.messages
      : event.type === 'RUN_STARTED'
        ? event.input?.messages
        : undefined;
  if (
    (event.type === 'MESSAGES_SNAPSHOT' && event.messages.length > AG_UI_LIMITS.maxMessages) ||
    (event.type === 'RUN_STARTED' &&
      event.input !== undefined &&
      event.input.messages.length > AG_UI_LIMITS.maxMessages)
  ) {
    throw new JsonValueError('AG-UI message collection exceeds its supported limit.', ['messages']);
  }
  if (
    messages !== undefined &&
    messages.reduce(
      (total, message) => total + (message.role === 'assistant' ? (message.toolCalls?.length ?? 0) : 0),
      0,
    ) > AG_UI_LIMITS.maxCollectionItems
  ) {
    throw new JsonValueError('AG-UI tool-call collection exceeds its supported limit.', ['messages']);
  }
  if (
    (event.type === 'STATE_DELTA' && event.delta.length > AG_UI_LIMITS.maxPatchOperations) ||
    (event.type === 'ACTIVITY_DELTA' && event.patch.length > AG_UI_LIMITS.maxPatchOperations)
  ) {
    throw new JsonValueError('AG-UI patch exceeds its supported operation limit.', ['delta']);
  }
  const delta =
    event.type === 'TEXT_MESSAGE_CONTENT' ||
    event.type === 'TOOL_CALL_ARGS' ||
    event.type === 'REASONING_MESSAGE_CONTENT' ||
    event.type === 'THINKING_TEXT_MESSAGE_CONTENT'
      ? event.delta
      : event.type === 'TEXT_MESSAGE_CHUNK' ||
          event.type === 'TOOL_CALL_CHUNK' ||
          event.type === 'REASONING_MESSAGE_CHUNK'
        ? event.delta
        : undefined;
  if (delta !== undefined && delta.length > AG_UI_LIMITS.maxDeltaCharacters) {
    throw new JsonValueError('AG-UI streaming delta exceeds its supported limit.', ['delta']);
  }
  enforceWireBudget(event);
}

/** What an object holds without running a getter, because the reader takes each value from it once. */
function heldValues(value: object): readonly unknown[] {
  if (Array.isArray(value)) return value;
  return Object.values(Object.getOwnPropertyDescriptors(value)).map((property) => property.value);
}

/** Whether an event holds more values than any accepted one may, however they are nested. */
function exceedsNodeLimit(event: unknown): boolean {
  const pending: unknown[] = [event];
  const seen = new WeakSet<object>();
  let nodes = 1;
  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value !== 'object' || value === null || seen.has(value)) continue;
    seen.add(value);
    const children = heldValues(value);
    nodes += children.length;
    if (nodes > AG_UI_LIMITS.maxJsonNodes) return true;
    for (const child of children) pending.push(child);
  }
  return false;
}

function enforceWireBudget(event: unknown): void {
  let visited = 0;
  const ancestors = new WeakSet<object>();
  const seen = new WeakSet<object>();
  const visit = (value: unknown, path: readonly (string | number)[]) => {
    visited += 1;
    if (visited > AG_UI_LIMITS.maxJsonNodes) {
      throw new JsonValueError('AG-UI event exceeds its supported node limit.', path);
    }
    if (typeof value === 'string') {
      if (value.length > AG_UI_LIMITS.maxJsonStringCharacters) {
        throw new JsonValueError('AG-UI string exceeds its supported limit.', path);
      }
      return;
    }
    if (value === null || typeof value !== 'object') return;
    if (path.length > AG_UI_LIMITS.maxJsonDepth) {
      throw new JsonValueError('AG-UI event is too deeply nested.', path);
    }
    if (ancestors.has(value)) throw new JsonValueError('Cyclic AG-UI events are not supported.', path);
    if (seen.has(value)) return;
    ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        if (value.length > AG_UI_LIMITS.maxCollectionItems) {
          throw new JsonValueError('AG-UI collection exceeds its supported item limit.', path);
        }
        value.forEach((entry, index) => visit(entry, [...path, index]));
        return;
      }
      for (const [key, entry] of Object.entries(value)) visit(entry, [...path, key]);
    } finally {
      ancestors.delete(value);
      seen.add(value);
    }
  };
  visit(event, []);
}

export function boundAgUiValidationIssues(
  issues: readonly AgUiValidationIssue[],
): readonly AgUiValidationIssue[] {
  return issues.length <= AG_UI_LIMITS.maxValidationIssues
    ? issues
    : issues.slice(issues.length - AG_UI_LIMITS.maxValidationIssues);
}

export function safeParseAgUiEvent(input: unknown): AgUiParseResult {
  try {
    const result = AgUiEventSchema.safeParse(input);
    if (result.success) {
      try {
        const event = normalizeAgUiEvent(result.data);
        enforceEventLimits(event);
        return { success: true, event };
      } catch (error) {
        const jsonError = error instanceof JsonValueError ? error : undefined;
        const zodError = error instanceof z.ZodError ? error : undefined;
        return {
          success: false,
          issues: zodError
            ? zodError.issues.map((issue) => ({
                code: 'invalid-event' as const,
                message: issue.message,
                path: wirePath(issue.path),
                eventType: result.data.type,
              }))
            : [
                {
                  code: 'invalid-event',
                  message: jsonError?.message ?? (error instanceof Error ? error.message : 'Invalid event payload.'),
                  path: jsonError?.path ?? [],
                  eventType: result.data.type,
                },
              ],
        };
      }
    }
    let eventType: string | undefined;
    try {
      eventType =
        typeof input === 'object' &&
        input !== null &&
        'type' in input &&
        typeof (input as { type?: unknown }).type === 'string'
          ? (input as { type: string }).type
          : undefined;
    } catch {
      eventType = undefined;
    }
    return {
      success: false,
      issues: result.error.issues.map((issue) => ({
        code: 'invalid-event',
        message: issue.message,
        path: wirePath(issue.path),
        ...(eventType === undefined ? {} : { eventType }),
      })),
    };
  } catch (error) {
    return {
      success: false,
      issues: [
        {
          code: 'invalid-event',
          message: error instanceof Error ? error.message : 'Event validation failed safely.',
          path: [],
        },
      ],
    };
  }
}

export function parseAgUiEvent(input: unknown): AgUiEvent {
  const result = safeParseAgUiEvent(input);
  if (result.success) return result.event;
  throw new AgUiProtocolValidationError(result.issues);
}

export function safeParseAgUiEventJson(json: string): AgUiParseResult {
  try {
    return safeParseAgUiEvent(JSON.parse(json));
  } catch (error) {
    return {
      success: false,
      issues: [
        {
          code: 'invalid-json',
          message: error instanceof Error ? error.message : 'Invalid JSON.',
          path: [],
        },
      ],
    };
  }
}

export function parseAgUiEventJson(json: string): AgUiEvent {
  const result = safeParseAgUiEventJson(json);
  if (result.success) return result.event;
  throw new AgUiProtocolValidationError(result.issues);
}

export class AgUiProtocolValidationError extends Error {
  readonly issues: readonly AgUiValidationIssue[];

  constructor(issues: readonly AgUiValidationIssue[]) {
    super(issues.map((issue) => issue.message).join('; '));
    this.name = 'AgUiProtocolValidationError';
    this.issues = issues;
  }
}
