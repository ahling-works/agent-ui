"""The three checks docs/agents/sdk-contract.md asks of every SDK."""

from typing import Any

import pytest

from agent_ui import Element, Surface, surface

from .support import COMPONENTS, CONFORMANCE

PROPS_CASES = 2420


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


def test_no_props_case_was_skipped() -> None:
    assert sum(len(group["cases"]) for group in CONFORMANCE["props"]) == PROPS_CASES
    assert {group["component"] for group in CONFORMANCE["props"]} == set(COMPONENTS)
