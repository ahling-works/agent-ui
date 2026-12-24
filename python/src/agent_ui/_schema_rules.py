"""The JSON Schema keywords whose Python defaults differ from the TypeScript catalog's."""

from __future__ import annotations

import re
from collections.abc import Iterator, Mapping

from jsonschema import Draft7Validator
from jsonschema.exceptions import ValidationError
from jsonschema.protocols import Validator
from jsonschema.validators import extend

from ._js_regex import compile_js
from ._json import JS_WHITESPACE, js_length

_DATE = (
    r"((\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29"
    r"|\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\d|3[01])|(0[469]|11)-(0[1-9]|[12]\d|30)"
    r"|(02)-(0[1-9]|1\d|2[0-8])))"
)
_TIME = r"([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?"
_DATE_TIME = re.compile(rf"{_DATE}T{_TIME}(Z|[+-]\d{{2}}:?\d{{2}})", re.ASCII)

_Errors = Iterator[ValidationError]


def _min_length(_: Validator, limit: int, instance: object, __: object) -> _Errors:
    if isinstance(instance, str) and js_length(instance) < limit:
        yield ValidationError("too short")


def _max_length(_: Validator, limit: int, instance: object, __: object) -> _Errors:
    if isinstance(instance, str) and js_length(instance) > limit:
        yield ValidationError("too long")


def _pattern(_: Validator, pattern: str, instance: object, __: object) -> _Errors:
    if isinstance(instance, str) and not compile_js(pattern).search(instance):
        yield ValidationError("no match")


def _format(_: Validator, name: str, instance: object, __: object) -> _Errors:
    if name == "date-time" and isinstance(instance, str) and not _DATE_TIME.fullmatch(instance):
        yield ValidationError("not an instant")


def _required(_: Validator, names: list[str], instance: object, __: object) -> _Errors:
    if not isinstance(instance, Mapping):
        return
    for name in names:
        if name not in instance:
            # The path names the missing prop, not the object it is missing from.
            yield ValidationError("missing", path=(name,))


def _shorter_once_trimmed(_: Validator, limit: int, instance: object, __: object) -> _Errors:
    if not isinstance(instance, str):
        return
    if js_length(instance.strip(JS_WHITESPACE)) < limit <= js_length(instance):
        yield ValidationError("too short once trimmed")


PropsValidator: type[Validator] = extend(  # type: ignore[no-untyped-call]
    Draft7Validator,
    {
        "minLength": _min_length,
        "maxLength": _max_length,
        "pattern": _pattern,
        "format": _format,
        "required": _required,
    },
)

# Fails only on text that trimming would make too short. See `blank_paths`.
BlankTextValidator: type[Validator] = extend(  # type: ignore[no-untyped-call]
    Draft7Validator, {"minLength": _shorter_once_trimmed}
)
