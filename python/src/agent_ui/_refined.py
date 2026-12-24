"""Finds the values a `refinedPaths` entry such as `items[].href` points at."""

from __future__ import annotations

import re
from collections.abc import Iterator, Mapping

_SEGMENT = re.compile(r"[^.\[\]{}]+|\[\]|\{\}")


def _step(value: object, segment: str) -> Iterator[object]:
    if segment == "[]":
        yield from value if isinstance(value, list) else ()
    elif not isinstance(value, Mapping):
        return
    elif segment == "{}":
        yield from value.values()
    elif segment in value:
        yield value[segment]


def carries(props: Mapping[str, object], path: str) -> bool:
    """Whether these props hold at least one value at that path."""
    values: list[object] = [props]
    for segment in _SEGMENT.findall(path):
        values = [found for value in values for found in _step(value, segment)]
    return bool(values)
