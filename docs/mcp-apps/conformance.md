# Conformance notes

Where this implementation reads the MCP Apps `2026-01-26` specification, and
where it makes a choice the specification leaves open. Each row is a
decision; the page exists so nobody re-argues one by accident.

## Wire shapes

| Choice | Reason |
|---|---|
| `ui/message` carries `content` as a `ContentBlock[]`. | Matches the reference SDK's `spec.types.ts`. A plain string is wrapped into one text block. |
| A `CallToolResult` without `content` reads as an empty array. | MCP's schema defaults it, and a UI-bound tool commonly sends only `structuredContent`. |
| `-32000` and `-32001` are used for app-tool capacity and timeout. | Implementation-defined JSON-RPC codes; the spec assigns neither case a code. |
| `ui/resource-teardown` is answered in every bridge state, including before initialize. | The host waits on the reply before removing the frame. |
| Outbound `targetOrigin` defaults to `'*'`. | The view cannot know the sandbox proxy's origin in advance. Nothing the view sends is sensitive. |

## Capabilities

| Choice | Reason |
|---|---|
| `hostCapabilities.message`, `updateModelContext`, `downloadFile` and `sampling` are negotiated beyond what SEP-1865 enumerates. | The reference hosts offer them; gating them the same way as the enumerated set keeps one rule. |
| `appCapabilities` defaults to `availableDisplayModes: ['inline']`. | A view that declares nothing still declares what it is. |
| `requestDisplayMode` checks the mode against both the app's and the host's `availableDisplayModes`. | The spec says the view MUST check the host's list; a mode the app never offered is checked too, so a host cannot be asked for one the app cannot render. |

## Sandbox proxy

| Choice | Reason |
|---|---|
| The relay forwards a host message that arrives before the view's `initialized`, and reports it. | Forwarding is the relay's own MUST. Withholding would swallow `ui/resource-teardown`. The host's ordering violation surfaces through `onProtocolError`. |
| `sandbox-*` notifications terminate at the proxy. | They are the host–proxy handshake, not view traffic. |

## The widget

| Choice | Reason |
|---|---|
| Legacy hosts get a passive notification path, no reconnect. | A host that ignored one `ui/initialize` gains nothing from a second. The passive path is silent for a conformant host by construction. See [Legacy hosts](legacy-hosts.md). |
| Initialize timeout is 60 s in the widget, 15 s in the bare bridge. | The passive path serves the widget meanwhile, so waiting costs only a late `initialized`. |
| Safe-area insets apply only in `fullscreen` and `pip`. | Inline is laid out by the host page around the frame; insets there would double the host's own padding. |
| The document carries a second, script-only CSP with a hash. | Policies intersect, so the host's `'unsafe-inline'` compatibility allowance cannot authorize an injected script. |
| `partial` tool input is coalesced on a 50 ms trailing window. | A host that streams continuously still gets a delivery every window rather than none. |

## Server helpers

| Choice | Reason |
|---|---|
| A `ui://` URI with credentials, a query or a fragment is refused. | The spec permits them; nothing here needs them and each is a way to smuggle state. |
| A CSP domain with a path, or a wildcard that is not a subdomain of a concrete domain, is refused. | Browsers ignore or misread both. |
| `domain` must be a hostname, not a URL. | The spec's field is a hostname. |

## Interop record

`fixtures/mcp-apps/` holds a handshake for each known host. Claude Desktop's is
recorded from the app and says what was left out; ChatGPT's is written from its
documentation and says so. The suite parses each one and runs a capability matrix
against it on every gate.

Protocol source: the
[MCP Apps `2026-01-26` specification](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx).

## Related

- [Security](security.md) — the choices that exist for defence rather than compatibility.
- [Bridge reference](bridge-reference.md) — where each decision surfaces in the API.
