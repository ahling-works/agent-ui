# Host adapters

Read this if a surface renders inside a host that has its own theme — an A2UI
renderer or an MCP Apps (Model Context Protocol Apps) host — and you want the
components to look native there. An adapter is a small stylesheet that maps the
host's own CSS variables onto `--aui-*` tokens, so the component layer keeps
reading exactly the tokens it always reads and never learns which host it is
in.

## Loading and scoping

Adapters are separate exports and load after `root.css`:

```ts
import '@ahling_dev/agent-ui-tokens/root.css';
import '@ahling_dev/agent-ui-tokens/adapters/a2ui.css';
import '@ahling_dev/agent-ui-tokens/adapters/mcp-apps.css';
```

Each is scoped to a `data-host` attribute and to that attribute combined with
`[data-theme]`, so a themed subtree re-resolves rather than inheriting a value
computed further up. The built widget document sets `data-host="mcp-apps"` on
`aui-surface-shell`; without that attribute the adapter's selector matches
nothing.

Adapters are **unlayered**, deliberately, while `root.css` and the component
stylesheets are not. Unlayered CSS wins over every cascade layer, so an adapter
beats the token layer whichever order the two stylesheets are loaded in — the
import order above is documentation, not a requirement, and no consumer needs a
load-order trick or `!important` to make a host's variables apply. A guard fails
the gate if an adapter ever gains an `@layer`; see
[Cascade layers](layers.md).

## The rules a guard enforces

[`tools/guards/adapters.test.ts`](../../tools/guards/adapters.test.ts) reads
both stylesheets and fails the gate on any of these:

| Rule | Why |
|---|---|
| An adapter declares only `--aui-*` names. | An adapter that declares its own property is inventing vocabulary outside the contract. |
| Every mapping is `--aui-x: var(--host-y, <fallback>)`. | Hosts may pass some variables and not others; a token's definition must never come only from a host. |
| The fallback is the contract's own value: `TOKEN_DEFAULTS`, or for a color `light-dark()` of the light theme's value and that default. | A truncated fallback — a font stack cut to its first family — degrades to something the contract never chose. |
| A token whose default carries `--aui-density` or `--aui-text-scale` keeps that multiplier in the mapped value. | Otherwise the personalization axis silently stops applying under that host. |
| The selector reaches `[data-theme]` or `[data-host]`, not `:root` alone. | Custom-property `var()` references resolve where they are declared. |

The multiplier check is a presence check only: it proves the multiplier is
referenced, not that the arithmetic is right. Tokens whose contract default
itself contains `var()` are skipped by the fallback-drift check for the same
reason — the correct mapping wraps the host value in the same `calc()` rather
than repeating the contract string.

## A2UI adapter

A2UI v1.0 removed styling from the protocol and defers to the target
framework's theme, so this adapter exists for v0.9 renderers and for hosts that
still emit `--a2ui-*`.

| Host variable | Token | Note |
|---|---|---|
| `--a2ui-color-primary` | `--aui-color-primary` | The fallback is the light/dark theme pair, not the base default. |
| `--a2ui-color-on-primary` | `--aui-color-on-primary` | |
| `--a2ui-color-primary-text` | `--aui-color-primary-text` | Never falls back to raw primary — a background colour is not a safe text colour. |
| `--a2ui-focus-ring` | `--aui-focus-ring` | Same rule; a guard asserts neither reads `--a2ui-color-primary`. |
| `--a2ui-color-surface` | `--aui-surface-base` | |
| `--a2ui-color-surface-container` | `--aui-surface-raised` | |
| `--a2ui-color-on-surface` | `--aui-text` | |
| `--a2ui-color-border` | `--aui-line-subtle` | |
| `--a2ui-button-border-radius` | `--aui-radius-md` | |
| `--a2ui-spacing-m` | `--aui-space-4` | Wrapped in `calc(… * var(--aui-density, 1))` so density still applies. |

## MCP Apps adapter

Host variable names here are the standardized `McpUiStyleVariableKey` set from
the MCP Apps 2026-01-26 spec. The complete set is checked in at
[`fixtures/mcp-apps/style-variable-keys.json`](../../fixtures/mcp-apps/style-variable-keys.json),
copied verbatim from the spec rather than re-derived by a regex, and the guard
fails if the adapter reads a name outside it. A host therefore cannot reach a
token through an unstandardized key.

| Host variable | Token | Note |
|---|---|---|
| `--color-background-primary`, `-secondary` | `--aui-surface-base` and `-sunken`, `-raised` | Turned round for a host that sends its lightest dark background as primary. See [Theming under a host](../mcp-apps/theming.md#hosts-whose-scales-run-the-other-way). |
| `--color-text-primary`, `-secondary`, `-tertiary` | `--aui-text`, `-soft`, `-muted` | |
| `--color-border-tertiary`, `-primary`, `-secondary` | `--aui-line-hairline`, `-subtle`, `-strong` | Turned round for a host whose primary border is its strongest. See [Theming under a host](../mcp-apps/theming.md#hosts-whose-scales-run-the-other-way). |
| `--color-ring-primary` | `--aui-focus-ring` | |
| `--color-text-{success,danger,info}` | `--aui-color-{success,danger,info}` | Components paint these as words, icons and borders, which a host's background tints are too pale for. |
| `--color-border-warning` | `--aui-color-warning` | A dot, a border or a fill, never words. |
| `--color-background-{success,danger,info}` | `--aui-palette-contrast` | The words on a solid status fill. |
| `--color-text-warning` | `--aui-color-warning-text` | The one contract token with its own text role. |
| `--font-sans`, `--font-mono` | `--aui-font-sans`, `--aui-font-mono` | Full fallback stacks preserved. |
| `--font-sans` | `--aui-font-display` | No `--font-display` in the MCP Apps standardized set, so this reuses the host's `--font-sans`, same as above. |
| `--font-weight-normal`, `-medium`, `-semibold` | `--aui-weight-regular`, `-medium`, `-strong` | |
| `--font-text-xs\|sm\|md\|lg-size` | `--aui-fs-eyebrow\|caption\|body\|title` | Wrapped in `calc(… * var(--aui-text-scale, 1))`. |
| `--font-heading-xl\|2xl\|3xl-size` | `--aui-fs-title-lg\|heading\|display` | None grows past the kit's own size: a widget is embedded chrome, not a page. |
| `--border-radius-sm\|md\|lg` | `--aui-radius-sm\|md\|lg` | |
| `--border-width-regular` | `--aui-border-width-hairline` | |
| `--shadow-sm\|md\|lg` | `--aui-shadow-sm\|md\|lg` | |

Host fonts declared in `styles.css.fonts` are not a token concern. The embedded
widget injects them at document level, because `@font-face` does not cross a
shadow boundary.

## Related

- [The cascade](cascade.md) — why the scoping selector matters.
- [Cascade layers](layers.md) — why the adapters stay unlayered.
- [Personalization](personalization.md) — the axes the multiplier rule protects.
- [MCP Apps theming](../mcp-apps/theming.md) — how a host's style variables reach the adapter.
- [A2UI](../a2ui/README.md) — the declarative delivery mode.
