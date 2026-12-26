"""The four checks docs/agents/sdk-contract.md asks of every SDK."""

from typing import Any

import pytest

from agent_ui import CompositionError, Element, Surface, load_recipe, surface

from .support import COMPONENTS, CONFORMANCE

PROPS_CASES = 2805
RECIPE_CASES = 44


def by_name(cases: list[dict[str, Any]], key: str = "name") -> list[Any]:
    return [pytest.param(case, id=case[key]) for case in cases]


@pytest.mark.parametrize("case", by_name(CONFORMANCE["accepted"]))
def test_accepted_tree_projects_exactly(case: dict[str, Any]) -> None:
    opened = Surface.from_dict(case["surfaceId"], case["root"])
    assert all(issue.severity == "warning" for issue in opened.issues())
    assert opened.to_html() == case["html"]
    assert opened.uses() == case["uses"]
    assert opened.to_a2ui() == [case["a2ui"]["createSurface"], case["a2ui"]["updateComponents"]]
    assert opened.to_dict() == case["root"]


@pytest.mark.parametrize("case", by_name(CONFORMANCE["rejected"]))
def test_rejected_tree_reports_the_same_issues(case: dict[str, Any]) -> None:
    found = [
        {"code": issue.code, "severity": issue.severity, "nodeId": issue.node_id}
        for issue in Surface.from_dict("rejected", case["root"]).issues()
    ]
    assert found == case["issues"]


@pytest.mark.parametrize("group", by_name(CONFORMANCE["props"], "component"))
def test_props_get_the_same_verdict(group: dict[str, Any]) -> None:
    component = group["component"]
    preview = COMPONENTS[component]["preview"]
    for case in group["cases"]:
        props = {**preview, **case.get("set", {})}
        props.pop(case.get("omit"), None)
        issues = surface("case", Element(component, props)).issues()
        assert all(issue.severity != "error" for issue in issues) == case["valid"], case


@pytest.mark.parametrize("case", by_name(CONFORMANCE["recipes"]))
def test_recipe_is_kept_whole_or_refused(case: dict[str, Any]) -> None:
    if not case["valid"]:
        with pytest.raises(CompositionError):
            load_recipe(case["document"])
        return
    saved = case["saved"]
    loaded = load_recipe(case["document"])
    assert loaded.to_dict() == saved
    opened = loaded.open()
    assert opened.to_a2ui() == [case["a2ui"]["createSurface"], case["a2ui"]["updateComponents"]]
    words = {key: saved[key] for key in ("name", "title", "summary", "category")}
    assert opened.to_recipe(**words, when_to_use=saved["whenToUse"]) == saved


def test_no_recipe_case_was_skipped() -> None:
    assert len(CONFORMANCE["recipes"]) == RECIPE_CASES


def test_no_props_case_was_skipped() -> None:
    assert sum(len(group["cases"]) for group in CONFORMANCE["props"]) == PROPS_CASES
    assert {group["component"] for group in CONFORMANCE["props"]} == set(COMPONENTS)
