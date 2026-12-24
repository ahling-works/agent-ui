"""Regenerates the Python SDK from a core build, or checks that it is current."""

import argparse
import sys
from pathlib import Path

from .outputs import DEFAULT_CORE, PYTHON_ROOT, Outputs, build_outputs, stale_modules


def _drift(outputs: Outputs) -> list[str]:
    changed = []
    for path, content in outputs.items():
        target = PYTHON_ROOT / path
        if not target.exists():
            changed.append(f"missing  {path}")
        elif target.read_bytes() != content:
            changed.append(f"changed  {path}")
    return changed + [f"stale    {path}" for path in stale_modules(outputs)]


def _write(outputs: Outputs) -> None:
    for path in stale_modules(outputs):
        (PYTHON_ROOT / path).unlink()
    for path, content in outputs.items():
        target = PYTHON_ROOT / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m codegen", description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail on drift instead of writing")
    parser.add_argument("--core", type=Path, default=DEFAULT_CORE, help="a built core dist")
    options = parser.parse_args()
    if not (options.core / "sdk-contract.json").exists():
        print(f"No core build in {options.core}. Run `pnpm build:packages` first.", file=sys.stderr)
        return 2

    outputs = build_outputs(options.core)
    drift = _drift(outputs)
    if options.check and drift:
        print("\n".join(drift), file=sys.stderr)
        print("\nThe Python SDK is out of date. Run `uv run python -m codegen`.", file=sys.stderr)
        return 1
    if not options.check:
        _write(outputs)
    print(f"{len(outputs)} generated files, {len(drift)} updated.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
