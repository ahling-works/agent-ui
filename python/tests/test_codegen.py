"""The generator's naming rule, and the drift check that keeps generated files honest."""

import json
import shutil
from pathlib import Path
from typing import Any

import pytest

from codegen.__main__ import _drift
from codegen.naming import parameter, parameters
from codegen.outputs import build_outputs

from .support import PYTHON_ROOT


@pytest.mark.parametrize(
    ("prop", "name"),
    [
        ("label", "label"),
        ("actionLabel", "action_label"),
        ("minWidthPx", "min_width_px"),
        ("baseURLPath", "base_url_path"),
        ("aria-label", "aria_label"),
        ("class", "class_"),
        ("from", "from_"),
        ("id", "id_"),
        ("slot", "slot_"),
        ("children", "children_"),
    ],
)
def test_one_spelling_rule(prop: str, name: str) -> None:
    assert parameter(prop) == name


def test_two_props_cannot_share_a_name() -> None:
    with pytest.raises(ValueError, match="both spelled"):
        parameters(["actionLabel", "action_label"])


@pytest.fixture
def core(tmp_path: Path) -> Path:
    """Stand in for a core build. The bundled files hold everything the generator reads."""
    data = PYTHON_ROOT / "src/agent_ui/data"
    for file in (data / "sdk-contract.json", data / "recipes.json"):
        shutil.copy(file, tmp_path)
    shutil.copy(PYTHON_ROOT / "tests/fixtures/sdk-conformance.json", tmp_path)
    return tmp_path


def change_contract(core: Path, change: Any) -> None:
    file = core / "sdk-contract.json"
    contract = json.loads(file.read_text(encoding="utf-8"))
    change(contract["components"])
    file.write_text(json.dumps(contract), encoding="utf-8")


def drift(core: Path) -> list[str]:
    return [line.split()[-1] for line in _drift(build_outputs(core))]


@pytest.fixture(autouse=True)
def _needs_repository() -> None:
    if not (PYTHON_ROOT.parent / "LICENSE").exists():
        pytest.skip("the generator runs in the repository")


def test_the_checkout_matches_its_own_data(core: Path) -> None:
    assert drift(core) == []


def test_a_new_enum_value_is_drift(core: Path) -> None:
    def add_tone(components: list[dict[str, Any]]) -> None:
        badge = next(component for component in components if component["name"] == "Badge")
        badge["propsSchema"]["properties"]["tone"]["enum"].append("brand")

    change_contract(core, add_tone)
    assert drift(core) == [
        "src/agent_ui/components/badge.py",
        "src/agent_ui/data/sdk-contract.json",
    ]


def test_a_removed_entry_leaves_a_stale_module(core: Path) -> None:
    change_contract(core, lambda components: components.pop(0))
    assert "src/agent_ui/components/access_review.py" in drift(core)
