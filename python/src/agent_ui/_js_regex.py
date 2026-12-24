r"""Runs a JavaScript pattern with Python's `re`.

The two engines disagree in three places the contract uses: Python's `$` also
matches before a final newline, and its `\d`, `\w` and `\s` are wider or
narrower than JavaScript's.
"""

from __future__ import annotations

import re
from functools import cache

from ._json import JS_WHITESPACE

_TOKEN = re.compile(r"\\.|[\[\]$]|[^\\\[\]$]+", re.DOTALL)
_SPACE = "".join(f"\\u{ord(character):04x}" for character in JS_WHITESPACE)


def _translate(token: str, in_class: bool) -> str:
    if token == r"\s":
        return _SPACE if in_class else f"[{_SPACE}]"
    if token == r"\S" and not in_class:
        return f"[^{_SPACE}]"
    if token == "$" and not in_class:
        return r"\Z"
    return token


@cache
def compile_js(pattern: str) -> re.Pattern[str]:
    """Compile a JavaScript pattern so it accepts what JavaScript would accept."""
    translated: list[str] = []
    in_class = False
    for match in _TOKEN.finditer(pattern):
        token = match.group()
        translated.append(_translate(token, in_class))
        in_class = token == "[" or (in_class and token != "]")
    return re.compile("".join(translated), re.ASCII)
