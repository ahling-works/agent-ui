# Agent UI for Python

Build an [Agent UI](https://github.com/ahling-works/agent-ui) surface in typed Python, check it offline, and send it to a host that renders it. It needs Python 3.11 or newer and no Node.

## Install

The package is not on PyPI yet. Install it from the repository:

```sh
uv add "ahling-agent-ui @ git+https://github.com/ahling-works/agent-ui#subdirectory=python"
```

## Build a surface

```python
import sys

from agent_ui import components as ui
from agent_ui import surface

s = surface(
    "release-1",
    ui.Stack(
        state="ready",
        gap="4",
        children=[
            ui.Heading(text="Release 1.4", state="ready"),
            ui.Badge(label="Ready to ship", state="ready", tone="success"),
        ],
    ),
)

for issue in s.issues():
    print(issue.severity, issue.code, issue.node_id, issue.path, issue.message)

sys.stdout.write(s.to_jsonl())  # one A2UI message per line
```

Your type checker knows every component, prop and enum value, so `tone="green"` fails before you run it. `s.issues()` runs the same schemas without a network call.

The host applies the messages with the [A2UI runtime](https://github.com/ahling-works/agent-ui/blob/main/docs/a2ui/quick-start.md).

## Start from a recipe

```python
from agent_ui import recipes

for hit in recipes.search("approve a release"):
    print(hit.recipe.name, hit.recipe.summary)

draft = recipes.open("dashboard", "chat-summary")
print([element.id for element in draft.elements()])
```

## Learn more

The [Python SDK guide](https://github.com/ahling-works/agent-ui/blob/main/docs/agents/python-sdk.md) covers editing, custom recipes, naming and what validation cannot check.

## Work on this package

Python 3.11+, [uv](https://docs.astral.sh/uv/) and a core build are needed. From the repository root, run `pnpm install --frozen-lockfile && pnpm build:packages`, then in `python/`:

```sh
uv run python -m codegen          # regenerate components and bundled data
uv run python -m codegen --check  # fail if they no longer match the core build
uv run ruff check && uv run ruff format --check && uv run mypy
uv run complexipy
uv run pytest
rm -rf dist && uv build && ./test-wheel.sh 3.11  # test what users install
```

Do not edit `src/agent_ui/components/`, `src/agent_ui/data/` or `src/agent_ui/_generated.py` by hand. The package version follows the npm packages.
