"""Turns a valid composition into HTML and A2UI messages."""

from __future__ import annotations

from ._catalog import Entry, contract
from ._element import Element
from ._json import copy_object
from ._look import Theme
from ._tree import walk


def _entry(element: Element) -> Entry:
    return contract().entries[element.component]


def declared_props(element: Element) -> dict[str, object]:
    """Return a copy of the props the entry declares.

    An A2UI runtime rejects a whole message for one undeclared prop. One named
    `id` or `children` would also overwrite the structure around it.
    """
    declared = _entry(element).props_schema["properties"]
    kept = {name: value for name, value in element.props.items() if name in declared}
    return copy_object(kept, element.component)


def html(element: Element, indent: str = "") -> str:
    """Return the element structure. Ids and slots only: props are never attributes."""
    tag = _entry(element).tag
    slot = f' slot="{element.slot}"' if element.slot else ""
    opening = f'{indent}<{tag} id="{element.id}"{slot}>'
    if not element.children:
        return f"{opening}</{tag}>"
    children = [html(child, f"{indent}  ") for child in element.children]
    return "\n".join([opening, *children, f"{indent}</{tag}>"])


def tags(root: Element) -> list[str]:
    """Return each custom element the tree uses, sorted."""
    return sorted({_entry(element).tag for element in walk(root)})


def _wire_component(element: Element) -> dict[str, object]:
    children: dict[str, list[str]] = {}
    for child in element.children:
        children.setdefault(child.slot or "children", []).append(child.id or "")
    # The default slot goes first, as the TypeScript projection writes it.
    ordered = {"children": children.pop("children")} if "children" in children else {}
    return {
        "id": element.id,
        "component": element.component,
        **declared_props(element),
        **ordered,
        **children,
    }


def a2ui_messages(
    surface_id: str, root: Element, theme: Theme | None = None
) -> list[dict[str, object]]:
    """Return the createSurface and updateComponents messages."""
    version, catalog_id = contract().a2ui_version, contract().catalog_id
    components = [_wire_component(element) for element in walk(root)]
    return [
        {
            "version": version,
            "createSurface": {
                "surfaceId": surface_id,
                "catalogId": catalog_id,
                **({} if theme is None else {"theme": theme}),
            },
        },
        {
            "version": version,
            "updateComponents": {"surfaceId": surface_id, "components": components},
        },
    ]
