"""The recipes that ship with the kit: find one, then open it as an editable surface."""

from __future__ import annotations

import re
from dataclasses import dataclass
from difflib import get_close_matches
from functools import cache
from typing import Any

from ._catalog import read_data
from ._parse import read_composition
from ._surface import Surface

__all__ = ["Recipe", "SearchHit", "Variant", "list", "open", "search"]

# The weights, stop words and field names of the catalog server's search_recipes
# tool, so a search ranks the same way in both.
_WEIGHTS = {"when to use": 6, "title": 5, "catalog tags used": 3, "summary": 2}
_MIN_WORD = 3
_STOP_WORDS = frozenset(
    [
        "a",
        "an",
        "and",
        "are",
        "for",
        "from",
        "has",
        "have",
        "her",
        "his",
        "its",
        "let",
        "need",
        "not",
        "one",
        "she",
        "that",
        "the",
        "their",
        "them",
        "they",
        "this",
        "use",
        "user",
        "using",
        "want",
        "was",
        "were",
        "what",
        "when",
        "which",
        "with",
        "you",
        "your",
    ]
)


@dataclass(frozen=True, slots=True)
class Variant:
    """One version of a recipe. `placements` is empty when the recipe does not say."""

    name: str
    placements: tuple[str, ...]
    min_width_px: float | None


@dataclass(frozen=True, slots=True)
class Recipe:
    """What a shipped recipe is for."""

    name: str
    title: str
    summary: str
    group: str
    category: str
    states: tuple[str, ...]
    when_to_use: tuple[str, ...]
    alternatives: tuple[str, ...]
    uses: tuple[str, ...]
    variants: tuple[Variant, ...]


@dataclass(frozen=True, slots=True)
class SearchHit:
    """A recipe that matched, and the words that matched it."""

    recipe: Recipe
    score: int
    why: str


@cache
def _documents() -> dict[str, dict[str, Any]]:
    return {recipe["name"]: recipe for recipe in read_data("recipes.json")["recipes"]}


def _variant(raw: dict[str, Any]) -> Variant:
    fit = raw.get("fit", {})
    return Variant(raw["name"], tuple(fit.get("placements", ())), fit.get("minWidthPx"))


def _recipe(raw: dict[str, Any]) -> Recipe:
    return Recipe(
        name=raw["name"],
        title=raw["title"],
        summary=raw["summary"],
        group=raw["group"],
        category=raw["category"],
        states=tuple(raw["states"]),
        when_to_use=tuple(raw["whenToUse"]),
        alternatives=tuple(raw.get("alternatives", ())),
        uses=tuple(raw["uses"]),
        variants=tuple(map(_variant, raw["variants"])),
    )


@cache
def list() -> tuple[Recipe, ...]:  # noqa: A001 - reads as `recipes.list()`.
    """Return every shipped recipe, by name."""
    return tuple(map(_recipe, _documents().values()))


def _words(*texts: str) -> dict[str, None]:
    """Return the distinct searchable words, in the order they appear."""
    found = re.split(r"[^a-z0-9]+", " ".join(texts).lower())
    return dict.fromkeys(w for w in found if len(w) >= _MIN_WORD and w not in _STOP_WORDS)


def _hit(recipe: Recipe, wanted: dict[str, None]) -> SearchHit:
    fields = {
        "when to use": _words(*recipe.when_to_use),
        "title": _words(recipe.title, recipe.name),
        "catalog tags used": _words(*recipe.uses),
        "summary": _words(recipe.summary),
    }
    matched = {name: [word for word in wanted if word in words] for name, words in fields.items()}
    score = sum(_WEIGHTS[name] * len(words) for name, words in matched.items())
    why = "; ".join(f"{name}: {', '.join(words)}" for name, words in matched.items() if words)
    return SearchHit(recipe, score, why)


def search(intent: str, limit: int = 5) -> tuple[SearchHit, ...]:
    """Return the recipes whose own words match what you want to show, best first."""
    wanted = _words(intent)
    hits = [hit for hit in (_hit(recipe, wanted) for recipe in list()) if hit.score > 0]
    return tuple(sorted(hits, key=lambda hit: (-hit.score, hit.recipe.name))[: max(limit, 0)])


def _pick(options: dict[str, dict[str, Any]], name: str, kind: str) -> dict[str, Any]:
    if name in options:
        return options[name]
    close = get_close_matches(name, options, n=3) or sorted(options)[:5]
    raise KeyError(f'No {kind} is named "{name}". Try: {", ".join(close)}')


def open(  # noqa: A001 - reads as `recipes.open()`.
    name: str, variant: str | None = None, *, surface_id: str | None = None
) -> Surface:
    """Open a shipped recipe as an editable surface.

    The first variant is used unless you name one, and the surface id is the
    recipe's name unless you pass one. Replace the sample data with your own.
    """
    recipe = _pick(_documents(), name, "recipe")
    variants = {raw["name"]: raw for raw in recipe["variants"]}
    chosen = _pick(variants, variant, f"{name} variant") if variant else recipe["variants"][0]
    return Surface(surface_id or name, read_composition(chosen["root"]))
