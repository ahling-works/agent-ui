"""The generated functions against the contract they came from."""

import inspect
from collections.abc import Callable
from typing import cast

import pytest

from agent_ui import components
from agent_ui._schema_messages import SUPPORTED_KEYWORDS

from .support import COMPONENTS, arguments

# Keywords that describe a schema without ever failing a value.
ANNOTATIONS = {"default", "description", "items", "properties"}


def keywords(schema: object, names_props: bool = False) -> set[str]:
    if isinstance(schema, list):
        return {found for item in schema for found in keywords(item)}
    if not isinstance(schema, dict):
        return set()
    own = set() if names_props else set(schema)
    return own | {
        found for key, value in schema.items() for found in keywords(value, key == "properties")
    }


def test_there_is_one_function_per_entry() -> None:
    assert set(components.__all__) == set(COMPONENTS)


@pytest.mark.parametrize("name", COMPONENTS)
def test_a_function_sends_the_wire_props_it_is_named_for(name: str) -> None:
    entry = COMPONENTS[name]
    function = getattr(components, name)
    element = function(**arguments(name, entry["preview"]), id="example", slot="actions")
    assert (element.component, element.id, element.slot) == (name, "example", "actions")
    assert element.props == {
        key: value
        for key, value in entry["preview"].items()
        if value is not None or key in entry["propsSchema"]["required"]
    }


@pytest.mark.parametrize("name", COMPONENTS)
def test_a_signature_says_what_is_required_and_who_takes_children(name: str) -> None:
    entry = COMPONENTS[name]
    signature = inspect.signature(getattr(components, name)).parameters
    required = {key for key, value in signature.items() if value.default is inspect.Parameter.empty}
    assert required == set(arguments(name, dict.fromkeys(entry["propsSchema"].get("required", []))))
    assert ("children" in signature) == entry["acceptsChildren"]
    assert all(value.kind is inspect.Parameter.KEYWORD_ONLY for value in signature.values())


def test_none_leaves_an_optional_prop_out() -> None:
    assert components.Badge(label="New", state="ready", tone=None).props == {
        "label": "New",
        "state": "ready",
    }


def test_every_schema_keyword_in_the_contract_is_one_the_sdk_runs() -> None:
    used = keywords([entry["propsSchema"] for entry in COMPONENTS.values()])
    assert used <= SUPPORTED_KEYWORDS | ANNOTATIONS


def test_progress_gauge_requires_label_value_and_max() -> None:
    with pytest.raises(TypeError):
        cast(Callable[..., object], components.ProgressGauge)(state="ready")
