"""Untrusted documents, custom recipes and the shipped ones."""

import json
from pathlib import Path
from typing import Any

import pytest

import agent_ui
from agent_ui import CompositionError, Surface, recipes, surface
from agent_ui import components as ui

LEAF: dict[str, Any] = {"id": "n", "component": "Stack", "props": {"state": "ready"}}
ROOT: dict[str, Any] = {**LEAF, "id": "root"}
RECIPE: dict[str, Any] = {
    "schemaVersion": 1,
    "name": "release-approval",
    "title": "Release approval",
    "summary": "Approve or hold one release.",
    "category": "approvals",
    "whenToUse": ["Use before a release."],
    "root": ROOT,
}


def nested(levels: int) -> dict[str, Any]:
    tree = LEAF
    for _ in range(levels - 1):
        tree = {**LEAF, "children": [tree]}
    return tree


def problems(document: object) -> list[str | None]:
    with pytest.raises(CompositionError) as failure:
        agent_ui.load_recipe(document)  # type: ignore[arg-type]
    assert {issue.code for issue in failure.value.issues} == {"invalid-shape"}
    return [issue.path for issue in failure.value.issues]


def message(document: dict[str, Any]) -> str:
    with pytest.raises(CompositionError) as failure:
        Surface.from_dict("s", document)
    return str(failure.value)


def test_the_size_limits_are_exact() -> None:
    assert len(Surface.from_dict("s", nested(32)).elements()) == 32
    assert "at most 32 levels" in message(nested(33))
    children = [{**LEAF, "id": f"n{index}"} for index in range(499)]
    assert len(Surface.from_dict("s", {**ROOT, "children": children}).elements()) == 500
    assert "at most 500 elements" in message({**ROOT, "children": [*children, LEAF]})


def test_a_tree_too_deep_to_recurse_into_is_refused() -> None:
    assert "at most 32 levels" in message(nested(100_000))
    built = ui.Stack(state="ready")
    for _ in range(100):
        built = ui.Stack(state="ready", children=[built])
    with pytest.raises(CompositionError, match="at most 32 levels"):
        surface("s", built)


def test_props_too_deep_or_cyclic_are_refused() -> None:
    deep: list[Any] = []
    for _ in range(100_000):
        deep = [deep]
    assert "nests more than 64 levels" in message({**ROOT, "props": {"items": deep}})
    cycle: list[Any] = []
    cycle += [cycle, cycle]
    assert "root.props" in str(problems({**RECIPE, "root": {**ROOT, "props": {"items": cycle}}}))


@pytest.mark.parametrize(
    "text", ["", "[]", "{", '{"a": NaN}', "[" * 200_000, '{"n": ' + "9" * 5000 + "}"]
)
def test_a_file_that_is_not_a_recipe_raises_one_kind_of_error(tmp_path: Path, text: str) -> None:
    file = tmp_path / "recipe.json"
    file.write_text(text)
    with pytest.raises(CompositionError):
        agent_ui.load_recipe(file)


@pytest.mark.parametrize(
    ("change", "path"),
    [
        ({"schemaVersion": 2}, "schemaVersion"),
        ({"schemaVersion": True}, "schemaVersion"),
        ({"name": "Not Kebab"}, "name"),
        ({"name": "a" * 65}, "name"),
        ({"title": " \ufeff "}, "title"),
        ({"summary": "s" * 301}, "summary"),
        ({"category": None}, "category"),
        ({"whenToUse": []}, "whenToUse"),
        ({"whenToUse": ["ok", " "]}, "whenToUse.1"),
        ({"extra": 1}, "<root>"),
        ({"theme": None}, "theme"),
        ({"theme": {"base": "sepia"}}, "theme.base"),
        ({"theme": {"css": "x"}}, "theme"),
        ({"theme": {"tokens": []}}, "theme.tokens"),
        ({"theme": {"tokens": {"--host-a": "red"}}}, "theme.tokens.--host-a"),
        ({"theme": {"tokens": {"--aui-a": "url(x)"}}}, "theme.tokens.--aui-a"),
        ({"page": {"title": " "}}, "page.title"),
        ({"page": {"language": "en\n"}}, "page.language"),
        ({"page": {"direction": "up"}}, "page.direction"),
        ({"page": {"image": "http://example.com/a.png"}}, "page.image"),
        ({"root": []}, "root"),
        ({"root": {**ROOT, "id": 'a"><script>'}}, "root.id"),
        ({"root": {**ROOT, "slot": None}}, "root.slot"),
        ({"root": {**ROOT, "props": []}}, "root.props"),
        ({"root": {**ROOT, "children": {}}}, "root.children"),
        ({"root": {**ROOT, "children": [{**LEAF, "style": "x"}]}}, "root.children.0"),
        ({"root": {**ROOT, "children": [{**LEAF, "component": 3}]}}, "root.children.0.component"),
    ],
)
def test_a_malformed_recipe_names_the_field(change: dict[str, Any], path: str) -> None:
    assert problems({**RECIPE, **change}) == [path]


def test_a_recipe_survives_a_round_trip(tmp_path: Path) -> None:
    opened = recipes.open("dashboard", "chat-summary")
    document = opened.to_recipe(
        name="my-dashboard",
        title="  Mine  ",
        summary="One.",
        category="custom",
        when_to_use=["Use it."],
    )
    file = tmp_path / "recipe.json"
    file.write_text(json.dumps(document))
    loaded = agent_ui.load_recipe(file)
    assert (loaded.title, loaded.when_to_use) == ("Mine", ("Use it.",))
    assert loaded.to_dict() == document
    assert loaded.open().id == "my-dashboard"
    assert loaded.open("dashboard").to_a2ui() == opened.to_a2ui()


def test_a_surface_carries_its_look_and_can_change_it() -> None:
    look: dict[str, Any] = {
        "theme": {"base": "dark", "tokens": {"--aui-color-accent": "#6d28d9"}},
        "page": {"title": "Release", "language": "en"},
    }
    saved = agent_ui.load_recipe({**RECIPE, **look})
    opened = saved.open()
    assert (opened.theme, opened.page) == (look["theme"], look["page"])
    opened.theme = {"base": "light"}
    opened.page = None
    document = opened.to_recipe(
        name="mine", title="Mine", summary="One.", category="custom", when_to_use=["Use it."]
    )
    assert document["theme"] == {"base": "light"}
    assert "page" not in document
    exported: dict[str, Any] = saved.to_dict()
    exported["theme"]["tokens"]["--aui-color-accent"] = "red"
    assert saved.theme == look["theme"]
    first = saved.open()
    theme: dict[str, Any] = {**(first.theme or {})}
    theme["tokens"]["--aui-color-accent"] = "red"
    assert first.page is not None
    first.page["title"] = "Changed"
    again = saved.open()
    assert (again.theme, again.page) == (look["theme"], look["page"])


def test_a_look_that_could_load_something_stops_every_output() -> None:
    opened = surface("s", ui.Stack(state="ready"))
    opened.theme = {"tokens": {"--aui-color-accent": "url(https://example.com/a.png)"}}
    assert [issue.path for issue in opened.issues()] == ["theme.tokens.--aui-color-accent"]
    with pytest.raises(CompositionError, match="without url"):
        opened.to_a2ui()


def test_saving_a_recipe_checks_the_words_and_the_tree() -> None:
    words: dict[str, Any] = {"title": "T", "summary": "S", "category": "c", "when_to_use": ["U"]}
    with pytest.raises(CompositionError, match="kebab-case"):
        surface("s", ui.Stack(state="ready")).to_recipe(name="Not Kebab", **words)
    broken = Surface.from_dict("s", {**ROOT, "component": "Ghost"})
    with pytest.raises(CompositionError, match="no entry"):
        broken.to_recipe(name="ok", **words)


def test_a_recipe_for_a_newer_catalog_loads_and_reports_what_is_unknown() -> None:
    newer = agent_ui.load_recipe({**RECIPE, "root": {**ROOT, "component": "NewThing"}})
    assert [issue.code for issue in newer.open().issues()] == ["unknown-component"]


def test_every_shipped_recipe_opens_clean() -> None:
    assert len(recipes.list()) == 35
    for recipe in recipes.list():
        for variant in recipe.variants:
            opened = recipes.open(recipe.name, variant.name)
            assert opened.issues() == (), f"{recipe.name}/{variant.name}"
            assert set(opened.uses()) <= set(recipe.uses)


def test_opening_a_recipe_gives_a_fresh_copy() -> None:
    first = recipes.open("dashboard")
    first.append("root", ui.Text(text="Mine", state="ready"))
    assert first.to_dict() != recipes.open("dashboard").to_dict()


def test_search_ranks_by_the_words_a_recipe_uses() -> None:
    (hit,) = recipes.search("approve a release")
    assert (hit.recipe.name, hit.score, hit.why) == (
        "approval-checkpoint",
        6,
        "when to use: approve",
    )
    assert len(recipes.search("review state error card", limit=2)) == 2
    assert recipes.search("the and of") == ()


def test_an_unknown_recipe_suggests_a_close_name() -> None:
    with pytest.raises(KeyError, match="dashboard"):
        recipes.open("dashbord")
    with pytest.raises(KeyError, match="chat-summary"):
        recipes.open("dashboard", "chat")
