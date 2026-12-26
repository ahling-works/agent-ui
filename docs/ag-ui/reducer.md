# Reducer

For anyone deciding what a surface should draw, or debugging why a run looks
wrong. It answers: what is in a run snapshot, which event changed which field,
and what the reducer guarantees about order and repetition. The code is
[`reducer.ts`](../../packages/ag-ui/src/reducer.ts).

## The snapshot

`AgentRunViewModel` is one immutable object describing the whole run. Every
reduction returns a new object; nothing is mutated in place.

| Field | Contents |
|---|---|
| `status` | `idle`, `running`, `completed`, `interrupted`, or `error`. |
| `threadId`, `runId`, `parentRunId` | Identity from `RUN_STARTED`. |
| `startedAt`, `finishedAt` | Copied from event `timestamp` values only. |
| `result`, `error`, `usage` | Terminal outcome, error view, and token usage entries. |
| `state` | Host state, replaced by `STATE_SNAPSHOT` and patched by `STATE_DELTA`. |
| `messages` | `AgentMessageView[]` — id, role, assembled `text`, `status`, linked tool-call ids. |
| `toolCalls` | `AgentToolCallView[]` — name, `argumentsText`, parsed `arguments`, `result`, `status`, and `startedAt` / `finishedAt` when the stream stamps its events. |
| `activities` | `AgentActivityView[]` — typed activity documents. |
| `reasoning` | `AgentReasoningView[]` — visible provider summaries only. |
| `encryptedCarryover` | Opaque provider values, keyed by subtype and entity id. |
| `interrupts` | Pending `AgUiInterrupt` entries when a run ends interrupted. |
| `steps` | `AgentStepView[]` with `running` or `complete` status. |
| `sideband` | The most recent 100 `RAW` and `CUSTOM` events. |
| `validationIssues` | Bounded diagnostics; see [Event boundary](event-boundary.md). |
| `eventCount`, `rejectedEventCount` | Events reduced, and frames that failed validation. |
| `shimmedThinkingEventCount` | Deprecated `THINKING_` frames rewritten onto the reasoning model; see [Event boundary](event-boundary.md). |
| `activeTextMessageId`, `activeToolCallId`, `activeReasoningMessageId`, `reasoningPhaseId` | Open-stream cursors. |

`createAgentRunViewModel()` returns the empty `idle` snapshot, optionally seeded
with `state` and `messages`.

## The run state machine

A run opens with `RUN_STARTED` and closes with `RUN_FINISHED` or `RUN_ERROR`.
Any other event while `idle` records an `invalid-sequence` issue and changes
nothing. After a terminal status, every event except `RUN_STARTED` is refused
the same way, so a late frame cannot revive a finished run. A `RUN_STARTED`
arriving while another run is `running` is likewise refused; a `RUN_STARTED`
carrying an `input` whose identity disagrees with its own envelope, or whose
messages repeat an id, is refused before anything is seeded. When the new run's
`threadId` differs from the retained one, thread state is cleared first;
otherwise input messages are merged into what is already there.

## What each family changes

| Event | Effect on the snapshot |
|---|---|
| `RUN_STARTED` | Sets `status: 'running'` and identity, clears the previous outcome, seeds `state` and messages from `input`. |
| `RUN_FINISHED` | Finalizes open streams, sets `completed`, or `interrupted` when the outcome carries interrupts, and records `result` and `usage`. |
| `RUN_ERROR` | Finalizes open streams, sets `error` with the message and optional code. |
| `STEP_STARTED` / `STEP_FINISHED` | Appends a `running` step; completes the most recent running step of that name. |
| `TEXT_MESSAGE_*` | Opens, appends to, and closes one streaming message; `text` and `content` grow together. |
| `TEXT_MESSAGE_CHUNK` | The compact form; the first chunk needs a `messageId`, later ones may omit it. |
| `TOOL_CALL_START` / `ARGS` / `END` | Opens a `streaming` call, appends `argumentsText`, then parses it and moves to `waiting`. |
| `TOOL_CALL_CHUNK` | The compact form; the first chunk needs both `toolCallId` and `toolCallName`. |
| `TOOL_CALL_RESULT` | Moves a `waiting` call to `completed` and appends a `tool` message carrying the result. |
| `STATE_SNAPSHOT` / `STATE_DELTA` | Replaces `state`; patches it in place per [JSON Patch](json-patch.md). |
| `MESSAGES_SNAPSHOT` | Rebuilds `messages`, `toolCalls`, and carryover from the snapshot, clearing stream cursors. |
| `ACTIVITY_SNAPSHOT` / `ACTIVITY_DELTA` | Upserts an activity; `replace: false` keeps an existing one. A delta before a snapshot is refused. |
| `REASONING_*` | Opens a reasoning phase, streams a visible summary, and closes both. |
| `REASONING_ENCRYPTED_VALUE` | Records opaque carryover and attaches it to the matching message, reasoning entry, or tool call. |
| `THINKING_*` | The deprecated equivalents, reduced into `reasoning` under synthesized identifiers. |
| `RAW` / `CUSTOM` | Appends to `sideband`. |

Streaming text, tool arguments, and reasoning summaries share one retained-size
limit; a delta that would exceed it is refused with an issue rather than
silently truncated. Message, tool-call, step, and carryover collections each
have their own cap, and reaching one refuses the new entry.

## Determinism

The reducer is a pure function of `(snapshot, event)`. It never reads the
clock, never generates an identifier, and never touches a DOM global — the only
times on a snapshot come from event `timestamp` fields, and the only identifiers
come from the events themselves or from the two fixed legacy-thinking forms.
Replaying the same frames from the same starting snapshot therefore reproduces
the snapshot exactly, which is what makes the cross-protocol acceptance
scenario in
[`tools/protocol-acceptance/cross-protocol-scenario.ts`](../../tools/protocol-acceptance/cross-protocol-scenario.ts)
able to compare an AG-UI-derived card against a directly configured one.

## Ordering and repetition

Reduction is a left fold, so order is significant: content before its start,
an end without a start, or a delta before its snapshot each record an issue and
leave the entities untouched. Repetition is safe but not silent — a duplicate
`TEXT_MESSAGE_END`, `TOOL_CALL_END`, reasoning end, `REASONING_START`, or
`THINKING_START` leaves the affected entity exactly as it was and appends one
issue. Only `eventCount` and `validationIssues` move.

An interleaved stream is refused rather than merged: a chunk for a different
entity cannot displace an unfinished explicit stream, though it does finalize
an unfinished chunk-mode one. When a run ends with streams still open, they are
finalized and each explicitly opened stream contributes an issue.

## Batches

`reduceAgUiEvents(snapshot, events)` validates and folds an iterable, stopping
at `maxEventBatchSize` and recording one issue if more frames remain.
`reduceAgUiEventsWithStats` returns the same snapshot plus `reductionCount`.

Adjacent streaming deltas are coalesced when — and only when — they are the
same event type, carry identical fields apart from `delta`, follow a delta the
reducer actually accepted, and stay within the delta and retained-text limits.
The merged pass appends the concatenated tail and still increments `eventCount`
once per source event, so a coalesced batch and an event-at-a-time replay end
at the same snapshot. Coalescing is a cost optimisation, not a semantic one:
one thousand compatible deltas reduce in a single pass, while an invalid frame
or a changed field between two deltas breaks the run.

Invalid frames inside a batch never abort it. Each records its issues,
increments `rejectedEventCount`, and reduction continues with the next frame.
`ingestAgUiEvent` applies the same policy to a single unknown input.

## Transport failure

`recordAgUiTransportFailure(model, message, code?)` ends a run whose transport
died without an AG-UI terminal event, with an error whose `source` is
`transport`.

It guards on the run's **outcome**, not on whether it started:

| Status | Records? | Why |
|---|---|---|
| `idle` | yes | The backend was never reachable. |
| `running` | yes | The stream died mid-run. |
| `completed` | no | The run already succeeded; a later close is not a failure. |
| `interrupted` | no | `RUN_FINISHED` already arrived asking for input. |
| `error` | no | The first failure wins; keep the original reason. |

Recording from `idle` is what makes a dead backend distinguishable from a quiet
one: a transport that throws leaves the run at `error`, while a transport that
connects and closes cleanly having sent nothing leaves it `idle`. Before this,
both looked identical and the thrown reason was swallowed entirely.

`interrupted` is refused deliberately rather than incidentally. It is terminal —
`reduceAgUiEvent` rejects late events from it — and this function sets
`status: 'error'`, so recording there would render a run that finished by asking
a person for input as one that failed, while its `interrupts` array survived to
be read by a surface no longer in the state that reads it.

### The contract a backend has to meet

This is a property of the view model, not of any one transport or language. Any
backend speaking AG-UI — a Node SSE route, a Python service, a test double —
produces the same result when it dies, because the failure is recorded by the
consumer from the run's own state rather than by the wire format:

| What happened | `code` | Resulting `status` |
|---|---|---|
| The source threw (down, DNS, 5xx) | `AG_UI_TRANSPORT_ERROR` | `error` |
| The host aborted the stream | `AG_UI_TRANSPORT_ABORTED` | `error` |
| The stream ended mid-run | `AG_UI_TRANSPORT_TRUNCATED` | `error` |

In every case `error.source` is `transport` and `error.message` carries the
reason. `toSurfaceState` reads that source before any content check, so every
surface renders `offline` — not `empty`, which is what an unreachable backend
used to look like.

## Related

- [Event boundary](event-boundary.md) — validation and normalization before reduction.
- [State store](state-store.md) — how a host subscribes to these snapshots.
- [JSON Patch](json-patch.md) — how `STATE_DELTA` and `ACTIVITY_DELTA` apply.
- [Reference](reference.md) — reducer signatures and view-model types.
