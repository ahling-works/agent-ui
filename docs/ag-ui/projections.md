# Projections

For a host that has a run snapshot and wants a catalog surface to show it.
A projection turns one `AgentRunViewModel` into the props one component
accepts. `bindAgentRun` keeps an element in step with a store.

Projections are pure and deterministic: the same snapshot always yields the
same props. Nothing reads a clock, mints an identifier, or touches a document
object model (DOM) global, and nothing here imports
`@ahling_dev/agent-ui-core` — the props types are framework-owned and
structurally match the catalog schemas, so a host can project a run without
loading a component. `packages/ag-ui/src/projections-catalog.test.ts` parses
every mapper's output with the built components' own Zod schemas, so the two
cannot drift apart unnoticed — and `projections-render.test.ts` mounts the
built element, because a schema is not a component's runtime validator and
parsing alone cannot see a prop the component itself refuses.

```mermaid
flowchart LR
    snapshot@{ shape: cyl, label: "AgentRunViewModel\nmessages · toolCalls\nreasoning · steps" }
    registry@{ shape: hex, label: "Projection registry\ndefineProjection per tool name" }
    mapper@{ shape: subproc, label: "Mapper\nsnapshot in, props out\npure and deterministic" }
    degrade@{ shape: odd, label: "Generic degradation\nname · plain summary\nraw args collapsed" }
    bind@{ shape: subproc, label: "bindAgentRun\ndeep-equal check\nplain property assignment" }
    element@{ shape: procs, label: "Element\naui-tool-call-card\naui-transcript and friends" }
    snapshot --> mapper
    registry -- tool name matched --> mapper
    registry -. no mapper for this tool .-> degrade
    degrade --> bind
    mapper --> bind
    bind -- changed props only --> element
```

## What maps to what

| Mapper | Snapshot input | Component |
|---|---|---|
| `toToolCallCardProps(snapshot, toolCallId)` | one entry of `toolCalls` | `aui-tool-call-card` |
| `toTranscriptEntries(snapshot, options?)` | `messages` | the `entries` prop of `aui-transcript` |
| `toReasoningPanelProps(snapshot)` | `reasoning` | `aui-reasoning-panel` |
| `toTaskListItems(snapshot)` | `steps` | the `tasks` prop of `aui-task-list` |
| `toTimelineEntries(snapshot, options?)` | the whole run | the `entries` prop of `aui-timeline` |

`toTranscriptEntries` and `toTaskListItems` project one prop each, not a whole
component, because the surrounding props — the accessible `label`, the designed
`state`, the single `current` task — are the host's editorial choice, not the
run's. `activeTaskId(items)` supplies `current` for the common case.

### Tool calls

| Tool-call status | Card phase | Card state |
|---|---|---|
| `streaming` — arguments still arriving | `queued` | `streaming`, or `loading` before a name or an argument arrives |
| `waiting` — call sent, no result yet | `running` | `ready`, or `offline` after a transport failure |
| `completed` | `succeeded` | `ready` |
| `error` | `failed` | `error` |
| any unfinished call, when the run itself failed | `failed` | `ready` |
| any unfinished call, when the run was cancelled | `cancelled` | `ready` |
| an interrupt naming the call | `awaiting-approval` | unchanged |
| a call that never got a name | unchanged | `error` |

Two of those rows are about not lying with a state. A run that dies mid-call
leaves its open calls at **phase** `failed` — "Did not complete" is exactly
what is known — and not at state `error`, whose copy says "The step arrived
without a name or a result" (`tool-call-card.ts:36-40`). That state is reserved
for a call that really is malformed. And a card never shows `empty`: "Nothing
has been called on this turn" is a statement about the surface, not about a
card that by definition has a call — `toSurfaceState(snapshot, 'toolCalls')`
says that instead.

`waiting` is `running`, not `awaiting-approval`: it means the arguments are
complete and the result has not arrived, which is not the same as blocking on a
person. Only an interrupt naming the call makes it `awaiting-approval`.

Parsed arguments go to `input`; when the tool sent text that is not valid JSON
the text itself goes there rather than being dropped. A result goes to `output`,
except on a failure, where it becomes `errorText`. `durationMs` is the time from
the call's first event to its result, and is left out unless the stream stamped
both: the package does not read a clock.

AG-UI has no event for a retry, so `retrying` is never projected. A host that
retries a call itself sets it through a `defineProjection` mapper.

### Transcript

`user` becomes `user`, `assistant` becomes `agent`, `system` becomes `system`.
`developer` is a `system` turn only when `includeDeveloper` is set. Three roles
are never turns: `tool`, because a payload belongs in a card; `reasoning`,
because it has its own panel; and `activity`, because it is machine content.
`at` is the person-visible time. It defaults to the turn’s own
`AgentMessageView.at`, rendered as ISO 8601 — the reducer takes that from the
event’s optional `timestamp`. The protocol’s timestamp is optional and a
snapshot-restored message has no event to take one from, so a turn can still
arrive without a time and falls back to `TRANSCRIPT_TIME_UNKNOWN`. ISO rather
than "2 minutes ago" because the package never reads a clock: a relative time
needs one, and a projection that read one would stop being a pure function of
the snapshot. Pass `options.at` to format it yourself.

**Never blank.** The entry schema accepts `at: ''`, but the shipped component
does not: `isEntry` (`transcript.ts:104-116`) requires a non-blank time, and
`stateKind` (`transcript.ts:170-183`) then fails the WHOLE transcript, not the
one turn. A blank default therefore does not cost a timestamp, it replaces the
conversation with an error block. Mounting the built element proves it —
`projections-render.test.ts`:

| `at` | rendered state | message text in the DOM |
|---|---|---|
| `''` | `error` | no |
| `TRANSCRIPT_TIME_UNKNOWN` | ready | yes |

A host callback that returns a blank or non-string value falls back to the
placeholder for the same reason. Two more shapes the schema accepts and the
component refuses are ruled out here as well, and for the same "costs the whole
surface" reason: a duplicate or blank `id`, and more than one streaming turn —
only the run's one `activeTextMessageId` is marked streaming.

### Reasoning

The first visible summary becomes `summary`; any later ones become `detail`.
Opaque encrypted carryover is never read and never reaches a prop.

### Tasks

Each step becomes one task: the step name is both `id` and `title`, a running
step is `current`, a finished one is `completed` at `progress` 100. A repeated
step name gets a suffixed id (`retry~2`) because the list reconciles on id.

### Timeline

**The composition is the decision this projection makes.** A timeline is not
a field rename: something has to choose which of a run’s events are worth a
reader’s attention and in what order. That choice belongs to the library, so
that two consumers do not draw two different pictures of the same run:

1. the run’s own start,
2. one entry per step,
3. one entry per tool call,
4. the run’s end, when it has one.

Steps precede calls because the steps are the plan the run announced and read
as its spine, while the calls are what that plan reached for.

It is deliberately **not** a chronological merge, and cannot yet be one:
`AgentToolCallView` carries no timestamp at all, so there is no key to
interleave calls against steps on. If it gains one this becomes a merge, and
that is a behaviour change worth announcing rather than a silent fix.

**Bind the order.** Entries come out oldest-first, because a run is read
forwards; `aui-timeline` defaults to `newest-first`, because that is right
for a live feed. Nothing errors when they disagree — the run just reads
backwards — so the intended value is exported rather than left as prose:

```ts
html`<aui-timeline
  .entries=${toTimelineEntries(snapshot)}
  order=${TIMELINE_PROJECTION_ORDER}
  label="Run activity"
></aui-timeline>`;
```

**Never blank, never duplicated.** The Timeline carries the same trap the
transcript does: `isEntry` (`timeline.ts:86-95`) requires a non-blank `id`,
`title` and `at`, and the duplicate-id check in `stateKind`
(`timeline.ts:171-173`) then fails the WHOLE component. So two steps sharing a
name would cost the reader the entire run; they get suffixed ids (`step-retry~2`)
the way `toTaskListItems` does. `projections-timeline.test.ts` mounts the built
element to prove both halves — that the projection renders, and that the
duplicate-id trap it avoids is real.

**A call without a time of its own borrows one from the messages that bracket it.**
Its own `startedAt` comes first. A stream that stamps messages but not tool
events leaves that empty, but the call is still linked to the assistant turn that emitted it
(`parentMessageId`) and, once it finishes, to the message carrying its result —
and those now carry `at`. The run's own `startedAt` is deliberately *not* the
last resort: it would place every untimed call at the moment the run began,
which on an oldest-first list prints a time earlier than the steps above it, so
the timeline visibly runs backwards. The placeholder says "no time recorded",
which is true; `startedAt` would assert something false.

`tone` follows the projected phase rather than the raw status, so a card and
its timeline entry always agree: `awaiting-approval` is `warning`, `failed` is
`danger`, `succeeded` is `success`, `cancelled` is `neutral`.

Set `includeSteps: false` or `includeToolCalls: false` to narrow it to the
run’s own boundaries.

## The degradation rule

A tool nobody has mapped still gets a card. It shows the tool name verbatim, a
plain-language summary that never quotes the arguments, and the raw arguments
under `input`, which the card keeps collapsed until a person opens it. Raw JSON
therefore never appears as prose, and never in the transcript.

The same degradation is the fallback when a host mapper throws, when the
catalog schema rejects its output, and when the schema itself throws.

A mapper is ordinary host code: TypeScript checks it at the call site and
nothing checks it at runtime. Pass `ToolCallCardEntry.props` as
`defineProjection`'s `schema` option and its output is parsed with the real
catalog schema before it becomes a card; a rejection is reported to
`onInvalid` and the generic degradation is used instead.

The order is deliberate — **schema first, then re-bounding**. Re-bounding
first would repair `phase`, `state`, `toolName` and the rest from `defaults`
before the schema saw any of them, leaving the schema nothing left to reject
and turning a required validation into a no-op. So the catalog entry is the
authority on SHAPE, and re-bounding is the authority on the length bounds the
schema does not carry.

## Binding an element

```ts
import { bindAgentRun, createAgentRunStore, toToolCallCardProps } from '@ahling_dev/agent-ui-ag-ui';

const card = document.querySelector('aui-tool-call-card')!;
const stop = bindAgentRun(store, card, (snapshot) => toToolCallCardProps(snapshot, 'tool-1'));
```

`bindAgentRun` subscribes to the store, projects each snapshot, and assigns the
result onto the element with plain property assignment — no attributes, no
`document`, no custom-element registry — so the same call drives a Lit element,
a plain object, or a test double, in a browser or not. A property is assigned
only when its value differs structurally from the last one assigned, so an
unchanged prop never triggers a re-render. The return value unsubscribes.

The binding owns every key it has assigned, not only the keys of the newest
result. A key it assigned that a later projection omits is assigned
`undefined`, so a prop built with the conditional-spread idiom below clears
when its source disappears instead of leaving a stale value on the element.
Keys the binding never assigned are never touched.

```ts
const stop = bindAgentRun(store, card, (snapshot) => {
  const failure = snapshot.error?.message;
  // `errorText` is absent, not undefined, once the error clears — and the
  // binding clears the element property to match.
  return { toolName: 'search', phase: 'running', ...(failure === undefined ? {} : { errorText: failure }) };
});
```

A transcript needs its editorial props alongside the projected entries, and
`toSurfaceState` supplies the one prop the entry projection cannot:

```ts
import { TranscriptEntryDefinition } from '@ahling_dev/agent-ui-core';

const stop = bindAgentRun(
  store,
  transcript,
  (snapshot) => ({
    label: 'Planning conversation',
    entries: toTranscriptEntries(snapshot, { at: (message) => times.get(message.id) ?? '' }),
    state: toSurfaceState(snapshot, 'transcript'),
  }),
  { schema: TranscriptEntryDefinition.props, onInvalid: reportDiagnostic },
);
```

| Option | Effect |
|---|---|
| `immediate` | Assign from the current snapshot before the first event. Defaults to true. |
| `equals` | Replaces the default bounded structural comparison. |
| `onError` | Receives a throw from the projection; the last assigned props stand. |
| `schema` | The target entry's own props schema. A projection it rejects is **not applied**. |
| `onInvalid` | Receives a projection the schema rejected; the last assigned props stand. |

`schema` fails closed, and so does a schema that throws: a half-written element
is worse than an unchanged one, and the catalog entry is the authority on its
own shape. It arrives as a parameter rather than an import — Zod's `ZodType`
satisfies `PropsSchemaLike` structurally, so a host passes the real entry
schema in and `packages/ag-ui` still depends on `@ag-ui/core` and `zod` alone.

## The five designed states

`toSurfaceState(snapshot, surface)` is the one place a designed state is
decided, for `'transcript'`, `'toolCalls'`, `'reasoning'` and `'tasks'`. Two of
the four mappers project a prop rather than a component and carry no state of
their own, so without it every host invents its own mapping.

| State | When |
|---|---|
| `loading` | the run started and this surface has nothing yet |
| `streaming` | this surface has content still arriving |
| `empty` | the run is not running and this surface has nothing |
| `error` | the run failed **and** this surface has nothing to show |
| `offline` | the transport failed — `failTransport`, an aborted or truncated stream |
| `ready` | content, nothing in flight |

All five required states are reachable on all four surfaces, proven by driving
real event sequences in `projections-totality.test.ts` rather than asserted off
this table.

**A transport failure outranks everything**, because every surface's `offline`
copy both names the connection and promises to keep what arrived — "Showing
messages received so far", "Its outcome is unknown until the connection
returns". That stays honest with content on screen.

**A run failure is not the same move.** All four surfaces read their `error`
state as *the props I was handed are broken*, not *the agent failed*: the
transcript names a message missing its identity, the task list names
inconsistent task data, the reasoning panel names an absent summary, the card
names a step with no name. And only `loading`, `streaming` and `offline` retain
what arrived. So a `RUN_ERROR` reaches `error` only where the surface has
nothing to show — where the title ("Could not show this conversation") is true
and the retry action is right. With content on screen the surface stays `ready`
and keeps it; the failure is the host's to render beside it, from
`snapshot.error`. Sending the surface to `error` there would state a wrong
reason *and* discard the answer the person is reading.

One residual, worth an issue against the components rather than a workaround
here: even in the no-content case, the `error` **detail** line names a props
defect when the real cause was a failed run.

## The registry

A host owns the vocabulary of its own tools, so a tool-specific mapper is
registered rather than built in.

```ts
import { defineProjection } from '@ahling_dev/agent-ui-ag-ui';

const dispose = defineProjection('search_notes', ({ toolCall, defaults }) => ({
  ...defaults,
  summary: `Searched the release notes for ${String(toolCall.arguments?.query ?? '')}.`,
}));
```

The mapper receives the framework-owned `toolCall` view, the whole `snapshot`,
and the `defaults` the generic degradation would have produced, so an override
can be partial by spreading them. `defineProjection` returns a disposer;
`getProjection`, `hasProjection`, and `clearProjections` complete the registry.

## Related

- [Reducer](reducer.md) — what a snapshot contains and when each field changes.
- [State store](state-store.md) — the store `bindAgentRun` subscribes to.
- [Reference](reference.md) — every export, one line each.
- [Components](../components/README.md) — the surfaces these props drive.
