# `@ahling_dev/agent-ui-core`

Coordinated Lit web components and the protocol-neutral Agent UI Kit
catalog. Each component is an independently importable custom-element entry
point.

## Install

Install the coordinated packages at the same version:

```sh
npm install @ahling_dev/agent-ui-tokens@0.13.2 @ahling_dev/agent-ui-core@0.13.2 @ahling_dev/agent-ui-mcp-apps@0.13.2 @ahling_dev/agent-ui-ag-ui@0.13.2 @ahling_dev/agent-ui-a2ui@0.13.2
```

## Quick start

```ts
import '@ahling_dev/agent-ui-tokens/root.css';
import '@ahling_dev/agent-ui-core/components/stat-tile';

document.body.innerHTML = `
  <main class="aui-ui-root">
    <aui-stat-tile label="Active agents" value="12" state="ready"></aui-stat-tile>
  </main>
`;
```

Import component subpaths to register only what the surface uses. The root
entry exports catalog and state contracts; it deliberately does not register
the whole component catalog as a side effect.

## Catalog MCP server

This package also carries a read-only Model Context Protocol server, so a
coding agent can pick a component before writing any of it:

```sh
node ./node_modules/@ahling_dev/agent-ui-core/dist/mcp-server/cli.js
```

Run this from the project that installed the matching packages. An editor or
CLI that starts in another directory can use the absolute path to this file.

Five tools — `list_components`, `get_component_schema`,
`get_component_examples`, `search_components`, `get_tokens` — and the catalog,
`llms.txt` and the agent skill as `catalog://` resources. It reads only the
`dist/` it shipped in, makes no network call, and writes nothing. The same
server is importable as `@ahling_dev/agent-ui-core/mcp-server` for a host that
owns its own transport. Full reference:
[catalog server](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/catalog-server.md).

## Embedded MCP Apps widget

`pnpm build:widgets` (in the repository) turns every catalog entry into a
self-contained `ui://` document that an MCP Apps host renders in a sandboxed
iframe. Consumers do not import anything to use one; they register the
documents from `artifacts/widgets/manifest.json` with their MCP server.

Only `components/surface-shell/` is protocol-aware. `host-protocol.ts` maps
wire shapes onto the framework's own `HostContext` and `HostMessage` types;
`host-bridge.ts` is the only file that imports `@ahling_dev/agent-ui-mcp-apps`,
declared as an exact coordinated dependency (`0.13.2`). The document's
bootstrap, `startWidget()` from `components/surface-shell/embedded/widget-entry`,
applies host context to the shell, binds `structuredContent` onto the slotted
component's declared properties, reports size, and returns a disposer that
also carries content-free `diagnostics()`.

| Topic | Page |
|---|---|
| The five pieces and the two boundaries | [Architecture](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/architecture.md) |
| What the widget does with each host-context field | [Host context](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/host-context.md) |
| How a tool result becomes properties | [Data binding](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/data-binding.md) |
| The shell's states, attributes and events | [Surface shell](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/surface-shell.md) |
| `HostBridge` and hosts that never answer initialize | [Legacy hosts](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/legacy-hosts.md) |
| Reading `diagnostics()` | [Diagnostics](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/diagnostics.md) |

Editors and web-component tooling discover the elements through the
standard `package.json#customElements` field. The generated
`custom-elements.json` includes typed properties and attributes, typed custom
events, slots, CSS parts, designed states, and the semantic tokens each element
consumes; it is also exported as `@ahling_dev/agent-ui-core/custom-elements.json`.

The documentation, one topic per page, is under [`docs/components/`](https://github.com/ahling-works/agent-ui/blob/main/docs/components/README.md).

This package is ESM-only and unlicensed for public use. See the repository's
[support matrix](https://github.com/ahling-works/agent-ui/blob/main/SUPPORT.md)
and [upgrade notes](https://github.com/ahling-works/agent-ui/blob/main/UPGRADING.md).
