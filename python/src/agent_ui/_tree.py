"""Walking, bounding, naming and editing an element tree."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from dataclasses import replace

from ._catalog import contract
from ._element import Element
from ._issues import CompositionError, Issue, shape_issue

ROOT_ID = "root"


def size_issue(root: object, children_of: Callable[[object], object]) -> Issue | None:
    """Return the limit a tree breaks, if any.

    This is a loop because the tree may be untrusted. It has to run before
    anything that recurses, or a deep document exhausts the stack first.
    """
    limits = contract()
    pending = [(root, 1)]
    count = 0
    while pending:
        node, depth = pending.pop()
        count += 1
        if count > limits.max_nodes:
            return shape_issue(f"A composition holds at most {limits.max_nodes} elements.")
        if depth > limits.max_depth:
            return shape_issue(f"A composition nests at most {limits.max_depth} levels.")
        children = children_of(node)
        if isinstance(children, list | tuple):
            pending.extend((child, depth + 1) for child in children)
    return None


def walk(root: Element) -> Iterator[Element]:
    """Yield every element, parent before children, in document order."""
    pending = [root]
    while pending:
        element = pending.pop()
        yield element
        pending.extend(reversed(element.children))


def _base_name(component: str) -> str:
    entry = contract().entries.get(component)
    return entry.tag.removeprefix("aui-") if entry else "element"


class _Namer:
    """Hands out `badge`, `badge-2` and so on, skipping every id already in the tree."""

    def __init__(self, taken: set[str]) -> None:
        self._taken = taken
        self._counts: dict[str, int] = {}

    def name(self, component: str) -> str:
        base = _base_name(component)
        while True:
            count = self._counts[base] = self._counts.get(base, 0) + 1
            candidate = base if count == 1 else f"{base}-{count}"
            if candidate not in self._taken:
                self._taken.add(candidate)
                return candidate


def settle(root: Element) -> Element:
    """Bound a tree and give each unnamed element an id. Existing ids never change."""
    oversized = size_issue(root, lambda node: node.children if isinstance(node, Element) else ())
    if oversized:
        raise CompositionError([oversized])
    named_root = root if root.id is not None else replace(root, id=ROOT_ID)
    explicit = {element.id for element in walk(named_root) if element.id is not None}
    namer = _Namer(explicit | {ROOT_ID})

    def visit(element: Element) -> Element:
        # Named before its children, so numbering follows document order.
        element_id = element.id or namer.name(element.component)
        return replace(element, id=element_id, children=tuple(map(visit, element.children)))

    return visit(named_root)


def rewrite(root: Element, element_id: str, change: Callable[[Element], Element | None]) -> Element:
    """Return a tree with `change` applied to the element with that id. None removes it."""

    def visit(element: Element) -> Element | None:
        if element.id == element_id:
            return change(element)
        children = (visit(child) for child in element.children)
        return replace(element, children=tuple(child for child in children if child is not None))

    changed = visit(root)
    if changed is None:
        raise ValueError("The top element cannot be removed. Replace it instead.")
    return changed
