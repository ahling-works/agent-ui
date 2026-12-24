"""Validates one entry's props against its JSON Schema."""

from __future__ import annotations

from collections.abc import Iterable, Iterator, Mapping
from functools import cache
from typing import Any, NamedTuple, cast

from jsonschema.exceptions import ValidationError
from jsonschema.protocols import Validator

from ._catalog import Entry, contract
from ._schema_messages import describe, is_blank
from ._schema_rules import PropsValidator


class PropsProblem(NamedTuple):
    """One failure inside an element's props."""

    path: str
    message: str


@cache
def _validator(component: str) -> Validator:
    return PropsValidator(contract().entries[component].props_schema)


def _discriminator(branches: list[dict[str, Any]]) -> str | None:
    """Return the prop that tells a union's branches apart, such as `kind`."""
    constants = (
        {name for name, schema in branch.get("properties", {}).items() if "const" in schema}
        for branch in branches
    )
    shared = set.intersection(*constants)
    return shared.pop() if len(shared) == 1 else None


def _wrong_kind(union: ValidationError, key: str, kinds: list[object]) -> ValidationError:
    return ValidationError(
        "no such kind", path=(*union.absolute_path, key), validator="enum", validator_value=kinds
    )


def _by_type(union: ValidationError) -> int | None:
    """Return the one branch that accepts this type of value, as in "an object or null"."""
    branches = cast("list[object]", union.validator_value)
    refused = {
        nested.relative_schema_path[0]
        for nested in union.context or ()
        if nested.validator == "type" and not nested.relative_path
    }
    possible = [index for index in range(len(branches)) if index not in refused]
    return possible[0] if len(possible) == 1 else None


def _union_leaves(union: ValidationError) -> Iterator[ValidationError]:
    """Replace a union's failure with the failures of the branch the value was meant for."""
    branches = cast("list[dict[str, Any]]", union.validator_value)
    key = _discriminator(branches)
    if key and isinstance(union.instance, Mapping):
        kinds = [branch["properties"][key]["const"] for branch in branches]
        kind = union.instance.get(key)
        if kind not in kinds:
            yield _wrong_kind(union, key, kinds)
            return
        meant: int | None = kinds.index(kind)
    else:
        meant = _by_type(union)
    if meant is None:
        yield union
        return
    for nested in union.context or ():
        if nested.relative_schema_path[0] == meant:
            yield from _leaves(nested)


def _leaves(error: ValidationError) -> Iterator[ValidationError]:
    return _union_leaves(error) if error.validator == "anyOf" else iter((error,))


def _without_echoes(errors: Iterable[ValidationError]) -> list[ValidationError]:
    """Keep one failure for a value of the wrong type, and one for a value that is empty."""
    found = list(errors)
    mistyped = {tuple(error.absolute_path) for error in found if error.validator == "type"}
    blank = {tuple(error.absolute_path) for error in found if is_blank(error)}

    def echoes(error: ValidationError) -> bool:
        path = tuple(error.absolute_path)
        if path in mistyped:
            return error.validator != "type"
        return path in blank and not is_blank(error)

    return [error for error in found if not echoes(error)]


def props_problems(entry: Entry, props: Mapping[str, object]) -> list[PropsProblem]:
    """Return every way these props fail the entry's schema, in the order it declares them."""
    order = {name: index for index, name in enumerate(entry.props_schema["properties"])}

    def position(error: ValidationError) -> int:
        return order.get(str(next(iter(error.absolute_path), "")), -1)

    failures = _validator(entry.name).iter_errors(cast("Any", props))
    leaves = [leaf for failure in failures for leaf in _leaves(failure)]
    return [
        PropsProblem(".".join(map(str, error.absolute_path)), describe(error))
        for error in sorted(_without_echoes(leaves), key=position)
    ]
