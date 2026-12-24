# Support and compatibility

The packages share a version and are published to npm under `@ahling_dev/agent-ui-*`. See [the license](LICENSE) and [security reporting](SECURITY.md).

## Telemetry and network

The npm packages (`packages/*`) make no network requests at runtime and
collect no telemetry: every component, adapter, and reducer they ship is a
pure DOM/data transform over inputs the host already holds. The embedded
(`ui://`) widget build enforces this at the transport layer, not just by
convention — its default Content Security Policy is `connect-src 'none'`,
checked by [`tools/guards/widget-csp.test.ts`](tools/guards/widget-csp.test.ts);
see [`docs/mcp-apps/`](docs/mcp-apps/README.md) for the full policy. A guard,
[`tools/guards/no-telemetry.test.ts`](tools/guards/no-telemetry.test.ts), scans
every npm package's source (`packages/*/src`) for network-capable calls
(`fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, `WebSocket`, `EventSource`,
an `Image` beacon) and fails the gate if one appears outside an explicit,
reasoned allowlist.

## Runtime matrix

| Surface | Supported contract | Verified baseline |
|---|---|---|
| Development and release | Node `24.18.1`; pnpm `10.17.1` | Use the pinned versions for local builds. |
| npm execution | Node `24.x`; ESM only | Every packed root export is installed and executed from isolated tarballs. |
| Browser components | ES2022; modern Chromium | Playwright `1.62.1` in the pinned Noble container plus an isolated esbuild browser bundle. |

The browser gate currently proves Chromium with reduced motion on Linux. It
does not claim Firefox, WebKit, Windows browser rasterization, or full-motion
visual parity. Protocol-only functions can run without DOM globals; component
registration and `McpAppBridge` view transport require their documented browser
objects.

## Protocol matrix

| Boundary | Supported contract | Compatibility rule |
|---|---|---|
| Core catalog | `aui://agent-ui/v1` | Entries and props remain additive within this catalog ID. |
| AG-UI | `@ag-ui/core@1.0.5` | The SDK dependency is exact-pinned at the package boundary. |
| A2UI | `v0.9`, `v0.9.1`, `v1.0`, `1.0` | Wire versions are parsed into framework-owned runtime messages; The Effect host defaults to the production `v0.9`/`v0.9.1` line and requires explicit opt-in for the candidate `v1.0` and final `1.0` surface messages. |
| MCP Apps | `2026-01-26` | Support is capability-negotiated; a host name never implies a capability. |
| MCP (catalog server) | `2025-06-18` | The [catalog MCP server](docs/mcp-apps/catalog-server.md) answers a version it does not speak with one it does; every tool is read-only except `add_component` (`apply: true`), which writes only inside the project directory it is explicitly pointed at. |

## Support

Install every package at the same version.
