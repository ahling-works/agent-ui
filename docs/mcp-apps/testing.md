# Testing the embedded mode

Every claim on the other pages has a proof. This page names each proof and
the command that runs it, so a change to the embedded mode can be checked at
the right level rather than by running everything.

## Verify the widget in each host

Run the same tool with two sets of valid properties in each host and
provider you support. Open both results in the conversation and confirm
that the widget shows the expected changes. If the result appears as
text alone, check for `_meta.ui.resourceUri` in `tools/list`, a successful
`resources/read` for that URI, and a completed `ui/initialize` handshake.
Keep the text in `content` useful on its own for that case.

Check the widget in light and dark mode at the width it gets in the
conversation. Check that its text wraps and that its typography, spacing,
and background fit the host. For compact content such as a single Badge,
try `prefersBorder: false` when the host provides a background. Inspect
the result because the host decides how to apply the preference. If
there is excess space, compare the reported content height with the
actual frame height.

## Unit proofs (`vitest`, part of `pnpm gate`)

| File | Proves |
|---|---|
| `packages/mcp-apps/src/protocol.test.ts` | Parsing, cloning and limits: prototype keys, accessors, depth, non-finite numbers, host-context merge. |
| `packages/mcp-apps/src/bridge.test.ts` | The handshake, timeouts, capability gating per method and modality, app-tool concurrency, generation fencing, teardown in every state. |
| `packages/mcp-apps/src/json-schema.test.ts` | The keyword subset, rejection of unsupported keywords, `$ref` resolution and cycle rejection. |
| `packages/mcp-apps/src/server.test.ts` | `createUiResource` and the validators, CSP and `allow` builders, capability helpers. |
| `packages/mcp-apps/src/sandbox.test.ts` | The two handshake notifications, the relay's forwarding, source authentication, pre-initialize reporting. |
| `packages/mcp-apps/src/*.fixture.test.ts` | Each recorded host context in `fixtures/mcp-apps/` parses, and a capability matrix runs every gated method against each host. |
| `packages/core/src/components/surface-shell/host-protocol.test.ts` | The boundary parser returns `null` for every malformed input, including ones that throw while read. |
| `packages/core/src/components/surface-shell/host-bridge.test.ts` | The single listener, the passive path for legacy hosts, no double delivery. |
| `packages/core/src/components/surface-shell/embedded/widget-entry.test.ts` | Context application, partial-input coalescing, size reporting, the diagnostics buffer, disposal. |
| `packages/core/src/components/surface-shell/embedded/bind-structured-content.test.ts` | Binding only to declared properties; no `innerHTML`, no prototype members. |
| `packages/core/src/components/surface-shell/embedded/build-widget.test.ts` | The document shape, the hash CSP, `</script` escaping. |

Run one file with `pnpm vitest run <path>` after `pnpm build:packages`.

## Guards (`vitest`, part of `pnpm gate`)

| Guard | Proves |
|---|---|
| `tools/guards/widget-csp.test.ts` | The real widget entry, bundled, runs under the default CSP with `lit` inlined and no external reference. |
| `tools/guards/protocol-isolation.test.ts` | Boundary P1: no component or package file outside its permitted site mentions protocol vocabulary. |
| `tools/guards/adapters.test.ts` | The tokens adapter reads only standardized host variables and carries byte-exact fallbacks. |
| `tools/guards/state-completeness.test.ts` | `aui-surface-shell` renders all five states. |

## Script tests (`pnpm test:package-cli`, part of `pnpm gate`)

`scripts/build-widgets.test.mts` proves the build assertions on
[Publishing](publishing.md#the-build) and the manifest shape without a
browser.

## Built-document smoke (`pnpm smoke:widgets`)

The `verify-packages` CI job runs this suite in Chromium. The suite builds
the widgets, loads them under the host CSP, and exercises a sandboxed app host.
For local runs, install Playwright Chromium or point
`AUI_CHROMIUM_EXECUTABLE` to an existing Chromium executable.

| Test | Proves |
|---|---|
| Manifest points at a real document | `ui://aui/<id>`, the MCP App MIME type, a doctype on disk. |
| Runs from `file://` with no console errors | The state region renders with `role="status"` under the real policy. |
| A tool result binds | `structuredContent` reaches the slotted component's properties and never its `innerHTML`. |
| Data Grid reports its rows | A flexible-height host can size to the rows. A fixed-height host keeps the scroll cap. |

## Visual (`pnpm visual`, CI's visual matrix)

`aui-surface-shell` has visual baselines for every state and variant like
any other catalog component. Its entry declares a `preview` payload so the
harness renders real state copy rather than sample strings.

## Related

- [Diagnostics](diagnostics.md) — the runtime signals the tests assert on.
- [Contributing: gates](../contributing/gates.md) — what runs in CI and in what order.
