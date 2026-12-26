import { applyJsonPatch, safeApplyJsonPatch } from './json-patch.js';
import {
  safeParseAgUiEvent,
  AG_UI_LIMITS,
  boundAgUiValidationIssues,
  cloneJsonValue,
  type AgUiContentPart,
  type AgUiEvent,
  type AgUiInterrupt,
  type AgUiMessage,
  type AgUiValidationIssue,
  type JsonPatchOperation,
} from './protocol.js';
import {
  isDeprecatedThinkingEvent,
  shimThinkingEvent,
  type ShimmedAgUiEvent,
} from './thinking-shim.js';

export type AgentRunStatus = 'idle' | 'running' | 'completed' | 'interrupted' | 'cancelled' | 'error';
export type AgentMessageRole =
  | 'developer'
  | 'system'
  | 'assistant'
  | 'user'
  | 'tool'
  | 'activity'
  | 'reasoning';
export type AgentStreamStatus = 'streaming' | 'complete';

export interface AgentMessageView {
  readonly id: string;
  readonly role: AgentMessageRole;
  readonly subagentRunId?: string | undefined;
  readonly text: string;
  readonly content?: unknown;
  readonly name?: string | undefined;
  readonly status: AgentStreamStatus;
  /**
   * When the turn arrived, in epoch milliseconds, taken from the event's own
   * optional `timestamp` (`protocol.ts:131`).
   *
   * Optional because the protocol's timestamp is optional. A stream that never
   * stamps its events leaves every turn without one, and a message restored
   * from a snapshot has no event to take it from — `AgUiMessage` carries no
   * time. Nothing in this package reads a clock, so an absent time stays
   * absent rather than silently becoming "now"; the transcript projection
   * renders it as `TRANSCRIPT_TIME_UNKNOWN`.
   */
  readonly at?: number | undefined;
  readonly streamMode?: 'explicit' | 'chunk' | undefined;
  readonly toolCallIds: readonly string[];
  readonly encryptedValue?: string | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

export type AgentToolCallStatus = 'streaming' | 'waiting' | 'completed' | 'error';

export interface AgentToolCallView {
  readonly id: string;
  readonly name: string;
  readonly parentMessageId?: string | undefined;
  readonly argumentsText: string;
  readonly arguments?: unknown;
  readonly result?: string | undefined;
  readonly resultParts?: readonly AgUiContentPart[] | undefined;
  readonly subagentRunId?: string | undefined;
  readonly resultMessageId?: string | undefined;
  readonly status: AgentToolCallStatus;
  /** When the first event of the call was stamped. Absent when the stream sent no timestamp. */
  readonly startedAt?: number | undefined;
  /** When the result arrived. The end of the arguments is not the end of the call. */
  readonly finishedAt?: number | undefined;
  readonly streamMode?: 'explicit' | 'chunk' | undefined;
  readonly encryptedValue?: string | undefined;
}

export interface AgentActivityView {
  readonly id: string;
  readonly activityType: string;
  readonly content: Readonly<Record<string, unknown>>;
}

export interface AgentReasoningView {
  readonly id: string;
  /** Visible, provider-supplied reasoning summary only; never derived chain of thought. */
  readonly summary: string;
  readonly status: AgentStreamStatus;
  readonly streamMode?: 'explicit' | 'chunk' | undefined;
  /** Opaque carryover. Consumers must not inspect, decode, or render this value. */
  readonly encryptedValue?: string | undefined;
}

export interface AgentStepView {
  readonly name: string;
  readonly status: 'running' | 'complete';
  readonly startedAt?: number | undefined;
  readonly finishedAt?: number | undefined;
}

export interface AgentEncryptedCarryover {
  readonly subtype: 'tool-call' | 'message';
  readonly entityId: string;
  /** Opaque provider value. */
  readonly value: string;
}

export interface AgentSidebandEvent {
  readonly kind: 'raw' | 'custom';
  readonly name?: string | undefined;
  readonly source?: string | undefined;
  readonly value: unknown;
}

export interface AgentRunErrorView {
  readonly message: string;
  readonly code?: string | undefined;
  readonly source?: 'agent' | 'transport' | undefined;
}

export interface AgentTokenUsageView {
  readonly provider?: string | undefined;
  readonly model?: string | undefined;
  readonly inputTokens?: number | undefined;
  readonly outputTokens?: number | undefined;
  readonly totalTokens?: number | undefined;
  readonly reasoningTokens?: number | undefined;
  readonly cachedInputTokens?: number | undefined;
}

export interface AgentSubagentView {
  readonly id: string;
  readonly name: string;
  readonly status: 'running' | 'completed' | 'suspended' | 'error';
  readonly parentSubagentRunId?: string | undefined;
  readonly parentToolCallId?: string | undefined;
  readonly parentMessageId?: string | undefined;
  readonly description?: string | undefined;
  readonly message?: string | undefined;
  readonly code?: string | undefined;
  readonly interruptIds?: readonly string[] | undefined;
  readonly result?: unknown;
}

export interface AgentRunViewModel {
  readonly subagents?: readonly AgentSubagentView[];
  readonly status: AgentRunStatus;
  readonly threadId?: string | undefined;
  readonly runId?: string | undefined;
  readonly parentRunId?: string | undefined;
  readonly startedAt?: number | undefined;
  readonly finishedAt?: number | undefined;
  readonly result?: unknown;
  readonly error?: AgentRunErrorView | undefined;
  readonly usage: readonly AgentTokenUsageView[];
  readonly state: unknown;
  readonly messages: readonly AgentMessageView[];
  readonly toolCalls: readonly AgentToolCallView[];
  readonly activities: readonly AgentActivityView[];
  readonly reasoning: readonly AgentReasoningView[];
  readonly encryptedCarryover: readonly AgentEncryptedCarryover[];
  readonly interrupts: readonly AgUiInterrupt[];
  readonly steps: readonly AgentStepView[];
  readonly sideband: readonly AgentSidebandEvent[];
  readonly validationIssues: readonly AgUiValidationIssue[];
  readonly eventCount: number;
  readonly rejectedEventCount: number;
  /**
   * Deprecated `THINKING_` frames rewritten onto the reasoning model before
   * reduction. Greater than zero means the agent still speaks the vocabulary
   * the pinned SDK removes at its `1.0.0`.
   */
  readonly shimmedThinkingEventCount: number;
  readonly activeTextMessageId?: string | undefined;
  readonly activeToolCallId?: string | undefined;
  readonly activeReasoningMessageId?: string | undefined;
  readonly reasoningPhaseId?: string | undefined;
}

export function createAgentRunViewModel(
  initial: Partial<Pick<AgentRunViewModel, 'state' | 'messages'>> = {},
): AgentRunViewModel {
  return {
    status: 'idle',
    state: initial.state,
    messages: initial.messages ?? [],
    toolCalls: [],
    activities: [],
    reasoning: [],
    encryptedCarryover: [],
    interrupts: [],
    steps: [],
    sideband: [],
    validationIssues: [],
    usage: [],
    eventCount: 0,
    rejectedEventCount: 0,
    shimmedThinkingEventCount: 0,
    reasoningPhaseId: undefined,
  };
}

function textFromContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter(
      (entry): entry is { type: 'text'; text: string } =>
        typeof entry === 'object' &&
        entry !== null &&
        'type' in entry &&
        entry.type === 'text' &&
        'text' in entry &&
        typeof entry.text === 'string',
    )
    .map((entry) => entry.text)
    .join('');
}

function toolResultFields(content: string | readonly AgUiContentPart[]) {
  if (typeof content === 'string') return { result: content };
  return { result: textFromContent(content), resultParts: structuredClone(content) };
}

function messageView(message: AgUiMessage): AgentMessageView {
  const content = 'content' in message ? message.content : undefined;
  const ownedContent = content === undefined ? undefined : cloneJsonValue(content);
  const encryptedValue = 'encryptedValue' in message ? message.encryptedValue : undefined;
  return {
    id: message.id,
    role: message.role,
    text: textFromContent(ownedContent),
    ...(ownedContent === undefined ? {} : { content: ownedContent }),
    ...('name' in message && message.name !== undefined ? { name: message.name } : {}),
    status: 'complete',
    toolCallIds:
      message.role === 'assistant'
        ? (message.toolCalls?.map((toolCall) => toolCall.id) ?? [])
        : message.role === 'tool'
          ? [message.toolCallId]
          : [],
    ...(encryptedValue === undefined ? {} : { encryptedValue }),
  };
}

function toolsFromMessages(messages: readonly AgUiMessage[]): AgentToolCallView[] {
  const result: AgentToolCallView[] = [];
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    for (const toolCall of message.toolCalls ?? []) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(toolCall.function.arguments);
      } catch {
        parsed = undefined;
      }
      result.push({
        id: toolCall.id,
        name: toolCall.function.name,
        parentMessageId: message.id,
        argumentsText: toolCall.function.arguments,
        ...(parsed === undefined ? {} : { arguments: parsed }),
        status: 'waiting',
        ...(toolCall.encryptedValue === undefined ? {} : { encryptedValue: toolCall.encryptedValue }),
      });
    }
  }
  for (const message of messages) {
    if (message.role !== 'tool') continue;
    const index = result.findIndex((toolCall) => toolCall.id === message.toolCallId);
    const completed: AgentToolCallView = {
      ...(index < 0
        ? { id: message.toolCallId, name: 'unknown', argumentsText: '' }
        : result[index]!),
      ...toolResultFields(message.content),
      resultMessageId: message.id,
      status: message.error === undefined ? 'completed' : 'error',
    };
    if (index < 0) result.push(completed);
    else result[index] = completed;
  }
  return result;
}

function activitiesFromMessages(messages: readonly AgUiMessage[]): AgentActivityView[] {
  return messages
    .filter((message): message is Extract<AgUiMessage, { role: 'activity' }> => message.role === 'activity')
    .map((message) => ({
      id: message.id,
      activityType: message.activityType,
      content: cloneJsonValue(message.content) as Record<string, unknown>,
    }));
}

function reasoningFromMessages(messages: readonly AgUiMessage[]): AgentReasoningView[] {
  return messages
    .filter((message): message is Extract<AgUiMessage, { role: 'reasoning' }> => message.role === 'reasoning')
    .map((message) => ({
      id: message.id,
      summary: message.content,
      status: 'complete',
      ...(message.encryptedValue === undefined ? {} : { encryptedValue: message.encryptedValue }),
    }));
}

function upsert<T extends { readonly id: string }>(items: readonly T[], item: T): readonly T[] {
  const index = items.findIndex((entry) => entry.id === item.id);
  if (index < 0) return [...items, item];
  return items.map((entry, entryIndex) => (entryIndex === index ? item : entry));
}

function issue(
  model: AgentRunViewModel,
  code: AgUiValidationIssue['code'],
  message: string,
  eventType: string,
  path: readonly (string | number)[] = [],
): AgentRunViewModel {
  return {
    ...model,
    validationIssues: boundAgUiValidationIssues([
      ...model.validationIssues,
      { code, message, path, eventType },
    ]),
  };
}

function getMessage(model: AgentRunViewModel, id: string) {
  return model.messages.find((message) => message.id === id);
}

function getTool(model: AgentRunViewModel, id: string) {
  return model.toolCalls.find((toolCall) => toolCall.id === id);
}

function getReasoning(model: AgentRunViewModel, id: string) {
  return model.reasoning.find((reasoning) => reasoning.id === id);
}

function encryptedFor(
  model: AgentRunViewModel,
  subtype: AgentEncryptedCarryover['subtype'],
  entityId: string,
) {
  return model.encryptedCarryover.find(
    (entry) => entry.subtype === subtype && entry.entityId === entityId,
  )?.value;
}

function parseToolArguments(model: AgentRunViewModel, toolCall: AgentToolCallView, eventType: string) {
  if (toolCall.argumentsText.trim() === '') return { model, toolCall };
  try {
    return {
      model,
      toolCall: { ...toolCall, arguments: JSON.parse(toolCall.argumentsText) } as AgentToolCallView,
    };
  } catch {
    return {
      model: issue(
        model,
        'invalid-sequence',
        `Tool call "${toolCall.id}" ended with invalid JSON arguments.`,
        eventType,
        ['toolCallId'],
      ),
      toolCall,
    };
  }
}

function finalizeText(
  model: AgentRunViewModel,
  eventType = 'TEXT_MESSAGE_CHUNK',
  validateExplicit = false,
): AgentRunViewModel {
  const id = model.activeTextMessageId;
  const message = id === undefined ? undefined : getMessage(model, id);
  const next =
    validateExplicit && message?.streamMode === 'explicit'
      ? issue(model, 'invalid-sequence', `Explicit text stream "${message.id}" ended without TEXT_MESSAGE_END.`, eventType)
      : model;
  return {
    ...next,
    messages:
      message === undefined
        ? next.messages
        : upsert(next.messages, { ...message, status: 'complete', streamMode: undefined }),
    activeTextMessageId: undefined,
  };
}

function finalizeReasoning(
  model: AgentRunViewModel,
  eventType = 'REASONING_MESSAGE_CHUNK',
  validateExplicit = false,
): AgentRunViewModel {
  const id = model.activeReasoningMessageId;
  const reasoning = id === undefined ? undefined : getReasoning(model, id);
  const next =
    validateExplicit && reasoning?.streamMode === 'explicit'
      ? issue(
          model,
          'invalid-sequence',
          `Explicit reasoning stream "${reasoning.id}" ended without its end event.`,
          eventType,
        )
      : model;
  return {
    ...next,
    reasoning:
      reasoning === undefined
        ? next.reasoning
        : upsert(next.reasoning, { ...reasoning, status: 'complete', streamMode: undefined }),
    activeReasoningMessageId: undefined,
  };
}

function finalizeTool(
  model: AgentRunViewModel,
  eventType: string,
  validateExplicit = false,
): AgentRunViewModel {
  const id = model.activeToolCallId;
  const tool = id === undefined ? undefined : getTool(model, id);
  if (tool === undefined) return { ...model, activeToolCallId: undefined };
  if (tool.status !== 'streaming') return { ...model, activeToolCallId: undefined };
  let next = model;
  if (validateExplicit && tool.streamMode === 'explicit') {
    next = issue(
      next,
      'invalid-sequence',
      `Explicit tool stream "${tool.id}" ended without TOOL_CALL_END.`,
      eventType,
    );
  }
  const parsed = parseToolArguments(next, tool, eventType);
  return {
    ...parsed.model,
    toolCalls: upsert(parsed.model.toolCalls, { ...parsed.toolCall, status: 'waiting', streamMode: undefined }),
    activeToolCallId: undefined,
  };
}

function finalizeStreams(model: AgentRunViewModel, eventType: string): AgentRunViewModel {
  return finalizeReasoning(
    finalizeTool(finalizeText(model, eventType, true), eventType, true),
    eventType,
    true,
  );
}

function applyPatch(
  model: AgentRunViewModel,
  value: unknown,
  operations: readonly JsonPatchOperation[],
  eventType: string,
): { model: AgentRunViewModel; value: unknown } {
  const result = safeApplyJsonPatch(value, operations);
  if (result.success) return { model, value: result.value };
  return {
    model: issue(
      model,
      'invalid-patch',
      result.error.message,
      eventType,
      [result.error.operationIndex, result.error.path],
    ),
    value,
  };
}

function snapshotMessages(model: AgentRunViewModel, snapshot: readonly AgUiMessage[]) {
  const includesActivities = snapshot.some((message) => message.role === 'activity');
  const includesReasoning = snapshot.some((message) => message.role === 'reasoning');
  const protocolMessages = snapshot.filter(
    (message) => message.role !== 'activity' && message.role !== 'reasoning',
  );
  const messages = protocolMessages.map(messageView);
  // Protocol messages carry no times, so a snapshot must not erase the ones already seen.
  const tools = toolsFromMessages(protocolMessages).map((tool) => {
    const known = getTool(model, tool.id);
    return {
      ...tool,
      ...(known?.startedAt === undefined ? {} : { startedAt: known.startedAt }),
      ...(known?.finishedAt === undefined ? {} : { finishedAt: known.finishedAt }),
    };
  });
  return {
    ...model,
    messages,
    toolCalls: tools,
    activities: includesActivities ? activitiesFromMessages(snapshot) : model.activities,
    reasoning: includesReasoning ? reasoningFromMessages(snapshot) : model.reasoning,
    encryptedCarryover: [
      ...(includesReasoning
        ? []
        : model.encryptedCarryover.filter(
            (entry) =>
              entry.subtype === 'message' &&
              model.reasoning.some((reasoning) => reasoning.id === entry.entityId),
          )),
      ...snapshot.flatMap((message): AgentEncryptedCarryover[] => {
        const entries: AgentEncryptedCarryover[] = [];
        if ('encryptedValue' in message && message.encryptedValue !== undefined) {
          entries.push({ subtype: 'message', entityId: message.id, value: message.encryptedValue });
        }
        if (message.role === 'assistant') {
          for (const tool of message.toolCalls ?? []) {
            if (tool.encryptedValue !== undefined) {
              entries.push({ subtype: 'tool-call', entityId: tool.id, value: tool.encryptedValue });
            }
          }
        }
        return entries;
      }),
    ],
    activeTextMessageId: undefined,
    activeToolCallId: undefined,
    activeReasoningMessageId: undefined,
  };
}

function hasSnapshotCollisions(messages: readonly AgUiMessage[]) {
  const messageIds = new Set<string>();
  const toolIds = new Set<string>();
  for (const message of messages) {
    if (messageIds.has(message.id)) return true;
    messageIds.add(message.id);
    if (message.role !== 'assistant') continue;
    for (const tool of message.toolCalls ?? []) {
      if (toolIds.has(tool.id)) return true;
      toolIds.add(tool.id);
    }
  }
  return false;
}

function clearThreadState(model: AgentRunViewModel): AgentRunViewModel {
  return {
    ...model,
    subagents: [],
    state: undefined,
    messages: [],
    toolCalls: [],
    activities: [],
    reasoning: [],
    encryptedCarryover: [],
    interrupts: [],
    steps: [],
    sideband: [],
    activeTextMessageId: undefined,
    activeToolCallId: undefined,
    activeReasoningMessageId: undefined,
    reasoningPhaseId: undefined,
  };
}

function mergeInputMessages(model: AgentRunViewModel, incoming: readonly AgUiMessage[]) {
  const projected = snapshotMessages(createAgentRunViewModel(), incoming);
  const entityIds = new Set([
    ...model.messages.map((entry) => entry.id),
    ...model.activities.map((entry) => entry.id),
    ...model.reasoning.map((entry) => entry.id),
    ...projected.messages.map((entry) => entry.id),
    ...projected.activities.map((entry) => entry.id),
    ...projected.reasoning.map((entry) => entry.id),
  ]);
  const toolIds = new Set([
    ...model.toolCalls.map((entry) => entry.id),
    ...projected.toolCalls.map((entry) => entry.id),
  ]);
  if (entityIds.size > AG_UI_LIMITS.maxMessages || toolIds.size > AG_UI_LIMITS.maxCollectionItems) {
    return issue(
      model,
      'invalid-sequence',
      'RUN_STARTED input would exceed retained message or tool-call limits.',
      'RUN_STARTED',
      ['input', 'messages'],
    );
  }
  let next = model;
  for (const message of projected.messages) {
    next = { ...next, messages: upsert(next.messages, message) };
  }
  for (const tool of projected.toolCalls) {
    const existing = getTool(next, tool.id);
    const merged =
      existing === undefined
        ? tool
        : {
            ...existing,
            ...tool,
            name: tool.name === 'unknown' ? existing.name : tool.name,
            argumentsText: tool.argumentsText === '' ? existing.argumentsText : tool.argumentsText,
          };
    next = { ...next, toolCalls: upsert(next.toolCalls, merged) };
  }
  for (const activity of projected.activities) {
    next = { ...next, activities: upsert(next.activities, activity) };
  }
  for (const reasoning of projected.reasoning) {
    next = { ...next, reasoning: upsert(next.reasoning, reasoning) };
  }
  for (const encrypted of projected.encryptedCarryover) {
    next = {
      ...next,
      encryptedCarryover: [
        ...next.encryptedCarryover.filter(
          (entry) => entry.subtype !== encrypted.subtype || entry.entityId !== encrypted.entityId,
        ),
        encrypted,
      ],
    };
  }
  return next;
}

function linkToolToParent(
  model: AgentRunViewModel,
  parentMessageId: string | undefined,
  toolCallId: string,
  eventType: string,
): AgentRunViewModel {
  if (parentMessageId === undefined) return model;
  const parent = getMessage(model, parentMessageId);
  if (parent === undefined) return model;
  if (parent.role !== 'assistant') {
    return issue(
      model,
      'invalid-sequence',
      `Tool call "${toolCallId}" references a missing or non-assistant parent message.`,
      eventType,
      ['parentMessageId'],
    );
  }
  if (parent.toolCallIds.includes(toolCallId)) return model;
  return {
    ...model,
    messages: upsert(model.messages, {
      ...parent,
      toolCallIds: [...parent.toolCallIds, toolCallId],
    }),
  };
}

function validateToolParents(model: AgentRunViewModel, eventType: string) {
  let next = model;
  for (const tool of model.toolCalls) {
    if (tool.parentMessageId === undefined) continue;
    const parent = getMessage(model, tool.parentMessageId);
    if (parent?.role === 'assistant' && parent.toolCallIds.includes(tool.id)) continue;
    next = issue(
      next,
      'invalid-sequence',
      `Tool call "${tool.id}" did not resolve to its assistant parent message.`,
      eventType,
      ['parentMessageId'],
    );
  }
  return next;
}

/**
 * Pure, deterministic reduction of one already-validated AG-UI event.
 *
 * A deprecated `THINKING_` frame is rewritten onto its reasoning equivalent
 * first, so the reduction below has exactly one reasoning path. The rewrite is
 * counted on the snapshot; validation issues raised afterwards name the
 * reasoning event the frame was folded onto, not the deprecated one.
 */
export function reduceAgUiEvent(model: AgentRunViewModel, event: AgUiEvent): AgentRunViewModel {
  if (isDeprecatedThinkingEvent(event)) {
    const counted: AgentRunViewModel = {
      ...model,
      shimmedThinkingEventCount: Number.isFinite(model.shimmedThinkingEventCount)
        ? model.shimmedThinkingEventCount + 1
        : 1,
    };
    return reduceShimmedAgUiEvent(
      counted,
      shimThinkingEvent(event, {
        runId: model.runId,
        activeReasoningMessageId: model.activeReasoningMessageId,
      }),
    );
  }
  return reduceShimmedAgUiEvent(model, event);
}

type SubagentEvent = Extract<AgUiEvent, { type: 'SUBAGENT_STARTED' | 'SUBAGENT_FINISHED' | 'SUBAGENT_ERROR' }>;

function reduceSubagent(model: AgentRunViewModel, event: SubagentEvent): AgentRunViewModel {
  const subagents = model.subagents ?? [];
  const id = event.subagentRunId;
  const prior = subagents.find(agent => agent.id === id);
  if (event.type === 'SUBAGENT_STARTED') {
    if (prior?.status === 'running' || (prior === undefined && subagents.length >= AG_UI_LIMITS.maxCollectionItems)) {
      return issue(model, 'invalid-sequence', 'Duplicate subagent or capacity reached.', event.type);
    }
    return { ...model, subagents: upsert(subagents, {
      id, name: event.name, status: 'running',
      ...(event.description === undefined ? {} : { description: event.description }),
      ...(event.parentSubagentRunId === undefined ? {} : { parentSubagentRunId: event.parentSubagentRunId }),
      ...(event.parentToolCallId === undefined ? {} : { parentToolCallId: event.parentToolCallId }),
      ...(event.parentMessageId === undefined ? {} : { parentMessageId: event.parentMessageId }),
    }) };
  }
  if (prior?.status !== 'running') return issue(model, 'invalid-sequence', 'Subagent ended without an active start.', event.type);
  return { ...model, subagents: upsert(subagents, finishSubagent(prior, event)) };
}

function finishSubagent(prior: AgentSubagentView, event: Exclude<SubagentEvent, { type: 'SUBAGENT_STARTED' }>): AgentSubagentView {
  if (event.type === 'SUBAGENT_ERROR') {
    return { ...prior, status: 'error', message: event.message, ...(event.code === undefined ? {} : { code: event.code }) };
  }
  const suspended = event.outcome?.type === 'suspended';
  return {
    ...prior,
    status: suspended ? 'suspended' : 'completed',
    ...(suspended && event.outcome?.interruptIds ? { interruptIds: [...event.outcome.interruptIds] } : {}),
    ...(event.result === undefined ? {} : { result: cloneJsonValue(event.result) }),
  };
}

function finishRun(model: AgentRunViewModel, current: Extract<AgUiEvent, { type: 'RUN_FINISHED' }>): AgentRunViewModel {
  let next = model;
  if (next.status !== 'running') {
    return issue(next, 'invalid-sequence', 'RUN_FINISHED arrived without an active run.', current.type);
  }
  if (next.runId !== current.runId || next.threadId !== current.threadId) {
    return issue(
      next,
      'invalid-sequence',
      'RUN_FINISHED identity does not match the active run.',
      current.type,
      ['runId'],
    );
  }
  const interrupted = current.outcome?.type === 'interrupt';
  next = finalizeStreams(next, current.type);
  next = validateToolParents(next, current.type);
  return {
    ...next,
    status: interrupted ? 'interrupted' : current.outcome?.type === 'cancelled' ? 'cancelled' : 'completed',
    threadId: current.threadId,
    runId: current.runId,
    ...(current.timestamp === undefined ? {} : { finishedAt: current.timestamp }),
    ...(!Object.hasOwn(current, 'result') || current.result === undefined
      ? {}
      : { result: cloneJsonValue(current.result) }),
    interrupts: interrupted
      ? current.outcome!.interrupts.map((interrupt) => ({
          ...interrupt,
          ...(interrupt.responseSchema === undefined
            ? {}
            : { responseSchema: cloneJsonValue(interrupt.responseSchema) as Record<string, unknown> }),
          ...(interrupt.metadata === undefined
            ? {}
            : { metadata: cloneJsonValue(interrupt.metadata) as Record<string, unknown> }),
        }))
      : [],
    usage: current.usage?.map((entry) => ({ ...entry })) ?? [],
    activeTextMessageId: undefined,
    activeToolCallId: undefined,
    activeReasoningMessageId: undefined,
    reasoningPhaseId: undefined,
  };
}

function startTextMessage(model: AgentRunViewModel, current: Extract<AgUiEvent, { type: 'TEXT_MESSAGE_START' }>): AgentRunViewModel {
  let next = model;
  if (
    getMessage(next, current.messageId) !== undefined ||
    getReasoning(next, current.messageId) !== undefined ||
    next.activeTextMessageId !== undefined
  ) {
    return issue(next, 'invalid-sequence', 'Duplicate or overlapping TEXT_MESSAGE_START ignored.', current.type, [
      'messageId',
    ]);
  }
  if (next.messages.length + next.reasoning.length + next.activities.length >= AG_UI_LIMITS.maxMessages) {
    return issue(next, 'invalid-sequence', 'Message limit reached; text stream start ignored.', current.type);
  }
  const encryptedValue = encryptedFor(next, 'message', current.messageId);
  const linkedToolCallIds = next.toolCalls
    .filter((toolCall) => toolCall.parentMessageId === current.messageId)
    .map((toolCall) => toolCall.id);
  if (linkedToolCallIds.length > 0 && current.role !== 'assistant') {
    next = issue(
      next,
      'invalid-sequence',
      'A non-assistant message cannot be the parent of a tool call.',
      current.type,
      ['role'],
    );
  }
  const message: AgentMessageView = {
    id: current.messageId,
    role: current.role,
    ...(current.subagentRunId === undefined ? {} : { subagentRunId: current.subagentRunId }),
    text: '',
    content: '',
    ...(current.name === undefined ? {} : { name: current.name }),
    status: 'streaming',
    ...(current.timestamp === undefined ? {} : { at: current.timestamp }),
    streamMode: 'explicit',
    toolCallIds: current.role === 'assistant' ? linkedToolCallIds : [],
    ...(encryptedValue === undefined ? {} : { encryptedValue }),
  };
  return { ...next, messages: upsert(next.messages, message), activeTextMessageId: current.messageId };
}

function startToolCall(model: AgentRunViewModel, current: Extract<AgUiEvent, { type: 'TOOL_CALL_START' }>): AgentRunViewModel {
  let next = model;
  if (getTool(next, current.toolCallId) !== undefined || next.activeToolCallId !== undefined) {
    return issue(next, 'invalid-sequence', 'Duplicate or overlapping TOOL_CALL_START ignored.', current.type, [
      'toolCallId',
    ]);
  }
  if (next.toolCalls.length >= AG_UI_LIMITS.maxCollectionItems) {
    return issue(next, 'invalid-sequence', 'Tool-call limit reached; TOOL_CALL_START ignored.', current.type);
  }
  const encryptedValue = encryptedFor(next, 'tool-call', current.toolCallId);
  const tool: AgentToolCallView = {
    id: current.toolCallId,
    name: current.toolCallName,
    ...(current.subagentRunId === undefined ? {} : { subagentRunId: current.subagentRunId }),
    ...(current.parentMessageId == null ? {} : { parentMessageId: current.parentMessageId }),
    argumentsText: '',
    status: 'streaming',
    ...(current.timestamp === undefined ? {} : { startedAt: current.timestamp }),
    streamMode: 'explicit',
    ...(encryptedValue === undefined ? {} : { encryptedValue }),
  };
  next = linkToolToParent(next, current.parentMessageId, current.toolCallId, current.type);
  return { ...next, toolCalls: upsert(next.toolCalls, tool), activeToolCallId: current.toolCallId };
}

function completeToolCall(model: AgentRunViewModel, current: Extract<AgUiEvent, { type: 'TOOL_CALL_RESULT' }>): AgentRunViewModel {
  const next = model;
  let tool = getTool(next, current.toolCallId);
  if (tool === undefined || tool.status !== 'waiting') {
    return issue(
      next,
      'invalid-sequence',
      'Tool result arrived before TOOL_CALL_END or for an unknown call.',
      current.type,
      ['toolCallId'],
    );
  }
  const existingMessage = getMessage(next, current.messageId);
  if (existingMessage !== undefined || getReasoning(next, current.messageId) !== undefined) {
    return issue(next, 'invalid-sequence', 'Tool result messageId collides with an existing message.', current.type, [
      'messageId',
    ]);
  }
  if (next.messages.length + next.reasoning.length + next.activities.length >= AG_UI_LIMITS.maxMessages) {
    return issue(next, 'invalid-sequence', 'Message limit reached; tool result ignored.', current.type);
  }
  const message: AgentMessageView = {
    id: current.messageId,
    role: 'tool',
    text: textFromContent(current.content),
    content: cloneJsonValue(current.content),
    status: 'complete',
    ...(current.timestamp === undefined ? {} : { at: current.timestamp }),
    toolCallIds: [current.toolCallId],
  };
  return {
    ...next,
    toolCalls: upsert(next.toolCalls, {
      ...tool,
      ...toolResultFields(current.content),
      resultMessageId: current.messageId,
      status: 'completed',
      ...(current.timestamp === undefined ? {} : { finishedAt: current.timestamp }),
    }),
    messages: upsert(next.messages, message),
    activeToolCallId: undefined,
  };
}

function reduceShimmedAgUiEvent(
  model: AgentRunViewModel,
  event: ShimmedAgUiEvent,
): AgentRunViewModel {
  let next: AgentRunViewModel = { ...model, eventCount: model.eventCount + 1 };

  if (next.status === 'idle' && event.type !== 'RUN_STARTED') {
    return issue(next, 'invalid-sequence', `${event.type} arrived before RUN_STARTED.`, event.type);
  }

  if (
    (next.status !== 'idle' && next.status !== 'running') &&
    event.type !== 'RUN_STARTED'
  ) {
    return issue(next, 'invalid-sequence', `Late ${event.type} event ignored after terminal run state.`, event.type);
  }

  switch (event.type) {
    case 'SUBAGENT_STARTED':
    case 'SUBAGENT_FINISHED':
    case 'SUBAGENT_ERROR':
      return reduceSubagent(next, event);
    case 'RUN_STARTED': {
      const current = event as Extract<AgUiEvent, { type: 'RUN_STARTED' }>;
      if (next.status === 'running') {
        return issue(next, 'invalid-sequence', 'RUN_STARTED arrived while another run is active.', current.type);
      }
      if (
        current.input !== undefined &&
        (current.input.threadId !== current.threadId ||
          current.input.runId !== current.runId ||
          (current.input.parentRunId !== undefined && current.input.parentRunId !== current.parentRunId))
      ) {
        return issue(next, 'invalid-sequence', 'RUN_STARTED input identity does not match its envelope.', current.type, [
          'input',
        ]);
      }
      if (current.input !== undefined && hasSnapshotCollisions(current.input.messages)) {
        return issue(next, 'invalid-sequence', 'RUN_STARTED input contains duplicate message or tool IDs.', current.type, [
          'input',
          'messages',
        ]);
      }
      const threadBase =
        next.threadId !== undefined && next.threadId !== current.threadId ? clearThreadState(next) : next;
      const seeded =
        current.input === undefined ? threadBase : mergeInputMessages(threadBase, current.input.messages);
      return {
        ...seeded,
        status: 'running',
        threadId: current.threadId,
        runId: current.runId,
        parentRunId: current.parentRunId,
        startedAt: current.timestamp,
        finishedAt: undefined,
        result: undefined,
        error: undefined,
        usage: [],
        ...(current.input === undefined || current.input.state === undefined
          ? {}
          : { state: cloneJsonValue(current.input.state) }),
        toolCalls: seeded.toolCalls,
        activities: seeded.activities,
        reasoning: seeded.reasoning,
        encryptedCarryover: seeded.encryptedCarryover,
        interrupts: [],
        steps: [],
        sideband: [],
        validationIssues: seeded.validationIssues,
        activeTextMessageId: undefined,
        activeToolCallId: undefined,
        activeReasoningMessageId: undefined,
        reasoningPhaseId: undefined,
      };
    }
    case 'RUN_FINISHED':
      return finishRun(next, event);
    case 'RUN_ERROR': {
      const current = event as Extract<AgUiEvent, { type: 'RUN_ERROR' }>;
      if (next.status !== 'running') {
        return issue(next, 'invalid-sequence', 'RUN_ERROR arrived without an active run.', current.type);
      }
      next = finalizeStreams(next, current.type);
      return {
        ...next,
        status: 'error',
        error: {
          message: current.message,
          ...(current.code === undefined ? {} : { code: current.code }),
        },
        usage: current.usage?.map((entry) => ({ ...entry })) ?? [],
        ...(current.timestamp === undefined ? {} : { finishedAt: current.timestamp }),
        activeTextMessageId: undefined,
        activeToolCallId: undefined,
        activeReasoningMessageId: undefined,
        reasoningPhaseId: undefined,
      };
    }
    case 'STEP_STARTED': {
      const current = event as Extract<AgUiEvent, { type: 'STEP_STARTED' }>;
      if (next.steps.length >= AG_UI_LIMITS.maxCollectionItems) {
        return issue(next, 'invalid-sequence', 'Step limit reached; STEP_STARTED ignored.', current.type);
      }
      return {
        ...next,
        steps: [
          ...next.steps,
          {
            name: current.stepName,
            status: 'running',
            ...(current.timestamp === undefined ? {} : { startedAt: current.timestamp }),
          },
        ],
      };
    }
    case 'STEP_FINISHED': {
      const current = event as Extract<AgUiEvent, { type: 'STEP_FINISHED' }>;
      let index = -1;
      for (let stepIndex = next.steps.length - 1; stepIndex >= 0; stepIndex -= 1) {
        const step = next.steps[stepIndex];
        if (step?.name === current.stepName && step.status === 'running') {
          index = stepIndex;
          break;
        }
      }
      if (index < 0) {
        next = issue(next, 'invalid-sequence', `Step "${current.stepName}" finished before it started.`, current.type);
        return next;
      }
      return {
        ...next,
        steps: next.steps.map((step, stepIndex) =>
          stepIndex === index
            ? {
                ...step,
                status: 'complete',
                ...(current.timestamp === undefined ? {} : { finishedAt: current.timestamp }),
              }
            : step,
        ),
      };
    }
    case 'TEXT_MESSAGE_START':
      return startTextMessage(next, event);
    case 'TEXT_MESSAGE_CONTENT': {
      const current = event as Extract<AgUiEvent, { type: 'TEXT_MESSAGE_CONTENT' }>;
      let message = getMessage(next, current.messageId);
      if (message === undefined) {
        return issue(next, 'invalid-sequence', 'Text content arrived before TEXT_MESSAGE_START.', current.type, [
          'messageId',
        ]);
      }
      if (message.status !== 'streaming' || next.activeTextMessageId !== current.messageId) {
        return issue(next, 'invalid-sequence', 'Text content arrived after its stream ended.', current.type, [
          'messageId',
        ]);
      }
      if (message.text.length + current.delta.length > AG_UI_LIMITS.maxRetainedTextCharacters) {
        return issue(next, 'invalid-sequence', 'Text message exceeds its retained-size limit.', current.type, ['delta']);
      }
      const updated = { ...message, text: message.text + current.delta, content: message.text + current.delta };
      return { ...next, messages: upsert(next.messages, updated), activeTextMessageId: current.messageId };
    }
    case 'TEXT_MESSAGE_END': {
      const current = event as Extract<AgUiEvent, { type: 'TEXT_MESSAGE_END' }>;
      const message = getMessage(next, current.messageId);
      if (message === undefined) {
        return issue(next, 'invalid-sequence', 'TEXT_MESSAGE_END arrived for an unknown message.', current.type, [
          'messageId',
        ]);
      }
      if (message.status !== 'streaming' || next.activeTextMessageId !== current.messageId) {
        return issue(next, 'invalid-sequence', 'Duplicate TEXT_MESSAGE_END ignored.', current.type, ['messageId']);
      }
      return {
        ...next,
        messages: upsert(next.messages, { ...message, status: 'complete', streamMode: undefined }),
        activeTextMessageId: next.activeTextMessageId === current.messageId ? undefined : next.activeTextMessageId,
      };
    }
    case 'TEXT_MESSAGE_CHUNK': {
      const current = event as Extract<AgUiEvent, { type: 'TEXT_MESSAGE_CHUNK' }>;
      const id = current.messageId ?? next.activeTextMessageId;
      if (id === undefined) {
        return issue(next, 'invalid-sequence', 'The first TEXT_MESSAGE_CHUNK requires messageId.', current.type, [
          'messageId',
        ]);
      }
      if (next.activeTextMessageId !== undefined && next.activeTextMessageId !== id) {
        const active = getMessage(next, next.activeTextMessageId);
        if (active?.streamMode === 'explicit') {
          return issue(next, 'invalid-sequence', 'Text chunk cannot replace an unfinished explicit stream.', current.type);
        }
        next = finalizeText(next, current.type);
      }
      let message = getMessage(next, id);
      if (message === undefined && getReasoning(next, id) !== undefined) {
        return issue(next, 'invalid-sequence', 'Text messageId collides with a reasoning message.', current.type, [
          'messageId',
        ]);
      }
      if (message?.status === 'complete') {
        return issue(next, 'invalid-sequence', 'Text chunk arrived after its stream ended.', current.type, [
          'messageId',
        ]);
      }
      if (message === undefined) {
        if (next.messages.length + next.reasoning.length + next.activities.length >= AG_UI_LIMITS.maxMessages) {
          return issue(next, 'invalid-sequence', 'Message limit reached; text chunk ignored.', current.type);
        }
        const linkedToolCallIds = next.toolCalls
          .filter((toolCall) => toolCall.parentMessageId === id)
          .map((toolCall) => toolCall.id);
        const role = current.role ?? 'assistant';
        if (linkedToolCallIds.length > 0 && role !== 'assistant') {
          next = issue(
            next,
            'invalid-sequence',
            'A non-assistant message cannot be the parent of a tool call.',
            current.type,
            ['role'],
          );
        }
        message = {
          id,
          role,
          text: '',
          content: '',
          ...(current.name === undefined ? {} : { name: current.name }),
          status: 'streaming',
          ...(current.timestamp === undefined ? {} : { at: current.timestamp }),
          streamMode: 'chunk',
          toolCallIds: role === 'assistant' ? linkedToolCallIds : [],
        };
      }
      const delta = current.delta ?? '';
      if (message.text.length + delta.length > AG_UI_LIMITS.maxRetainedTextCharacters) {
        return issue(next, 'invalid-sequence', 'Text message exceeds its retained-size limit.', current.type, ['delta']);
      }
      return {
        ...next,
        messages: upsert(next.messages, {
          ...message,
          text: message.text + delta,
          content: message.text + delta,
        }),
        activeTextMessageId: id,
      };
    }
    case 'TOOL_CALL_START':
      return startToolCall(next, event);
    case 'TOOL_CALL_ARGS': {
      const current = event as Extract<AgUiEvent, { type: 'TOOL_CALL_ARGS' }>;
      let tool = getTool(next, current.toolCallId);
      if (tool === undefined) {
        return issue(next, 'invalid-sequence', 'Tool arguments arrived before TOOL_CALL_START.', current.type, [
          'toolCallId',
        ]);
      }
      if (tool.status !== 'streaming' || next.activeToolCallId !== current.toolCallId) {
        return issue(next, 'invalid-sequence', 'Tool arguments arrived after their stream ended.', current.type, [
          'toolCallId',
        ]);
      }
      if (tool.argumentsText.length + current.delta.length > AG_UI_LIMITS.maxRetainedTextCharacters) {
        return issue(next, 'invalid-sequence', 'Tool arguments exceed their retained-size limit.', current.type, ['delta']);
      }
      return {
        ...next,
        toolCalls: upsert(next.toolCalls, { ...tool, argumentsText: tool.argumentsText + current.delta }),
        activeToolCallId: current.toolCallId,
      };
    }
    case 'TOOL_CALL_END': {
      const current = event as Extract<AgUiEvent, { type: 'TOOL_CALL_END' }>;
      const tool = getTool(next, current.toolCallId);
      if (tool === undefined) {
        return issue(next, 'invalid-sequence', 'TOOL_CALL_END arrived for an unknown tool call.', current.type, [
          'toolCallId',
        ]);
      }
      if (tool.status !== 'streaming' || next.activeToolCallId !== current.toolCallId) {
        return issue(next, 'invalid-sequence', 'Duplicate TOOL_CALL_END ignored.', current.type, ['toolCallId']);
      }
      const parsed = parseToolArguments(next, tool, current.type);
      return {
        ...parsed.model,
        toolCalls: upsert(parsed.model.toolCalls, {
          ...parsed.toolCall,
          status: 'waiting',
          streamMode: undefined,
        }),
        activeToolCallId: next.activeToolCallId === current.toolCallId ? undefined : next.activeToolCallId,
      };
    }
    case 'TOOL_CALL_CHUNK': {
      const current = event as Extract<AgUiEvent, { type: 'TOOL_CALL_CHUNK' }>;
      const id = current.toolCallId ?? next.activeToolCallId;
      if (id === undefined) {
        return issue(next, 'invalid-sequence', 'The first TOOL_CALL_CHUNK requires toolCallId.', current.type, [
          'toolCallId',
        ]);
      }
      if (next.activeToolCallId !== undefined && next.activeToolCallId !== id) {
        const active = getTool(next, next.activeToolCallId);
        if (active?.streamMode === 'explicit') {
          return issue(next, 'invalid-sequence', 'Tool chunk cannot replace an unfinished explicit stream.', current.type);
        }
        next = finalizeTool(next, current.type);
      }
      let tool = getTool(next, id);
      if (tool !== undefined && tool.status !== 'streaming') {
        return issue(next, 'invalid-sequence', 'Tool chunk arrived after its stream ended.', current.type, [
          'toolCallId',
        ]);
      }
      if (tool === undefined) {
        if (current.toolCallName === undefined) {
          return issue(next, 'invalid-sequence', 'The first TOOL_CALL_CHUNK requires toolCallName.', current.type, [
            'toolCallName',
          ]);
        }
        if (next.toolCalls.length >= AG_UI_LIMITS.maxCollectionItems) {
          return issue(next, 'invalid-sequence', 'Tool-call limit reached; tool chunk ignored.', current.type);
        }
        tool = {
          id,
          name: current.toolCallName,
          ...(current.parentMessageId == null ? {} : { parentMessageId: current.parentMessageId }),
          argumentsText: '',
          status: 'streaming',
          ...(current.timestamp === undefined ? {} : { startedAt: current.timestamp }),
          streamMode: 'chunk',
        };
        next = linkToolToParent(next, current.parentMessageId, id, current.type);
      }
      if (
        tool.argumentsText.length + (current.delta?.length ?? 0) >
        AG_UI_LIMITS.maxRetainedTextCharacters
      ) {
        return issue(next, 'invalid-sequence', 'Tool arguments exceed their retained-size limit.', current.type, ['delta']);
      }
      return {
        ...next,
        toolCalls: upsert(next.toolCalls, {
          ...tool,
          argumentsText: tool.argumentsText + (current.delta ?? ''),
        }),
        activeToolCallId: id,
      };
    }
    case 'TOOL_CALL_RESULT':
      return completeToolCall(next, event);
    case 'STATE_SNAPSHOT': {
      const current = event as Extract<AgUiEvent, { type: 'STATE_SNAPSHOT' }>;
      return { ...next, state: cloneJsonValue(current.snapshot) };
    }
    case 'STATE_DELTA': {
      const current = event as Extract<AgUiEvent, { type: 'STATE_DELTA' }>;
      const patched = applyPatch(next, next.state, current.delta as JsonPatchOperation[], current.type);
      return { ...patched.model, state: patched.value };
    }
    case 'MESSAGES_SNAPSHOT': {
      const current = event as Extract<AgUiEvent, { type: 'MESSAGES_SNAPSHOT' }>;
      if (hasSnapshotCollisions(current.messages)) {
        return issue(next, 'invalid-sequence', 'Message snapshot contains duplicate message or tool IDs.', current.type, [
          'messages',
        ]);
      }
      return snapshotMessages(next, current.messages);
    }
    case 'ACTIVITY_SNAPSHOT': {
      const current = event as Extract<AgUiEvent, { type: 'ACTIVITY_SNAPSHOT' }>;
      if (current.replace === false && next.activities.some((activity) => activity.id === current.messageId)) {
        return next;
      }
      if (
        !next.activities.some((activity) => activity.id === current.messageId) &&
        next.messages.length + next.reasoning.length + next.activities.length >= AG_UI_LIMITS.maxMessages
      ) {
        return issue(next, 'invalid-sequence', 'Message limit reached; activity snapshot ignored.', current.type);
      }
      return {
        ...next,
        activities: upsert(next.activities, {
          id: current.messageId,
          activityType: current.activityType,
          content: applyJsonPatch(current.content, []),
        }),
      };
    }
    case 'ACTIVITY_DELTA': {
      const current = event as Extract<AgUiEvent, { type: 'ACTIVITY_DELTA' }>;
      const activity = next.activities.find((entry) => entry.id === current.messageId);
      if (activity === undefined) {
        return issue(next, 'invalid-sequence', 'Activity delta arrived before ACTIVITY_SNAPSHOT.', current.type, [
          'messageId',
        ]);
      }
      const patched = applyPatch(next, activity.content, current.patch as JsonPatchOperation[], current.type);
      if (patched.model !== next) return patched.model;
      return {
        ...next,
        activities: upsert(next.activities, {
          id: activity.id,
          activityType: current.activityType,
          content: patched.value as Record<string, unknown>,
        }),
      };
    }
    case 'REASONING_START': {
      const current = event as Extract<AgUiEvent, { type: 'REASONING_START' }>;
      if (next.reasoningPhaseId !== undefined) {
        return issue(next, 'invalid-sequence', 'Duplicate REASONING_START ignored.', current.type);
      }
      return { ...next, reasoningPhaseId: current.messageId };
    }
    case 'REASONING_MESSAGE_START': {
      const current = event as Extract<AgUiEvent, { type: 'REASONING_MESSAGE_START' }>;
      if (
        getReasoning(next, current.messageId) !== undefined ||
        getMessage(next, current.messageId) !== undefined ||
        next.activeReasoningMessageId !== undefined
      ) {
        return issue(next, 'invalid-sequence', 'Duplicate or overlapping reasoning start ignored.', current.type, [
          'messageId',
        ]);
      }
      if (next.messages.length + next.reasoning.length + next.activities.length >= AG_UI_LIMITS.maxMessages) {
        return issue(next, 'invalid-sequence', 'Message limit reached; reasoning start ignored.', current.type);
      }
      const encryptedValue = encryptedFor(next, 'message', current.messageId);
      const reasoning: AgentReasoningView = {
        id: current.messageId,
        summary: '',
        status: 'streaming',
        streamMode: 'explicit',
        ...(encryptedValue === undefined ? {} : { encryptedValue }),
      };
      return {
        ...next,
        reasoning: upsert(next.reasoning, reasoning),
        activeReasoningMessageId: current.messageId,
      };
    }
    case 'REASONING_MESSAGE_CONTENT': {
      const current = event as Extract<AgUiEvent, { type: 'REASONING_MESSAGE_CONTENT' }>;
      let reasoning = getReasoning(next, current.messageId);
      if (reasoning === undefined) {
        return issue(next, 'invalid-sequence', 'Reasoning content arrived before its start.', current.type, [
          'messageId',
        ]);
      }
      if (reasoning.status !== 'streaming' || next.activeReasoningMessageId !== current.messageId) {
        return issue(next, 'invalid-sequence', 'Reasoning content arrived after its stream ended.', current.type, [
          'messageId',
        ]);
      }
      if (reasoning.summary.length + current.delta.length > AG_UI_LIMITS.maxRetainedTextCharacters) {
        return issue(next, 'invalid-sequence', 'Reasoning summary exceeds its retained-size limit.', current.type, ['delta']);
      }
      return {
        ...next,
        reasoning: upsert(next.reasoning, { ...reasoning, summary: reasoning.summary + current.delta }),
        activeReasoningMessageId: current.messageId,
      };
    }
    case 'REASONING_MESSAGE_CHUNK': {
      const current = event as Extract<AgUiEvent, { type: 'REASONING_MESSAGE_CHUNK' }>;
      const id = current.messageId ?? next.activeReasoningMessageId;
      if (id === undefined) {
        return issue(next, 'invalid-sequence', 'The first reasoning chunk requires messageId.', current.type, [
          'messageId',
        ]);
      }
      if (next.activeReasoningMessageId !== undefined && next.activeReasoningMessageId !== id) {
        const active = getReasoning(next, next.activeReasoningMessageId);
        if (active?.streamMode === 'explicit') {
          return issue(next, 'invalid-sequence', 'Reasoning chunk cannot replace an unfinished explicit stream.', current.type);
        }
        next = finalizeReasoning(next, current.type);
      }
      const existingReasoning = getReasoning(next, id);
      if (existingReasoning === undefined && getMessage(next, id) !== undefined) {
        return issue(next, 'invalid-sequence', 'Reasoning messageId collides with a regular message.', current.type, [
          'messageId',
        ]);
      }
      if (
        existingReasoning === undefined &&
        next.messages.length + next.reasoning.length + next.activities.length >= AG_UI_LIMITS.maxMessages
      ) {
        return issue(next, 'invalid-sequence', 'Message limit reached; reasoning chunk ignored.', current.type);
      }
      const reasoning =
        existingReasoning ??
        ({ id, summary: '', status: 'streaming', streamMode: 'chunk' } as const);
      if (reasoning.status !== 'streaming') {
        return issue(next, 'invalid-sequence', 'Reasoning chunk arrived after its stream ended.', current.type, [
          'messageId',
        ]);
      }
      if (
        reasoning.summary.length + (current.delta?.length ?? 0) >
        AG_UI_LIMITS.maxRetainedTextCharacters
      ) {
        return issue(next, 'invalid-sequence', 'Reasoning summary exceeds its retained-size limit.', current.type, ['delta']);
      }
      return {
        ...next,
        reasoning: upsert(next.reasoning, {
          ...reasoning,
          summary: reasoning.summary + (current.delta ?? ''),
        }),
        activeReasoningMessageId: id,
      };
    }
    case 'REASONING_MESSAGE_END': {
      const current = event as Extract<AgUiEvent, { type: 'REASONING_MESSAGE_END' }>;
      const reasoning = getReasoning(next, current.messageId);
      if (reasoning === undefined) {
        return issue(next, 'invalid-sequence', 'Reasoning ended for an unknown message.', current.type, [
          'messageId',
        ]);
      }
      if (reasoning.status !== 'streaming' || next.activeReasoningMessageId !== current.messageId) {
        return issue(next, 'invalid-sequence', 'Duplicate reasoning end ignored.', current.type, ['messageId']);
      }
      return {
        ...next,
        reasoning: upsert(next.reasoning, { ...reasoning, status: 'complete', streamMode: undefined }),
        activeReasoningMessageId:
          next.activeReasoningMessageId === current.messageId ? undefined : next.activeReasoningMessageId,
      };
    }
    case 'REASONING_END': {
      const current = event as Extract<AgUiEvent, { type: 'REASONING_END' }>;
      if (next.reasoningPhaseId === undefined) {
        return issue(next, 'invalid-sequence', 'REASONING_END arrived without REASONING_START.', current.type);
      }
      if (next.reasoningPhaseId !== current.messageId) {
        return issue(next, 'invalid-sequence', 'REASONING_END messageId does not match its phase.', current.type, [
          'messageId',
        ]);
      }
      if (next.activeReasoningMessageId !== undefined) {
        return issue(next, 'invalid-sequence', 'REASONING_END arrived before REASONING_MESSAGE_END.', current.type);
      }
      return { ...next, reasoningPhaseId: undefined };
    }
    case 'REASONING_ENCRYPTED_VALUE': {
      const current = event as Extract<AgUiEvent, { type: 'REASONING_ENCRYPTED_VALUE' }>;
      const carryover: AgentEncryptedCarryover = {
        subtype: current.subtype,
        entityId: current.entityId,
        value: current.encryptedValue,
      };
      const retained = next.encryptedCarryover.filter(
        (entry) => entry.subtype !== carryover.subtype || entry.entityId !== carryover.entityId,
      );
      if (
        retained.length >= AG_UI_LIMITS.maxCollectionItems &&
        !next.encryptedCarryover.some(
          (entry) => entry.subtype === carryover.subtype && entry.entityId === carryover.entityId,
        )
      ) {
        return issue(next, 'invalid-sequence', 'Encrypted carryover limit reached; value ignored.', current.type);
      }
      if (current.subtype === 'message') {
        const reasoning = getReasoning(next, current.entityId);
        const message = getMessage(next, current.entityId);
        return {
          ...next,
          encryptedCarryover: [...retained, carryover],
          messages:
            message === undefined
              ? next.messages
              : upsert(next.messages, { ...message, encryptedValue: current.encryptedValue }),
          reasoning:
            reasoning === undefined
              ? next.reasoning
              : upsert(next.reasoning, { ...reasoning, encryptedValue: current.encryptedValue }),
        };
      }
      const tool = getTool(next, current.entityId);
      return {
        ...next,
        encryptedCarryover: [...retained, carryover],
        toolCalls:
          tool === undefined
            ? next.toolCalls
            : upsert(next.toolCalls, { ...tool, encryptedValue: current.encryptedValue }),
      };
    }
    case 'CUSTOM': {
      const current = event as Extract<AgUiEvent, { type: 'CUSTOM' }>;
      return {
        ...next,
        sideband: [
          ...next.sideband.slice(-99),
          { kind: 'custom', name: current.name, value: cloneJsonValue(current.value) },
        ],
      };
    }
    case 'RAW': {
      const current = event as Extract<AgUiEvent, { type: 'RAW' }>;
      return {
        ...next,
        sideband: [
          ...next.sideband.slice(-99),
          {
            kind: 'raw',
            ...(current.source === undefined ? {} : { source: current.source }),
            value: cloneJsonValue(current.event),
          },
        ],
      };
    }
    default:
      event satisfies never;
      return next;
  }
}

/** Validates unknown wire data and records failures without throwing or corrupting state. */
export function ingestAgUiEvent(model: AgentRunViewModel, input: unknown): AgentRunViewModel {
  const parsed = safeParseAgUiEvent(input);
  if (parsed.success) return reduceAgUiEvent(model, parsed.event);
  return {
    ...model,
    validationIssues: boundAgUiValidationIssues([...model.validationIssues, ...parsed.issues]),
    rejectedEventCount: model.rejectedEventCount + 1,
  };
}

/**
 * Ends a run whose transport terminated without an AG-UI terminal event.
 *
 * The guard is on the run's **outcome**, not on whether it ever started. A
 * transport that dies before `RUN_STARTED` — the backend is down, DNS fails, a
 * 502 — is the first failure a new consumer meets, and returning the model
 * unchanged made a dead backend indistinguishable from one that connected and
 * sent nothing (#182). An `idle` run therefore records the failure and ends at
 * `error`, which `toSurfaceState` renders as `offline` on every surface. A
 * transport that connects and closes cleanly having sent nothing still leaves
 * the run `idle`, so the two stay distinguishable.
 *
 * `completed`, `interrupted` and `error` are refused, and not for symmetry:
 * `reduceAgUiEvent` treats all three as terminal and rejects late events from
 * them, so a socket closing after `RUN_FINISHED` is normal termination rather
 * than a failure. Refusing `interrupted` specifically protects the host's
 * interrupt-response flow — this function sets `status: 'error'`, so recording
 * there would render a run that finished by asking a person for input as one
 * that failed, while its `interrupts` array survived to be read by a surface
 * no longer in the state that reads it. And the first failure wins: an `error`
 * run keeps its original reason instead of having a later socket close
 * overwrite it.
 */
export function recordAgUiTransportFailure(
  model: AgentRunViewModel,
  message: string,
  code = 'AG_UI_TRANSPORT_ERROR',
): AgentRunViewModel {
  if (model.status !== 'idle' && model.status !== 'running') {
    return model;
  }
  const next = finalizeStreams(model, code);
  return {
    ...next,
    status: 'error',
    error: { message, code, source: 'transport' },
    activeTextMessageId: undefined,
    activeToolCallId: undefined,
    activeReasoningMessageId: undefined,
    reasoningPhaseId: undefined,
  };
}

export function reduceAgUiEvents(
  model: AgentRunViewModel,
  events: Iterable<unknown>,
): AgentRunViewModel {
  return reduceAgUiEventsWithStats(model, events).snapshot;
}

export interface ReduceAgUiEventsResult {
  readonly snapshot: AgentRunViewModel;
  /** Actual reducer/upsert passes after compatible adjacent deltas are coalesced. */
  readonly reductionCount: number;
}

type CoalescibleDeltaEvent = Extract<
  AgUiEvent,
  {
    type:
      | 'TEXT_MESSAGE_CONTENT'
      | 'TEXT_MESSAGE_CHUNK'
      | 'TOOL_CALL_ARGS'
      | 'TOOL_CALL_CHUNK'
      | 'THINKING_TEXT_MESSAGE_CONTENT'
      | 'REASONING_MESSAGE_CONTENT'
      | 'REASONING_MESSAGE_CHUNK';
  }
>;

function coalescibleDelta(event: AgUiEvent): event is CoalescibleDeltaEvent {
  return (
    event.type === 'TEXT_MESSAGE_CONTENT' ||
    event.type === 'TEXT_MESSAGE_CHUNK' ||
    event.type === 'TOOL_CALL_ARGS' ||
    event.type === 'TOOL_CALL_CHUNK' ||
    event.type === 'THINKING_TEXT_MESSAGE_CONTENT' ||
    event.type === 'REASONING_MESSAGE_CONTENT' ||
    event.type === 'REASONING_MESSAGE_CHUNK'
  );
}

function deltaText(event: CoalescibleDeltaEvent): string {
  return event.delta ?? '';
}

function compatibleDelta(left: CoalescibleDeltaEvent, right: AgUiEvent): right is CoalescibleDeltaEvent {
  if (!coalescibleDelta(right) || left.type !== right.type) return false;
  const leftRecord = left as unknown as Record<string, unknown>;
  const rightRecord = right as unknown as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).filter((key) => key !== 'delta');
  const rightKeys = Object.keys(rightRecord).filter((key) => key !== 'delta');
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every((key) => Object.hasOwn(rightRecord, key) && Object.is(leftRecord[key], rightRecord[key]))
  );
}

function streamText(model: AgentRunViewModel, event: CoalescibleDeltaEvent): string | undefined {
  switch (event.type) {
    case 'TEXT_MESSAGE_CONTENT':
      return getMessage(model, event.messageId)?.text;
    case 'TEXT_MESSAGE_CHUNK': {
      const id = event.messageId ?? model.activeTextMessageId;
      return id === undefined ? undefined : getMessage(model, id)?.text;
    }
    case 'TOOL_CALL_ARGS':
      return getTool(model, event.toolCallId)?.argumentsText;
    case 'TOOL_CALL_CHUNK': {
      const id = event.toolCallId ?? model.activeToolCallId;
      return id === undefined ? undefined : getTool(model, id)?.argumentsText;
    }
    case 'THINKING_TEXT_MESSAGE_CONTENT': {
      const id = model.activeReasoningMessageId ?? `legacy-thinking:${model.runId ?? 'unknown'}`;
      return getReasoning(model, id)?.summary;
    }
    case 'REASONING_MESSAGE_CONTENT':
      return getReasoning(model, event.messageId)?.summary;
    case 'REASONING_MESSAGE_CHUNK': {
      const id = event.messageId ?? model.activeReasoningMessageId;
      return id === undefined ? undefined : getReasoning(model, id)?.summary;
    }
  }
}

function appendCoalescedTail(
  model: AgentRunViewModel,
  event: CoalescibleDeltaEvent,
  tail: string,
  additionalEventCount: number,
): AgentRunViewModel {
  const counted = { ...model, eventCount: model.eventCount + additionalEventCount };
  switch (event.type) {
    case 'TEXT_MESSAGE_CONTENT':
    case 'TEXT_MESSAGE_CHUNK': {
      const id = event.type === 'TEXT_MESSAGE_CONTENT' ? event.messageId : event.messageId ?? model.activeTextMessageId;
      const message = id === undefined ? undefined : getMessage(model, id);
      if (message === undefined) return counted;
      const text = message.text + tail;
      return { ...counted, messages: upsert(model.messages, { ...message, text, content: text }) };
    }
    case 'TOOL_CALL_ARGS':
    case 'TOOL_CALL_CHUNK': {
      const id = event.type === 'TOOL_CALL_ARGS' ? event.toolCallId : event.toolCallId ?? model.activeToolCallId;
      const tool = id === undefined ? undefined : getTool(model, id);
      if (tool === undefined) return counted;
      return {
        ...counted,
        toolCalls: upsert(model.toolCalls, { ...tool, argumentsText: tool.argumentsText + tail }),
      };
    }
    case 'THINKING_TEXT_MESSAGE_CONTENT':
    case 'REASONING_MESSAGE_CONTENT':
    case 'REASONING_MESSAGE_CHUNK': {
      const id =
        event.type === 'REASONING_MESSAGE_CONTENT'
          ? event.messageId
          : event.type === 'REASONING_MESSAGE_CHUNK'
            ? event.messageId ?? model.activeReasoningMessageId
            : model.activeReasoningMessageId ?? `legacy-thinking:${model.runId ?? 'unknown'}`;
      const reasoning = id === undefined ? undefined : getReasoning(model, id);
      if (reasoning === undefined) return counted;
      return {
        ...counted,
        reasoning: upsert(model.reasoning, { ...reasoning, summary: reasoning.summary + tail }),
      };
    }
  }
}

/** Validates every input frame, then coalesces only state-equivalent adjacent streaming deltas. */
export function reduceAgUiEventsWithStats(
  model: AgentRunViewModel,
  events: Iterable<unknown>,
): ReduceAgUiEventsResult {
  const iterator = events[Symbol.iterator]();
  let inputCount = 0;
  let inputLimitExceeded = false;
  let iteratorDone = false;
  const readNext = () => {
    if (inputCount >= AG_UI_LIMITS.maxEventBatchSize) {
      const result = iterator.next();
      iteratorDone = result.done === true;
      inputLimitExceeded = !iteratorDone;
      return undefined;
    }
    const result = iterator.next();
    if (result.done === true) {
      iteratorDone = true;
      return undefined;
    }
    inputCount += 1;
    return safeParseAgUiEvent(result.value);
  };
  let next = model;
  let reductionCount = 0;
  try {
    let parsed = readNext();
    while (parsed !== undefined) {
      if (!parsed.success) {
        next = {
          ...next,
          validationIssues: boundAgUiValidationIssues([...next.validationIssues, ...parsed.issues]),
          rejectedEventCount: next.rejectedEventCount + 1,
        };
        parsed = readNext();
        continue;
      }
      const first = parsed.event;
      if (!coalescibleDelta(first) || deltaText(first).length === 0) {
        next = reduceAgUiEvent(next, first);
        reductionCount += 1;
        parsed = readNext();
        continue;
      }
      const beforeText = streamText(next, first) ?? '';
      const reduced = reduceAgUiEvent(next, first);
      reductionCount += 1;
      const afterText = streamText(reduced, first);
      const firstAccepted = afterText?.length === beforeText.length + deltaText(first).length;
      next = reduced;
      parsed = readNext();
      if (firstAccepted) {
        let tail = '';
        let additionalEventCount = 0;
        let combinedLength = deltaText(first).length;
        while (parsed?.success === true && compatibleDelta(first, parsed.event)) {
          const candidateLength = deltaText(parsed.event).length;
          if (
            candidateLength === 0 ||
            combinedLength + candidateLength > AG_UI_LIMITS.maxDeltaCharacters ||
            beforeText.length + combinedLength + candidateLength > AG_UI_LIMITS.maxRetainedTextCharacters
          ) break;
          tail += deltaText(parsed.event);
          combinedLength += candidateLength;
          additionalEventCount += 1;
          parsed = readNext();
        }
        if (additionalEventCount > 0) {
          next = appendCoalescedTail(next, first, tail, additionalEventCount);
        }
      }
    }
  } finally {
    if (!iteratorDone && iterator.return !== undefined) {
      try {
        iterator.return();
      } catch {
        // Iterator disposal cannot be allowed to replace the reduction result.
      }
    }
  }
  if (inputLimitExceeded) {
    const issue: AgUiValidationIssue = {
      code: 'invalid-sequence',
      message: `AG-UI event batch exceeds its ${AG_UI_LIMITS.maxEventBatchSize}-event limit.`,
      path: [],
    };
    next = {
      ...next,
      validationIssues: boundAgUiValidationIssues([...next.validationIssues, issue]),
      rejectedEventCount: next.rejectedEventCount + 1,
    };
  }
  return { snapshot: next, reductionCount };
}
