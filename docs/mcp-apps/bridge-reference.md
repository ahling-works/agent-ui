# Bridge reference

`McpAppBridge`, from `@ahling_dev/agent-ui-mcp-apps`, is the object a view
uses to speak MCP Apps JSON-RPC over `postMessage`. One instance per
document; it owns the handshake, the request table, capability gating and
the app-tool server. The core package's `HostBridge` wraps it for the built
widget and adds nothing to the wire.

```ts
import { McpAppBridge } from '@ahling_dev/agent-ui-mcp-apps';

const bridge = new McpAppBridge({
  target: window.parent,
  source: window,
  appInfo: { name: 'incident-tile', version: '1.0.0' },
});
const { hostCapabilities, hostContext } = await bridge.connect();
```

## Options

| Option | Default | Meaning |
|---|---|---|
| `target` | required | Where outbound messages are posted: the parent window. |
| `source` | required | Where inbound `message` events are listened for: the view's own window. |
| `appInfo` | required | `{ name, version }` sent in `ui/initialize`. |
| `appCapabilities` | `{ availableDisplayModes: ['inline'] }` | What the view offers. Declare `tools: {}` to serve [app tools](app-tools.md). |
| `expectedSource` | `target` | Every inbound `MessageEvent.source` must be identical to this. |
| `allowedOrigins` | any | A list or predicate over `MessageEvent.origin`. |
| `targetOrigin` | `'*'` | Passed to `postMessage`. `'*'` is required when the proxy's origin is unknown. |
| `requestTimeoutMs` | 15 000 | Budget for every outbound request except initialize. |
| `initializeTimeoutMs` | `requestTimeoutMs` | Budget for `ui/initialize`. |
| `maxConcurrentAppToolCalls` | 4 (1–32) | App-tool handlers running at once. |
| `maxQueuedAppToolCalls` | 32 (0–1024) | App-tool calls waiting for a slot. |
| `appToolTimeoutMs` | `requestTimeoutMs` | Per-call handler budget. |
| `protocolLimits` | the defaults in [Security](security.md#wire-hygiene) | Depth, entry, array, string and key bounds. |
| `onTeardown` | none | Awaited before `ui/resource-teardown` is answered. |

## State

`state` moves through `idle → connecting → connected → tearing-down →
destroyed`. `initializeResult` and `hostContext` are `undefined` until
`connected`; `hostContext` is the merged context, patches applied.
`appTools` lists the registered definitions without their handlers.

## Lifecycle methods

| Method | Effect |
|---|---|
| `connect()` | Sends `ui/initialize`, then `ui/notifications/initialized`. Idempotent while connected; a second concurrent call shares the first promise. A failed attempt returns the bridge to `idle`. |
| `disconnect(reason?)` | Rejects pending requests with `DisconnectedError`, aborts app-tool calls, detaches the listener. The bridge can connect again. |
| `destroy()` | `disconnect` and then refuse every further call. |

## Methods

Each outbound method is gated on a host capability negotiated at initialize
and throws `CapabilityUnavailableError` when the host did not offer it.

| Method | Wire | Requires |
|---|---|---|
| `callTool(name, args?, { signal?, timeoutMs? })` | `tools/call` | `serverTools`; `timeoutMs` replaces `requestTimeoutMs` for this call |
| `readResource(uri)` | `resources/read` | `serverResources` |
| `ping()` | `ping` | nothing |
| `openLink(url)` | `ui/open-link` | `openLinks`; `http(s)` only, no credentials |
| `sendMessage(text \| blocks)` | `ui/message` | `message`, per content-block modality |
| `updateModelContext({ content?, structuredContent? })` | `ui/update-model-context` | `updateModelContext` |
| `downloadFile(blocks)` | `ui/download-file` | `downloadFile` |
| `createSamplingMessage(params)` | `sampling/createMessage` | `sampling` |
| `requestDisplayMode(mode)` | `ui/request-display-mode` | the mode in both the app's and the host's `availableDisplayModes` |
| `reportSize(width, height)` | `ui/notifications/size-changed` | connected; identical consecutive sizes are not re-sent |
| `log(level, data, logger?)` | `notifications/message` | `logging` |

`requestDisplayMode` returns the mode the host actually chose and merges it
into `hostContext`, emitting `hostContextChanged`.

## App tools

`registerAppTool(tool)` returns an unregister function;
`unregisterAllAppTools()` clears the table. Both notify the host with
`notifications/tools/list_changed` when connected. The contract, the
concurrency model and the schema subset are on [App tools](app-tools.md).

## Inbound requests the bridge answers

`ping`, `tools/list` and `tools/call` (only with `tools` declared, `-32601`
otherwise), and `ui/resource-teardown` in any state, because the host waits
on that reply before removing the frame. Any other method is answered
`-32601`; a request before initialization is answered `-32002`.

## Events

`on(type, listener)` returns an unsubscribe function.

| Event | Payload |
|---|---|
| `initialized` | `InitializeResult` |
| `hostContextChanged` | the merged `HostContext` |
| `toolInputPartial` | `{ arguments? }`, streamed |
| `toolInput` | `{ arguments? }`, final |
| `toolResult` | `CallToolResult` |
| `toolCancelled` | `{ reason? }` |
| `toolsListChanged`, `resourcesListChanged` | `{}` |
| `appToolDiagnostic` | outcome, reason and queue depth; never arguments or error text |
| `teardown` | `{ reason }` |
| `protocolError` | `{ error, raw? }` for anything that failed to parse |

## Errors

All extend `McpAppsError`.

| Class | When |
|---|---|
| `ProtocolError` | Malformed or out-of-bounds wire data, invalid arguments. |
| `DisconnectedError` | A request outlived the connection. |
| `RequestTimeoutError` | `method`, `timeoutMs`. |
| `CapabilityUnavailableError` | `capability` the host did not negotiate. |
| `RpcError` | `code`, `message`, `data` from a host-returned JSON-RPC error. |

Codes the bridge answers a host with: `-32601` method not found, `-32602`
invalid params, `-32603` internal error, `-32002` not initialized, `-32000`
app-tool capacity exhausted, `-32001` app tool timed out.

## Related

- [Lifecycle](lifecycle.md) — the order these calls happen in.
- [Security](security.md) — what each inbound and outbound value is checked against.
- [Legacy hosts](legacy-hosts.md) — what `HostBridge` adds for hosts that never answer initialize.
