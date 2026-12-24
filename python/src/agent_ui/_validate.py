"""Every reason a composition would not render, in the order the TypeScript SDK reports them."""

from __future__ import annotations

from collections.abc import Iterator

from ._catalog import Entry, contract
from ._element import Element
from ._issues import Issue, Unchecked, error
from ._refined import carries
from ._schema import blank_paths, props_problems
from ._tree import ROOT_ID, walk


def _label(element: Element) -> str:
    return f'{element.component} (id="{element.id}")'


def _root_issues(root: Element) -> Iterator[Issue]:
    node_id = root.id or ""
    if node_id != ROOT_ID:
        yield error("root-id", node_id, f'The top element must have id "root", found "{node_id}".')
    if root.slot:
        yield error("unknown-slot", node_id, "The top element cannot fill a slot.")


def _slot_issues(parent: Element, entry: Entry) -> Iterator[Issue]:
    if entry.slots is None:
        return
    for child in parent.children:
        if child.slot and child.slot not in entry.slots:
            message = f'{_label(child)}: {_label(parent)} does not declare a slot "{child.slot}".'
            yield error("unknown-slot", child.id or "", message)


def _props_issues(element: Element, entry: Entry) -> Iterator[Issue]:
    node_id = element.id or ""
    for path, message in props_problems(entry, element.props):
        yield error("invalid-props", node_id, f'{_label(element)}: "{path}" {message}.', path)
    for name in element.props:
        if name not in entry.props_schema["properties"]:
            message = f'{_label(element)}: no prop is named "{name}", so it is dropped.'
            yield Issue("unknown-prop", "warning", node_id, name, message)


def _element_issues(element: Element) -> Iterator[Issue]:
    node_id = element.id or ""
    entry = contract().entries.get(element.component)
    if entry is None:
        message = f"{_label(element)}: the catalog has no entry with that name."
        yield error("unknown-component", node_id, message)
        return
    if element.children and not entry.accepts_children:
        message = f"{_label(element)} does not accept children."
        yield error("children-not-allowed", node_id, message)
    yield from _slot_issues(element, entry)
    yield from _props_issues(element, entry)


def find_issues(root: Element) -> Iterator[Issue]:
    """Yield every issue in a settled tree."""
    yield from _root_issues(root)
    seen: set[str | None] = set()
    for element in walk(root):
        if element.id in seen:
            message = f"{_label(element)}: another element has the same id."
            yield error("duplicate-id", element.id or "", message)
        seen.add(element.id)
        yield from _element_issues(element)


def _unchecked_paths(element: Element, entry: Entry) -> Iterator[tuple[str, str]]:
    for path in entry.refined_paths:
        if carries(element.props, path):
            yield path, "has a rule JSON Schema cannot express"
    for path in blank_paths(entry, element.props):
        yield path, "is blank once trimmed, which some props refuse"


def find_unchecked(root: Element) -> Iterator[Unchecked]:
    """Yield each prop in the tree that this SDK cannot fully check."""
    for element in walk(root):
        entry = contract().entries.get(element.component)
        for path, reason in _unchecked_paths(element, entry) if entry else ():
            message = f'{_label(element)}: "{path}" {reason}. Check it with validate_props.'
            yield Unchecked(element.id or "", element.component, path, message)
