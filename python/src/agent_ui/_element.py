"""One element of a composition."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from ._catalog import contract
from ._generated import NamedSlot
from ._json import copy_object, js_length

_ID = re.compile(r"[A-Za-z][A-Za-z0-9_-]{0,63}")
_MAX_NAME = 64


def id_problem(value: object) -> str | None:
    """Return why `value` cannot be an element id, or None."""
    if isinstance(value, str) and _ID.fullmatch(value):
        return None
    return 'must start with a letter and use at most 64 letters, digits, "-" and "_"'


def component_problem(value: object) -> str | None:
    """Return why `value` cannot name a catalog entry, or None."""
    if isinstance(value, str) and 1 <= js_length(value) <= _MAX_NAME:
        return None
    return f"must be a string of 1 to {_MAX_NAME} characters"


def slot_problem(value: object) -> str | None:
    """Return why `value` cannot name a slot, or None."""
    slots = contract().named_slots
    return None if value in slots else f"must be one of {', '.join(slots)}"


def _require(field: str, problem: str | None) -> None:
    if problem:
        raise ValueError(f"{field} {problem}.")


@dataclass(frozen=True, slots=True)
class Element:
    """A catalog entry with its props and children.

    The functions in `agent_ui.components` build these with checked types. Build
    one directly to use a wire prop name or a component name held in a variable.
    `props` is copied, so later changes to the caller's value have no effect.
    """

    component: str
    props: Mapping[str, object]
    children: Sequence[Element] = ()
    id: str | None = None
    slot: NamedSlot | None = None

    def __post_init__(self) -> None:
        _require("component", component_problem(self.component))
        if self.id is not None:
            _require("id", id_problem(self.id))
        if self.slot is not None:
            _require("slot", slot_problem(self.slot))
        children = tuple(self.children)
        if not all(isinstance(child, Element) for child in children):
            raise TypeError(f"{self.component}: children must be elements.")
        object.__setattr__(self, "children", children)
        object.__setattr__(self, "props", copy_object(self.props, self.component))


def build(
    component: str,
    required: Mapping[str, object],
    optional: Mapping[str, object],
    *,
    children: Sequence[Element] = (),
    id: str | None = None,  # noqa: A002 - the name the composition format uses.
    slot: NamedSlot | None = None,
) -> Element:
    """Build an element, leaving out each optional prop whose value is None."""
    given = {name: value for name, value in optional.items() if value is not None}
    return Element(component, {**required, **given}, children, id, slot)
