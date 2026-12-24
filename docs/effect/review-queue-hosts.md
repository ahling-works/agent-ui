# Run the review queue in A2UI and Effect

Open the [two-host example](../../catalog/review-queue-hosts/) and choose **Research** in either panel. The host-controlled Select changes to Research and the StatTile reports **27 documents awaiting review**. Both panels start at Operations with 12 and also offer Finance with 4.

The example uses catalog `aui://agent-ui/v1`, matching Kit packages `0.14.0`, and Effect `4.2.0` (the packages accept any `^4.1.7` peer). The runnable [example source](../../examples/review-queue-hosts/main.mjs) was introduced at revision `6faeb35`. Install the [matching package artifacts](../components/using-components.md#install), then build the assembled preview with `pnpm docs:site` or run `pnpm docs:showcase`.

## A2UI host

Register Select, StatTile, and Stack through their public component imports. Construct `createA2UIRuntime` from `@ahling_dev/agent-ui-a2ui` with `acceptedVersions: ['1.0']`. The surface binds its selected team, caption, and count through `@path`.

The `select-team` action belongs to the host. The action handler checks the selected value against the allowed teams before updating the data model. In the example, **Try an unsupported update** sends a `v0.9` frame. The host reports the rejection and retains the last accepted record.

## Controlled Effect host

Import `mountControlled` from `@ahling_dev/agent-ui-core/controlled`. Mount `aui-select` and `aui-stat-tile` in a host-owned Effect scope. Handle `aui-select-changed` by looking up the chosen team and updating both controlled components. Closing the scope releases the nodes and listeners.

## Protocol scope

| Surface | What the Kit uses here |
| --- | --- |
| [A2UI](https://a2ui.org/specification/v1.0-a2ui/) | Final wire literal `1.0` is opt-in. The Kit defaults to `v0.9` and `v0.9.1` for existing producers. The roadmap and final specification were checked directly. |
| [AG-UI](https://docs.ag-ui.com/concepts/events.md) | Run lifecycle and interaction events. The Kit validates them with `@ag-ui/core@1.0.5`. Neither panel needs a run stream to update its local review count. |
| [MCP Apps](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx) | The Kit implements the `2026-01-26` UI extension handshake. The [July MCP core revision](https://modelcontextprotocol.io/specification/2026-07-28) is a separate specification. Use the [MCP Apps quick start](../mcp-apps/quick-start.md) to deliver this kind of task in a sandboxed view. |
| [Effect](https://effect.website/docs/v4/api/effect) | Controlled bindings use scoped TypeScript. The host chooses what events can change and how data is stored. |
| [OpenUI](https://www.openui.com/docs/openui-lang/overview.mdx) | The official language and renderer docs were checked. The Kit has no OpenUI adapter. |

The two-host example exercises browser rendering and the selection event. A third-party host, production data, and external actions require their own verification.
