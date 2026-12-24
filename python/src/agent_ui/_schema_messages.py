"""Says what is wrong with a value without repeating the value, which may be long or private."""

from __future__ import annotations

import json
from collections.abc import Callable, Mapping
from typing import Any

from jsonschema.exceptions import ValidationError

_SHOWN_KEYS = 5


def _type_name(value: object) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    return "object" if isinstance(value, dict) else "number"


def _quoted(value: object) -> str:
    return json.dumps(value, ensure_ascii=False)


def _choices(values: Any) -> str:  # noqa: ANN401 - whatever the schema lists.
    return ", ".join(map(_quoted, values))


def _wrong_type(error: ValidationError) -> str:
    accepted: Any = error.validator_value
    names = [accepted] if isinstance(accepted, str) else accepted
    return f"must be {' or '.join(names)}, found {_type_name(error.instance)}"


def _undeclared_keys(error: ValidationError) -> str:
    instance, schema = error.instance, error.schema
    if not isinstance(instance, Mapping) or not isinstance(schema, Mapping):
        return "has undeclared keys"
    extra = [key[:40] for key in instance if key not in schema.get("properties", {})]
    return f"has undeclared keys: {_choices(extra[:_SHOWN_KEYS])}"


def is_blank(error: ValidationError) -> bool:
    r"""Whether the text is empty once trimmed, which the contract writes as `\S`."""
    return error.validator == "pattern" and error.validator_value == r"\S"


def _wrong_text(error: ValidationError) -> str:
    return "must not be blank" if is_blank(error) else f"must match {error.validator_value}"


_MESSAGES: dict[str, Callable[[ValidationError], str]] = {
    "type": _wrong_type,
    "required": lambda _: "is required",
    "additionalProperties": _undeclared_keys,
    "enum": lambda error: f"must be one of {_choices(error.validator_value)}",
    "const": lambda error: f"must be {_quoted(error.validator_value)}",
    "minLength": lambda error: f"must have at least {error.validator_value} characters",
    "maxLength": lambda error: f"must have at most {error.validator_value} characters",
    "minItems": lambda error: f"must have at least {error.validator_value} items",
    "maxItems": lambda error: f"must have at most {error.validator_value} items",
    "minimum": lambda error: f"must be at least {error.validator_value}",
    "maximum": lambda error: f"must be at most {error.validator_value}",
    "exclusiveMinimum": lambda error: f"must be more than {error.validator_value}",
    "pattern": _wrong_text,
    "format": lambda _: "must be an ISO 8601 instant with an offset, such as 2026-01-31T09:00:00Z",
    "anyOf": lambda _: "matches none of the accepted shapes",
    "allOf": lambda _: "breaks one of its rules",
}

# Every keyword that can fail. The generator refuses a contract that uses another.
SUPPORTED_KEYWORDS = frozenset(_MESSAGES)


def describe(error: ValidationError) -> str:
    """Return one short phrase that reads after the path of the value."""
    return _MESSAGES[str(error.validator)](error)
