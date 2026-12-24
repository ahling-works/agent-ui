"""Type checks two samples against the installed package, so `py.typed` is proved too."""

import re
import subprocess
import sys
from pathlib import Path

from .support import TESTS

EXPECTED = re.compile(r"# expect: ([a-z-]+)$")
REPORTED = re.compile(r":(\d+): error: .*\[([a-z-]+)\]$")


def run_mypy(sample: str, tmp_path: Path) -> subprocess.CompletedProcess[str]:
    options = ["--strict", "--config-file=", f"--cache-dir={tmp_path}", "--no-error-summary"]
    return subprocess.run(
        [sys.executable, "-m", "mypy", *options, str(TESTS / "typing" / sample)],
        capture_output=True,
        text=True,
        cwd=tmp_path,
        check=False,
    )


def test_correct_usage_passes(tmp_path: Path) -> None:
    result = run_mypy("usage.py", tmp_path)
    assert (result.returncode, result.stdout) == (0, "")


def test_wrong_usage_fails_on_exactly_the_marked_lines(tmp_path: Path) -> None:
    source = (TESTS / "typing/wrong_usage.py").read_text()
    expected = {
        (number, match.group(1))
        for number, line in enumerate(source.splitlines(), start=1)
        if (match := EXPECTED.search(line))
    }
    result = run_mypy("wrong_usage.py", tmp_path)
    reported = [REPORTED.search(line) for line in result.stdout.splitlines()]
    assert result.returncode == 1
    assert {(int(m.group(1)), m.group(2)) for m in reported if m} == expected, result.stdout
