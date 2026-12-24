# Guards

For anyone whose gate just went red, and for anyone authoring a component who
wants the rules stated once. The guards under
[`../../tools/guards`](../../tools/guards) are the component rules made
executable: they walk the real catalog, mount real components, and read real
build outputs, so no rule depends on a person remembering it. This page lists
every guard file, the rule it enforces, and how to run one.

## Running them

```sh
pnpm gate                                  # typecheck plus the whole suite; what CI runs
pnpm test                                  # the suite alone, plus package CLI tests
pnpm vitest run tools/guards/a11y.test.ts  # one guard
```

Vitest collects `packages/**/*.test.ts` and `tools/**/*.test.ts`, so a
component's own suite runs alongside the guards. There is deliberately no
separate lint step to drift out of sync with the gate.

## Catalog integrity

| Guard | Rule |
|---|---|
| `catalog-conformance.test.ts` | Every entry has a description, every prop a `.describe()`, every entry a renderer; a deprecated entry points at a replacement that exists and carries a window whose `removeAfter` is later than its `since` (semver when both parse as semver, else ISO dates); every `alternatives` name resolves to an entry that exists; `CATALOG_ID` is pinned so a rename is deliberate. |
| `catalog-compatibility.test.ts` | The live catalog is additive-only against the committed snapshot while the catalog id is unchanged. Removals, renames, new required props, optional-to-required, a removed or renamed event, a changed event `browserName`, and a removed part all fail. |
| `catalog-snapshot.test.ts` | The snapshot records the catalog id, every entry by name, each prop's optionality, each event's key and `browserName`, and each entry's parts — and nothing else — in stable key order, parts sorted. |
| `component-reachability.test.ts` | The directory walk, `COMPONENTS` in `scripts/package-config.mts`, and the `exports` map in `packages/core/package.json` agree in both directions; every subpath points at a built artifact; no component imports a sibling by relative path. |
| `parts-contract.test.ts` | Every entry declares at least `root` and `state`, with unique kebab-case part names; every declared part is emitted and every emitted part declared; `catalog.json` carries parts, description and states, with separate generated TypeScript declarations. |
| `personalization.test.ts` | Every entry declares a personalization schema or explicitly opts out, and every personalization prop carries a `.describe()`. |
| `state-completeness.test.ts` | Every registered component declares all five required states, with copy that obeys the voice rules. |
| `preview-payload.test.ts` | Curated preview payloads render something real — a populated mixed-kind grid, a chart with enough categories to draw a line, a sparkline with several points. |
| `preview-assets.test.ts` | Every relative asset reference (`./name.png`, `.jpg`, `.jpeg`, `.svg`, `.webp`, `.gif`) inside a curated preview's props, at any depth, exists under `tools/preview-assets/`. Closes [#100](https://github.com/ahling-works/agent-ui/issues/100). |
| `page.test.ts` (`stagePreviewAssets`) | The visual harness's own copy step actually stages every file from `tools/preview-assets/` next to a built page, not just that the file exists in the source directory. |
| `controlled-bindings.test.ts` | The generated consumer bindings describe every public Lit property and no private reactive state; element and custom-event identities stay unique; typed bindings include the catalog browser names. |

## Accessibility and interaction

| Guard | Rule |
|---|---|
| `a11y.test.ts` | Every component is axe-clean in every designed state and prop variant, with only `color-contrast` and `target-size` disabled and each named with its alternative coverage. One test per entry with its own 60 s budget, so a red names the entry and one slow entry cannot spend another's time. |
| `a11y-report.test.ts` | `tools/guards/a11y-report.json` covers exactly the catalog's entries, states and prop variants, with the rule list the harness currently evaluates and no recorded violation. Regenerate it with `pnpm snapshot:a11y`. |
| `announcements.test.ts` | Every entry is driven `ready` → each required state → `ready`, and each transition is announced exactly once: on the channel matching the state, with `ready` clearing both. A live region carrying a different fact is left alone; the ten entries that predate `SurfaceElement` keep their own roled block under the same once-per-transition rule, through a ratchet that may only shrink. |
| `keyboard.test.ts` | Every focusable element has an accessible name in every state and variant; no interactive element is removed from the tab order except a roving composite member with exactly one tab stop; focus styles use `:focus-visible`. |
| `motion-contract.test.ts` | A component declaring `@keyframes` also declares a reduced-motion block, in every prop variant; no rendered stylesheet hard-codes a colour outside a `var()` fallback. |
| `consent-boundary.test.ts` | Only `ToolCallCard` may render a consent control in its shadow root or emit a consent decision. See [The consent boundary](consent-boundary.md). |

### Measured in a browser

Two gates under [`../../tools/visual`](../../tools/visual) need layout, which
jsdom and happy-dom do not have, so they run under Playwright
(`pnpm visual`, or one entry with
`pnpm exec playwright test tools/visual/geometry-stability.spec.ts -g "<Entry> occupies" --project=chromium`).

| Gate | Rule |
|---|---|
| `axe-layout.spec.ts` | The two axe rules the jsdom sweep cannot evaluate, `color-contrast` and `target-size`, in a real browser, per entry and state. |
| `geometry-stability.spec.ts` | Every entry occupies the same host box in `loading` and `streaming` as in `ready`, within 1px. Known debt is a ratchet in `geometry-stability-baseline.ts`: one tuple per entry/state/box-field that still moves, with no magnitudes; a new tuple fails as unexpected, a tuple that stops moving fails as stale and must be deleted. Entries close their tuples by adopting the [reserved-size contract](states.md#reserved-size) (`reservesReadyBox` on `SurfaceElement`, or `renderArrivingLayout` directly); the falsifier tests at the bottom of the spec prove the detector and the ratchet fire. |

## Tokens, colour and motion

| Guard | Rule |
|---|---|
| `token-coverage.test.ts` | Component source contains no raw colour values, and every `var()` names a declared token and carries a literal fallback. |
| `token-contract.test.ts` | `root.css` declares exactly the contract's tokens with the contract's default values; the base rule carries a bare `[data-theme]`; branding recomputes only derived space and type tokens; every theme maps to a colour scheme; forced-colors is honoured; no token name mentions a hue. |
| `fallback-agreement.test.ts` | Each token carries exactly one fallback value across the whole component layer, and every allowed divergence is load-bearing and names its values, authority and resolution. |
| `motion-tokens.test.ts` | No raw duration or easing value inside a `transition` or `animation` declaration in component source. |
| `contrast.test.ts` | Every reachable personalization axis combination yields readable text, a locked axis cannot be overridden, and the shipped defaults are themselves readable. |
| `theme-contrast.test.ts` | Every text token clears WCAG AA on every surface its theme paints, and every selectable theme resolves a colour scheme. |
| `palette-contract.test.ts` | Every palette role belongs to the token contract, every palette name is a role rather than a hue, and the neutral fallback is the base rule. |
| `adapters.test.ts` | The MCP Apps and A2UI adapter stylesheets read only their host's own variable namespace, always with a fallback that matches the token contract, scoped to the themed element. |
| `cascade-layers.test.ts` | `root.css` publishes the layer order before any rule and leaves nothing outside `aui.tokens`; the loader claims every catalog component's stylesheet and wraps it exactly once, and every built bundle opens `aui.components` exactly once; no component source hand-writes a layer; the host adapters declare none; the Vitest CSS path stays exempt while happy-dom cannot parse a layer. The built-bundle half reads `packages/core/dist`, which `tsc -b` also writes: run `pnpm build:packages` last, as `pnpm gate` does, or that assertion reports every component at once. |

## Boundaries and packaging

| Guard | Rule |
|---|---|
| `protocol-isolation.test.ts` | Protocol vocabulary appears only under `packages/core/src/components/surface-shell/`, the three adapter packages and the other sites named in `protocol-isolation.ts` — including deprecated wire names, which a model is more likely to reproduce than the current ones. |
| `bundle-budget.test.ts` | Every component bundles under its budget, and the `BLOCKS` allowance list is honest in both directions. See [Bundle budget](bundle-budget.md). |
| `widget-csp.test.ts` | The built `ui://` document is a complete ASCII-only HTML5 document that inlines its script and tokens, references nothing external, declares no `@font-face`, and carries no `eval`. |
| `no-telemetry.test.ts` | No package source (`packages/*/src`, excluding tests) calls a network-capable primitive — `fetch(`, `XMLHttpRequest`, `navigator.sendBeacon`, `new WebSocket(`, `EventSource(`, an `Image` beacon — outside an explicit, reasoned allowlist. See [Support: Telemetry and network](../../SUPPORT.md#telemetry-and-network). |
| `gate.test.ts` | The gate itself: one gate command, a root solution tsconfig, an exposed generator, quality and package verification split without duplicate work, every external workflow action pinned to an immutable commit, and bounded job timeouts. |
| `variants.test.ts` | Unit coverage for the enum enumerator the sweeps depend on: unwrapping optional, default, nullable and refined schemas, and failing loudly on a wrapper it cannot see through. |

## Recipes

Manifest-driven over `getRecipes()`, not the catalog — see
[Recipes](recipes.md) for what a recipe is and the file shape these enforce.

| Guard | Rule |
|---|---|
| `recipes-tags-and-schemas.test.ts` | Every tag in every recipe variant's markup is a registered catalog tag; every element's bound data parses against that entry's own props schema; every `uses` entry names a registered catalog tag. |
| `recipes-a2ui-round-trip.test.ts` | A recipe's `a2ui` payload resolves and renders through the real `@ahling_dev/agent-ui-a2ui` runtime with zero errors, and the set of custom-element tags it actually mounts equals the html variant's tag set. |
| `recipes-axe-per-state.test.ts` | Every recipe mounts, in every state it declares, with zero axe violations (same disabled-rule list as `a11y.test.ts`). |
| `recipes-tokens-per-theme.test.ts` | Every recipe renders inside a real `aui-surface-shell` under `[data-theme]` light, dark and truedark with no `var(--aui-*)` naming a token outside the published contract, and none missing a literal fallback. |
| `recipes-determinism.test.ts` | `dist/recipes.json` serializes byte-identically across two independent calls; `recipes/index.ts`'s committed index matches the `recipes/<group>/*.recipe.ts` files on disk, in both directions, with no path indexed twice. |

## Shared modules

These carry no assertions of their own; the guards above import them.

| Module | Provides |
|---|---|
| `load-real-components.ts` | Imports every real component directory so `getCatalog()` reflects what is on disk. |
| `a11y-harness.ts` | Mounts an entry through its own `render()`, and the disabled-rule list. |
| `variants.ts` | `propVariants` and `VARIANT_CAP` — the state and enum sweep. |
| `manifest-predicates.ts` | The description and `.describe()` predicates shared by three guards. |
| `preview-assets.ts` | Recursive walk that finds relative asset references in a preview's props and reports which ones are missing from a given directory; `preview-assets.test.ts` runs it against `tools/preview-assets/`. |
| `source-scan.ts` | Repository-root file collection, CSS declaration parsing, and `var()` stripping. |
| `measure-bundle.ts` | The esbuild-and-gzip measurement and the budget constants. |
| `catalog-compatibility.ts`, `catalog-snapshot.ts`, `protocol-isolation.ts` | The comparison, snapshot and vocabulary logic their test files exercise. |
| `catalog-snapshot.json` | The committed additive-compatibility baseline. |
| `recipe-harness.ts` | Mounts a recipe's preview variant through the real A2UI runtime, one state override at a time; `mountedTagSet` reads the custom-element tags actually rendered. |
| `recipe-predicates.ts` | The tag, prop-schema, `uses`, index-drift and unresolved-token predicates the five recipe guards share. |

## Related

- [Authoring a component](authoring.md) — the workflow these guards protect.
- [Accessibility](accessibility.md) — what the axe and keyboard sweeps cover.
- [Bundle budget](bundle-budget.md) — the one guard with a number to negotiate.
- [Contributing](../contributing/README.md)
