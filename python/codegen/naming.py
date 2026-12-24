"""How a wire name is spelled in Python.

One rule: snake_case, with a trailing underscore when the result is a Python
keyword or one of the names every component function already uses.
"""

import keyword
import re

RESERVED = frozenset({"children", "id", "slot"})

_WORD_START = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])")


def snake(name: str) -> str:
    return re.sub(r"\W+", "_", _WORD_START.sub("_", name)).lower()


def pascal(name: str) -> str:
    return "".join(part[:1].upper() + part[1:] for part in re.split(r"\W+", name))


def parameter(prop: str) -> str:
    name = snake(prop)
    if keyword.iskeyword(name) or name in RESERVED:
        name = f"{name}_"
    if not name.isidentifier() or name.startswith("_"):
        raise ValueError(f'No Python parameter name can be made from the prop "{prop}".')
    return name


def parameters(props: list[str]) -> dict[str, str]:
    """Return each prop's parameter name, refusing two props that share one."""
    names = {prop: parameter(prop) for prop in props}
    owners: dict[str, str] = {}
    for prop, name in names.items():
        if name in owners:
            raise ValueError(f'The props "{owners[name]}" and "{prop}" are both spelled "{name}".')
        owners[name] = prop
    return names
