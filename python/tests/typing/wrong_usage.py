"""Wrong usage. The type checker must report each marked line, and no other."""

from agent_ui import components as ui
from agent_ui import surface

ui.Badge(label="New", state="ready", tone="green")  # expect: arg-type
ui.Badge(label="New", state="done")  # expect: arg-type
ui.Badge(state="ready")  # expect: call-arg
ui.Badge("New", state="ready")  # expect: call-arg
ui.Badge(label="New", state="ready", children=[])  # expect: call-arg
ui.Badge(label="New", state="ready", colour="red")  # expect: call-arg
ui.Badge(label="New", state="ready", slot="nowhere")  # expect: arg-type
ui.Accordion(items=[{"id": "a"}], open=[], state="ready")  # expect: typeddict-item
surface("s", "Badge")  # expect: arg-type
