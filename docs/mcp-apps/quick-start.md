# Quick start: a widget in five minutes

You have an MCP server and want one of the framework's components to render
the result of a tool. Three steps: build the documents, register them, shape
the tool result.

## 1. Build

```sh
pnpm build:widgets
```

`artifacts/widgets/` now holds one self-contained HTML document per catalog
component and a `manifest.json` listing them. Nothing there is written by hand
and nothing needs to be committed; the directory is regenerated from the
catalog every time.

## 2. Register

Read the manifest and serve each file for `resources/read`:

```ts
import { readFile } from 'node:fs/promises';
import { createUiResource, withUiToolMetadata } from '@ahling_dev/agent-ui-mcp-apps/server';

const manifest = JSON.parse(await readFile('artifacts/widgets/manifest.json', 'utf8'));
const byUri = new Map(manifest.widgets.map((w) => [w.resource.uri, w]));

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: manifest.widgets.map((w) => w.resource),
}));

server.setRequestHandler(ReadResourceRequestSchema, async ({ params }) => {
  const widget = byUri.get(params.uri);
  if (!widget) throw new Error(`Unknown resource ${params.uri}`);
  const { content } = createUiResource({
    uri: widget.resource.uri,
    name: widget.resource.name,
    description: widget.resource.description,
    text: await readFile(`artifacts/widgets/${widget.file}`, 'utf8'),
    prefersBorder: true,
  });
  return { contents: [content] };
});
```

## 3. Point a tool at a widget

```ts
const openIncidents = withUiToolMetadata(
  { name: 'open_incidents', inputSchema: { type: 'object' } },
  'ui://aui/stat-tile',
  ['model', 'app'],
);
// Register `openIncidents` with your server SDK and answer it with:
async function handler() {
  return {
    content: [{ type: 'text', text: '12 open incidents' }],
    structuredContent: { label: 'Open incidents', value: 12, state: 'ready' },
  };
}
```

`structuredContent` keys are bound to the component's declared properties —
`label`, `value`, `state` for `aui-stat-tile`. The component's docs page or
`catalog.json` lists them; keys it does not declare are ignored.

To use a catalog variant in your own MCP App, choose it with `get_component_examples` and start with the returned `props`. This object is the complete example. Keep the properties the widget needs, replace its sample data with the tool's actual result, and validate before returning it as `structuredContent`. Keep the text message readable in hosts that offer text alone.

That is the whole integration. The host reads the resource, renders it in a
sandbox, and the widget renders the result.

## Run the Badge App with the MCP SDK

This [example server](../../examples/mcp-badge/server.mjs) reads Badge's resource
from the generated manifest and its named presentations from the installed
catalog. List the tool to see its `presentation` choices, then call
`show_status_badge` with `label: "Ready for review"` and
`presentation: "variant:outline"`. The server validates the resulting props
against the installed Badge schema and returns the label as readable text.

Build the packages and widgets with `pnpm build:widgets && pnpm pack:packages` in the kit checkout. In an empty directory outside it, install the matching artifacts and the MCP SDKs, then copy the server:

```bash
kit=/absolute/path/to/agent-ui-kit
npm init -y
npm install "$kit"/artifacts/packages/*.tgz
npm install @modelcontextprotocol/sdk@1.32.2 @modelcontextprotocol/ext-apps@1.1.2 zod@4.6.7
cp "$kit/examples/mcp-badge/server.mjs" .
```

Configure the client to launch `node /absolute/path/to/server.mjs /absolute/path/to/agent-ui-kit/artifacts/widgets` over stdio.
When the client advertises support for MCP Apps HTML, the tool advertises the
registered `ui://aui/badge` resource. Read that exact URI to load the widget.
A client without the capability can still call the tool and display
“Ready for review” from its text result.

Some hosts can render MCP Apps through a provider that omits the capability
from its stdio handshake. T3's Claude provider is one example. For a host
you have verified can render the app, add `--publish-ui` after the widgets
directory. The server advertises the Badge URI on every connection launched
with that option and still returns the same text result.

## Next

- Use `supportsMcpApps(clientCapabilities)` to check what the client advertises.
  See [Publishing](publishing.md).
- What the widget does with the host's theme, size and locale:
  [Host context](host-context.md).
- Why the document is built the way it is and what the build refuses to emit:
  [Publishing](publishing.md#the-build).
- Something did not render: [Troubleshooting](troubleshooting.md).
