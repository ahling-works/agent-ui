# `@ahling_dev/agent-ui-a2ui`

Coordinated A2UI catalog, versioned wire parsing, data binding, action
mediation, and retained surface runtime for Agent UI Kit.

## Install

Install the coordinated packages at the same version:

```sh
npm install @ahling_dev/agent-ui-tokens@0.14.0 @ahling_dev/agent-ui-core@0.14.0 @ahling_dev/agent-ui-mcp-apps@0.14.0 @ahling_dev/agent-ui-ag-ui@0.14.0 @ahling_dev/agent-ui-a2ui@0.14.0
```

## Quick start

```ts
import { getCatalog } from '@ahling_dev/agent-ui-core';
import {
  createA2UIRuntime,
  filterA2UIEligible,
  toA2UICatalog,
} from '@ahling_dev/agent-ui-a2ui';

const runtime = createA2UIRuntime({
  catalog: toA2UICatalog(filterA2UIEligible(getCatalog())),
  actions: {
    resume: ({ context }) => resumeAgent(context),
  },
});

runtime.apply(message);
```

The runtime validates bounded protocol payloads before they reach the catalog.
The host still owns transport, authorization, persistence, and execution of
registered actions.

`filterA2UIEligible()` exposes only entries whose manifest explicitly opts in.
`ListRow` is eligible because its model-supplied actions are inert plain data;
the host receives intent events and remains the only execution authority.

The documentation, one topic per page, is under [`docs/a2ui/`](https://github.com/ahling-works/agent-ui/blob/main/docs/a2ui/README.md).

This package is ESM-only and unlicensed for public use. See the repository's
[support matrix](https://github.com/ahling-works/agent-ui/blob/main/SUPPORT.md)
and [upgrade notes](https://github.com/ahling-works/agent-ui/blob/main/UPGRADING.md).
