# `@ahling_dev/agent-ui-tokens`

Coordinated design-token, contrast, and personalization contracts shared by
every Agent UI Kit delivery mode.

## Install

Install the coordinated packages at the same version:

```sh
npm install @ahling_dev/agent-ui-tokens@0.14.0 @ahling_dev/agent-ui-core@0.14.0 @ahling_dev/agent-ui-mcp-apps@0.14.0 @ahling_dev/agent-ui-ag-ui@0.14.0 @ahling_dev/agent-ui-a2ui@0.14.0
```

## Quick start

Import the root cascade once at the agent-surface boundary:

```ts
import '@ahling_dev/agent-ui-tokens/root.css';
```

```html
<section class="aui-ui-root">...</section>
```

Override only public `--aui-*` properties on that boundary. The A2UI and MCP
Apps adapter stylesheets are separate exports for hosts that need them:

```ts
import '@ahling_dev/agent-ui-tokens/adapters/a2ui.css';
import '@ahling_dev/agent-ui-tokens/adapters/mcp-apps.css';
```

The MCP Apps adapter is scoped to `[data-host='mcp-apps']`, which the built
widget document sets on `aui-surface-shell`, and reads only the spec's
standardized `McpUiStyleVariableKey` names. Every mapping carries the
contract's own fallback, byte-identical to `TOKEN_DEFAULTS`, so a host that
passes some variables and not others degrades to the Agent UI Kit value rather than
to nothing. The mapping table and how each host-context field reaches the
cascade are in
[`docs/mcp-apps/theming.md`](https://github.com/ahling-works/agent-ui/blob/main/docs/mcp-apps/theming.md);
the adapter pattern itself is in
[`docs/tokens/adapters.md`](https://github.com/ahling-works/agent-ui/blob/main/docs/tokens/adapters.md).

## Contrast

`contrastRatio()` is the WCAG 2.1 relative-luminance ratio; the package ships
two thresholds over it, and using the wrong one is how a boundary ends up
unmeasured.

| Predicate | Floor | What it governs |
|---|---|---|
| `meetsAA(a, b)` | 4.5:1 | body TEXT — WCAG 1.4.3 |
| `meetsNonTextAA(a, b)` | 3:1 | UI boundaries and graphical objects — WCAG 1.4.11 |

A translucent value has no ratio of its own. `compositeOver(paint, ground,
alpha)` flattens it against the surface behind it first — the same channel
interpolation `mixHex()` performs for `color-mix(in srgb, …)`, so a
`rgba(…)` border and a `color-mix(…, transparent)` border are measured by one
model rather than two.

## The boundary ladder

Three line rungs, and only two of them are boundaries. 1.4.11 governs what is
needed to *identify* a control, and exempts ornament, so the two jobs get two
tokens:

| Token | Role | Floor |
|---|---|---|
| `--aui-line-hairline` | ornament — a rule between rows, a gridline | exempt, and held BELOW 3:1 so the rung stays real |
| `--aui-line-subtle` | the control boundary — an input's edge, a card's edge | ≥ 3:1 |
| `--aui-line-strong` | emphasis; `--aui-shadow-ring` resolves through it | ≥ `-subtle` |

`--aui-palette-border` is derived from the palette's own `fg` (the legible
text weight of the role) rather than from its fill, because a fill is judged
as an area against itself and no weight of one reaches 3:1 as a line.

Every rung is measured — in every theme, over both surfaces and over each of
them under `--aui-surface-soft` and `--aui-surface-strong` — by
`tools/guards/non-text-contrast.test.ts` (the declared values) and
`tools/visual/non-text-contrast.spec.ts` (the borders a browser actually
paints). **axe-core ships no `non-text-contrast` rule**, so neither half is
redundant with the axe sweep; see `tools/visual/layout-rules.ts`.

## The type ramp

Seven rungs, each with a heading level it belongs to. `--aui-fs-display` is a
numeric readout, not a heading.

| Rung | Use |
|---|---|
| `--aui-fs-display` | a figure — a stat tile's number |
| `--aui-fs-heading` | the page title |
| `--aui-fs-title-lg` | a section title inside a page |
| `--aui-fs-title` | a card / dialog / drawer / panel title |
| `--aui-fs-body` | body copy; a sub-heading at `--aui-weight-strong` |
| `--aui-fs-caption` | supporting copy |
| `--aui-fs-eyebrow` | the kicker above a heading |

Leading (`--aui-leading-tight|snug|normal|relaxed`) and tracking
(`--aui-tracking-tight|normal|wide|eyebrow`) are pinned per rung: `tight`
leading and `tight` tracking above the title rung, `snug` on the two title
rungs, `normal` on body, `relaxed` in a prose column.

## Surfaces

`--aui-surface-sunken` … `-base` … `-raised` are the opaque grounds, and
`--aui-surface-soft` / `-strong` are translucent washes laid **on top** of
one of them. `-sunken` is the rung below base — a recessed well: an input, a
search field's interior, a code block, a log pane. Reaching for `-soft`
instead is how a well ends up looking raised on a light theme.

`-sunken` is a **fill-only** role. A recess is a luminance step, not a
boundary, and no usable step reaches 1.4.11's 3:1 against the surface it is
cut into (1.00–1.06:1 across the themes; truedark's base is pure black, so
there the well pins to the floor and reads against the card). What identifies
a well is its **edge**, and that is held to 3:1 on the sunken ground exactly
as it is on base and raised — `tools/guards/non-text-contrast.test.ts`
measures all three, each also under both washes. That guard is what bounds
how deep the recess may go: light is the only theme whose boundary is darker
than its ground, so there a deeper well means a fainter edge.

## Space, radius, elevation, state

- **Space** runs `--aui-space-1` … `-10` on one alternating ratio — 3:2 then
  4:3, from 16px up — so 48/64/96/128 are the layout tier rather than a second
  scale someone invented per surface.
- **Radius** runs `xs` (2px) → `sm` (4px) → `md` (10px) → `lg` (14px) →
  `--aui-radius-full` (9999px). `full` means a pill or a circle never has to
  borrow a spacing token; `xs` is the chip / tag / inline-code rung, half of
  `sm`, for the sizes where 4px reads as a rounded box. No radius rung is
  density-multiplied — a corner is a shape constant.
- **Elevation** is `xs → sm → md → lg`, every rung two layers (a ≤3px contact
  shadow under a wide ambient one), plus `--aui-elevation-hover` between
  `sm` and `md`. `--aui-color-scrim` and `--aui-backdrop-blur` are the
  overlay pair: a scrim is dark in **every** theme, light included.
- **Interaction** is `--aui-state-hover` / `-pressed` / `-selected`, plus
  `--aui-press-scale`. `pressed` is about twice `hover`; `selected` reads
  through `--aui-color-primary` because selection is semantic.

The documentation, one topic per page, is under [`docs/tokens/`](https://github.com/ahling-works/agent-ui/blob/main/docs/tokens/README.md).

This package is ESM-only and unlicensed for public use. See the repository's
[support matrix](https://github.com/ahling-works/agent-ui/blob/main/SUPPORT.md)
and [upgrade notes](https://github.com/ahling-works/agent-ui/blob/main/UPGRADING.md).


## Stable reading size and density

The default type ramp uses rem, not viewport width. At a 16px browser root,
its seven sizes are 11, 13, 16, 20, 24, 28 and 34px. A fixed-width chat,
project or embedded pane keeps the same text size when its surrounding
window grows. Browser root font preferences and `--aui-text-scale` still
scale every rung; host token overrides remain authoritative.

Use the existing independent personalization axes to coordinate a surface:

```ts
// Reading and review surfaces: comfortable spacing, normal reading size.
toTokenOverrides({ density: 'comfortable', textScale: 1 });
// Dense data/tool surfaces: compact spacing, without shrinking readable text.
toTokenOverrides({ density: 'compact', textScale: 1 });
```

Apply the resolved preferences to the existing theme-bearing surface boundary.
Do not overwrite a person's text-scale preference when choosing task density.
Compact density changes spacing to 0.85x; it does not reduce font sizes.
Hosts can still map individual typography tokens, and MCP host font sizes
continue to take precedence over the fallback ramp.

## DTCG 2025.10 interchange

From a source checkout with Node 24:

```sh
node scripts/export-dtcg.mts tokens.tokens.json
```

Omit the filename to write JSON to stdout. The exporter derives values from
`TOKEN_DEFAULTS` and the named overrides in `root.css`; generated JSON is not
another editable token authority. It targets the final [DTCG 2025.10 format
report](https://www.designtokens.org/tr/2025.10/format/) (a Community Group
report, not a W3C Standard), with `default`, `light`, `dark` and `truedark`
groups. Select one group as the design document's context; these groups are
not a claim of vendor-specific theme-switching support.

Supported values include sRGB colors/alpha, px/rem dimensions, durations,
numbers, font weights/families, cubic Bezier curves and whole-token aliases.
Density and text-scale expressions are projected at the default multiplier
of 1; their original expressions remain in `com.markus41.css` metadata.
CSS values without a faithful implemented conversion (including color-mix,
light-dark, shadows, em tracking and cursor keywords) are listed under each
context's `omitted` extension, never disguised as supported tokens. Runtime
accent derivation, brand strength, accessibility media queries and host
inheritance/adapter styles are not evaluated by this static export.

The file can seed a design-tool import, but an actual tool import and
representative theme/alias round trip remain required before claiming
end-to-end design-tool integration. No such round trip is claimed here.
