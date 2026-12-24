# Token reference

Read this when you need a token's exact name, its default value or what it is
for. Every entry below is public: a component may read it, a host may override
it. The list is the whole contract — if a name is not here, it is not a token,
and the guards reject it.

Defaults are the base rule's values, and they are the authority for the literal
fallback a component writes at each `var()` site. A theme, a palette, a host adapter
or a personal preference may re-point many of them; see
[Themes and palettes](themes.md), [Host adapters](adapters.md) and
[Personalization](personalization.md). Names are roles, never hues, because a
colour name stops being true the moment the surface is themed.

| Group | Token | Default | Purpose |
|---|---|---|---|
| Surfaces | `--aui-surface-base` | `#060b14` | The page ground a surface sits on. |
| Surfaces | `--aui-surface-raised` | `#0b1521` | The card ground, one rung above the base. |
| Surfaces | `--aui-surface-soft` | `rgba(255, 255, 255, 0.03)` | Translucent wash for a subtle inset area. |
| Surfaces | `--aui-surface-strong` | `rgba(255, 255, 255, 0.10)` | Translucent wash for an emphasised inset area. |
| Surfaces | `--aui-surface-sunken` | `#03070d` | The recessed-well ground, one rung below the base. A fill role: the well is identified by its edge, not by the step. |
| Foreground | `--aui-text` | `#f7f9fc` | Primary body text. |
| Foreground | `--aui-text-soft` | `#b9c5d2` | Secondary text that still reads as content. |
| Foreground | `--aui-text-muted` | `#7f91a5` | Tertiary text; always words, so it clears AA on both grounds. |
| Roles | `--aui-color-primary` | `#3dd6d0` | The accent as a fill or background. |
| Roles | `--aui-color-on-primary` | `#000000` | Text drawn on top of the primary fill. |
| Roles | `--aui-color-primary-text` | `light-dark(#0d6f6a, #3dd6d0)` | The accent when it is painted as words on a surface. |
| Roles | `--aui-color-success` | `#48c78e` | Success status, as a fill, dot or border. |
| Roles | `--aui-color-danger` | `#ea8270` | Danger status, as a fill, dot or border. |
| Roles | `--aui-color-warning` | `#f2b544` | Warning status as a fill only; not legible as text on light. |
| Roles | `--aui-color-info` | `#9c91ff` | Informational status, as a fill, dot or border. |
| Roles | `--aui-color-warning-text` | `#f2b544` | The legible text weight of the warning role. |
| Series | `--aui-series-1` | `#3987e5` | Categorical series 1; order is fixed and never cycled. |
| Series | `--aui-series-2` | `#d95926` | Categorical series 2. |
| Series | `--aui-series-3` | `#199e70` | Categorical series 3. |
| Series | `--aui-series-4` | `#c98500` | Categorical series 4. |
| Series | `--aui-series-5` | `#d55181` | Categorical series 5. |
| Series | `--aui-series-6` | `#9085e9` | Categorical series 6. |
| Lines | `--aui-line-hairline` | `rgba(255, 255, 255, 0.09)` | Ornament: a rule between rows, a gridline, a decorative rail. Exempt from WCAG 1.4.11 and deliberately held BELOW 3:1, so the rung stays a real distinction rather than a second name for the control boundary. |
| Lines | `--aui-line-subtle` | `rgba(255, 255, 255, 0.38)` | The CONTROL boundary: an input's edge, a card's edge, a table's frame. At least 3:1 on every ground, in every theme. |
| Lines | `--aui-line-strong` | `rgba(255, 255, 255, 0.50)` | The emphasised boundary; `--aui-shadow-ring` resolves through it. |
| Type | `--aui-text-scale` | `1` | The personal type multiplier every `--aui-fs-*` rung composes with. |
| Type | `--aui-fs-eyebrow` | `calc(clamp(10px, 0.12vw + 8.6px, 11.5px) * var(--aui-text-scale, 1))` | The compact kicker above a heading; its own rank, not a small caption. |
| Type | `--aui-fs-caption` | `calc(clamp(12px, 0.14vw + 11.3px, 14px) * var(--aui-text-scale, 1))` | Caption and metadata type. |
| Type | `--aui-fs-body` | `calc(clamp(15px, 0.29vw + 11.7px, 19px) * var(--aui-text-scale, 1))` | Running body type. |
| Type | `--aui-fs-title` | `calc(clamp(19px, 0.5vw + 13px, 26px) * var(--aui-text-scale, 1))` | A card, dialog, drawer or panel title. |
| Type | `--aui-fs-title-lg` | `calc(clamp(21px, 0.7vw + 14.1px, 31px) * var(--aui-text-scale, 1))` | A section title inside a page. |
| Type | `--aui-fs-heading` | `calc(clamp(23px, 0.95vw + 14.8px, 36px) * var(--aui-text-scale, 1))` | The page title. |
| Type | `--aui-fs-display` | `calc(clamp(26px, 1.2vw + 16px, 42px) * var(--aui-text-scale, 1))` | The most prominent type rung. |
| Type | `--aui-font-sans` | `"Public Sans", "Segoe UI", ui-sans-serif, system-ui, -apple-system, sans-serif` | The sans stack; every chain ends at a generic family and fetches nothing. |
| Type | `--aui-font-mono` | `"Cascadia Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, monospace` | The monospace stack, on the same terms. |
| Type | `--aui-font-display` | `"Public Sans", "Segoe UI", ui-sans-serif, system-ui, -apple-system, sans-serif` | The face used for the title rung of `page-header` and `record-header`; hosts map a display or serif face here. Default is byte-identical to `--aui-font-sans`, so an unmapped host renders unchanged. |
| Type | `--aui-weight-regular` | `400` | Regular text weight. |
| Type | `--aui-weight-medium` | `500` | Medium weight for mild emphasis. |
| Type | `--aui-weight-strong` | `650` | Strong weight for titles and emphasis. |
| Type | `--aui-weight-eyebrow` | `800` | The eyebrow's own weight. |
| Type | `--aui-leading-tight` | `1.2` | Leading for the display and heading rungs, and for any single-line control label. Absorbs the raw 1 / 1.2 / 1.25 the component layer used to hard-code. |
| Type | `--aui-leading-snug` | `1.3` | Leading for the title and title-lg rungs. |
| Type | `--aui-leading-normal` | `1.5` | Leading for body copy; absorbs the raw 1.4 / 1.5. |
| Type | `--aui-leading-relaxed` | `1.6` | Leading for long-form prose set in a column; absorbs the raw 1.55 / 1.6. |
| Type | `--aui-tracking-tight` | `-0.02em` | Tracking for display, heading and title-lg: large type needs closing up. |
| Type | `--aui-tracking-normal` | `0em` | The explicit zero, so no-tracking is a decision a stylesheet states rather than an omission. |
| Type | `--aui-tracking-wide` | `0.08em` | The small-caps register: an uppercase eyebrow, a column header, a section label. |
| Type | `--aui-tracking-eyebrow` | `0.16em` | The eyebrow's letter spacing, the widest rung. |
| Space | `--aui-density` | `1` | The personal space multiplier every `--aui-space-*` rung composes with. |
| Space | `--aui-space-1` | `calc(4px * var(--aui-density, 1))` | Space rung 1, the tightest gap. |
| Space | `--aui-space-2` | `calc(8px * var(--aui-density, 1))` | Space rung 2. |
| Space | `--aui-space-3` | `calc(12px * var(--aui-density, 1))` | Space rung 3. |
| Space | `--aui-space-4` | `calc(16px * var(--aui-density, 1))` | Space rung 4, the common padding step. |
| Space | `--aui-space-5` | `calc(24px * var(--aui-density, 1))` | Space rung 5. |
| Space | `--aui-space-6` | `calc(32px * var(--aui-density, 1))` | Space rung 6, the widest gap inside a component. |
| Space | `--aui-space-7` | `calc(48px * var(--aui-density, 1))` | Space rung 7, the first LAYOUT rung: section rhythm rather than a component's own padding. |
| Space | `--aui-space-8` | `calc(64px * var(--aui-density, 1))` | Space rung 8. |
| Space | `--aui-space-9` | `calc(96px * var(--aui-density, 1))` | Space rung 9. |
| Space | `--aui-space-10` | `calc(128px * var(--aui-density, 1))` | Space rung 10, page gutters and hero breathing room. |
| Radius | `--aui-radius-xs` | `2px` | Smallest corner radius: a chip, a tag, an inline code span. |
| Radius | `--aui-radius-sm` | `4px` | Small corner radius. |
| Radius | `--aui-radius-md` | `10px` | Default corner radius for a control or card. |
| Radius | `--aui-radius-lg` | `14px` | Large corner radius for a panel. |
| Radius | `--aui-radius-full` | `9999px` | A pill or a circle, so neither has to borrow a spacing token or a raw 50%. No radius rung is density-multiplied: a corner is a shape constant. |
| Motion | `--aui-dur-instant` | `80ms` | Duration for a change that should read as immediate. |
| Motion | `--aui-dur-fast` | `140ms` | Duration for hover and small state changes. |
| Motion | `--aui-dur-base` | `220ms` | Default transition duration. |
| Motion | `--aui-dur-slow` | `360ms` | Duration for a deliberate, larger movement. |
| Motion | `--aui-dur-scene` | `1400ms` | Duration for one authored arrival per surface, such as a radial map drawing itself. |
| Motion | `--aui-ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | Easing for a change that both starts and ends on screen. |
| Motion | `--aui-ease-entrance` | `cubic-bezier(0, 0, 0, 1)` | Easing for something arriving. |
| Motion | `--aui-ease-exit` | `cubic-bezier(0.3, 0, 1, 1)` | Easing for something leaving. |
| Focus | `--aui-focus-ring` | `light-dark(#0d6f6a, #3dd6d0)` | The focus indicator colour. |
| Focus | `--aui-focus-width` | `2px` | The focus indicator thickness. |
| Focus | `--aui-focus-offset` | `2px` | The gap between the element and its focus ring. |
| Stacking | `--aui-z-hide` | `-1` | Parks a decorative fill behind content in the same stacking context. |
| Stacking | `--aui-z-base` | `0` | The ordinary in-flow rung. |
| Stacking | `--aui-z-raised` | `10` | A card or hovered element lifted off the page. |
| Stacking | `--aui-z-sticky` | `1100` | A sticky header or toolbar. |
| Stacking | `--aui-z-dropdown` | `1200` | A dropdown, which must clear a sticky header. |
| Stacking | `--aui-z-overlay` | `1300` | A scrim behind a modal. |
| Stacking | `--aui-z-modal` | `1400` | A modal, which must clear its own scrim. |
| Stacking | `--aui-z-popover` | `1500` | A popover raised above a modal. |
| Stacking | `--aui-z-toast` | `1700` | A toast, which outranks the modal because it reports on it. |
| Stacking | `--aui-z-tooltip` | `1800` | A tooltip, the top rung. |
| Ratios | `--aui-ratio-square` | `1 / 1` | Square media or thumbnail frame. |
| Ratios | `--aui-ratio-landscape` | `4 / 3` | Landscape media frame. |
| Ratios | `--aui-ratio-wide` | `16 / 9` | Wide media or chart frame. |
| Ratios | `--aui-ratio-golden` | `1.618 / 1` | Golden-section frame. |
| Cursors | `--aui-cursor-button` | `pointer` | Cursor over a button. |
| Cursors | `--aui-cursor-checkbox` | `pointer` | Cursor over a checkbox or toggle. |
| Cursors | `--aui-cursor-option` | `pointer` | Cursor over a selectable option row. |
| Cursors | `--aui-cursor-menuitem` | `pointer` | Cursor over a menu item. |
| Cursors | `--aui-cursor-slider` | `ew-resize` | Cursor over a slider handle. |
| Cursors | `--aui-cursor-text` | `text` | Cursor over editable or selectable text. |
| Cursors | `--aui-cursor-disabled` | `not-allowed` | Cursor over a disabled control. |
| Cursors | `--aui-cursor-grab` | `grab` | Cursor over a draggable handle at rest. |
| Cursors | `--aui-cursor-grabbing` | `grabbing` | Cursor while a drag is in progress. |
| Cursors | `--aui-cursor-zoom-in` | `zoom-in` | Cursor over something that expands on click. |
| Borders | `--aui-border-width-hairline` | `1px` | Hairline border width; the colour comes from `--aui-line-*`. |
| Borders | `--aui-border-width-thin` | `2px` | Thin border width. |
| Borders | `--aui-border-width-thick` | `4px` | Thick border width for a deliberate edge. |
| Opacity | `--aui-opacity-wash` | `0.16` | Opacity of a decorative fill behind content. |
| Opacity | `--aui-opacity-disabled` | `0.4` | Opacity of a disabled control. |
| Opacity | `--aui-opacity-muted` | `0.64` | Opacity of de-emphasised content. |
| Opacity | `--aui-opacity-overlay` | `0.72` | Legacy scrim opacity. A scrim's colour and alpha now come from `--aui-color-scrim`; this rung remains for a host that composes its own overlay. |
| Interaction | `--aui-state-hover` | `rgba(255, 255, 255, 0.06)` | The wash a control takes under the pointer, composited over whatever fill it already has. |
| Interaction | `--aui-state-pressed` | `rgba(255, 255, 255, 0.12)` | The pressed wash, about twice `--aui-state-hover`. |
| Interaction | `--aui-state-selected` | `color-mix(in srgb, var(--aui-color-primary, #3dd6d0) 14%, transparent)` | The selected wash. It reads through `--aui-color-primary` because selection is semantic: it says this one, not the pointer is here. |
| Interaction | `--aui-press-scale` | `0.98` | How far a control shrinks while pressed. Switched off under a reduced-motion preference. |
| Overlay | `--aui-color-scrim` | `rgba(2, 4, 7, 0.74)` | The colour a modal backdrop paints. Dark in EVERY theme, light included: a scrim that lightens its surroundings destroys the depth cue the overlay exists for. |
| Overlay | `--aui-backdrop-blur` | `6px` | The blur radius a backdrop applies to what is behind it. |
| Elevation | `--aui-shadow-ring` | `0 0 0 1px var(--aui-line-strong, rgba(255, 255, 255, 0.50))` | A 1px ring that resolves through `--aui-line-strong`, so it follows a theme's hairline. |
| Elevation | `--aui-shadow-xs` | `0 1px 1px rgba(0, 0, 0, 0.28)` | The contact rung: a single tight shadow for a surface barely off the page. |
| Elevation | `--aui-shadow-sm` | `0 1px 2px rgba(0, 0, 0, 0.32), 0 4px 12px rgba(0, 0, 0, 0.38)` | Small elevation: a surface sitting ON the page - a card, a data grid, a stat tile. |
| Elevation | `--aui-elevation-hover` | `0 1px 2px rgba(0, 0, 0, 0.34), 0 8px 20px rgba(0, 0, 0, 0.42)` | The rung between `-sm` and `-md`, spent when a resting surface lifts under the pointer. |
| Elevation | `--aui-shadow-md` | `0 1px 2px rgba(0, 0, 0, 0.34), 0 14px 34px rgba(0, 0, 0, 0.36)` | Medium elevation: a layer floating over the page - a menu, a popover, a tooltip. |
| Elevation | `--aui-shadow-lg` | `0 1px 3px rgba(0, 0, 0, 0.40), 0 24px 60px rgba(0, 0, 0, 0.48)` | Large elevation: a top-layer overlay - a dialog, a drawer. |
| Elevation | `--aui-shadow-inset` | `inset 0 1px 0 rgba(255, 255, 255, 0.1)` | Inset top highlight. |
| Palette | `--aui-palette-solid` | `#7f91a5` | The palette's solid fill. |
| Palette | `--aui-palette-contrast` | `#060b14` | Text drawn on the solid fill. |
| Palette | `--aui-palette-fg` | `#b9c5d2` | The palette colour used as text on a normal surface. |
| Palette | `--aui-palette-subtle` | `rgba(255, 255, 255, 0.04)` | The lightest tinted ground. |
| Palette | `--aui-palette-muted` | `rgba(255, 255, 255, 0.08)` | A tinted ground one step up. |
| Palette | `--aui-palette-emphasized` | `rgba(255, 255, 255, 0.14)` | The strongest tinted ground. |
| Palette | `--aui-palette-border` | `color-mix(in srgb, var(--aui-palette-fg, #b9c5d2) 80%, transparent)` | The palette's border colour, derived from the role's legible text weight rather than from its fill: no weight of a fill reaches 3:1 as a line. |
| Palette | `--aui-palette-focus-ring` | `light-dark(#0d6f6a, #3dd6d0)` | The focus ring inside a palette subtree. |

## Not tokens: breakpoints

`contract.ts` also exports `BREAKPOINTS` (`sm` 480px, `md` 768px, `lg` 992px,
`xl` 1280px, `2xl` 1536px) and ready-made `MEDIA_QUERIES` preludes, and they are
deliberately **not** custom properties. A media query is evaluated before the
cascade produces a computed value, so `@media (min-width: var(--aui-bp-md))`
never matches — shipping them as tokens would ship something that silently does
nothing while every call site looked correct. They are authoring constants: a
component interpolates them into its static styles, or better, uses a container
query, since a component in a 320px side panel needs the narrow layout however
wide the window is. A guard asserts no `--aui-bp-*` token exists.

## Related

- [The cascade](cascade.md) — where these defaults are declared.
- [Themes and palettes](themes.md) — which of them each theme overrides.
- [Rules for component authors](rules.md) — how to reference a token correctly.
