#!/usr/bin/env bash
# Runs the tests against the wheel in dist/, on the Python version given.
set -euo pipefail
cd "$(dirname "$0")"

version="${1:?usage: test-wheel.sh <python version>}"
wheels=(dist/*.whl)
if [[ ${#wheels[@]} -ne 1 || ! -f "${wheels[0]}" ]]; then
  echo "dist/ must hold exactly one wheel. Run: rm -rf dist && uv build" >&2
  exit 1
fi

# The locked test tools without the project, so only the wheel provides agent_ui.
export UV_PROJECT_ENVIRONMENT=".venv-wheel-$version"
uv sync --locked --no-install-project --python "$version"
uv pip install --python "$UV_PROJECT_ENVIRONMENT" --reinstall --no-deps "${wheels[0]}"
python="$UV_PROJECT_ENVIRONMENT/bin/python"
"$python" -c 'import agent_ui; assert "site-packages" in agent_ui.__file__, agent_ui.__file__'
"$python" -m pytest
