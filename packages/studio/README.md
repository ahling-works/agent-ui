# Agent UI Studio

Build an [Agent UI](https://github.com/ahling-works/agent-ui) screen by dragging components together, or ask your assistant to build it, then put the result in your project.

Studio is one MCP server. It holds the whole component catalog, a cookbook of ready-made recipes, and a visual builder that opens inside chat apps that support MCP Apps.

## Set it up

It needs Node 24. Run this in the project your recipes belong to:

```sh
claude mcp add agent-ui -- npx -y @ahling_dev/agent-ui-studio@latest
```

`@latest` checks for the newest release each time your assistant starts it, so new components and recipes arrive without changing your setup. To stay on one version, name it instead: `@ahling_dev/agent-ui-studio@0.13.2`.

In the Claude desktop app, add this to `mcpServers` in its config file, with the folder your recipes belong to. Without `--project`, recipes go into the folder the app starts servers in, such as your home folder.

```json
"agent-ui": {
  "command": "npx",
  "args": ["-y", "@ahling_dev/agent-ui-studio@latest", "--project", "/path/to/your/project"]
}
```

## Use it

Ask in your own words:

- "Show me ready-made recipes for approving something."
- "Open the recipe builder with the approval checkpoint."
- "Add a warning above the buttons." The change appears in the open builder, and you can undo it.

## Fill in the words

Press **Write with AI** to fill a whole panel, or the pencil beside one field. The text comes from the model of the chat app you have open, and one Undo takes it back. In an app that does not lend its model to tools, the builder passes the request to your assistant in the chat.

## Change how it looks

**Theme** starts from a ready-made theme, then changes the accent color, text size, spacing, corners and font. **All tokens** lists every design token. Studio points out colors that are hard to read together and can fix them. The look is saved with the recipe and goes into every export.

With nothing selected, the settings show the title, description, language and preview image of the exported web page.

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

Until you save, a recipe stays open on your computer, in `~/.local/state/agent-ui-studio`, or `%LOCALAPPDATA%\agent-ui-studio` on Windows. The 32 used last are kept.

## Share it with everyone

Press **Export**, then **Share with the community**. You see exactly what will be public before anything is sent. If the [GitHub CLI](https://cli.github.com) is signed in, Studio opens the pull request under your name. Otherwise it opens GitHub with the recipe filled in. [Rules for shared recipes](https://github.com/ahling-works/agent-ui/blob/main/community/README.md)

## Options

| Option | Default |
| --- | --- |
| `--project <directory>` | The folder the server starts in |
| `--recipes <directory>` | `agent-ui-recipes` in the project |
| `--http <port>` | Off. The server speaks over standard input and output. |

## Help

- [Get support](https://github.com/ahling-works/agent-ui/blob/main/SUPPORT.md)
- [Upgrade to a new version](https://github.com/ahling-works/agent-ui/blob/main/UPGRADING.md)
