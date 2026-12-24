"""Correct usage. `mypy --strict` must accept every line."""

from typing import assert_type

from agent_ui import (
    CustomRecipe,
    Element,
    Issue,
    Page,
    Surface,
    Theme,
    load_recipe,
    recipes,
    surface,
)
from agent_ui import components as ui
from agent_ui.components.combobox import ComboboxResultReady

result: ComboboxResultReady = {
    "kind": "ready",
    "requestId": 1,
    "query": "",
    "options": [{"value": "a", "label": "A"}],
}
elements = [
    ui.Badge(label="Ready to ship", state="ready", tone="success"),
    ui.Combobox(label="Owner", state="ready", result=result),
    ui.Combobox(
        label="Owner",
        state="ready",
        result={"kind": "loading", "requestId": 2, "query": "a"},
    ),
    ui.Accordion(items=[{"id": "a", "heading": "One"}], open=["a"], state="ready"),
    ui.Progress(label="Upload", state="ready", value=None),
    ui.Button(label="Go", state="ready", type="submit", slot="actions", id="go"),
]
assert_type(elements, list[Element])

release = surface("release-1", ui.Stack(state="ready", gap="4", children=elements))
assert_type(release, Surface)
assert_type(release.issues(), tuple[Issue, ...])
assert_type(release.to_jsonl(), str)
assert_type(recipes.open("dashboard", "chat-summary"), Surface)
assert_type(recipes.search("approve")[0].recipe.name, str)
release.theme = {"base": "dark", "tokens": {"--aui-color-accent": "#6d28d9"}}
release.page = Page(title="Release", direction="ltr")
assert_type(release.theme, Theme)
document = release.to_recipe(
    name="release", title="Release", summary="One.", category="custom", when_to_use=["Use it."]
)
assert_type(load_recipe(document), CustomRecipe)
