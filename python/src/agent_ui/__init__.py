"""Build, validate and send Agent UI surfaces from Python.

from agent_ui import components as ui, surface

s = surface("release-1", ui.Stack(state="ready", children=[
ui.Badge(label="Ready to ship", state="ready"),
]))
s.issues()
s.to_a2ui()
"""

from . import components, recipes
from ._custom_recipe import CustomRecipe, load_recipe
from ._element import Element
from ._generated import NamedSlot, __version__
from ._issues import CompositionError, Issue, IssueCode, Unchecked
from ._look import Page, Theme
from ._surface import Surface, surface

__all__ = [
    "CompositionError",
    "CustomRecipe",
    "Element",
    "Issue",
    "IssueCode",
    "NamedSlot",
    "Page",
    "Surface",
    "Theme",
    "Unchecked",
    "__version__",
    "components",
    "load_recipe",
    "recipes",
    "surface",
]
