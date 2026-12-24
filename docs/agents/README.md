# For coding agents

Connect the **catalog MCP server** to your coding agent so it can find components, read their contracts, and check its proposed props. Use **MCP Apps** when an application tool needs to display interactive UI in a compatible host. The application server registers and serves that UI.

## Set up the catalog server

Install the [matching package tarballs](../components/using-components.md#install) in the project where the agent runs. Then configure the client to run:

```bash
node ./node_modules/@ahling_dev/agent-ui-core/dist/mcp-server/cli.js
```

Use the [client configuration](../mcp-apps/catalog-server.md#client-configuration) for your editor or CLI. The catalog server reads its installed files and runs offline.

To also get a cookbook of ready-made screens and a visual builder, run [Agent UI Studio](recipe-builder.md) instead. It includes every catalog tool.

## Build a surface with the kit

1. **Start with the task.** Call `search_components` for one part of a surface or `search_recipes` for a composition. Read the selection guidance and compare the closest candidates.
2. **Read the component contract.** Call `get_component_schema` for props, events and slots, then `get_component_examples` for authored examples. Start with a real example and replace its sample data with the host's data. Import `@ahling_dev/agent-ui-tokens/root.css` once at the host boundary.
3. **Choose the delivery path.** For controlled HTML or Effect, generate usage and bind props and events in the host. For [A2UI](../a2ui/quick-start.md), register a catalog and validate the declarative payload. For [MCP Apps](../mcp-apps/quick-start.md), register the widget HTML and tool together and return both structured data and text.
4. **Check the result.** Run `validate_props` for the final values or `validate_a2ui_payload` for A2UI. Open the result at the actual content width and check how keyboard focus, loading, empty and error states behave. Keep approval actions in the [host's consent boundary](../components/consent-boundary.md).

Every component publishes presentation choices. Pass a returned name back to `get_component_examples` to receive the complete props and runnable HTML. `{ "name": "Badge", "presentation": "variant:outline" }` selects an appearance. `{ "name": "ActivityLine", "presentation": "indexing-complete" }` selects a worked example for a host-reported outcome. Replace the sample data with the host's data and confirm any depicted state against the host.

### Worked example

For a document review queue, use **Select** to choose the team and **StatTile** to show its current count. The host listens for `aui-select-changed`, looks up the selected team's count, and updates the StatTile. Switch to Research in the starter and the count changes from 12 to 27. The same component modules and stylesheet work from the installed tarballs. [Run the starter](../../examples/first-component/index.html) · [Build it locally](../components/using-components.md#install)

### How the protocols fit

- **A2UI** describes the component tree and bindings. Register the matching catalog and use the wire version the renderer accepts. The kit defaults to `v0.9` and has an explicit opt-in example for the current `1.0` wire format. [Kit quick start](../a2ui/quick-start.md) · [A2UI roadmap](https://a2ui.org/roadmap/)
- **AG-UI** carries the events of an agent run. The host can project its tool, text, and state events into kit components as they arrive. [Kit adapter](../ag-ui/quick-start.md) · [AG-UI protocol](https://github.com/ag-ui-protocol/ag-ui)
- **MCP Apps** displays interactive HTML from a registered `ui://` resource in a supporting application's sandbox. Detect support and return readable text alongside the widget data. [Kit widget example](../mcp-apps/quick-start.md) · [MCP specification](https://modelcontextprotocol.io/specification/2026-07-28)

### Build a surface from Python

A Python agent or backend can build and check the same surfaces without Node. [Python SDK](python-sdk.md)

### Let the agent propose edits

`generate_usage` returns the imports and usage code for your selected mode. `add_component` defaults to a file change plan. Review that plan before setting `apply: true` in an authorized project. [Catalog tools](../mcp-apps/catalog-server.md#tools)

### Build surfaces in code

Use the [TypeScript SDK](typescript-sdk.md) to compose a surface with typed functions, check it, and export A2UI messages, HTML, Effect code or a saved recipe. SDKs in other languages follow the [SDK contract](sdk-contract.md).

## Read the catalog without MCP

| Surface | Where to find it |
|---|---|
| Site index and full Markdown | `/llms.txt` and `/llms-full.txt` on this site |
| An individual guide | Its `.md` version on the site or its `docs://` resource in the catalog server |
| Catalog, recipes, editor data and agent instructions | `/catalog/machine/index.json` on this site or `node_modules/@ahling_dev/agent-ui-core/dist/` in an installed project |

See the [component catalog contract](../components/catalog.md) for what the generated data describes.
