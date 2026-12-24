"""An editable surface and everything it can be turned into."""

from __future__ import annotations

import copy
import dataclasses
import json
import re
from collections.abc import Mapping, Sequence

from ._element import Element
from ._issues import CompositionError, Issue, Unchecked
from ._json import copy_object, js_length
from ._look import Look, Page, Theme, look_document, read_look
from ._parse import read_composition
from ._project import a2ui_messages, declared_props, html, tags
from ._recipe_document import SCHEMA_VERSION, read_header, recipe_document
from ._tree import rewrite, settle, walk
from ._validate import find_issues, find_unchecked

_CONTROL = re.compile(r"[\x00-\x1f\x7f]")
_MAX_SURFACE_ID = 256


def element_document(element: Element) -> dict[str, object]:
    """Return an element in the composition format."""
    return {
        "id": element.id,
        "component": element.component,
        **({"slot": element.slot} if element.slot else {}),
        "props": copy_object(element.props, element.component),
        **(
            {"children": [element_document(child) for child in element.children]}
            if element.children
            else {}
        ),
    }


class Surface:
    """One composition and the id a host knows it by.

    Every element gets an id when it joins the surface, and keeps it. Editing
    never changes the id of an element that is already there.

    `theme` and `page` can be set at any time. `to_a2ui` sends the theme, and
    `to_recipe` saves both.
    """

    def __init__(
        self,
        surface_id: str,
        root: Element,
        *,
        theme: Theme | None = None,
        page: Page | None = None,
    ) -> None:
        if not 1 <= js_length(surface_id) <= _MAX_SURFACE_ID or _CONTROL.search(surface_id):
            raise ValueError("A surface id has 1 to 256 characters and no control characters.")
        self._id = surface_id
        self._root = settle(root)
        self.theme = copy.deepcopy(theme)
        self.page = copy.deepcopy(page)

    @classmethod
    def from_dict(cls, surface_id: str, composition: Mapping[str, object]) -> Surface:
        """Open a composition document, such as the result of `to_dict`.

        Raises `CompositionError` when the document is malformed or over the size limit.
        """
        return cls(surface_id, read_composition(composition))

    def __repr__(self) -> str:
        return f"Surface({self._id!r}, {len(self.elements())} elements)"

    @property
    def id(self) -> str:
        """The id the host knows this surface by."""
        return self._id

    @property
    def root(self) -> Element:
        """The top element."""
        return self._root

    def elements(self) -> tuple[Element, ...]:
        """Return every element, parent before children."""
        return tuple(walk(self._root))

    def element(self, element_id: str) -> Element:
        """Return the element with this id. Raises `KeyError` when there is none."""
        for element in walk(self._root):
            if element.id == element_id:
                return element
        known = ", ".join(str(element.id) for element in self.elements()[:10])
        raise KeyError(f'No element has id "{element_id}". Ids start with: {known}')

    def append(self, parent_id: str, element: Element) -> str:
        """Add an element as the last child of another, and return the id it was given."""
        self.element(parent_id)
        self._root = settle(
            rewrite(
                self._root,
                parent_id,
                lambda parent: dataclasses.replace(parent, children=(*parent.children, element)),
            )
        )
        return str(self.element(parent_id).children[-1].id)

    def update(self, element_id: str, props: Mapping[str, object]) -> None:
        """Set some props of one element, by their wire names such as `actionLabel`."""
        self.element(element_id)
        self._root = rewrite(
            self._root,
            element_id,
            lambda element: dataclasses.replace(element, props={**element.props, **props}),
        )

    def replace(self, element_id: str, element: Element) -> None:
        """Swap one element. The new one takes over the id and slot unless it sets its own."""
        self.element(element_id)
        self._root = settle(
            rewrite(
                self._root,
                element_id,
                lambda old: dataclasses.replace(
                    element, id=element.id or old.id, slot=element.slot or old.slot
                ),
            )
        )

    def remove(self, element_id: str) -> None:
        """Remove one element and everything inside it."""
        self.element(element_id)
        self._root = rewrite(self._root, element_id, lambda _: None)

    def issues(self) -> tuple[Issue, ...]:
        """Return every issue. Only one with severity "error" stops the surface rendering.

        An empty result means the props pass their JSON Schemas. See `unchecked`
        for the props a schema alone cannot settle.
        """
        found: list[Issue] = []
        self._read_look(found)
        return (*find_issues(self._root), *found)

    def unchecked(self) -> tuple[Unchecked, ...]:
        """Return each prop this SDK cannot fully check, such as "option values are unique"."""
        return tuple(find_unchecked(self._root))

    def _read_look(self, issues: list[Issue]) -> Look:
        return read_look(look_document(Look(self.theme, self.page)), issues)

    def _checked_root(self) -> Element:
        errors = [issue for issue in self.issues() if issue.severity == "error"]
        if errors:
            raise CompositionError(errors)
        return self._root

    def to_a2ui(self) -> list[dict[str, object]]:
        """Return the createSurface and updateComponents messages.

        Undeclared props are left out. Raises `CompositionError` when `issues`
        holds an error, as does every output below.
        """
        return a2ui_messages(self._id, self._checked_root(), self._read_look([]).theme)

    def to_jsonl(self) -> str:
        """Return the A2UI messages as JSON Lines, one message per line."""
        return "".join(
            f"{json.dumps(message, separators=(',', ':'))}\n" for message in self.to_a2ui()
        )

    def to_html(self) -> str:
        """Return the element structure. Set `data` on the elements as properties to finish it."""
        return html(self._checked_root())

    def data(self) -> dict[str, dict[str, object]]:
        """Return each element's props by id, for a host that renders `to_html`."""
        return {str(element.id): declared_props(element) for element in walk(self._checked_root())}

    def uses(self) -> list[str]:
        """Return the custom elements a host must register, such as `aui-badge`."""
        return tags(self._checked_root())

    def to_dict(self) -> dict[str, object]:
        """Return the composition document. This works on a surface that still has issues."""
        return element_document(self._root)

    def to_recipe(
        self, *, name: str, title: str, summary: str, category: str, when_to_use: Sequence[str]
    ) -> dict[str, object]:
        """Return a custom recipe document with this surface's theme and page details.

        It is ready for `json.dump`. The TypeScript SDK, the recipe builder and
        `load_recipe` all read it.
        """
        root = element_document(self._checked_root())
        issues: list[Issue] = []
        header = read_header(
            {
                "schemaVersion": SCHEMA_VERSION,
                "name": name,
                "title": title,
                "summary": summary,
                "category": category,
                "whenToUse": when_to_use,
            },
            issues,
        )
        if issues:
            raise CompositionError(issues)
        return recipe_document(header, self._read_look([]), root)


def surface(surface_id: str, root: Element) -> Surface:
    """Build a surface from its top element."""
    return Surface(surface_id, root)
