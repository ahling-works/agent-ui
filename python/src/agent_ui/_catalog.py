"""The bundled SDK contract, read once."""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import cache
from importlib.resources import files
from typing import Any


@dataclass(frozen=True, slots=True)
class Entry:
    """What the SDK reads about one catalog entry. `slots` is None when it declares none."""

    name: str
    tag: str
    accepts_children: bool
    slots: frozenset[str] | None
    props_schema: dict[str, Any]
    refined_paths: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class Contract:
    """The catalog this package was generated from."""

    catalog_id: str
    a2ui_version: str
    named_slots: tuple[str, ...]
    max_nodes: int
    max_depth: int
    entries: dict[str, Entry]


def read_data(name: str) -> Any:  # noqa: ANN401 - the shape is the generator's to keep.
    """Return one bundled JSON document."""
    return json.loads(files("agent_ui").joinpath("data", name).read_text(encoding="utf-8"))


def _entry(raw: dict[str, Any]) -> Entry:
    slots = raw.get("slots")
    return Entry(
        name=raw["name"],
        tag=raw["tagName"],
        accepts_children=raw["acceptsChildren"],
        slots=None if slots is None else frozenset(slot["name"] for slot in slots),
        props_schema=raw["propsSchema"],
        refined_paths=tuple(raw["refinedPaths"]),
    )


@cache
def contract() -> Contract:
    """Return the bundled contract."""
    raw = read_data("sdk-contract.json")
    return Contract(
        catalog_id=raw["catalogId"],
        a2ui_version=raw["a2uiVersion"],
        named_slots=tuple(raw["namedSlots"]),
        max_nodes=raw["limits"]["nodes"],
        max_depth=raw["limits"]["depth"],
        entries={component["name"]: _entry(component) for component in raw["components"]},
    )
