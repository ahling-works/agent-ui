# Migrating a host to Agent UI Kit

Coordinated version: 0.15.0. Install the packages from npm at this version together. Use `@ahling_dev/agent-ui-ag-ui@0.15.0` for streaming and `@ahling_dev/agent-ui-mcp-apps@0.15.0` for embedded widgets. Install `effect` 4 (`^4.1.7`) in the host yourself: it is a peer dependency, so the packages share the host's single Effect instance instead of bundling their own. Effect 3 hosts must upgrade first.

Update component and event prefixes to `aui-`, CSS variables to `--aui-*`, and the catalog ID to `aui://agent-ui/v1`. The A2UI, AG-UI, and MCP wire identifiers retain their upstream spelling. Replace generated native wrappers with scoped mounts. See [Effect hosts](docs/effect/README.md) for entry points and teardown.

## 0.15.0: 30 more components and React

This release adds 30 catalog entries, 96 editable workflows and `@ahling_dev/agent-ui-react`, typed React components for the catalog. The catalog ID stays `aui://agent-ui/v1`, and existing entries keep working.

**Change your code if you do this:**

- **You switch over every tool-call phase.** `ToolPhase` and `ProjectedToolPhase` gain `retrying` and `cancelled`, so an exhaustive `switch` or `Record` needs both. A run that was cancelled now shows its unfinished calls as `cancelled` instead of `running`.

## 0.14.0: Zod 4

The packages now install Zod 4 (`^4.6.7`). Zod 3 kept hundreds of megabytes for one oversized list of bad values ([GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)).

**You have nothing to change if** you render components, pass props, or call the MCP, A2UI, AG-UI and recipe functions. The same payloads pass, the messages read the same, and the catalog ID stays `aui://agent-ui/v1`.

**Change your code if you do one of these:**

- **You define components with `defineComponent`, or use a schema this kit exports.** Those types are now Zod 4 types, so TypeScript refuses a Zod 3 schema. Move your schemas to Zod 4, and put `.describe()` after `.optional()`. An A2UI wire catalog still reads a host's own Zod 3 schemas.
- **You call a schema yourself, such as `entry.props.safeParse(value)`.** Its messages are now Zod's own. Call `checkValue(entry.props, value)` from `@ahling_dev/agent-ui-core` for the kit's wording. Refuse oversized input first with `exceedsJsonValues(value)`.
- **You bundle the components for a browser.** Write `import * as z from 'zod'` in your own code. `import { z } from 'zod'` adds about 70 KB after gzip.
- **Your page forbids `unsafe-eval`.** Zod tries `new Function` once and carries on without it, and the browser may report that. To stop it, call `z.config({ jitless: true })` in a file you import before any component. Widget documents from this kit already do.

**Oversized input is refused before it is read:**

| Input | Limit |
| --- | --- |
| MCP tool arguments, and `validateA2uiPayload` called directly | 100,000 values |
| One A2UI message passed to `parseA2UIMessage` | 100,000 values, as the A2UI runtime already did |
| One AG-UI frame passed to `parseAgUiEventJson` or `safeParseAgUiEventJson` | 1,000,000 characters, as the run store already did |
| Everything the `copy` operations of one JSON patch copy | 100,000 values |
| One recipe, composition or look | 100,000 values |
| The `recipes.json` a catalog MCP server reads | 100,000 values and 1,000 recipes. The kit's own holds about 5,000 values and 35 recipes. |
| One Studio change, and one Studio draft | 100,000 values |
| Theme tokens in one Studio change | 1,000 |

An A2UI message with many bad components now lists the first 256 problems.
