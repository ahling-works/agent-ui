"""The custom recipe document: a composition with the words that let it be found again."""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any, NamedTuple

from ._issues import Issue, shape_issue
from ._json import JS_WHITESPACE, js_length

SCHEMA_VERSION = 1
RECIPE_KEYS = frozenset(
    {"schemaVersion", "name", "title", "summary", "category", "whenToUse", "root"}
)

_KEBAB = re.compile(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*")
_MAX_NAME = 64
_MAX_TITLE = 120
_MAX_SUMMARY = 300
_MAX_USE = 500
_MAX_USES = 10


class RecipeHeader(NamedTuple):
    """Everything in a recipe document except its tree."""

    name: str
    title: str
    summary: str
    category: str
    when_to_use: tuple[str, ...]


def _read_kebab(document: Mapping[Any, object], key: str, issues: list[Issue]) -> str:
    value = document.get(key)
    if isinstance(value, str) and len(value) <= _MAX_NAME and _KEBAB.fullmatch(value):
        return value
    issues.append(shape_issue('must be kebab-case, such as "release-approval"', key))
    return ""


def _read_text(value: object, limit: int, path: str, issues: list[Issue]) -> str:
    text = value.strip(JS_WHITESPACE) if isinstance(value, str) else ""
    if not 1 <= js_length(text) <= limit:
        issues.append(shape_issue(f"must be text of 1 to {limit} characters", path))
    return text


def _read_uses(value: object, issues: list[Issue]) -> tuple[str, ...]:
    if not isinstance(value, list | tuple) or not 1 <= len(value) <= _MAX_USES:
        issues.append(shape_issue(f"must list 1 to {_MAX_USES} uses", "whenToUse"))
        return ()
    return tuple(
        _read_text(use, _MAX_USE, f"whenToUse.{index}", issues) for index, use in enumerate(value)
    )


def read_header(document: Mapping[Any, object], issues: list[Issue]) -> RecipeHeader:
    """Read a recipe's own fields, adding a problem to `issues` for each bad one."""
    version = document.get("schemaVersion")
    if isinstance(version, bool) or version != SCHEMA_VERSION:
        issues.append(shape_issue(f"must be {SCHEMA_VERSION}", "schemaVersion"))
    return RecipeHeader(
        name=_read_kebab(document, "name", issues),
        title=_read_text(document.get("title"), _MAX_TITLE, "title", issues),
        summary=_read_text(document.get("summary"), _MAX_SUMMARY, "summary", issues),
        category=_read_kebab(document, "category", issues),
        when_to_use=_read_uses(document.get("whenToUse"), issues),
    )


def recipe_document(header: RecipeHeader, root: dict[str, object]) -> dict[str, object]:
    """Return the JSON form the TypeScript SDK and the recipe builder read."""
    return {
        "schemaVersion": SCHEMA_VERSION,
        "name": header.name,
        "title": header.title,
        "summary": header.summary,
        "category": header.category,
        "whenToUse": list(header.when_to_use),
        "root": root,
    }
