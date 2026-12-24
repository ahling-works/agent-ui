"""Works out every generated file from a core build."""

import json
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

from .components import HEADER, component_module, package_module
from .naming import snake

PYTHON_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = PYTHON_ROOT.parent
DEFAULT_CORE = REPO_ROOT / "packages/core/dist"

COMPONENTS = "src/agent_ui/components"
_RECIPE_KEYS = (
    "name",
    "title",
    "summary",
    "group",
    "category",
    "states",
    "whenToUse",
    "alternatives",
    "uses",
)

# A path relative to `python/`, and what belongs there.
Outputs = dict[str, bytes]


def _constants(contract: dict[str, Any]) -> str:
    slots = ", ".join(map(repr, contract["namedSlots"]))
    return "\n".join(
        [
            HEADER,
            "from typing import Literal",
            "",
            f'__version__ = "{contract["packageVersion"]}"',
            "",
            f"NamedSlot = Literal[{slots}]",
            '"""A named place inside a parent element."""',
            "",
        ]
    )


def _recipes(shipped: dict[str, Any], conformance: dict[str, Any]) -> bytes:
    """Keep what the SDK reads, with each variant as the composition core already derived."""
    trees = {case["name"]: case["root"] for case in conformance["accepted"]}
    recipes = [
        {
            **{key: recipe[key] for key in _RECIPE_KEYS if key in recipe},
            "variants": [
                {
                    "name": variant["name"],
                    **({"fit": variant["fit"]} if "fit" in variant else {}),
                    "root": trees[f"{recipe['name']}/{variant['name']}"],
                }
                for variant in recipe["variants"]
            ],
        }
        for recipe in shipped["recipes"]
    ]
    document = {"packageVersion": shipped["packageVersion"], "recipes": recipes}
    return (json.dumps(document, ensure_ascii=False, separators=(",", ":")) + "\n").encode()


def _formatted(sources: dict[str, str]) -> Outputs:
    """Format in a scratch directory, so `--check` never touches the checkout."""
    config = ["--quiet", "--config", str(PYTHON_ROOT / "pyproject.toml")]
    ruff = [sys.executable, "-m", "ruff"]
    with tempfile.TemporaryDirectory() as scratch:
        root = Path(scratch)
        for path, source in sources.items():
            (root / path).parent.mkdir(parents=True, exist_ok=True)
            (root / path).write_text(source, encoding="utf-8")
        subprocess.run([*ruff, "check", *config, "--select", "I", "--fix", scratch], check=True)
        subprocess.run([*ruff, "format", *config, scratch], check=True)
        return {path: (root / path).read_bytes() for path in sources}


def build_outputs(core: Path) -> Outputs:
    """Return every generated file for the core build in `core`."""
    contract_bytes = (core / "sdk-contract.json").read_bytes()
    conformance_bytes = (core / "sdk-conformance.json").read_bytes()
    contract = json.loads(contract_bytes)
    components = contract["components"]
    sources = {
        "src/agent_ui/_generated.py": _constants(contract),
        f"{COMPONENTS}/__init__.py": package_module(components),
        **{f"{COMPONENTS}/{snake(c['name'])}.py": component_module(c) for c in components},
    }
    shipped = json.loads((core / "recipes.json").read_bytes())
    return {
        **_formatted(sources),
        "src/agent_ui/data/sdk-contract.json": contract_bytes,
        "src/agent_ui/data/recipes.json": _recipes(shipped, json.loads(conformance_bytes)),
        "tests/fixtures/sdk-conformance.json": conformance_bytes,
        "LICENSE": (REPO_ROOT / "LICENSE").read_bytes(),
        "NOTICE": (REPO_ROOT / "NOTICE").read_bytes(),
    }


def stale_modules(outputs: Outputs) -> list[str]:
    """Return component modules whose catalog entry no longer exists."""
    present = (PYTHON_ROOT / COMPONENTS).glob("*.py")
    return sorted(
        path for path in (f"{COMPONENTS}/{file.name}" for file in present) if path not in outputs
    )
