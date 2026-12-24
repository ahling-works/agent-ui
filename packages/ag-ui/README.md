# @ahling_dev/agent-ui-ag-ui

Protocol-isolated AG-UI ingestion for host applications. The package pins the
official `@ag-ui/core` protocol boundary, then exposes Agent UI Kit-owned view models
and a framework-neutral external store. Component packages never import AG-UI
SDK types.

## Install

Install the coordinated packages at the same version:

```sh
npm install @ahling_dev/agent-ui-tokens@0.13.2 @ahling_dev/agent-ui-core@0.13.2 @ahling_dev/agent-ui-mcp-apps@0.13.2 @ahling_dev/agent-ui-ag-ui@0.13.2 @ahling_dev/agent-ui-a2ui@0.13.2
```

## Quick start

```ts
import { consumeAgUiEvents, createAgentRunStore } from '@ahling_dev/agent-ui-ag-ui';

const store = createAgentRunStore();
const unsubscribe = store.subscribe((run) => render(run));

await consumeAgUiEvents(eventStream, store);
unsubscribe();
```

The reducer supports run/step lifecycle, text and tool streaming, message and
state snapshots, RFC 6902 state/activity deltas, visible reasoning summaries,
opaque encrypted carryover, interrupt outcomes, and non-throwing validation
diagnostics. It never reads the clock, generates IDs, or touches DOM globals.

Projections turn a snapshot into the props a catalog component accepts, and
`bindAgentRun` keeps an element in step with the store. A tool with no
registered mapper still renders: the card names it, summarizes it in plain
language, and keeps its raw arguments collapsed, so a payload never reaches a
transcript.

```ts
import { bindAgentRun, toToolCallCardProps } from '@ahling_dev/agent-ui-ag-ui';

const stop = bindAgentRun(store, card, (run) => toToolCallCardProps(run, 'tool-1'));
```

The documentation, one topic per page, is under [`docs/ag-ui/`](https://github.com/ahling-works/agent-ui/blob/main/docs/ag-ui/README.md).

This package is ESM-only and unlicensed for public use. See the repository's
[support matrix](https://github.com/ahling-works/agent-ui/blob/main/SUPPORT.md)
and [upgrade notes](https://github.com/ahling-works/agent-ui/blob/main/UPGRADING.md).
