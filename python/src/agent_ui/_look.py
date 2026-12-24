"""What a recipe carries besides its elements: a theme, and details for the page around it."""

from __future__ import annotations

import copy
import re
from collections.abc import Mapping
from typing import Any, Literal, NamedTuple, TypedDict, cast, get_args

from ._issues import Issue, shape_issue
from ._json import JS_WHITESPACE, js_length
from ._parse import read_text, undeclared_keys

ThemeBase = Literal["light", "dark", "truedark", "system"]
Direction = Literal["ltr", "rtl"]


class Theme(TypedDict, total=False):
    """Where a surface's look starts, and the `--aui-*` tokens that differ from it."""

    base: ThemeBase
    tokens: Mapping[str, str]


class Page(TypedDict, total=False):
    """What a whole page around the surface says about itself."""

    title: str
    description: str
    language: str
    direction: Direction
    image: str


class Look(NamedTuple):
    """A theme and page details, each `None` when the recipe has none."""

    theme: Theme | None = None
    page: Page | None = None


LOOK_KEYS = frozenset(Look._fields)

_MAX_TOKENS = 200
_MAX_TOKEN_VALUE = 400
_MAX_TITLE = 120
_MAX_DESCRIPTION = 300
_MAX_LANGUAGE = 35
_MAX_IMAGE = 2000

# Functions that compute a value. Everything that can load something is left out, `url()` first.
_TOKEN_FUNCTIONS = frozenset(
    [
        "rgb",
        "rgba",
        "hsl",
        "hsla",
        "hwb",
        "lab",
        "lch",
        "oklab",
        "oklch",
        "color",
        "color-mix",
        "light-dark",
        "calc",
        "min",
        "max",
        "clamp",
        "var",
        "cubic-bezier",
        "steps",
        "linear",
    ]
)

# JavaScript's `\w` is ASCII and its `\s` has its own list, so neither is written as such here.
_SPACE = re.escape(JS_WHITESPACE)
_TOKEN_NAME = re.compile(r"--aui-[a-z0-9]+(?:-[a-z0-9]+)*")
_TOKEN_CHARACTERS = re.compile(rf"[A-Za-z0-9_{_SPACE}#%.,()/*+\"'-]+")
_CALL = re.compile(rf"([A-Za-z0-9_-]*)[{_SPACE}]*\(")
# A reference may only read this kit's own tokens. A host's variable can hold a `url()`.
_REFERENCE = re.compile(rf"\bvar\([{_SPACE}]*([^{_SPACE},)]*)", re.ASCII | re.IGNORECASE)
_LANGUAGE = re.compile(r"[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*")
_IMAGE = re.compile(rf"https://[^{_SPACE}\"'<>]+")
# Text in quotes. CSS ends it at a line break, closed or not.
_QUOTED = re.compile(r"\"[^\"\n\r\f]*\"|'[^'\n\r\f]*'")


def _is_closed(value: str) -> bool:
    """Tell whether every quote and bracket closes. An open one would swallow what follows."""
    unquoted = _QUOTED.sub("", value)
    depth = 0
    for character in unquoted:
        if character in "()":
            depth += 1 if character == "(" else -1
        if depth < 0:
            return False
    return depth == 0 and not set("\"'") & set(unquoted)


def _is_token_value(value: object) -> bool:
    """Tell whether a value stays one declaration and fetches nothing."""
    if not isinstance(value, str) or len(value) > _MAX_TOKEN_VALUE:
        return False
    if not value.strip(JS_WHITESPACE) or not _TOKEN_CHARACTERS.fullmatch(value) or "/*" in value:
        return False
    calls = {name.lower() for name in _CALL.findall(value) if name}
    references: list[str] = _REFERENCE.findall(value)
    return (
        _is_closed(value)
        and calls <= _TOKEN_FUNCTIONS
        and all(_TOKEN_NAME.fullmatch(name) for name in references)
    )


def _token_problem(name: object, value: object) -> str | None:
    if not isinstance(name, str) or not _TOKEN_NAME.fullmatch(name):
        return "must be an --aui-* token name"
    return None if _is_token_value(value) else "must be one plain CSS value, without url()"


def _read_tokens(value: object, issues: list[Issue]) -> dict[str, str]:
    if not isinstance(value, Mapping):
        issues.append(shape_issue("must be an object", "theme.tokens"))
        return {}
    if len(value) > _MAX_TOKENS:
        issues.append(shape_issue(f"must hold at most {_MAX_TOKENS} tokens", "theme.tokens"))
        return {}
    problems = {f"theme.tokens.{name}": _token_problem(name, item) for name, item in value.items()}
    issues += [shape_issue(problem, path) for path, problem in problems.items() if problem]
    return dict(value)


def _read_choice(value: object, choices: tuple[str, ...], path: str, issues: list[Issue]) -> str:
    if isinstance(value, str) and value in choices:
        return value
    issues.append(shape_issue(f"must be one of: {', '.join(choices)}", path))
    return ""


def _read_match(
    value: object,
    pattern: re.Pattern[str],
    limit: int,
    problem: tuple[str, str],
    issues: list[Issue],
) -> str:
    if isinstance(value, str) and js_length(value) <= limit and pattern.fullmatch(value):
        return value
    message, path = problem
    issues.append(shape_issue(message, path))
    return ""


def _read_theme(value: Mapping[Any, object], issues: list[Issue]) -> Theme:
    issues += undeclared_keys(value, frozenset(Theme.__annotations__), "theme")
    theme: Theme = {}
    if "base" in value:
        base = _read_choice(value["base"], get_args(ThemeBase), "theme.base", issues)
        theme["base"] = cast("ThemeBase", base)
    if "tokens" in value:
        theme["tokens"] = _read_tokens(value["tokens"], issues)
    return theme


def _read_page(value: Mapping[Any, object], issues: list[Issue]) -> Page:
    issues += undeclared_keys(value, frozenset(Page.__annotations__), "page")
    page: Page = {}
    if "title" in value:
        page["title"] = read_text(value["title"], _MAX_TITLE, "page.title", issues)
    if "description" in value:
        page["description"] = read_text(
            value["description"], _MAX_DESCRIPTION, "page.description", issues
        )
    if "language" in value:
        problem = ('must be a language tag, such as "en" or "pt-BR"', "page.language")
        page["language"] = _read_match(value["language"], _LANGUAGE, _MAX_LANGUAGE, problem, issues)
    if "direction" in value:
        direction = _read_choice(value["direction"], get_args(Direction), "page.direction", issues)
        page["direction"] = cast("Direction", direction)
    if "image" in value:
        problem = ("must be an https address", "page.image")
        page["image"] = _read_match(value["image"], _IMAGE, _MAX_IMAGE, problem, issues)
    return page


def read_look(document: Mapping[Any, object], issues: list[Issue]) -> Look:
    """Read a copy of a document's `theme` and `page`, adding a problem for each bad field."""
    found: dict[str, Mapping[Any, object]] = {}
    for key in Look._fields:
        value = document.get(key)
        if isinstance(value, Mapping):
            found[key] = value
        elif key in document:
            issues.append(shape_issue("must be an object", key))
    return Look(
        theme=_read_theme(found["theme"], issues) if "theme" in found else None,
        page=_read_page(found["page"], issues) if "page" in found else None,
    )


def look_document(look: Look) -> dict[str, object]:
    """Return a copy of a look as the recipe document's keys, without the ones it lacks."""
    return {key: copy.deepcopy(value) for key, value in look._asdict().items() if value is not None}
