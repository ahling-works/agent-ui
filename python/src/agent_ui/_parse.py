"""Reads an untrusted composition document into elements."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any, cast

from ._element import Element, component_problem, id_problem, slot_problem
from ._generated import NamedSlot
from ._issues import CompositionError, Issue, shape_issue
from ._json import JS_WHITESPACE, copy_object, join_path, js_length
from ._tree import size_issue

_NODE_KEYS = frozenset({"id", "component", "slot", "props", "children"})


def undeclared_keys(value: Mapping[Any, object], known: frozenset[str], path: str) -> list[Issue]:
    """Return an issue when an object carries a key its format does not have."""
    extra = [str(key)[:40] for key in value if key not in known]
    return [shape_issue(f"has undeclared keys: {', '.join(extra[:5])}", path)] if extra else []


def read_text(value: object, limit: int, path: str, issues: list[Issue]) -> str:
    """Return trimmed text, adding an issue when it is blank, too long or not text."""
    text = value.strip(JS_WHITESPACE) if isinstance(value, str) else ""
    if not 1 <= js_length(text) <= limit:
        issues.append(shape_issue(f"must be text of 1 to {limit} characters", path))
    return text


def _field_issues(node: Mapping[Any, object], path: str) -> list[Issue]:
    problems = {
        "id": id_problem(node.get("id")),
        "component": component_problem(node.get("component")),
        "slot": slot_problem(node["slot"]) if "slot" in node else None,
    }
    return [shape_issue(text, join_path(path, name)) for name, text in problems.items() if text]


def _read_props(node: Mapping[Any, object], path: str, issues: list[Issue]) -> dict[str, object]:
    location = join_path(path, "props")
    if not isinstance(node.get("props"), Mapping):
        issues.append(shape_issue("must be an object", location))
        return {}
    try:
        return copy_object(node["props"], location)
    except ValueError as failure:
        issues.append(Issue("invalid-shape", "error", "", location, str(failure)))
        return {}


def _read_children(node: Mapping[Any, object], path: str, issues: list[Issue]) -> list[Element]:
    children = node.get("children", [])
    location = join_path(path, "children")
    if not isinstance(children, list | tuple):
        issues.append(shape_issue("must be an array", location))
        return []
    read = [
        _read_node(child, join_path(location, index), issues)
        for index, child in enumerate(children)
    ]
    return [child for child in read if child is not None]


def _read_node(value: object, path: str, issues: list[Issue]) -> Element | None:
    if not isinstance(value, Mapping):
        issues.append(shape_issue("must be an object", path or "<root>"))
        return None
    found = _field_issues(value, path)
    props = _read_props(value, path, found)
    children = _read_children(value, path, found)
    found += undeclared_keys(value, _NODE_KEYS, path or "<root>")
    issues += found
    if found:
        return None
    slot = cast("NamedSlot | None", value.get("slot"))
    return Element(str(value["component"]), props, children, str(value["id"]), slot)


def _raw_children(node: object) -> object:
    return node.get("children") if isinstance(node, Mapping) else None


def read_composition(value: object, path: str = "") -> Element:
    """Return the tree a document describes, or raise `CompositionError` with every problem.

    This checks the document's shape. `Surface.issues` checks it against the catalog.
    """
    oversized = size_issue(value, _raw_children)
    if oversized:
        raise CompositionError([oversized])
    issues: list[Issue] = []
    root = _read_node(value, path, issues)
    if root is None:
        raise CompositionError(issues)
    return root
