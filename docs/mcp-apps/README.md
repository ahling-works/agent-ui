# MCP Apps

Run the [Badge quick start](quick-start.md) to serve your first widget, or try the
[review workspace apps](review-workspace.md) in the browser.

## Start here

A tool result drives a `ui://` document in a sandboxed iframe. The view exchanges
JSON-RPC messages with the host over `postMessage`. Agent UI Kit maps those
messages to the same typed properties a controlled page uses.

- **Serve widgets from an MCP server.** Read the [quick start](quick-start.md) and [publishing guide](publishing.md).
- **Write a view.** Build [a custom app](custom-app.md) in one call, or start with the [bridge reference](bridge-reference.md), then review [app tools](app-tools.md) and [security](security.md).
- **Build a host.** Start with the [sandbox proxy](sandbox-proxy.md), then review [lifecycle](lifecycle.md) and [theming](theming.md).
- **Give a coding agent the catalog.** Run the [catalog MCP server](catalog-server.md).
- **Maintain the framework.** Use [architecture](architecture.md), [testing](testing.md), and [conformance](conformance.md).

## The pages

Concepts, in reading order:

1. [Architecture](architecture.md) — the five pieces and the two boundaries that keep protocol contact in one place.
2. [Lifecycle](lifecycle.md) — the wire, in order, from `resources/read` to `ui/resource-teardown`.
3. [Host context](host-context.md) — what the widget does with every field a host sends.
4. [Security](security.md) — the layers between an untrusted host and a rendered component.

How the widget behaves:

5. [Data binding](data-binding.md) — how `structuredContent` becomes component properties.
6. [Surface shell](surface-shell.md) — the states, attributes and events of the one protocol-aware component.
7. [Inline launcher to fullscreen](launcher-to-fullscreen.md) — a chat card that opens the full app in a fullscreen panel.
8. [Diagnostics](diagnostics.md) — what a widget can tell you without leaking a payload.
9. [Legacy hosts](legacy-hosts.md) — hosts that never answer `ui/initialize`.

Reference:

10. [Bridge reference](bridge-reference.md) — `McpAppBridge` options, methods, events, errors.
11. [App tools](app-tools.md) — the view as a tool server, and the JSON-schema subset.
12. [Publishing](publishing.md) — the build, the manifest, registering with a server.
    [A custom app](custom-app.md) covers the same three steps for a view you render yourself.
13. [Sandbox proxy](sandbox-proxy.md) — what a web host needs.
14. [Theming](theming.md) — host style variables to `--aui-*` tokens.
15. [Catalog MCP server](catalog-server.md) — the read-only stdio server that
    tells an agent which component to reach for. Not the widget runtime: an
    ordinary MCP server, run locally from the installed package.

Operating:

16. [Testing](testing.md) — every proof and where it runs.
17. [Troubleshooting](troubleshooting.md) — symptom, cause, where to look.
18. [Conformance](conformance.md) — where this implementation makes a deliberate choice.

## Vocabulary

| Term | Meaning here |
|---|---|
| **Host** | The application rendering the widget: Claude Desktop, ChatGPT, a desktop shell, or a web app. It proxies the MCP server. |
| **View** | The document in the iframe. In this framework, the built `ui://` document. |
| **Widget** | A view whose slotted content is one catalog component. `pnpm build:widgets` emits one per component. |
| **Sandbox proxy** | The intermediate iframe a web host must put between itself and the view, on another origin. |
| **Bridge** | `McpAppBridge` (protocol package) or `HostBridge` (core), the object that speaks JSON-RPC for the view. |
| **Host context** | The theme, style variables, dimensions, locale and device facts a host sends at initialize and patches later. |
| **App tool** | A tool the view exposes to the host, answered inside the iframe. |

Protocol source: the
[MCP Apps `2026-01-26` specification](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)
(SEP-1865). Package references: [`@ahling_dev/agent-ui-mcp-apps`](../../packages/mcp-apps/README.md),
[`@ahling_dev/agent-ui-core`](../../packages/core/README.md),
[`@ahling_dev/agent-ui-tokens`](../../packages/tokens/README.md).
