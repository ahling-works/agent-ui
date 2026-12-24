# Editor controls

The editor example combines individually usable controls into a document action row and a formatting toolbar.

| Piece | Catalog primitive or host responsibility |
| --- | --- |
| Save | `Button` with a visible label and primary tone. The host owns the draft and the save result. |
| Back | `Button` with `iconOnly`, a static icon, and an accessible name. A missing or invalid icon leaves the text label visible. The host owns navigation and returning focus. |
| Bold and Italic | Independent `Button` toggles with `pressed`. The host applies the formatting and updates the pressed states. |
| Formatting group | `Toolbar`. It wraps a row of buttons or arranges a vertical rail. Arrow keys move focus on its axis, and Home and End move to the ends. Tab leaves the group. Unavailable buttons are skipped. |
| Paragraph style | `Select`. Place it beside the toolbar so the native select keeps its arrow keys. |
| Group boundary | `Separator` when a visible rule helps distinguish the actions. |
| More | `Button` with `expanded` and a host-owned panel. Use `Menu` when an overlay of commands is the right interaction. |
| Try an example | `Disclosure`. Its native summary opens optional inline content and preserves that content between toggles. |
| Desktop and Phone | An exclusive `ChoiceRow` or `RadioGroup`. Use `Tabs` when each choice opens a separate tab panel. |
| Rewrite | A contextual `Button`. The host can show it as busy while it prepares a draft and display the result for review. |
| Guide for an unfamiliar icon | `Tooltip` adds supporting text. Give the button its own accessible name. |
| Document title and text | Use the host's text fields or editor. Keep its navigation keys local to the editing surface. |
| Save feedback | A visible status message that the host updates after it saves. |

Project the kit's buttons as direct children of `Toolbar`. The toolbar owns their Tab stops and leaves activation, pressed state, and permission checks with the individual control and host. Place dropdowns, text fields, and other controls with their own arrow-key interaction beside the toolbar.

`Disclosure` can start open or closed. A person opening it emits `aui-disclosure-toggled` with the current `open` value. Set the `open` property to change it from the host.

Build the [local example](../../examples/editor-controls/index.html) after installing the workspace dependencies.

```sh
pnpm build:packages
node examples/editor-controls/build.mjs
```

Open `examples/editor-controls/dist/index.html`. Try the sample draft, switch paragraph style, use the formatting buttons with a keyboard, and save and reopen the draft. The example stores its draft in the current page session.
