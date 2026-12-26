# Recipe builder and cookbook

**Agent UI Studio** is the catalog server with three things added: a cookbook of ready-made screens, saved recipes, and a visual builder that opens inside chat apps that support MCP Apps. Run it instead of the catalog server, not beside it.

```bash
claude mcp add agent-ui -- npx -y @ahling_dev/agent-ui-studio@latest
```

[Setup, options and exports](../../packages/studio/README.md)

In clients that show MCP prompts as commands, `cookbook` finds a recipe for a job and `make-recipe` starts one from an idea.

## Start with a profession

Choose **Open a recipe → By industry**. Select an industry or activity, or search for a job title, task or source. Opening a workflow creates an editable draft with fictional data. Save it under a new name to keep a second version.

In the [workflow gallery](../../catalog/industries/), change **Preview** to remove a source. The finding stays hidden until all sources return. **Download recipe** saves the displayed state as a `.recipe.json` file. Put it in your project's `agent-ui-recipes/` directory, or use **Copy Studio input** for the arguments to `open_recipe_builder`.

An agent can call `search_workflows` with `{ "query": "inventory control", "industry": "Logistics" }` and pass the result to `open_recipe_builder` as `{ "workflow": "cycle-count-reconciler" }`. Results include the available industries and activity keys. Pass `nextOffset` as `offset` to continue until it is null.

The examples use controlled components. The host supplies real records, verifies decisions and handles actions.

## Reuse before you build

1. Call `cookbook` with no arguments. It lists every ready-made recipe by the job it does.
2. Call it again with `recipe`, and `language` if you want something other than TypeScript, for a walkthrough with working code.
3. When nothing fits, compose a tree and pass it to `check_composition`. It names every problem, or returns the code when there are none.

## Build with a person

| Tool | Use it to |
|---|---|
| `open_recipe_builder` | Show the builder from a recipe, from a `root` tree you composed, or empty. Returns a `draftId`. |
| `get_recipe_draft` | Read the draft first. The person may have changed it since your last call. |
| `edit_recipe_draft` | Change parts, words, theme or page details. The change appears in the open builder, and the person can undo it. |
| `save_recipe` | Keep the recipe in the project, so it can be opened again. |
| `export_recipe` | Write a web page, TypeScript, Python or A2UI file into the project. |

An element in a tree is `{ id, component, slot?, props, children? }`, and the top one has the id `root`.

## Theme and page

A recipe can carry its own look. `theme.base` picks a theme, and `theme.tokens` changes single `--aui-*` tokens on top of it. A token value that loads something, such as `url()`, is refused. `page` holds the title, description, language, reading direction and preview image of an exported web page.

A recipe without a theme follows the app it is shown in.

## Share with the community

A person shares a recipe from **Export** in the builder, after seeing exactly what will be public. `share_recipe` belongs to the builder: it is marked for the app only, so a supporting chat app keeps it away from the model. Sharing takes the code from that review, which only fits the recipe exactly as reviewed. The builder uses a signed-in GitHub CLI when Studio runs over standard input and output for one app. Over HTTP the person finishes on github.com. [How sharing works](../../community/README.md)
