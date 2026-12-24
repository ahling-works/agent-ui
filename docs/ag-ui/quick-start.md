# Quick start

For a host developer wiring a live agent run into a user interface for the
first time. It answers one question: what is the smallest correct code that
turns a stream of AG-UI frames into something a surface can render? Three
calls do it — create a store, subscribe to it, and hand a transport to the
consumer.

## Install

Build the matching tarballs with `pnpm pack:packages` in the private checkout. In the consuming project, install them together so npm resolves every internal dependency from disk.

```sh
npm install /path/to/agent-ui/artifacts/packages/*.tgz
```

## The minimal host

```ts
import { consumeAgUiEvents, createAgentRunStore } from '@ahling_dev/agent-ui-ag-ui';

const store = createAgentRunStore();
const unsubscribe = store.subscribe((snapshot) => {
  render({
    status: snapshot.status,
    messages: snapshot.messages,
    toolCalls: snapshot.toolCalls,
  });
});

const controller = new AbortController();
const result = await consumeAgUiEvents(agentEvents, store, {
  signal: controller.signal,
});

unsubscribe();
```

`agentEvents` is any `AsyncIterable<unknown>`: a fetch body decoded to frames,
a server-sent-events reader, a WebSocket queue, a worker channel, or an SDK
client. The package deliberately does not import `@ag-ui/client`, so the
transport stays the host's choice.

## Frames that arrive as strings

If the transport yields JSON text rather than objects, set `jsonStrings` and
the boundary parses each frame before reduction.

```ts
async function* events() {
  yield JSON.stringify({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' });
  yield JSON.stringify({
    type: 'RUN_FINISHED',
    threadId: 'thread',
    runId: 'run',
    outcome: { type: 'success' },
  });
}

const result = await consumeAgUiEvents(events(), store, { jsonStrings: true });
// result.consumed === 2, result.rejected === 0, result.snapshot.status === 'completed'
```

## Reading the result

`consumeAgUiEvents` resolves with counts and the final snapshot, so a host can
report an outcome without inspecting listener state.

| Field | Meaning |
|---|---|
| `consumed` | Frames pulled from the transport. |
| `rejected` | Frames that failed validation during this call. |
| `aborted` | The `signal` fired before the transport ended. |
| `truncated` | The transport ended while the run was still `running`. |
| `transportError` | The error recorded on the snapshot, when one was. |
| `snapshot` | The final `AgentRunViewModel`. |

An aborted or truncated transport ends the run as an error on the snapshot
rather than throwing, so a surface always has a terminal state to render.

## Rendering with a catalog component

A projection turns the snapshot into the props one component accepts, and
`bindAgentRun` keeps the element in step with the store — three lines.

```ts
import { bindAgentRun, toToolCallCardProps } from '@ahling_dev/agent-ui-ag-ui';

const card = document.querySelector('aui-tool-call-card')!;
const stop = bindAgentRun(store, card, (snapshot) => toToolCallCardProps(snapshot, 'tool-1'));
```

A tool nobody has mapped still renders: the card names it, summarizes it in
plain language, and keeps its raw arguments collapsed. See
[Projections](projections.md).

## What to render from

Never render from the events. Render from the snapshot fields — `status`,
`messages`, `toolCalls`, `activities`, `reasoning`, `steps`, `state`,
`interrupts` — which are framework-owned and free of SDK types. The
[reducer page](reducer.md) describes each field and when it changes.

## Related

- [Projections](projections.md) — snapshot to component props, and `bindAgentRun`.
- [State store](state-store.md) — dispatch, selectors, and consumer options in full.
- [Reducer](reducer.md) — what a snapshot contains and how each event changes it.
- [Event boundary](event-boundary.md) — what validation accepts and rejects.
- [`packages/ag-ui/README.md`](../../packages/ag-ui/README.md) — the package summary.
