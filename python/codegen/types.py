"""Turns a JSON Schema into a Python type, naming a TypedDict for each object shape."""

import keyword
from dataclasses import dataclass, field
from typing import Any

from .naming import pascal
from .text import docstring, paragraph

Schema = dict[str, Any]

_SCALARS = {
    "string": "str",
    "integer": "int",
    "number": "float",
    "boolean": "bool",
    "null": "None",
}


def _literal(values: list[object]) -> str:
    return f"Literal[{', '.join(map(repr, values))}]"


def _union(members: list[str]) -> str:
    unique = list(dict.fromkeys(members))
    if "str" in unique:
        # `str` already accepts the literal, and type checkers flag the pair.
        unique = [member for member in unique if not member.startswith("Literal[")]
    return " | ".join(sorted(unique, key=lambda member: member == "None"))


def _discriminator(schema: Schema) -> str | None:
    properties = schema.get("properties", {}).values()
    constants = [value["const"] for value in properties if "const" in value]
    return pascal(constants[0]) if len(constants) == 1 and isinstance(constants[0], str) else None


def _named_branches(branches: list[Schema], name: str) -> list[tuple[Schema, str]]:
    """Name each object in a union after its discriminator, or by position without one."""
    if sum(1 for branch in branches if branch.get("properties")) < 2:
        return [(branch, name) for branch in branches]
    return [
        (branch, f"{name}{_discriminator(branch) or index}")
        for index, branch in enumerate(branches, start=1)
    ]


@dataclass
class TypeWriter:
    """Collects the TypedDicts one component needs while it names the types of its props."""

    classes: dict[str, str] = field(default_factory=dict)

    def annotate(self, schema: Schema, name: str) -> str:
        """Return the type of a schema. `name` is what an object shape found here is called."""
        if "anyOf" in schema:
            branches = _named_branches(schema["anyOf"], name)
            return _union([self.annotate(branch, called) for branch, called in branches])
        if "const" in schema:
            return _literal([schema["const"]])
        if "enum" in schema:
            return _literal(schema["enum"])
        return self._by_kind(schema, name)

    def _by_kind(self, schema: Schema, name: str) -> str:
        kind = schema.get("type")
        if isinstance(kind, list):
            return _union([_SCALARS[item] for item in kind])
        if kind == "array":
            return f"Sequence[{self.annotate(schema.get('items', {}), f'{name}Item')}]"
        if kind == "object":
            return self._object(schema, name)
        return _SCALARS[kind] if kind else "object"

    def _object(self, schema: Schema, name: str) -> str:
        if schema.get("properties"):
            return self._typed_dict(schema, name)
        values = schema.get("additionalProperties")
        inner = self.annotate(values, f"{name}Value") if isinstance(values, dict) else "object"
        return f"Mapping[str, {inner}]"

    def _typed_dict(self, schema: Schema, name: str) -> str:
        required = set(schema.get("required", []))
        lines = [f"class {name}(TypedDict):"]
        if schema.get("description"):
            lines += [docstring([paragraph(schema["description"], 4)]), ""]
        for key, value in schema["properties"].items():
            lines += self._field(key, value, f"{name}{pascal(key)}", key in required)
        if name in self.classes:
            raise ValueError(f"Two object shapes would both be named {name}.")
        self.classes[name] = "\n".join(lines)
        return name

    def _field(self, key: str, schema: Schema, name: str, required: bool) -> list[str]:
        if not key.isidentifier() or keyword.iskeyword(key):
            raise ValueError(f'{name}: the key "{key}" needs the functional TypedDict syntax.')
        annotation = self.annotate(schema, name)
        line = f"    {key}: {annotation if required else f'NotRequired[{annotation}]'}"
        described = schema.get("description")
        return [line, docstring([paragraph(described, 4)])] if described else [line]
