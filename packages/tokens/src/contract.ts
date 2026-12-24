/**
 * The single source of truth for the semantic token vocabulary.
 *
 * Rules enforced by tests in this package and by tools/guards:
 *   - every name is prefixed --aui-
 *   - no name mentions a hue; roles only, because colour names lie once themed
 *   - every name has a literal default, so an unmapped host degrades visibly
 */

export const TOKEN_DEFAULTS = {
  // Surfaces — an alpha-composed ladder so rungs cannot drift out of luminance order.
  '--aui-surface-base': '#060b14',
  '--aui-surface-raised': '#0b1521',
  '--aui-surface-soft': 'rgba(255, 255, 255, 0.03)',
  '--aui-surface-strong': 'rgba(255, 255, 255, 0.10)',
  // The rung BELOW base: a recessed well — an input, a code block, a log pane,
  // the inside of a search field. The ladder ran base -> raised -> two washes
  // and had no way to say "this area is set INTO the page", so a well was
  // painted with --aui-surface-soft, a wash meant to sit ON TOP, and read as
  // raised on a light theme where the ink wash lightens nothing.
  //
  // FILL-ONLY, deliberately. A recess is a luminance step, not a boundary, and
  // no usable step reaches 1.4.11's 3:1 against the surface it is cut into:
  // measured with this package's contrastRatio() it is 1.02:1 here, 1.06:1 in
  // light, 1.06:1 in dark and 1.00:1 in truedark (whose base IS pure black, so
  // the ladder has no room below it and the well pins to the floor, reading
  // against the #141414 card at 1.14:1). What IDENTIFIES the well is its edge,
  // and that edge is held to the floor: --aui-line-subtle composited over
  // this ground measures 3.46:1 here, 3.70:1 light, 4.98:1 dark, 4.89:1
  // truedark, and --aui-line-hairline stays under 3:1 on it so the ornament
  // rung is still an ornament. tools/guards/non-text-contrast.test.ts measures
  // the sunken ground alongside base and raised — each also under both washes,
  // which is what bounds how deep the light well may go — rather than trusting
  // this note.
  '--aui-surface-sunken': '#03070d',

  // Foreground
  '--aui-text': '#f7f9fc',
  '--aui-text-soft': '#b9c5d2',
  '--aui-text-muted': '#7f91a5',

  // Roles
  '--aui-color-primary': '#3dd6d0',
  '--aui-color-on-primary': '#000000',
  // A primary used as text is not necessarily readable on a surface. Its
  // light/dark values are derived from a tenant accent before it is applied.
  '--aui-color-primary-text': 'light-dark(#0d6f6a, #3dd6d0)',
  '--aui-color-success': '#48c78e',
  '--aui-color-danger': '#ea8270',
  '--aui-color-warning': '#f2b544',
  '--aui-color-info': '#9c91ff',
  // The legible TEXT weight of the warning role, mirroring the installer's own
  // --app-warning-text-legible (theme.css:104). --aui-color-warning is a FILL
  // colour: it is judged as a dot, a badge or a border against its own area,
  // and on parchment it measures 1.70:1 as text — unreadable. Painting a fill
  // role as words is the role mismatch, not a bad hue.
  // Only LIGHT needs a different value; on both dark grounds the fill colour
  // already clears AA as text (9.72:1 and 11.47:1), so the override lives in
  // the light block alone.
  '--aui-color-warning-text': '#f2b544',

  // Categorical series. A fixed order, never cycled: colour follows the entity,
  // so filtering a series out must not repaint the survivors. Kept separate
  // from the role colours above because those are STATUS — reusing danger as
  // "series 4" makes a neutral category read as an alarm. Validated as a set
  // against both surfaces (lightness band, chroma floor, adjacent-pair CVD
  // separation, normal-vision floor, contrast); the light steps are in
  // root.css, and three of them sit under 3:1 there, which is why Chart always
  // ships direct labels rather than relying on colour alone.
  '--aui-series-1': '#3987e5',
  '--aui-series-2': '#d95926',
  '--aui-series-3': '#199e70',
  '--aui-series-4': '#c98500',
  '--aui-series-5': '#d55181',
  '--aui-series-6': '#9085e9',

  // Lines - three rungs, and only two of them are BOUNDARIES.
  //
  // WCAG 1.4.11 asks 3:1 of the visual information needed to IDENTIFY a
  // component or a state, and exempts ornament. This package shipped one
  // decorative value doing both jobs and had no non-text threshold to measure
  // it with: every boundary in every theme sat under the floor (light
  // --aui-line-subtle #d8cfbc at 1.44:1 on --aui-surface-base, the
  // --aui-palette-border mix as low as 1.23:1) with nothing red anywhere.
  // meetsNonTextAA in contrast.ts is the threshold;
  // tools/guards/non-text-contrast.test.ts holds all three rungs to it in
  // every theme, composited over both grounds.
  //
  //   hairline  ornament - a rule between rows, a gridline. EXEMPT, and
  //             asserted to STAY under 3:1 so a decorative rung still exists.
  //             This is the value -subtle used to carry, so an ornament
  //             repointed here draws exactly what it drew before.
  //   subtle    the CONTROL boundary - an input's edge, a card's edge.
  //   strong    emphasis, and what --aui-shadow-ring resolves through.
  '--aui-line-hairline': 'rgba(255, 255, 255, 0.09)',
  '--aui-line-subtle': 'rgba(255, 255, 255, 0.38)',
  '--aui-line-strong': 'rgba(255, 255, 255, 0.50)',

  // Type: a stable rem ramp composes with personal text scaling. A fixed
  // pane must not enlarge its text when the containing window grows.
  '--aui-text-scale': '1',
  // The compact, accent-coloured kicker used above a heading. Kept as its
  // own semantic type recipe instead of shrinking --aui-fs-caption: a
  // caption and an eyebrow carry different hierarchy, and consumers can
  // bridge an established eyebrow scale without changing every caption.
  '--aui-fs-eyebrow': 'calc(0.6875rem * var(--aui-text-scale, 1))',
  '--aui-fs-caption': 'calc(0.8125rem * var(--aui-text-scale, 1))',
  '--aui-fs-body': 'calc(1rem * var(--aui-text-scale, 1))',
  '--aui-fs-title': 'calc(1.25rem * var(--aui-text-scale, 1))',
  // The two rungs that close the 20px -> 33px hole. Measured at 1440px the
  // ramp jumped `title` 20.2 straight to `display` 33.28, so every title in
  // the catalog - page-header, dialog, drawer, card, empty-state, data-grid -
  // took the same rung and the system had ONE heading size. Seven rungs now,
  // and each heading level has a rung of its own:
  //   display   a numeric READOUT, never a heading (its only two consumers,
  //             stat-tile and honest-state, are both figures)
  //   heading   the page title
  //   title-lg  a section title inside a page
  //   title     a card / dialog / drawer / panel title
  //   body      a sub-heading, at --aui-weight-strong rather than a size
  //   caption   supporting copy - a caption again, not the default
  //   eyebrow   the kicker above a heading
  // The rem rungs stay ordered under browser font-size and personal scaling.
  '--aui-fs-title-lg': 'calc(1.5rem * var(--aui-text-scale, 1))',
  '--aui-fs-heading': 'calc(1.75rem * var(--aui-text-scale, 1))',
  '--aui-fs-display': 'calc(2.125rem * var(--aui-text-scale, 1))',
  // These stacks use locally available fonts and end in generic families.
  // They do not require font downloads in a browser or widget.
  '--aui-font-sans': '"Public Sans", "Segoe UI", ui-sans-serif, system-ui, -apple-system, sans-serif',
  '--aui-font-mono': '"Cascadia Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, monospace',
  // The face used for the title rung of page-header and record-header; hosts
  // map a display or serif face here. Defaulted byte-identical to
  // --aui-font-sans on purpose: no host maps this yet, so an unmapped host
  // must render the title rung exactly as before this token existed — no
  // pixel changes, no moved visual baselines.
  '--aui-font-display':
    '"Public Sans", "Segoe UI", ui-sans-serif, system-ui, -apple-system, sans-serif',
  '--aui-weight-regular': '400',
  '--aui-weight-medium': '500',
  '--aui-weight-strong': '650',
  '--aui-weight-eyebrow': '800',
  // Leading, decided once instead of per stylesheet. 48 hard-coded
  // `line-height` declarations across 8 distinct values shipped before these
  // existed - the same drift --aui-opacity-wash was introduced to end, at
  // six times the scale. Derived from what the component layer already
  // paints, not invented: tight absorbs 1/1.2/1.25, snug 1.3, normal 1.4/1.5,
  // relaxed 1.55/1.6.
  '--aui-leading-tight': '1.2',
  '--aui-leading-snug': '1.3',
  '--aui-leading-normal': '1.5',
  '--aui-leading-relaxed': '1.6',
  // Tracking that moves with size - the half of a ratio system this package
  // was missing. --aui-tracking-eyebrow was the only tracking token and had
  // ONE consumer, while 12 raw `letter-spacing` literals across 5 values
  // shipped beside it and the docs site hard-coded -0.02em on every heading
  // because no token offered it. `normal` is an explicit zero so "no
  // tracking" can be stated by a stylesheet rather than left as an omission.
  '--aui-tracking-tight': '-0.02em',
  '--aui-tracking-normal': '0em',
  '--aui-tracking-wide': '0.08em',
  '--aui-tracking-eyebrow': '0.16em',

  // Space — density multiplier applies to the whole scale at once.
  '--aui-density': '1',
  '--aui-space-1': 'calc(4px * var(--aui-density, 1))',
  '--aui-space-2': 'calc(8px * var(--aui-density, 1))',
  '--aui-space-3': 'calc(12px * var(--aui-density, 1))',
  '--aui-space-4': 'calc(16px * var(--aui-density, 1))',
  '--aui-space-5': 'calc(24px * var(--aui-density, 1))',
  '--aui-space-6': 'calc(32px * var(--aui-density, 1))',
  // The LAYOUT tier. The scale stopped at 32px, so the rung separating a
  // card's own children was also the rung separating two page sections, and
  // nothing above component scale could be expressed in tokens at all.
  // THE RATIO IS THE ONE ALREADY RUNNING - 16->24 is 3:2, 24->32 is 4:3 -
  // continued exactly: 32->48 (3:2), 48->64 (4:3), 64->96 (3:2), 96->128
  // (4:3). Nothing new is invented; the alternation is simply not stopped.
  '--aui-space-7': 'calc(48px * var(--aui-density, 1))',
  '--aui-space-8': 'calc(64px * var(--aui-density, 1))',
  '--aui-space-9': 'calc(96px * var(--aui-density, 1))',
  '--aui-space-10': 'calc(128px * var(--aui-density, 1))',

  // Radius
  // The rung BELOW sm. 4px is already a soft corner on a 32px control; on a
  // chip, a tag, an inline code span or a 16px swatch it reads as a rounded
  // box where the design wants a barely-eased square, so those sites either
  // took `sm` and looked wrong or wrote a raw 2px and left the system. 2px is
  // half of sm, which is the step the rest of the ladder already runs
  // (4 -> 10 -> 14 is not a ratio, so a ratio would be invented here rather
  // than continued; halving the smallest rung is the one move that adds
  // nothing new). Not density-multiplied: no radius rung is, because a corner
  // is a shape constant, not a spacing decision.
  '--aui-radius-xs': '2px',
  '--aui-radius-sm': '4px',
  '--aui-radius-md': '10px',
  '--aui-radius-lg': '14px',
  // The pill/circle rung. Without it the scale could not express "round", so
  // six components invented one: unread-dot.css:33 and :62 use
  // `var(--aui-space-4, 16px)` as a BORDER-RADIUS - a spacing token in a
  // radius slot, which passes the token guard because it is a --aui- var
  // with a literal fallback - and avatar, banner, skeleton and slider each
  // write a raw `border-radius: 50%`. 9999px rather than 50% because it
  // produces a stadium on a non-square box instead of an ellipse.
  '--aui-radius-full': '9999px',

  // Motion — the only legal source of duration and easing.
  '--aui-dur-instant': '80ms',
  '--aui-dur-fast': '140ms',
  '--aui-dur-base': '220ms',
  '--aui-dur-slow': '360ms',
  '--aui-dur-scene': '1400ms',
  '--aui-ease-standard': 'cubic-bezier(0.2, 0, 0, 1)',
  '--aui-ease-entrance': 'cubic-bezier(0, 0, 0, 1)',
  '--aui-ease-exit': 'cubic-bezier(0.3, 0, 1, 1)',

  // Focus
  '--aui-focus-ring': 'light-dark(#0d6f6a, #3dd6d0)',
  '--aui-focus-width': '2px',
  '--aui-focus-offset': '2px',

  // Interaction states - the vocabulary a pressed state is built from.
  //
  // Counting only components that render an interactive control, 39 of 47
  // declared no `:active` rule at all when these were introduced. Not because
  // pressed states were rejected: there was nothing to build one from - no
  // hover wash, no pressed wash, no selected wash, no elevation-on-hover, no
  // press scale. Five-sixths of the library's controls did nothing when
  // pressed, which is why the catalog feels dead however good the still frame.
  //
  // hover/pressed are neutral WASHES over whatever the control already paints,
  // so one rule serves a filled button, an outlined one and a bare menu row.
  // `pressed` is deliberately about twice `hover`: a press that reads at the
  // same weight as a hover is not felt. `selected` reads through
  // --aui-color-primary instead, because selection is semantic - the
  // catalog answers it four different ways today and one wash is what those
  // four converge on.
  '--aui-state-hover': 'rgba(255, 255, 255, 0.06)',
  '--aui-state-pressed': 'rgba(255, 255, 255, 0.12)',
  '--aui-state-selected': 'color-mix(in srgb, var(--aui-color-primary, #3dd6d0) 14%, transparent)',
  // 0.98, not 0.95: a press is felt, not watched. It runs at
  // --aui-dur-instant, which prefers-reduced-motion zeroes wholesale.
  '--aui-press-scale': '0.98',
  // The lift a control takes on hover - one rung between -sm and -md, layered
  // the same way, so a raised card and a hovered card are the same object at
  // two heights rather than two treatments.
  '--aui-elevation-hover': '0 1px 2px rgba(0, 0, 0, 0.34), 0 8px 20px rgba(0, 0, 0, 0.42)',

  // Stacking — a NAMED ladder, because the alternative is a number typed at a
  // call site, and two numbers at two call sites can only be compared by
  // opening both files. The order below IS the contract: a dropdown clears a
  // sticky header, a modal clears its own scrim, and a toast outranks the
  // modal because it reports on it. Gaps of 100 between the upper rungs leave
  // room for a host to slot its own chrome between two of ours without
  // renumbering either side.
  //
  // `hide` is negative on purpose: it is the only way to park a decorative
  // fill BEHIND content in the same stacking context, which the component
  // layer would otherwise spell as a bare `z-index: -1`.
  '--aui-z-hide': '-1',
  '--aui-z-base': '0',
  '--aui-z-raised': '10',
  '--aui-z-sticky': '1100',
  '--aui-z-dropdown': '1200',
  '--aui-z-overlay': '1300',
  '--aui-z-modal': '1400',
  '--aui-z-popover': '1500',
  '--aui-z-toast': '1700',
  '--aui-z-tooltip': '1800',

  // Aspect ratios. Named so a media slot, a chart frame and a thumbnail cannot
  // each arrive at their own idea of "wide".
  '--aui-ratio-square': '1 / 1',
  '--aui-ratio-landscape': '4 / 3',
  '--aui-ratio-wide': '16 / 9',
  '--aui-ratio-golden': '1.618 / 1',

  // Cursors as ROLES, not as the literals they resolve to today — the same
  // rule every other token here follows. `pointer` on a checkbox and `pointer`
  // on a button are the same value and NOT the same decision: a host that
  // wants desktop-app affordances repoints --aui-cursor-checkbox without
  // touching buttons. Spelling `cursor: pointer` at the five call sites that
  // do it today (chart.css:45, choice-row.css:42, toggle.css:25,
  // tool-call-card.css:36 and :158) turns that one edit into five.
  '--aui-cursor-button': 'pointer',
  '--aui-cursor-checkbox': 'pointer',
  '--aui-cursor-option': 'pointer',
  '--aui-cursor-menuitem': 'pointer',
  '--aui-cursor-slider': 'ew-resize',
  '--aui-cursor-text': 'text',
  '--aui-cursor-disabled': 'not-allowed',
  '--aui-cursor-grab': 'grab',
  '--aui-cursor-grabbing': 'grabbing',
  '--aui-cursor-zoom-in': 'zoom-in',

  // Border widths — a separate namespace from --aui-line-*, which are the
  // COLOURS. One hairline drawn 1px here and 2px there reads as two different
  // planes even when both are painted in the same line colour.
  '--aui-border-width-hairline': '1px',
  '--aui-border-width-thin': '2px',
  '--aui-border-width-thick': '4px',

  // Opacity, derived from what the component layer already paints rather than
  // invented: `disabled` is data-grid.css:170 and stat-tile.css:155 verbatim,
  // and `wash` is chart.css:114 (0.16) beside stat-tile.css:101 (0.14) — two
  // sites already disagreeing by 0.02 about the same decorative fill, which is
  // exactly the drift a named step ends. `overlay` is the one genuinely new
  // value: nothing paints a scrim yet, and the Phase C dialog layer needs one
  // rather than a per-component guess.
  '--aui-opacity-wash': '0.16',
  '--aui-opacity-disabled': '0.4',
  '--aui-opacity-muted': '0.64',
  '--aui-opacity-overlay': '0.72',

  // The scrim. There was an overlay OPACITY and no overlay COLOUR, so both
  // overlay components painted --aui-surface-base at that opacity - which
  // in the light theme is a 72% PARCHMENT wash. The "overlay" brightened the
  // page it was meant to push back and left the content behind it at
  // unreadable mid-contrast: the inverse of the depth cue a modal exists for.
  // A scrim is dark in EVERY theme, slightly desaturated toward blue so it
  // reads as shadow over warm paper rather than a grey sheet, and never
  // lighter than the surface it covers - asserted per theme in
  // tools/guards/scrim-and-elevation.test.ts, not promised here.
  // The blur is its own token because `backdrop-filter` is not universally
  // cheap: a host that must not pay for it maps this to 0px and still dims.
  '--aui-color-scrim': 'rgba(2, 4, 7, 0.74)',
  '--aui-backdrop-blur': '6px',

  // Elevation. The component layer paints exactly ONE box-shadow today
  // (surface-shell.css:18) and it is a 1px ring, not an elevation — so there
  // is no shipped ladder here to derive from, and these are taken from the
  // ratified installer sets rather than invented: the base values below are
  // theme.css's dark block (:263-270), the light theme takes tokens.css:19
  // and :72-73, and truedark takes theme.css:392-396.
  //
  // The ring resolves THROUGH --aui-line-strong instead of repeating its
  // literal, so a theme that restates its hairline restates the ring with it.
  // Safe only because the base rule targets the themed element as well as
  // :root — a var() inside a custom property resolves where the property is
  // DECLARED, which is the trap root.css's header documents.
  //
  // EVERY RUNG IS TWO LAYERS: a tight CONTACT shadow (<= 3px blur, no spread)
  // under a wide AMBIENT one. `-md` and `-lg` used to be a single wide blur -
  // `0 14px 34px` and `0 24px 60px` alone - and a single wide blur reads as
  // haze rather than lift, which is why a dialog dissolved into fog and a
  // drawer had no edge where it met the page. The ambient halves are the
  // ratified values unchanged; the contact halves are the addition. `-xs` is
  // the resting rung the ladder was missing.
  '--aui-shadow-ring': '0 0 0 1px var(--aui-line-strong, rgba(255, 255, 255, 0.50))',
  '--aui-shadow-xs': '0 1px 1px rgba(0, 0, 0, 0.28)',
  '--aui-shadow-sm': '0 1px 2px rgba(0, 0, 0, 0.32), 0 4px 12px rgba(0, 0, 0, 0.38)',
  '--aui-shadow-md': '0 1px 2px rgba(0, 0, 0, 0.34), 0 14px 34px rgba(0, 0, 0, 0.36)',
  '--aui-shadow-lg': '0 1px 3px rgba(0, 0, 0, 0.40), 0 24px 60px rgba(0, 0, 0, 0.48)',
  '--aui-shadow-inset': 'inset 0 1px 0 rgba(255, 255, 255, 0.1)',

  // Palette — the virtual colour. A component reads these EIGHT roles and
  // never learns which palette it was handed; the host swaps the whole set by
  // putting [data-palette] on any ancestor, and custom properties inherit
  // through every nested shadow root, so one attribute re-colours a subtree.
  //
  // This is what stops status-pill, callout, badge and alert being four
  // near-identical components. Authored once against the palette roles, each
  // becomes one component with a palette prop.
  //
  // The palette NAMES are roles too (primary/success/danger/warning/info), for
  // the same reason every other token is: a hue name lies the moment it is
  // themed. The base values below are the neutral palette.
  '--aui-palette-solid': '#7f91a5',
  '--aui-palette-contrast': '#060b14',
  '--aui-palette-fg': '#b9c5d2',
  '--aui-palette-subtle': 'rgba(255, 255, 255, 0.04)',
  '--aui-palette-muted': 'rgba(255, 255, 255, 0.08)',
  '--aui-palette-emphasized': 'rgba(255, 255, 255, 0.14)',
  // DERIVED from this palette's own `fg`, not from its FILL, and that is the
  // fix. The border used to mix the fill colour at 42%, and a fill is chosen
  // to be recognisable as an AREA against itself: the light warning fill at
  // 42% measured 1.23:1 on parchment, and no weight of it reaches 3:1 because
  // the opaque colour is only 1.64:1 to begin with. `fg` is already the
  // legible weight of the role, so mixing THAT is the re-sourcing this needed
  // rather than a heavier mix of the wrong colour. 80% is where the worst cell
  // clears 3:1 with margin (3.31:1) across five themes, six palettes and every
  // ground a theme composites - base and raised, each also under
  // --aui-surface-soft and --aui-surface-strong. Derived by sweep.
  '--aui-palette-border': 'color-mix(in srgb, var(--aui-palette-fg, #b9c5d2) 80%, transparent)',
  '--aui-palette-focus-ring': 'light-dark(#0d6f6a, #3dd6d0)',
} as const satisfies Record<`--aui-${string}`, string>;

export type AuiToken = keyof typeof TOKEN_DEFAULTS;

export const AUI_TOKENS = Object.keys(TOKEN_DEFAULTS) as readonly AuiToken[];

/**
 * Breakpoints — the one scale that is deliberately NOT in TOKEN_DEFAULTS.
 *
 * A media query is evaluated by the browser BEFORE the cascade produces any
 * computed value, so `@media (min-width: var(--aui-bp-md))` never matches:
 * custom properties are not substituted in a media feature. There is no
 * mechanism that would make these custom properties work, so declaring them
 * would ship a token that silently does nothing — the worst kind, because
 * every call site would look correct.
 *
 * They are therefore authoring constants. A component either interpolates them
 * into its static styles or, better, uses a container query — a component
 * inside a 320px side panel needs the narrow layout regardless of how wide the
 * window is, and only a container query can know that.
 *
 * Layout thresholds remain px-based and independent of the rem type ramp.
 * Browser root font size and --aui-text-scale control reading size; they
 * do not silently change the layout breakpoint contract.
 */
export const BREAKPOINTS = {
  sm: '480px',
  md: '768px',
  lg: '992px',
  xl: '1280px',
  '2xl': '1536px',
} as const;

export type AuiBreakpoint = keyof typeof BREAKPOINTS;

/** Ready-to-use `@media` preludes, so a call site never retypes a threshold. */
export const MEDIA_QUERIES = {
  sm: `(min-width: ${BREAKPOINTS.sm})`,
  md: `(min-width: ${BREAKPOINTS.md})`,
  lg: `(min-width: ${BREAKPOINTS.lg})`,
  xl: `(min-width: ${BREAKPOINTS.xl})`,
  '2xl': `(min-width: ${BREAKPOINTS['2xl']})`,
} as const satisfies Record<AuiBreakpoint, string>;

/** Hue-named survivors. Never used by components; kept so old consumers resolve. */
export const DEPRECATED_ALIASES: Readonly<Record<string, AuiToken>> = {
  '--accent-cyan': '--aui-color-primary',
  '--accent-success': '--aui-color-success',
  '--accent-alert': '--aui-color-danger',
  '--accent-amber': '--aui-color-warning',
  '--accent-violet': '--aui-color-info',
};
