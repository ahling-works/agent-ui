"""Where a plain JSON Schema validator would answer differently from the TypeScript catalog."""

import pytest

from agent_ui import Element, Surface, surface
from agent_ui import components as ui
from agent_ui._js_regex import compile_js
from agent_ui._schema_rules import _DATE_TIME

from .support import COMPONENTS


def paths(opened: Surface) -> list[str | None]:
    return [issue.path for issue in opened.issues()]


@pytest.mark.parametrize(
    ("pattern", "text", "matches"),
    [
        (r"^\d{4}$", "2026", True),
        (r"^\d{4}$", "2026\n", False),
        (r"^\d{4}$", "\u0662\u0660\u0662\u0666", False),
        (r"^\w+$", "caf\u00e9", False),
        (r"^a\s+b$", "a\u00a0b", True),
        (r"^a[\s,]b$", "a\u2003b", True),
        (r"^[$]\$$", "$$", True),
        (r"\S", " \u00a0\ufeff", False),
        (r"\S", "\u00a0a", True),
    ],
)
def test_patterns_match_as_javascript_does(pattern: str, text: str, matches: bool) -> None:
    assert bool(compile_js(pattern).search(text)) is matches


@pytest.mark.parametrize(
    ("text", "valid"),
    [
        ("2026-01-31T09:00:00Z", True),
        ("2026-01-31T09:00Z", True),
        ("2026-01-31T09:00:00.123+05:30", True),
        ("2028-02-29T00:00:00Z", True),
        ("2026-02-29T00:00:00Z", False),
        ("2026-01-31T09:00:00", False),
        ("2026-01-31 09:00:00Z", False),
        ("2026-01-31T09:00:00Z\n", False),
    ],
)
def test_instants_need_a_real_date_and_an_offset(text: str, valid: bool) -> None:
    assert bool(_DATE_TIME.fullmatch(text)) is valid


def test_length_counts_an_emoji_as_javascript_does() -> None:
    assert paths(surface("s", ui.Stack(state="ready", children=[_badge("\U0001f680" * 80)]))) == []
    assert paths(surface("s", ui.Stack(state="ready", children=[_badge("\U0001f680" * 81)]))) == [
        "label"
    ]


def _badge(label: str) -> Element:
    return ui.Badge(label=label, state="ready")


def test_a_union_reports_the_branch_the_value_was_meant_for() -> None:
    result = {"kind": "ready", "requestId": 1, "query": "", "options": [{"value": "a"}]}
    opened = surface("s", Element("Combobox", {"label": "Who", "state": "ready", "result": result}))
    assert paths(opened) == ["result.options.0.label"]


def test_an_unknown_kind_is_reported_with_the_kinds_there_are() -> None:
    opened = surface("s", Element("Combobox", {"label": "Who", "state": "ready", "result": {}}))
    (issue,) = opened.issues()
    assert issue.path == "result.kind"
    assert issue.message.endswith('must be one of "loading", "error", "ready".')


def test_a_nullable_object_reports_what_the_object_lacks() -> None:
    card = {**COMPONENTS["SendCard"]["preview"], "banner": {"tone": "warning"}}
    assert paths(surface("s", Element("SendCard", card))) == ["banner.text"]


def test_a_wrong_type_is_reported_once_and_never_echoes_the_value() -> None:
    opened = surface("s", Element("Badge", {"label": "x", "state": {"token": "hunter2"}}))
    (issue,) = opened.issues()
    assert issue.message == 'Badge (id="root"): "state" must be string, found object.'


def test_text_that_is_only_whitespace_is_refused() -> None:
    items = [{"id": "a", "name": name, "status": "ready"} for name in ("Kept", " \u00a0 ")]
    opened = surface(
        "s",
        ui.Stack(
            state="ready",
            children=[
                ui.Badge(label="   ", state="ready"),
                Element("Combobox", {"label": " Who ", "state": "ready"}),
                Element("CapabilityChecklist", {"items": items, "state": "ready"}),
            ],
        ),
    )
    assert [(issue.node_id, issue.path) for issue in opened.issues()] == [
        ("badge", "label"),
        ("capability-checklist", "items.1.name"),
    ]
    assert opened.unchecked() == ()


def test_empty_text_is_reported_once() -> None:
    (issue,) = surface("s", ui.Badge(label="", state="ready")).issues()
    assert issue.message == 'Badge (id="root"): "label" must not be blank.'


def test_unchecked_lists_only_the_refined_props_in_use() -> None:
    options = [{"value": "a", "label": "A"}, {"value": "a", "label": "Again"}]
    ready = {"kind": "ready", "requestId": 0, "query": "", "options": options}
    opened = surface(
        "s",
        ui.Stack(
            state="ready",
            children=[
                Element("Combobox", {"label": "One", "state": "ready", "result": ready}),
                ui.Combobox(label="Two", state="ready"),
            ],
        ),
    )
    assert opened.issues() == ()
    assert [(item.node_id, item.path) for item in opened.unchecked()] == [
        ("combobox", "result.options"),
        ("combobox", "result.options[].value"),
    ]
    assert "validate_props" in opened.unchecked()[0].message
