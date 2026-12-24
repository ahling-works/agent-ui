"""The issues a composition can have, and the error raised when one stops it."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Literal

IssueCode = Literal[
    "invalid-shape",
    "root-id",
    "duplicate-id",
    "unknown-component",
    "children-not-allowed",
    "unknown-slot",
    "invalid-props",
    "unknown-prop",
]


@dataclass(frozen=True, slots=True)
class Issue:
    """One reason a composition is wrong.

    `node_id` is empty when the issue is about the whole document. `path` is the
    dotted path inside that element's props, or inside the document.
    """

    code: IssueCode
    severity: Literal["error", "warning"]
    node_id: str
    path: str | None
    message: str


@dataclass(frozen=True, slots=True)
class Unchecked:
    """A prop this SDK cannot fully check, and why.

    `Surface.issues` still runs its JSON Schema. The rest of the rule, such as
    "option values are unique", exists only in the TypeScript catalog. The
    `validate_props` MCP tool runs it. `path` stands for every item in a list,
    as in `items[].href`.
    """

    node_id: str
    component: str
    path: str
    message: str


class CompositionError(ValueError):
    """A composition or recipe document that cannot be used. `issues` holds every reason."""

    def __init__(self, issues: Iterable[Issue]) -> None:
        self.issues: tuple[Issue, ...] = tuple(issues)
        super().__init__("\n".join(issue.message for issue in self.issues))


def error(code: IssueCode, node_id: str, message: str, path: str | None = None) -> Issue:
    """Return an issue that stops the composition from rendering."""
    return Issue(code, "error", node_id, path, message)


def shape_issue(message: str, path: str | None = None) -> Issue:
    """Return an issue about the document itself."""
    return error("invalid-shape", "", f"{path}: {message}" if path else message, path)
