# Agent UI MCP server

A Model Context Protocol server that runs locally from the installed
`@ahling_dev/agent-ui-core` package: find and understand components, read every
hand-written guide as a resource, look up and render authored recipes,
generate and scaffold usage into a consuming project, validate props and A2UI
payloads against the real runtime, derive theme overrides and check contrast,
and describe an MCP Apps `ui://` embed. Two prompts (`build-surface`,
`review-surface-accessibility`) walk an agent through the tool set in order.

It is not the embedded (`ui://`) widget runtime the rest of this section
documents. That is MCP **Apps**, a host rendering a component inside a sandbox.
This is an ordinary MCP server (stdio by default, optionally Streamable HTTP —
see below), so a coding agent can pick and validate the right component before
any of it is rendered.

## What it does not do

Reach the network, or write anywhere but a project directory it was
explicitly pointed at. Every read tool answers from files that were already
inside the tarball, or from the built modules beside them, read from the
server's own `dist/` through `import.meta.dirname` — there is no configurable
catalog path. `add_component` is the one tool that writes, and only with
`apply: true`, only inside the `projectDir` it was given, refusing any path
that resolves outside it and never touching `node_modules`.

It also carries no MCP SDK: this repository has no `@modelcontextprotocol`
dependency and gains none here. See [Architecture](architecture.md) for the
boundary rule (P2) that keeps SDK types out of `packages/core`.

## Running it

```bash
node ./node_modules/@ahling_dev/agent-ui-core/dist/mcp-server/cli.js
```

Start the server from a project with the [local package tarballs](../components/using-components.md#install) installed. The offline command resolves the CLI from that project.

`agent-ui-kit-catalog-mcp` is kept as an alias to the exact same file, so a
host already configured with the pre-U-166 name keeps working with no change.

Either way the bin resolves to `@ahling_dev/agent-ui-core/dist/mcp-server/cli.js`.
By default it reads newline-delimited JSON-RPC 2.0 on stdin, writes one
response per line on stdout, and exits when stdin closes. Nothing but protocol
messages is ever written to stdout; a start-up failure goes to stderr and
exits non-zero.

To embed the same server in a host that owns its own transport:

```ts
import { createCatalogMcpServer, readCatalogSource } from '@ahling_dev/agent-ui-core/mcp-server';

const server = createCatalogMcpServer(readCatalogSource());
const response = server.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
```

`handle` and `handleLine` return their response directly for every
synchronous tool, and a `Promise` only for the two that genuinely await
something (`validate_props`, `validate_a2ui_payload`) — a host that never
calls those sees no behavior change from the earlier, fully synchronous
server.

### Streamable HTTP

For a host that cannot spawn a stdio child process:

```bash
agent-ui-kit-mcp --http 8787
agent-ui-kit-mcp --http 8787 --host 0.0.0.0   # explicit opt-in to bind beyond localhost
```

One JSON-RPC request per `POST /`, one JSON response — no SSE, no session
header, nothing streamed. A notification answers `204 No Content` (JSON-RPC
forbids answering one at all); `GET` answers `405`; anything but `POST /`
answers `404`. Binds `127.0.0.1` unless `--host` is given, so this never
exposes the process to a network interface nobody asked for.

A request that carries an `Origin` header from anywhere but this machine
(`localhost`, `127.0.0.1` or `[::1]`) answers `403`. Browsers add that header to
a page's requests, so a website you visit cannot call the server and write files
through it. MCP clients outside a browser send no `Origin` and are unaffected.

## Client configuration

Use this configuration in Cursor's `.cursor/mcp.json`.

```json
{
  "mcpServers": {
    "agent-ui": {
      "command": "node",
      "args": ["/absolute/project/node_modules/@ahling_dev/agent-ui-core/dist/mcp-server/cli.js"]
    }
  }
}
```

For VS Code, use the same entry under the top-level `servers` key in `.vscode/mcp.json`.

```bash
# Claude Code, from the command line
claude mcp add agent-ui -- node ./node_modules/@ahling_dev/agent-ui-core/dist/mcp-server/cli.js
```

Use an absolute path when the client starts in a different working directory.

## The handshake

```mermaid
sequenceDiagram
    participant Host as MCP host
    participant Server as agent-ui-kit-mcp
    participant Dist as package dist

    Host->>Server: initialize with protocolVersion
    Server->>Dist: read catalog.json, llms.txt, SKILL.md, css-custom-data.json, docs/*.md, recipes.json
    Dist-->>Server: 81 entries, docs pages, and the token contract
    Server-->>Host: protocolVersion, capabilities tools/resources/prompts, serverInfo
    Host-)Server: notifications/initialized
    Note over Server: a notification is never answered
    Host->>Server: tools/list
    Server-->>Host: the tool set below
    Host->>Server: tools/call search_components with an intent
    Server-->>Host: ranked hits, each with the fields that earned its rank
```

## build-surface, end to end

The prompt starts with `prepare_surface`: intent and supported delivery mode
produce a versioned recipe handoff, theme tokens, event contracts and host
requirements in one read-only call. Tied or unmatched searches return
`needs-selection`; a `prepared` result does not execute or validate the app.
For older packages, it falls back to `search_recipes` → `get_recipe` → `render_recipe`,
so an agent can reuse a complete authored design before assembling individual
components. Select a variant in every delivery mode; use `surfaceId` in A2UI
mode for independently mounted instances. The component fallback is:

```mermaid
sequenceDiagram
    participant Agent
    participant Server as agent-ui-kit-mcp

    Agent->>Server: prompts get build-surface, intent and mode
    Server-->>Agent: a prompt naming the four calls below, in order
    Agent->>Server: search_components with the intent
    Server-->>Agent: ranked hits with why each one matched
    Agent->>Server: get_component_schema for the chosen tag
    Server-->>Agent: props schema, events, parts, states
    Agent->>Server: generate_usage with tag, props, mode
    alt props satisfy the schema
        Server-->>Agent: import specifier and snippet
    else props violate the schema
        Server-->>Agent: invalid params, the schema issues
        Agent->>Server: validate_props with tag and props
        Server-->>Agent: issues by field path
        Agent->>Server: generate_usage, retried
        Server-->>Agent: import specifier and snippet
    end
```

The server answers a `protocolVersion` it does not speak with one it does, per
the base protocol's own rule. The supported revision is in the
[support matrix](../../SUPPORT.md).

## Tools

| Tool | Input | Answers |
|---|---|---|
| `list_components` | optional `status` | Every entry: `tag`, `name`, one-line `summary`, `status`, deprecation window where it has one. |
| `get_component_schema` | `name` or `tag` | Full contract: props as JSON schema with TS spelling and attribute, events, CSS shadow parts, all six designed states' copy, import specifier. |
| `get_component_examples` | `name` or `tag`, optional `presentation` | The worked preview, its HTML, and available presentations. Make a second call with a returned presentation name to use it. |
| `search_components` | `intent`, optional `limit` | Ranked entries, each with `score` and a `why`. |
| `get_tokens` | optional `prefix` | The `--aui-*` contract: every custom property, its role note, its literal default. |
| `list_recipes` | optional `group`, `category` | Every authored recipe's name, title, summary, group, category, catalog tags used. |
| `get_recipe` | `name` | The full recipe record: every variant, its A2UI payload, its Effect markup, `whenToUse`. |
| `prepare_surface` | `intent`, `mode`, optional `name`, `variant`, `context`, `surfaceId`, `preferences` | Selected recipe, versioned usage, styling, events, validation calls, and host requirements. With `context`, checks placement and width before selecting a variant. Returns `needs-selection` for ties or misses. |
| `search_recipes` | `intent`, optional `limit` | Ranked recipes, the same `score`/`why` shape as `search_components`. |
| `render_recipe` | `name`, optional `variant`, `mode` (`html`\|`a2ui`\|`effect`), optional A2UI `surfaceId` | The selected variant plus package version, catalog id and imports. |
| `generate_usage` | `name`/`tag`, optional `props`, `mode` (`html`\|`lit`\|`a2ui`\|`effect`) | Import specifier and a ready-to-paste snippet. Given `props`, validates them against the entry's real schema first. |
| `add_component` | `projectDir`, `name`/`tag`, optional `entryFile`, `mode`, `apply` | Default `apply: false` — the exact planned writes. `apply: true` — performs them idempotently, only inside `projectDir`, never in `node_modules`. |
| `validate_props` | `name`/`tag`, `props` | `valid: true`, or every issue by field path, parsed with the entry's real Zod schema. |
| `validate_a2ui_payload` | `payload` | `valid: true`, or issues by field path, parsed with `@ahling_dev/agent-ui-a2ui`'s own message schema — loaded from the CONSUMING project's own install; a clear error names the package when it is absent. |
| `theme_overrides` | one or more `UserPreferences` fields | The exact `toTokenOverrides` result, plus a ready-to-paste CSS block. |
| `contrast_check` | `foreground`, `background` (hex) | WCAG ratio, AA/AAA verdicts for normal and large text. |
| `widget_resource_metadata` | `name`/`tag`, optional `uri` | Returns the address emitted by `pnpm build:widgets` and matching tool metadata. Register and serve the HTML in your app server. |

HTML examples include JavaScript property assignments when attributes cannot represent the values. Keep the component import and the assignments together. In a page that blocks inline scripts, move the assignments to your application module or use `generate_usage` in Lit or Effect mode.

A selector that names no entry, or a recipe name that names no recipe, is a
tool error (`isError: true`), not a protocol error: the call was well formed
and the answer is no. A call with no selector, an unknown enum value, or a
non-integer limit is a JSON-RPC `-32602`.

## Resources

| URI | Media type | Contents |
|---|---|---|
| `catalog://components` | `application/json` | The whole `catalog.json`. |
| `catalog://components/<tag>` | `application/json` | One entry, e.g. `catalog://components/aui-tool-call-card`. |
| `catalog://llms.txt` | `text/plain` | One line per entry: description, selection guidance, import path, docs link. |
| `catalog://skill` | `text/markdown` | The generated agent skill. |
| `docs://<relative path>` | `text/markdown` | One hand-written, consumer-facing guide, shipped verbatim in the tarball — e.g. `docs://mcp-apps/catalog-server.md`. Scoped to `docs/{README.md,a2ui,ag-ui,agents,components,contributing,dotnet,mcp-apps,tokens}`; this repository's own internal planning material (`docs/superpowers/**`) and its release process notes (`docs/releasing/**`) never ship. |

`resources/list` is derived from the catalog and the built `docs/` copy, so an
entry or a guide added upstream is addressable on the next build with nothing
else to remember.

## Prompts

| Prompt | Arguments | Walks through |
|---|---|---|
| `build-surface` | `intent` (required), `mode` (optional) | Recipe discovery and rendering first; component fallback, visual preferences and host capability requirements — see above. |
| `review-surface-accessibility` | `html` (required) | A checklist over the five non-ready states, contrast, focus, and announcements. |

## Methods

`initialize`, `notifications/*` (never answered), `ping`, `tools/list`,
`tools/call`, `resources/list`, `resources/read`,
`resources/templates/list`, `prompts/list`, `prompts/get`. Anything else is
`-32601`. JSON-RPC batches are refused with `-32600`.

## Proofs

| Proof | Where |
|---|---|
| Every method, resource, and read-only tool, over the real built catalog | `packages/core/src/mcp-server/server.test.ts` |
| Recipe tools against the real, built `dist/recipes.json` (31 recipes; a known recipe renders in all three modes; an obvious intent ranks the obvious recipe first), invalid-params checks against a small fixture, and the "no recipes.json shipped" degrade path | `packages/core/src/mcp-server/recipes.test.ts` |
| `dist/recipes.json` validated against the RECIPES.JSON CONTRACT on read; a document that parses as JSON but violates the contract degrades exactly like a missing one, with the reason written to stderr, instead of reaching the recipe tools as bad data | `packages/core/src/mcp-server/source.test.ts` |
| `generate_usage` / `add_component`, including the real schema-validation path | `packages/core/src/mcp-server/scaffolding.test.ts` |
| `add_component`'s `projectDir`/`node_modules` containment, as a standalone whole-repo guard over the real built server | `tools/guards/scaffolding-containment.test.ts` |
| `validate_props` and `validate_a2ui_payload`, including the real schema-validation path and an injected-loader unit suite | `packages/core/src/mcp-server/validation.test.ts` |
| `validate_a2ui_payload`'s DEFAULT loader resolving the real `@ahling_dev/agent-ui-a2ui` from a consumer-shaped `node_modules` (a real accept and a real reject) — run standalone and as part of the packaging gate | `tools/mcp-server-a2ui-integration.ts`, `scripts/verify-packages.mts` |
| `theme_overrides` and `contrast_check` | `packages/core/src/mcp-server/theming.test.ts` |
| `widget_resource_metadata` | `packages/core/src/mcp-server/embed.test.ts` |
| `build-surface` and `review-surface-accessibility` | `packages/core/src/mcp-server/prompts.test.ts` |
| The Streamable HTTP transport, over a real ephemeral port | `packages/core/src/mcp-server/http.test.ts` |
| The scorer's weights, tie-break and negative evidence | `packages/core/src/mcp-server/search.test.ts` |
| Chunk-boundary reassembly and one line per message | `packages/core/src/mcp-server/stdio.test.ts` |
| Loading every entry's live schema from the built modules | `packages/core/src/mcp-server/runtime-catalog.test.ts` (through a real child process — see its doc comment for why) |
| The **installed** bin AND its alias, spawned over real stdio, listing the packed catalog's entry count | `scripts/verify-packages.mts` (`pnpm verify:packages`) |

## Related

- [Architecture](architecture.md) — where protocol contact is allowed to live.
- [`llms.txt` and the agent skill](../../packages/core/README.md) — the same catalog as flat files.
- [For coding agents](../agents/README.md) — the full capability table and an install line per client.
