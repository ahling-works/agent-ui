"""Validates one entry's props against its JSON Schema."""

from __future__ import annotations

from collections.abc import Iterable, Iterator, Mapping
from functools import cache
from typing import Any, NamedTuple, cast

from jsonschema.exceptions import ValidationError
from jsonschema.protocols import Validator

from ._catalog import Entry, contract
from ._schema_messages import describe
from ._schema_rules import BlankTextValidator, PropsValidator


class PropsProblem(NamedTuple):
    """One failure inside an element's props."""

    path: str
    message: str


@cache
def _validator(component: str) -> Validator:
    return PropsValidator(contract().entries[component].props_schema)


@cache
def _blank_text_validator(component: str) -> Validator:
    return BlankTextValidator(contract().entries[component].props_schema)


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
    """Drop what else failed on a value of the wrong type, as in "not a string, not in the enum"."""
    found = list(errors)
    mistyped = {tuple(error.absolute_path) for error in found if error.validator == "type"}
    return [
        error
        for error in found
        if error.validator == "type" or tuple(error.absolute_path) not in mistyped
    ]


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


def _pattern_path(error: ValidationError) -> str:
    parts = ("[]" if isinstance(part, int) else f".{part}" for part in error.absolute_path)
    return "".join(parts).removeprefix(".")


def _is_blank(leaf: ValidationError) -> bool:
    return any(error.validator == "minLength" for error in (leaf, *(leaf.context or ())))


def blank_paths(entry: Entry, props: Mapping[str, object]) -> list[str]:
    """Return the text that is long enough only because of the whitespace around it.

    The TypeScript catalog trims some props before measuring them, and the
    contract does not say which, so nothing here can tell whether it will pass.
    """
    failures = _blank_text_validator(entry.name).iter_errors(cast("Any", props))
    leaves = (leaf for failure in failures for leaf in _leaves(failure))
    found = (_pattern_path(leaf) for leaf in leaves if _is_blank(leaf))
    return list(dict.fromkeys(found))
