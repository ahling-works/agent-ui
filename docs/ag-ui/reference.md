# Reference

For anyone who already knows what they want and needs the exact name. Every
public export of `@ahling_dev/agent-ui-ag-ui` appears once, grouped by the module
it comes from; all of them are re-exported from the package root. Behaviour
lives on the topic pages linked at the bottom.

## Package

| Export | Signature | Purpose |
|---|---|---|
| `PACKAGE_NAME` | `'@ahling_dev/agent-ui-ag-ui'` | The package's own name, for diagnostics. |

## Protocol values

| Export | Signature | Purpose |
|---|---|---|
| `OFFICIAL_AG_UI_CORE_VERSION` | `'1.0.5'` | The exact `@ag-ui/core` version this boundary is pinned to. |
| `AG_UI_EVENT_TYPES` | `readonly AgUiEventType[]` | Every event type name in the pinned software development kit (SDK). |
| `AG_UI_LIMITS` | `Readonly<Record<string, number>>` | The eleven enforced size and depth bounds. |
| `AgUiEventTypeSchema` | `ZodNativeEnum` | Validates one event type name. |
| `AgUiEventSchema` | `ZodType<AgUiEvent>` | Validates a whole event. |
| `AgUiMessageSchema` | Zod schema | Validates one protocol message. |
| `AgUiInterruptSchema` | Zod schema | Validates one interrupt. |
| `AgUiResumeEntrySchema` | Zod schema | Validates one resume entry. |
| `AgUiRunInputSchema` | Zod schema | Validates a run input. |
| `JsonValueSchema` | `ZodType<JsonValue>` | Validates arbitrary JSON with finite numbers. |
| `JsonPatchOperationSchema` | Zod discriminated union | Validates one RFC 6902 operation. |

## Protocol functions and errors

| Export | Signature | Purpose |
|---|---|---|
| `safeParseAgUiEvent` | `(input: unknown) => AgUiParseResult` | Validates and normalizes an event without throwing. |
| `parseAgUiEvent` | `(input: unknown) => AgUiEvent` | The same, throwing `AgUiProtocolValidationError` on failure. |
| `safeParseAgUiEventJson` | `(json: string) => AgUiParseResult` | Parses JSON text, distinguishing syntax from schema failures. |
| `parseAgUiEventJson` | `(json: string) => AgUiEvent` | The throwing form of the above. |
| `cloneJsonValue` | `(value, path?, ancestors?, budget?) => JsonValue` | Deep-clones and validates JSON; later arguments are recursion state. |
| `boundAgUiValidationIssues` | `(issues) => readonly AgUiValidationIssue[]` | Keeps the most recent `maxValidationIssues` entries. |
| `AgUiProtocolValidationError` | `class extends Error` | Carries `issues`; thrown by the parsing functions. |
| `JsonValueError` | `class extends Error` | Carries `path`; thrown by `cloneJsonValue`. |

## Protocol types

| Export | Shape |
|---|---|
| `AgUiEvent` | The union of all accepted events, discriminated on `type`. |
| `AgUiEventOf<T>` | One member of that union, selected by type name. |
| `AgUiEventType` | The union of event type names. |
| `AgUiMessage` | A protocol message: developer, system, assistant, user, tool, activity, or reasoning. |
| `AgUiToolCall`, `AgUiFunctionCall` | A tool call and its function name plus argument text. |
| `AgUiInputContent`, `AgUiInputContentSource` | Multi-part user content and its data or URL source. |
| `AgUiInterrupt` | A pending interrupt: reason, optional schema, expiry, metadata. |
| `AgUiResumeEntry` | A resolved or cancelled response to an interrupt. |
| `AgUiRunInput` | The thread, run, state, messages, tools, and context a run starts from. |
| `AgUiTokenUsage` | Provider, model, and token counts reported at a terminal event. |
| `AgUiValidationIssue` | `code`, `message`, `path`, optional `eventType`. |
| `AgUiParseResult` | `{ success: true, event }` or `{ success: false, issues }`. |
| `JsonValue` | Any JSON value with finite numbers. |
| `JsonPatchOperation` | One validated RFC 6902 operation. |

## JSON Patch

| Export | Signature | Purpose |
|---|---|---|
| `applyJsonPatch` | `<T>(document: T, operations: readonly JsonPatchOperation[]) => T` | Applies operations to a clone; throws `JsonPatchError`. |
| `safeApplyJsonPatch` | `<T>(document: T, operations) => JsonPatchResult<T>` | The non-throwing form. |
| `JsonPatchResult<T>` | `{ success: true, value: T }` or `{ success: false, error }` | The safe form's return type. |
| `JsonPatchError` | `class extends Error` | Carries `operationIndex` and `path`. |

## Reducer

| Export | Signature | Purpose |
|---|---|---|
| `createAgentRunViewModel` | `(initial?: Partial<Pick<AgentRunViewModel, 'state' \| 'messages'>>) => AgentRunViewModel` | The empty `idle` snapshot, optionally seeded. |
| `reduceAgUiEvent` | `(model, event: AgUiEvent) => AgentRunViewModel` | Folds one already-validated event. |
| `ingestAgUiEvent` | `(model, input: unknown) => AgentRunViewModel` | Validates then folds, recording failures instead of throwing. |
| `reduceAgUiEvents` | `(model, events: Iterable<unknown>) => AgentRunViewModel` | Validates and folds a bounded batch. |
| `reduceAgUiEventsWithStats` | `(model, events) => ReduceAgUiEventsResult` | The same, also reporting `reductionCount`. |
| `recordAgUiTransportFailure` | `(model, message: string, code?: string) => AgentRunViewModel` | Ends a running snapshot with a transport error. |

## Reducer types

| Export | Shape |
|---|---|
| `AgentRunViewModel` | The whole run snapshot; see [Reducer](reducer.md). |
| `AgentRunStatus` | `'idle' \| 'running' \| 'completed' \| 'interrupted' \| 'error'`. |
| `AgentMessageView`, `AgentMessageRole` | One message and the seven roles it may carry. |
| `AgentToolCallView`, `AgentToolCallStatus` | One tool call and its `streaming`, `waiting`, `completed`, or `error` status. |
| `AgentActivityView` | One activity document with its type. |
| `AgentReasoningView` | One visible reasoning summary and any opaque carryover. |
| `AgentStepView` | One named step, `running` or `complete`. |
| `AgentEncryptedCarryover` | Opaque provider value keyed by subtype and entity id. |
| `AgentSidebandEvent` | A retained `RAW` or `CUSTOM` event. |
| `AgentRunErrorView` | `message`, optional `code`, optional `agent` or `transport` source. |
| `AgentTokenUsageView` | Token usage as retained on a snapshot. |
| `AgentStreamStatus` | `'streaming' \| 'complete'`. |
| `ReduceAgUiEventsResult` | `snapshot` plus `reductionCount`. |

## Selectors

Pure functions of one snapshot; see [State store](state-store.md) for the
controlled-mode convention they read.

| Export | Signature | Purpose |
|---|---|---|
| `APPROVAL_STATE_KEY` | `'approvals'` | The shared-state key hosts write approvals under. |
| `selectRunState` | `(snapshot) => unknown` | The shared state as last committed. |
| `selectToolCall` | `(snapshot, toolCallId: string) => AgentToolCallView \| undefined` | One tool call by identifier. |
| `selectApprovalPhase` | `(snapshot, toolCallId: string) => ApprovalPhase` | The decision for one call; shared state wins over a result marker. |
| `selectPendingApprovals` | `(snapshot) => readonly PendingApprovalView[]` | Every call still waiting on a human. |
| `selectReasoning` | `(snapshot) => readonly AgentReasoningView[]` | The visible reasoning summaries. |
| `ApprovalPhase` | `'pending' \| 'approved' \| 'rejected' \| 'none'` | The four phases a selector reports. |
| `PendingApprovalView` | `{ toolCallId, toolName? }` | One waiting approval. |

## Deprecated thinking shim

| Export | Signature | Purpose |
|---|---|---|
| `isDeprecatedThinkingEvent` | `(event: AgUiEvent) => event is DeprecatedThinkingEvent` | Whether a frame uses the vocabulary removed at the SDK's `1.0.0`. |
| `shimThinkingEvent` | `(event: DeprecatedThinkingEvent, context?: ThinkingShimContext) => ShimmedAgUiEvent` | Rewrites one deprecated frame onto its reasoning equivalent. |
| `legacyThinkingMessageId` | `(runId: string \| undefined) => string` | The synthesized reasoning-message identifier. |
| `LEGACY_THINKING_PHASE_ID` | `'legacy-thinking-phase'` | The synthesized reasoning-phase identifier. |
| `DEPRECATED_THINKING_EVENT_TYPES` | `readonly DeprecatedThinkingEventType[]` | The five deprecated event names. |
| `DeprecatedThinkingEvent`, `DeprecatedThinkingEventType` | types | The deprecated family and its type names. |
| `ShimmedAgUiEvent` | type | `AgUiEvent` minus that family: what the reducer switches on. |
| `ThinkingShimContext` | interface | `runId`, `activeReasoningMessageId`. |

## Store

| Export | Signature | Purpose |
|---|---|---|
| `createAgentRunStore` | `(options?: AgentRunStoreOptions) => AgentRunStore` | A framework-neutral external store. |
| `AgentRunStore` | interface | `getSnapshot`, `subscribe`, `dispatch`, `dispatchJson`, `dispatchJsonMany?`, `dispatchMany`, `failTransport`, `reset`. |
| `AgentRunStoreOptions` | interface | `initialSnapshot`, `onListenerError`. |
| `AgentRunListener` | `(snapshot: AgentRunViewModel) => void` | A subscriber. |
| `AgentRunUnsubscribe` | `() => void` | Returned by every subscription. |
| `consumeAgUiEvents` | `(source: AsyncIterable<unknown>, store, options?) => Promise<ConsumeAgUiEventsResult>` | Drives a store from any transport. |
| `ConsumeAgUiEventsOptions` | interface | `signal`, `jsonStrings`, `flushIntervalMs`, `maxBatchSize`. |
| `ConsumeAgUiEventsResult` | interface | `consumed`, `rejected`, `aborted`, `truncated`, optional `transportError`, `snapshot`. |
| `subscribeAgentRunSelector` | `<T>(store, selector, listener, equals?) => AgentRunUnsubscribe` | Notifies only when a selection changes. |
| `AgentRunSelector<T>` | `(snapshot: AgentRunViewModel) => T` | A selector function. |

## Projections

| Export | Signature | Purpose |
|---|---|---|
| `toToolCallCardProps` | `(snapshot, toolCallId: string) => ToolCallCardProps` | Projects one tool call onto `aui-tool-call-card` props. |
| `toTranscriptEntries` | `(snapshot, options?: TranscriptProjectionOptions) => readonly TranscriptEntryProps[]` | Projects readable messages onto `aui-transcript` entries. |
| `toReasoningPanelProps` | `(snapshot) => ReasoningPanelProps` | Projects visible reasoning onto `aui-reasoning-panel` props. |
| `toTaskListItems` | `(snapshot) => readonly TaskListItemProps[]` | Projects run steps onto `aui-task-list` tasks. |
| `activeTaskId` | `(items: readonly TaskListItemProps[]) => string` | The one `current` task id, or an empty string. |
| `defineProjection` | `(toolName: string, mapper: ToolCallProjectionMapper) => AgentRunUnsubscribe` | Registers a host mapper for one tool name; returns its disposer. |
| `getProjection` | `(toolName: string) => ToolCallProjectionMapper \| undefined` | The mapper registered for a tool name. |
| `hasProjection` | `(toolName: string) => boolean` | Whether a tool name has a mapper. |
| `clearProjections` | `() => void` | Empties the registry. |
| `bindAgentRun` | `<TProps>(store, element: object, projection, options?) => AgentRunUnsubscribe` | Assigns each projected snapshot onto an element, changed props only; a key it assigned that a later projection omits is cleared to `undefined`. |
| `PROJECTION_LIMITS` | `Readonly<Record<string, number>>` | The catalog bounds every projection stays inside. |
| `DEFAULT_REASONING_LABEL` | `'Reasoning'` | The label the reasoning projection gives the panel. |

## Projection types

| Export | Shape |
|---|---|
| `ToolCallCardProps` | `toolName`, `phase`, optional `summary`, `input`, `output`, `errorText`, `durationMs`, `state`. |
| `TranscriptEntryProps` | `id`, `speaker`, `content`, `at`, optional `speakerLabel`, `status`. |
| `ReasoningPanelProps` | `label`, `summary`, optional `detail`, `open`, `state`. |
| `TaskListItemProps` | `id`, `title`, optional `description`, `status`, `assignee`, `progress`. |
| `ProjectedSurfaceState` | `'loading' \| 'streaming' \| 'empty' \| 'error' \| 'offline' \| 'ready'`. |
| `ProjectedToolPhase` | `'queued' \| 'running' \| 'awaiting-approval' \| 'succeeded' \| 'failed' \| 'declined' \| 'retrying' \| 'cancelled'`. |
| `ToolCallProjectionInput` | `toolCall`, `snapshot`, `defaults` — what a mapper is given. |
| `ToolCallProjectionMapper` | `(input: ToolCallProjectionInput) => ToolCallCardProps`. |
| `TranscriptProjectionOptions` | `at`, `includeSystem`, `includeDeveloper`. |
| `AgentRunProjection<TProps>` | `(snapshot: AgentRunViewModel) => TProps`. |
| `BindAgentRunOptions` | `immediate`, `equals`, `onError`. |

## Related

- [Event boundary](event-boundary.md) — parsing, normalization, and limits.
- [Reducer](reducer.md) — snapshot semantics.
- [State store](state-store.md) — dispatch and transport behaviour.
- [JSON Patch](json-patch.md) — the delta subset.
- [Projections](projections.md) — snapshot to component props and `bindAgentRun`.
