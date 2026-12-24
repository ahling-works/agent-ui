# The Python SDK

Use this when your agent or backend is written in Python. `ahling-agent-ui` builds an Agent UI surface in typed code, validates it offline, and produces the A2UI messages a host renders. It bundles the catalog, so it needs no Node and no network.

## Install

It needs Python 3.11 or newer. The package is not on PyPI yet, so install it from the repository:

```sh
uv add "ahling-agent-ui @ git+https://github.com/ahling-works/agent-ui#subdirectory=python"
```

## Build and send a surface

```python
from agent_ui import components as ui
from agent_ui import surface

s = surface(
    "release-1",
    ui.Stack(
        state="ready",
        gap="4",
        children=[
            ui.Badge(label="Ready to ship", state="ready"),
            ui.EmptyState(title="No blockers", action_label="Add one", state="ready"),
        ],
    ),
)

assert not s.issues()
messages = s.to_a2ui()  # [createSurface, updateComponents]
```

Send both messages to the [A2UI runtime](../a2ui/quick-start.md) in your host. The runtime accepts a surface id once, so send only `s.to_a2ui()[1:]` after an edit.

| Call | Returns |
|---|---|
| `to_a2ui()`, `to_jsonl()` | The A2UI messages, as a list or as JSON Lines |
| `to_html()`, `data()`, `uses()` | The element structure, the props to set on each element by id, and the elements to register |
| `to_dict()` | The [composition document](sdk-contract.md#the-composition-format), even while it has issues |
| `to_recipe(...)` | A custom recipe document |

All of them except `to_dict()` raise `CompositionError` when the surface has an error.

## How names are spelled

A function parameter is the prop name in snake_case: `actionLabel` becomes `action_label`. A Python keyword, or a prop called `id`, `slot` or `children`, gets a trailing underscore. Everything inside a value is JSON and keeps its wire name, as do `Surface.update` and issue paths.

Leave an optional prop out, or pass `None`, to omit it.

## Read the issues

`s.issues()` returns every problem with a `code`, `severity`, `node_id`, `path` and `message`. The codes are in the [SDK contract](sdk-contract.md#issue-codes). An `unknown-prop` warning means the prop is left out of the output, because the runtime rejects a message that carries one.

`s.unchecked()` lists the props Python cannot fully check: those with a rule JSON Schema cannot express, such as "option values are unique". **An empty `issues()` does not cover those.** Run the `validate_props` tool of the [catalog server](../mcp-apps/catalog-server.md) when they matter.

```python
menu = surface(
    "menu",
    ui.Tabs(
        current="a",
        tabs=[{"id": "a", "label": "All"}, {"id": "a", "label": "Mine"}],
        state="ready",
    ),
)

assert not menu.issues()
print([item.path for item in menu.unchecked()])  # the repeated id is not caught here
```

## Edit a surface

```python
s.update("badge", {"label": "Shipped"})
note = s.append("root", ui.Text(text="Released at noon.", state="ready"))
s.replace("empty-state", ui.Separator(state="ready"))
s.remove(note)
```

The top element is always `root`. Other elements get a readable id, such as `badge` and `badge-2`, unless you pass `id`. An id never changes once the element is on the surface.

## Theme a surface

```python
s.theme = {"base": "dark", "tokens": {"--aui-color-accent": "#6d28d9"}}
s.page = {"title": "Release", "language": "en"}
```

`to_a2ui()` sends the theme when it creates the surface, and `to_recipe(...)` saves both. A recipe from the [visual builder](recipe-builder.md) opens with the theme and page details it was saved with. `issues()` reports a token value that could load something, such as `url()`. [What a theme can hold](sdk-contract.md#the-composition-format)

## Use and save recipes

```python
import json
from pathlib import Path

import agent_ui
from agent_ui import recipes

hit = recipes.search("approve a release")[0]
approval = recipes.open(hit.recipe.name, surface_id="release-approval")

document = approval.to_recipe(
    name="release-approval",
    title="Release approval",
    summary="Approve or hold one release.",
    category="approvals",
    when_to_use=["Use before a production release."],
)
Path("release-approval.json").write_text(json.dumps(document))

saved = agent_ui.load_recipe("release-approval.json")
assert not saved.open().issues()
```

`load_recipe` also reads recipes saved by the TypeScript SDK and the recipe builder. It treats the file as untrusted: it enforces the size limits first and raises `CompositionError` for a malformed document.

## What it does not do

- It builds complete values. Data bindings, actions and `updateDataModel` are [A2UI messages](../a2ui/messages.md) you add yourself.
- It does not render, open a connection or handle events.
- Approval controls stay in the host. See the [consent boundary](../components/consent-boundary.md).
