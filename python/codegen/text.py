"""Lays out catalog prose as Python docstrings."""

import textwrap

# Leaves room on a 100-column line for both sets of quotes.
_WIDTH = 93


def paragraph(text: str, indent: int, hanging: int = 0) -> str:
    """Wrap one paragraph, escaped so it can sit inside a docstring."""
    escaped = text.replace("\\", "\\\\").replace('"""', '\\"\\"\\"')
    return textwrap.fill(
        escaped,
        _WIDTH,
        initial_indent=" " * indent,
        subsequent_indent=" " * (indent + hanging),
        break_long_words=False,
        break_on_hyphens=False,
    )


def docstring(blocks: list[str], indent: int = 4) -> str:
    """Join laid-out blocks into a docstring. The first one shares the opening line."""
    body = "\n\n".join(blocks).strip()
    margin = " " * indent
    if "\n" not in body and not body.endswith('"') and len(body) <= _WIDTH - indent:
        return f'{margin}"""{body}"""'
    return f'{margin}"""{body}\n{margin}"""'
