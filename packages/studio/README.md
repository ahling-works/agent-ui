# Agent UI Studio

Build an [Agent UI](https://github.com/markus41/agent-ui) screen by dragging components together, or ask your assistant to build it, then put the result in your project.

Studio is one MCP server. It holds the whole component catalog, a cookbook of ready-made recipes, and a visual builder that opens inside chat apps that support MCP Apps.

## Set it up

It needs Node 24. Run this in the project your recipes belong to:

```sh
claude mcp add agent-ui -- npx -y @ahling_dev/agent-ui-studio@latest
```

`@latest` checks for the newest release each time your assistant starts it, so new components and recipes arrive without changing your setup. To stay on one version, name it instead, such as `@0.13.2`.

## Use it

Ask in your own words:

- "Show me ready-made recipes for approving something."
- "Open the recipe builder with the approval checkpoint."
- "Add a warning above the buttons." The change appears in the open builder, and you can undo it.

## Put a recipe somewhere

Press **Export** in the builder, or ask for it. Studio writes one file into your project:

| Export | What you get |
| --- | --- |
| Web page | One HTML file that opens in any browser. It loads nothing from the network. |
| TypeScript | Code for `@ahling_dev/agent-ui-sdk` |
| Python | Code for `ahling-agent-ui` |
| A2UI | The messages an A2UI renderer reads |

An exported file is a copy. To pick up newer components, open the recipe and export it again. Studio never replaces a file you already have unless you say so, and it only writes inside the project.

Buttons in an exported page show but do nothing until your code handles their events.

**Save recipe** keeps the recipe itself in `agent-ui-recipes/`, so you can open it again. If a newer version changes a component your recipe uses, the recipe stays in the list and says it needs an update.

## Options

| Option | Default |
| --- | --- |
| `--project <directory>` | The folder the server starts in |
| `--recipes <directory>` | `agent-ui-recipes` in the project |
| `--http <port>` | Off. The server speaks over standard input and output. |
