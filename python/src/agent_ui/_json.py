"""JSON values, and the two places Python and JavaScript measure strings differently."""

from __future__ import annotations

import math
from collections.abc import Mapping

# The A2UI runtime refuses a node past these sizes, so refuse it here first.
MAX_DEPTH = 64
MAX_VALUES = 100_000

# What JavaScript's String.trim removes and `\s` matches.
JS_WHITESPACE = (
    "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008"
    "\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
)


def js_length(text: str) -> int:
    """Return the length JavaScript reports, which counts an emoji as two."""
    return len(text) + sum(1 for character in text if ord(character) > 0xFFFF)


def join_path(path: str, key: str | int) -> str:
    """Return the dotted path of `key` inside `path`."""
    return f"{path}.{key}" if path else str(key)


class _Copier:
    """Copies one value, counting as it goes so a cyclic input cannot run away."""

    def __init__(self) -> None:
        self._values = 0

    def copy(self, value: object, path: str, depth: int) -> object:
        self._values += 1
        if self._values > MAX_VALUES:
            raise ValueError(f"{path}: holds more than {MAX_VALUES} JSON values.")
        if depth > MAX_DEPTH:
            raise ValueError(f"{path}: nests more than {MAX_DEPTH} levels.")
        if isinstance(value, Mapping):
            return self._mapping(value, path, depth)
        if isinstance(value, list | tuple):
            return [
                self.copy(item, join_path(path, index), depth + 1)
                for index, item in enumerate(value)
            ]
        return _scalar(value, path)

    def _mapping(self, value: Mapping[object, object], path: str, depth: int) -> dict[str, object]:
        copied: dict[str, object] = {}
        for key, item in value.items():
            if not isinstance(key, str):
                raise ValueError(f"{path}: object keys must be strings, found {key!r:.80}.")
            copied[str.__str__(key)] = self.copy(item, join_path(path, key), depth + 1)
        return copied


def _scalar(value: object, path: str) -> object:
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, str):
        return str.__str__(value)
    if isinstance(value, int):
        return int(value)
    if isinstance(value, float):
        if math.isfinite(value):
            return float(value)
        raise ValueError(f"{path}: {value} is not a JSON number.")
    raise ValueError(f"{path}: {type(value).__name__} is not a JSON value.")


def copy_json(value: object, path: str) -> object:
    """Return a deep copy made of plain JSON types, or raise `ValueError` naming the path."""
    return _Copier().copy(value, path, 0)


def copy_object(value: object, path: str) -> dict[str, object]:
    """Return a deep copy of a JSON object, or raise `ValueError` naming the path."""
    copied = copy_json(value, path)
    if not isinstance(copied, dict):
        raise ValueError(f"{path}: expected an object, found {type(value).__name__}.")
    return copied
