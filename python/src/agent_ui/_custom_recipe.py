"""Custom recipes saved by this SDK, the TypeScript SDK or the recipe builder."""

from __future__ import annotations

import json
from collections.abc import Mapping
from dataclasses import dataclass
from os import PathLike
from pathlib import Path
from typing import NoReturn

from ._element import Element
from ._issues import CompositionError, Issue, shape_issue
from ._look import Look, Page, Theme, read_look
from ._parse import read_composition, undeclared_keys
from ._recipe_document import RECIPE_KEYS, RecipeHeader, read_header, recipe_document
from ._surface import Surface, element_document


@dataclass(frozen=True, slots=True)
class CustomRecipe:
    """A saved composition with the words that let it be found again."""

    name: str
    title: str
    summary: str
    category: str
    when_to_use: tuple[str, ...]
    root: Element
    theme: Theme | None = None
    page: Page | None = None

    def open(self, surface_id: str | None = None) -> Surface:
        """Return an editable surface. Its id is the recipe's name unless you pass one."""
        return Surface(surface_id or self.name, self.root, theme=self.theme, page=self.page)

    def to_dict(self) -> dict[str, object]:
        """Return the recipe document, ready for `json.dump`."""
        header = RecipeHeader(self.name, self.title, self.summary, self.category, self.when_to_use)
        return recipe_document(header, Look(self.theme, self.page), element_document(self.root))


def _reject_constant(name: str) -> NoReturn:
    raise ValueError(f"{name} is not JSON")


def _read_file(path: str | PathLike[str]) -> object:
    text = Path(path).read_text(encoding="utf-8")
    try:
        return json.loads(text, parse_constant=_reject_constant)
    except (ValueError, RecursionError) as failure:
        raise CompositionError([shape_issue(f"not a JSON document: {failure}")]) from failure


def _read_root(value: object, issues: list[Issue]) -> Element | None:
    try:
        return read_composition(value, "root")
    except CompositionError as failure:
        issues.extend(failure.issues)
        return None


def load_recipe(source: str | PathLike[str] | Mapping[str, object]) -> CustomRecipe:
    """Load a custom recipe from a file path or an already parsed document.

    Raises `CompositionError` when the document is malformed or over the size
    limit. It does not check the catalog: call `open().issues()` for that.
    """
    document = source if isinstance(source, Mapping) else _read_file(source)
    if not isinstance(document, Mapping):
        raise CompositionError([shape_issue("a recipe must be an object")])
    issues: list[Issue] = []
    header = read_header(document, issues)
    look = read_look(document, issues)
    root = _read_root(document.get("root"), issues)
    issues += undeclared_keys(document, RECIPE_KEYS, "<root>")
    if issues or root is None:
        raise CompositionError(issues)
    return CustomRecipe(*header, root, *look)
