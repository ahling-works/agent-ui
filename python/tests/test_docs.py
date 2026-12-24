"""Runs the published examples as written."""

import re
from pathlib import Path

import pytest

from .support import PYTHON_ROOT

PAGES = [PYTHON_ROOT / "README.md", PYTHON_ROOT.parent / "docs/agents/python-sdk.md"]
EXAMPLE = re.compile(r"^```python\n(.*?)^```$", re.DOTALL | re.MULTILINE)


@pytest.mark.parametrize("page", PAGES, ids=lambda page: page.name)
def test_every_python_example_runs(
    page: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    if not page.exists():
        pytest.skip("the guide is not part of the source distribution")
    monkeypatch.chdir(tmp_path)
    examples = EXAMPLE.findall(page.read_text(encoding="utf-8"))
    assert examples
    # One namespace, because a later example on a page continues from an earlier one.
    namespace: dict[str, object] = {}
    for example in examples:
        exec(compile(example, page.name, "exec"), namespace)
    assert capsys.readouterr().out
