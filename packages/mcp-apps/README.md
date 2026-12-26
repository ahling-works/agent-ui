# `@ahling_dev/agent-ui-mcp-apps`

Framework-agnostic implementation of the stable MCP Apps `2026-01-26`
protocol (SEP-1865). It includes host and view JSON-RPC peers over
`postMessage`, strict wire parsers, an app-tool server, the `ui://` resource and
tool-metadata helpers a server needs, and the sandbox-proxy helpers a web host
needs. It contains no UI runtime and no dependency on Blazor, React, Lit, or an
MCP SDK, and touches no DOM global at module scope.

This file is the package summary. The documentation lives in the repository
under [`docs/mcp-apps/`](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/README.md),
one topic per page.

## Install

Install the coordinated packages at the same version:

```sh
npm install @ahling_dev/agent-ui-tokens@0.14.0 @ahling_dev/agent-ui-core@0.14.0 @ahling_dev/agent-ui-mcp-apps@0.14.0 @ahling_dev/agent-ui-ag-ui@0.14.0 @ahling_dev/agent-ui-a2ui@0.14.0
```

## Entry points

| Import | Contents | Documentation |
|---|---|---|
| `@ahling_dev/agent-ui-mcp-apps` | `McpAppBridge`, `McpAppHostPeer`, error classes, protocol constants, and the bridge, protocol, server, and sandbox exports. | [Bridge reference](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/bridge-reference.md) · [Host integration](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/sandbox-proxy.md#host-side) |
| `./bridge` | `McpAppBridge` alone, with `compileJsonSchema` and the app-tool types. | [App tools](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/app-tools.md) |
| `./app` | `connectMcpApp`, `applyHostStyles`, `McpAppToolError`, for a view that renders its own document. | [A custom app](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/custom-app.md) |
| `./document` | `buildMcpAppDocument`, one self-contained HTML document with a script-hash policy. | [A custom app](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/custom-app.md#the-document) |
| `./protocol` | `cloneJsonValue`, `parseJsonRpcMessage`, `parseInitializeResult`, `parseHostContext`, `mergeHostContext`, the response parsers, `DEFAULT_PROTOCOL_LIMITS`. | [Security](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/security.md) |
| `./server` | `createUiResource`, `withUiToolMetadata`, `getToolUiResourceUri`, the validators, the capability helpers, `buildMcpAppCsp`, `buildIframeAllow`. | [Publishing](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/publishing.md) |
| `./sandbox` | `createSandboxResourceReadyNotification`, the two parsers, `SandboxRelay`. | [Sandbox proxy](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/sandbox-proxy.md) |
| `./effect-host` | Scoped acquisition and cleanup for `McpAppBridge`, `McpAppHostPeer`, and `SandboxRelay`. | [Host integration](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/sandbox-proxy.md#host-side) |
| `./effect` | `McpAppSurface`, its scoped Layer, shell snapshots, and tagged host-call errors. | [Observe the shell with Effect](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/surface-shell.md#observe-the-shell-with-effect) |

All are ESM with type declarations.

## A view

```ts
import { McpAppBridge } from '@ahling_dev/agent-ui-mcp-apps';

const app = new McpAppBridge({
  target: window.parent,
  source: window,
  appInfo: { name: 'weather-view', version: '1.0.0' },
  appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
});

app.on('toolInput', ({ arguments: input }) => showPending(input));
app.on('toolResult', ({ structuredContent }) => render(structuredContent));
app.on('hostContextChanged', (context) => applyTheme(context));

const { hostCapabilities } = await app.connect(); // resolves after ui/initialize is answered
new ResizeObserver(() => {
  app.reportSize(document.documentElement.scrollWidth, document.documentElement.scrollHeight);
}).observe(document.documentElement);
```

`connect()` posts `ui/initialize`, validates the host's result, posts
`ui/notifications/initialized`, and only then resolves. Every outbound method
is gated on a capability the host negotiated and throws
`CapabilityUnavailableError` otherwise. Every inbound payload is cloned under
protocol limits before a field is read.

## A server

```ts
import { createUiResource, withUiToolMetadata, supportsMcpApps } from '@ahling_dev/agent-ui-mcp-apps/server';

if (supportsMcpApps(clientCapabilities)) {
  const { resource, content } = createUiResource({
    uri: 'ui://weather/dashboard',
    name: 'Weather dashboard',
    text: '<!doctype html><html><body>...</body></html>',
    csp: { connectDomains: ['https://api.example.com'] },
    prefersBorder: true,
  });
  const tool = withUiToolMetadata(
    { name: 'weather', inputSchema: { type: 'object' } },
    resource.uri,
    ['model', 'app'],
  );
}
```

`resource` answers `resources/list`, `content` answers `resources/read`, and
`tool` carries the `_meta.ui` that links it to the document.

## Errors

All extend `McpAppsError`: `ProtocolError`, `DisconnectedError`,
`RequestTimeoutError`, `CapabilityUnavailableError`, and `RpcError`. Codes the
bridge answers a host with: `-32601` method not found, `-32602` invalid
params, `-32603` internal error, `-32002` not initialized, `-32000` app-tool
capacity exhausted, `-32001` app tool timed out.

## Where to read next

| Topic | Page |
|---|---|
| The wire, in order | [Lifecycle](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/lifecycle.md) |
| What the bridge checks and refuses | [Security](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/security.md) |
| Hosts that never answer initialize | [Legacy hosts](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/legacy-hosts.md) |
| Deliberate spec choices | [Conformance](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/conformance.md) |
| Symptom to cause | [Troubleshooting](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/troubleshooting.md) |

Protocol source: [MCP Apps stable specification](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx).

This package is ESM-only and unlicensed for public use. See the repository's
[support matrix](https://github.com/ahling-works/agent-ui/blob/main/SUPPORT.md)
and [upgrade notes](https://github.com/ahling-works/agent-ui/blob/main/UPGRADING.md).
