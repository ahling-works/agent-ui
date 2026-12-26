# A custom app

A widget is one catalog component in the built shell. A custom app is a view
you render yourself: a workspace, a console, a queue. It needs three things
the widget build otherwise supplies: a connection to the host, one
self-contained document, and tools only the view may call. This page wires
all three with `@ahling_dev/agent-ui-mcp-apps` and no other MCP Apps
dependency.

## The view

```ts
import { McpAppToolError, connectMcpApp } from '@ahling_dev/agent-ui-mcp-apps/app';

try {
  const app = await connectMcpApp({
    name: 'Review queue',
    version: '1.0.0',
    displayModes: ['inline', 'fullscreen'],
    onHostContext: (context) => draw({ fullscreen: context.displayMode === 'fullscreen' }),
  });
  const result = await app.callTool('list_reviews', { team: 'operations' });
  draw({ reviews: result.structuredContent });
} catch (error) {
  draw({ error: error instanceof McpAppToolError ? error.message : 'Open this app from a host that supports MCP Apps.' });
}
```

`connectMcpApp` creates the [bridge](bridge-reference.md), connects, and
keeps the document in step with the host:

| It does | Detail |
|---|---|
| Styles the root | `data-theme` and `color-scheme` from the theme, `data-display-mode`, and the host's style variables as inline custom properties on `root` (the document element unless you pass one). A variable the host stops sending is removed. Names that are not custom properties are ignored. |
| Applies host fonts | `styles.css.fonts` goes into one owned `<style>` in the head, replaced in place. |
| Reports size | At most once a frame: the frame's own width and the height the content wants, so a frame can shrink as well as grow. Always the whole document, even when you pass `root`. Pass `autoResize: false` to report it yourself. |
| Calls `onHostContext` | Once after connecting and on every change, with the merged context. |
| Delivers the opening call | `onToolInput` and `onToolResult` receive the tool call that opened the view. |

It rejects when no host answers `ui/initialize`, which is how a view opened
outside a host finds out.

| Option | Use it when |
|---|---|
| `hostStyles: false` | The view has a fixed palette. Nothing is written to the root; `onHostContext` still runs. |
| `requestTimeoutMs`, `initializeTimeoutMs` | The defaults (15 seconds) are wrong for every request. For one slow tool, pass `{ timeoutMs }` to that `callTool`. |
| `protocolLimits` | A tool result is larger than the default wire bounds (20,000 values a message). |
| `onProtocolError` | Always, while developing: a malformed or over-limit message is dropped, and this is the only signal. |

The returned object wraps the actions a custom app uses. Everything else is
on `app.bridge`.

| Member | Behaviour |
|---|---|
| `callTool(name, args?, { signal?, timeoutMs? })` | Resolves to the tool result. Throws `McpAppToolError` when the server answers `isError`; its `message` is the server's first text block. Use `app.bridge.callTool` to read an error result yourself. |
| `canCallTools`, `canOpenLinks` | What the host negotiated, so the view can leave out an action it cannot perform. |
| `canShow(mode)` | True when the view declared the mode and the host offers it. |
| `requestDisplayMode(mode)` | Resolves to the mode the host chose. |
| `openLink(url)` | Resolves to whether the host opened it. Never throws. |
| `close()` | Stops size reports and disconnects. |

Map the host's variables onto your own tokens in CSS, with a fallback for a
host that sends none. With Agent UI components in the view, import
`@ahling_dev/agent-ui-tokens/adapters/mcp-apps.css` and set
`data-host="mcp-apps"` on the root instead; see [Theming](theming.md).

## The document

The default sandbox policy blocks every network load, so the bundle and its
stylesheet are inlined into one HTML file at build time:

```js
import { build } from 'esbuild';
import { buildMcpAppDocument } from '@ahling_dev/agent-ui-mcp-apps/document';

const { outputFiles } = await build({
  entryPoints: ['ui/main.ts'], bundle: true, minify: true, format: 'esm',
  loader: { '.woff2': 'dataurl' }, outdir: 'dist', write: false,
});
const html = await buildMcpAppDocument({
  title: 'Review queue',
  script: outputFiles.find((file) => file.path.endsWith('.js')).text,
  style: outputFiles.find((file) => file.path.endsWith('.css'))?.text,
  body: '<main id="queue"></main>',
});
```

`buildMcpAppDocument` escapes a `</script` or `</style` inside the bundle,
escapes the title, and adds a script-only content security policy that
authorizes exactly this module by SHA-256 hash. Policies intersect, so the
host's `unsafe-inline` allowance cannot run any other inline script. `body`
is static markup you wrote; a `<script>` element or an inline event handler
in it is an error, because the policy would block it at run time.

## The server

Use the MCP SDK's own registration calls with the metadata helpers from
`/server`. A tool with `['app']` visibility is callable by the view and
hidden from the model:

```js
import { MCP_APP_MIME_TYPE } from '@ahling_dev/agent-ui-mcp-apps';
import { createUiResource, createUiToolMetadata } from '@ahling_dev/agent-ui-mcp-apps/server';

const uri = 'ui://reviews/queue.html';
const { resource, content } = createUiResource({ uri, name: 'Review queue', text: html, csp: {} });

server.registerResource(resource.name, uri, { mimeType: MCP_APP_MIME_TYPE, _meta: resource._meta },
  () => ({ contents: [content] }));

// Opens the view. The model can call it.
server.registerTool('show_review_queue',
  { description: 'Open the review queue.', inputSchema: {}, _meta: createUiToolMetadata(uri) }, open);

// Only the view can call it.
server.registerTool('list_reviews',
  { description: 'Read one team\'s reviews.', inputSchema: { team: z.string() },
    _meta: createUiToolMetadata(uri, ['app']) }, list);
```

A host built before the nested `ui` object reads a flat `ui/resourceUri`
key. `createUiToolMetadata(uri, undefined, { legacyResourceUriKey: true })`
writes both.

`createUiResource` rejects a URI that is not a legal `ui://` address and a
text that is not an HTML5 document or is longer than 2,000,000 characters
(inlined fonts add up), so a mistake fails at start-up rather
than at a host's first `resources/read`.

## Related

- [Bridge reference](bridge-reference.md) — every method behind `app.bridge`.
- [App tools](app-tools.md) — tools the view serves to the host, the other direction.
- [Security](security.md) — what each inbound value is checked against.
