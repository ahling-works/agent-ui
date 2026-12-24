"""Ids, editing and output."""

import json
from collections.abc import Callable
from typing import cast

import pytest

from agent_ui import CompositionError, Element, NamedSlot, Surface, surface
from agent_ui import components as ui

from .support import COMPONENTS


def badge(element_id: str | None = None, label: str = "New") -> Element:
    return ui.Badge(label=label, state="ready", id=element_id)


def stack(*children: Element, element_id: str | None = None) -> Element:
    return ui.Stack(state="ready", children=children, id=element_id)


def ids(opened: Surface) -> list[str | None]:
    return [element.id for element in opened.elements()]


def test_generated_ids_are_readable_and_step_around_explicit_ones() -> None:
    shared = badge()
    opened = surface("s", stack(shared, stack(shared), badge("badge-2"), shared))
    assert ids(opened) == ["root", "badge", "stack", "badge-3", "badge-2", "badge-4"]
    assert opened.issues() == ()


def test_a_wrong_explicit_id_is_reported_not_rewritten() -> None:
    assert [issue.code for issue in surface("s", stack(element_id="top")).issues()] == ["root-id"]
    repeated = surface("s", stack(badge("root"))).issues()
    assert [(issue.code, issue.node_id) for issue in repeated] == [("duplicate-id", "root")]


def test_editing_keeps_the_ids_already_on_the_surface() -> None:
    opened = surface("s", stack(badge(), stack()))
    assert opened.append("stack", badge()) == "badge-2"
    opened.replace("badge", ui.Text(text="Hi", state="ready"))
    opened.update("badge-2", {"label": "Shipped"})
    assert ids(opened) == ["root", "badge", "stack", "badge-2"]
    assert opened.element("badge").component == "Text"
    assert opened.element("badge-2").props["label"] == "Shipped"
    opened.remove("stack")
    assert ids(opened) == ["root", "badge"]


@pytest.mark.parametrize(
    "edit",
    [
        lambda opened: opened.append("ghost", badge()),
        lambda opened: opened.update("ghost", {}),
        lambda opened: opened.replace("ghost", badge()),
        lambda opened: opened.remove("ghost"),
    ],
)
def test_editing_an_unknown_id_says_which_ids_exist(edit: Callable[[Surface], object]) -> None:
    with pytest.raises(KeyError, match=r"ghost.*root"):
        edit(surface("s", stack()))


def test_the_top_element_can_be_replaced_but_not_removed() -> None:
    opened = surface("s", stack())
    opened.replace("root", ui.Card(state="ready"))
    assert (opened.root.id, opened.root.component) == ("root", "Card")
    with pytest.raises(ValueError, match="cannot be removed"):
        opened.remove("root")


def test_output_refuses_an_error_and_names_every_one() -> None:
    opened = surface("s", stack(Element("Ghost", {}), Element("Badge", {"state": "ready"})))
    for output in (opened.to_a2ui, opened.to_jsonl, opened.to_html, opened.data, opened.uses):
        with pytest.raises(CompositionError) as failure:
            output()
        assert [issue.code for issue in failure.value.issues] == [
            "unknown-component",
            "invalid-props",
        ]
    assert opened.to_dict()["id"] == "root"


def test_an_undeclared_prop_warns_and_cannot_reach_the_wire() -> None:
    smuggled = {"id": "other", "component": "Dialog", "children": ["root"]}
    element = Element("Badge", {"label": "New", "state": "ready", **smuggled})
    opened = surface("s", stack(element))
    assert {(issue.code, issue.severity) for issue in opened.issues()} == {
        ("unknown-prop", "warning")
    }
    update = json.loads(opened.to_jsonl().splitlines()[1])["updateComponents"]
    assert update["components"][1] == {
        "id": "badge",
        "component": "Badge",
        "label": "New",
        "state": "ready",
    }
    assert opened.data()["badge"] == {"label": "New", "state": "ready"}


def test_json_lines_stay_one_message_per_line() -> None:
    text = surface("s", stack(badge(label="a\nb\u2028c"))).to_jsonl()
    assert text.isascii()
    assert [list(json.loads(line))[1] for line in text.splitlines()] == [
        "createSurface",
        "updateComponents",
    ]


def test_named_slots_are_sent_beside_the_default_one() -> None:
    children = (ui.Button(label="Send", state="ready", slot="actions"), badge())
    root = Element("SendCard", COMPONENTS["SendCard"]["preview"], children)
    opened = surface("s", root)
    assert '<aui-button id="button" slot="actions">' in opened.to_html()
    update = opened.to_a2ui()[1]["updateComponents"]
    assert isinstance(update, dict)
    sent = update["components"][0]
    assert (sent["children"], sent["actions"]) == (["badge"], ["button"])


def test_a_surface_does_not_share_state_with_its_caller() -> None:
    items = [{"id": "a", "heading": "One"}]
    element = Element("Accordion", {"items": items, "open": [], "state": "ready"})
    items.append({"id": "b", "heading": "Two"})
    assert element.props["items"] == [{"id": "a", "heading": "One"}]


@pytest.mark.parametrize(
    ("build", "reason"),
    [
        (lambda: badge("not an id"), "id must start"),
        (lambda: Element("Badge", {}, slot=cast("NamedSlot", "nowhere")), "slot must be one of"),
        (lambda: Element("Badge", {"label": {1, 2}}), "Badge.label: set is not a JSON value"),
        (lambda: Element("Badge", {"label": float("nan")}), "Badge.label: nan"),
        (lambda: surface("", stack()), "surface id"),
        (lambda: surface("a\nb", stack()), "surface id"),
    ],
)
def test_a_value_no_document_could_hold_fails_where_it_is_written(
    build: Callable[[], object], reason: str
) -> None:
    with pytest.raises(ValueError, match=reason):
        build()
