# Theming under a host

A widget looks like the host it is embedded in, not like a Agent UI Kit page. The
host sends its theme and style variables in host context; the widget applies
them to the surface; the tokens adapter maps them to `--aui-*` tokens with
the Agent UI Kit value as fallback. Component CSS never learns any of this.

## What the widget applies

| Host context field | Applied as |
|---|---|
| `theme` | `data-theme="light\|dark"` on `aui-surface-shell`. |
| `styles.variables` | Inline custom properties on the shell. Only names matching `--[a-z0-9-]{1,128}` pass the parser; every other key is dropped. The wire replaces the set wholesale, so a variable the host stops sending is removed, never left stale. |
| `styles.css.fonts` | One owned `<style data-aui-host-fonts>` in the document head, replaced in place. `@font-face` does not cross a shadow boundary, so this is the only level it can live at. |
| `displayMode` | The `display-mode` attribute, which the shell reflects as `data-display-mode`. |
| `safeAreaInsets` | Inline padding on the shell, only in `fullscreen` and `pip`; inline is laid out by the host page around the frame. |
| `containerDimensions` | `height`/`width` on the root element when fixed, `max-*` when bounded, nothing when omitted. |
| `deviceCapabilities.touch`, `.hover` | `data-touch`, `data-hover` on the shell. |

The full field list is on [Host context](host-context.md).

## The adapter

`@ahling_dev/agent-ui-tokens/adapters/mcp-apps.css` is scoped to
`[data-host='mcp-apps']`, which the built document sets on the shell, and
reads only the spec's standardized `McpUiStyleVariableKey` names. The
complete name set is checked in at `fixtures/mcp-apps/style-variable-keys.json`
and the adapters guard fails if the stylesheet reads outside it. Every
mapping carries the contract's own fallback, so a host that passes some
variables and not others degrades to the Agent UI Kit value rather than to
nothing. A color falls back to a `light-dark()` pair: the light theme's value
in a light host, and the `TOKEN_DEFAULTS` value in a dark one.

| Host variable (spec) | `--aui-*` token | Note |
|---|---|---|
| `--color-background-primary`, `-secondary` | `--aui-surface-base` and `-sunken`, `-raised` | Turned round for a host that sends its lightest dark background as primary. See [Hosts whose scales run the other way](#hosts-whose-scales-run-the-other-way). |
| `--color-text-primary`, `-secondary`, `-tertiary` | `--aui-text`, `-soft`, `-muted` | |
| `--color-border-tertiary`, `-primary`, `-secondary` | `--aui-line-hairline`, `-subtle`, `-strong` | Turned round for a host whose primary border is its strongest. See [Hosts whose scales run the other way](#hosts-whose-scales-run-the-other-way). |
| `--color-ring-primary` | `--aui-focus-ring` | |
| `--color-text-{success,danger,info}` | `--aui-color-{success,danger,info}` | Components paint these as words, icons and borders, which a host's background tints are too pale for. |
| `--color-border-warning`, `--color-text-warning` | `--aui-color-warning`, `--aui-color-warning-text` | Warning is the one status with a separate color for words. |
| `--color-background-{success,danger,info}` | `--aui-palette-contrast` | The words on a solid status fill. |
| `--font-sans`, `--font-mono` | `--aui-font-sans`, `--aui-font-mono` | Full fallback stacks preserved. |
| `--font-weight-normal`, `-medium`, `-semibold` | `--aui-weight-regular`, `-medium`, `-strong` | |
| `--font-text-xs\|sm\|md\|lg-size` | `--aui-fs-eyebrow\|caption\|body\|title` | Wrapped in `calc(… * var(--aui-text-scale, 1))` so the personalization axis keeps applying under a host. |
| `--font-heading-xl\|2xl\|3xl-size` | `--aui-fs-title-lg\|heading\|display` | Same multiplier. None grows past the kit's own size, because a widget is embedded chrome, not a page. The lower heading steps are no larger than body text in Claude. |
| `--border-radius-sm\|md\|lg` | `--aui-radius-sm\|md\|lg` | |
| `--border-width-regular` | `--aui-border-width-hairline` | |
| `--shadow-sm\|md\|lg` | `--aui-shadow-sm\|md\|lg` | |

## Hosts whose scales run the other way

The spec names a primary, secondary and tertiary background and border and gives
them no order. The spec's reference host makes primary the page and secondary a
step lighter in the dark, with secondary its stronger border. Claude's dark theme
makes primary its lightest background, and in both themes its primary border is
the strongest.

The widget measures the order from the values in `styles.variables` and marks
the shell. The adapter reads the marks:

| Attribute on the shell | Set when | What changes |
|---|---|---|
| `data-host-surfaces="primary-lightest"` | In a dark theme, the primary background is lighter than the secondary | The page takes the tertiary background, or the secondary when the host sends no tertiary. A card takes the primary, and an input the secondary. |
| `data-host-lines="primary-strongest"` | The primary border stands out more than the secondary | A card's edge takes the tertiary border, and an input's the primary. |

It reads hex and `rgb()` values, alone or in `light-dark()`. For any other
notation, a see-through background, or a value the host leaves out, the
reference order stays. A
page that loads the adapter without the widget sets the attributes itself.

## What the host fixtures prove (U-100)

`packages/mcp-apps/src/host-style-variables.fixture.test.ts` is manifest-driven
over the three fixtures below: for each, it proves `styles.variables` survives
parsing of both the `ui/initialize` result and a `ui/notifications/host-context-changed`
notification, that `McpAppBridge.hostContext.styles.variables` reflects the
merged current values afterward (including a wholesale-replace override), and
cross-checks every variable name each fixture sends against this adapter.

Every variable a fixture sends is either mapped by the table above or listed in
that test's `KEEP_LIST` with the reason it is not, such as a line height, which
follows `--aui-leading-*`. Every variable the adapter reads is one a fixture
sends or a name in `fixtures/mcp-apps/style-variable-keys.json`, the spec's own
`McpUiStyleVariableKey` union.

`tools/guards/adapters.test.ts` also resolves the adapter for each host. In the
dark a card has to be lighter than the page and an input darker than the card,
also for a host that sends one background or none. Under Claude, the lines and
the type scale have to be in order, up to the headline number.

## What a host cannot do

A host cannot reach past the token layer. Style variables become custom
properties and nothing else, so `display`, `position` or any other
property name is dropped at the parser. A host that sends no variables at all
gets the Agent UI Kit theme for the `data-theme` it declared.

## Three host fixtures, one recorded

`fixtures/mcp-apps/` holds a host context for each host, parsed by the test
suite on every gate. Only a recorded one shows how a widget looks there:

| Fixture | Host | Where the values come from |
|---|---|---|
| `claude-desktop-host-context.json` | Claude Desktop | Recorded from the app |
| `openai-host-context.json` | ChatGPT | Written from its public documentation, not recorded |
| `installer-host-context.json` | Desktop host | Written for the tests |

## Related

- [Host context](host-context.md) — every field, not only the visual ones.
- [Tokens: adapters](../tokens/adapters.md) — the adapter pattern for every host, not only this one.
- [Security](security.md#style-variables) — why the name filter exists.
