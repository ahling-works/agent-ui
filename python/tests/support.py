"""What several tests need."""

import json
from pathlib import Path
from typing import Any

from agent_ui._catalog import read_data
from codegen.naming import parameters

TESTS = Path(__file__).resolve().parent
PYTHON_ROOT = TESTS.parent

CONFORMANCE: dict[str, Any] = json.loads(
    (TESTS / "fixtures/sdk-conformance.json").read_text(encoding="utf-8")
)
COMPONENTS: dict[str, dict[str, Any]] = {
    component["name"]: component for component in read_data("sdk-contract.json")["components"]
}


def arguments(component: str, props: dict[str, Any]) -> dict[str, Any]:
    """Return wire props as the keyword arguments of that component's function."""
    names = parameters(list(COMPONENTS[component]["propsSchema"]["properties"]))
    return {names[wire]: value for wire, value in props.items()}
