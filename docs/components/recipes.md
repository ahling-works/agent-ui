# Recipes

For anyone who wants a ready-made composition of the catalog to start from,
or who wants to add one. A recipe is an authored composition of catalog
entries — markup and bound data, guarded, but not a component of its own. It
is what the Explore
gallery on the site shows, and it is the unit `llms.txt` and the `agent-ui`
skill hand an agent when "which component" is not enough and it needs "how do
these go together". The catalog MCP server exposes `list_recipes`,
`search_recipes`, `get_recipe`, and `render_recipe` over the same package data.

## Reuse a design in an app or chat

Start with the MCP tool `prepare_surface` for a headless agent workflow:

```json
{
  "name": "prepare_surface",
  "arguments": {
    "intent": "Show an account dashboard as a narrow inline result",
    "name": "dashboard",
    "context": { "placement": "inline", "widthPx": 360 },
    "mode": "a2ui",
    "surfaceId": "account-summary-1",
    "preferences": { "theme": "dark", "density": "compact" }
  }
}
```

The response contains the recipe and selection reasons, versioned usage,
theme tokens and host attributes, package dependencies, event contracts,
validation calls and host requirements. No model, browser, project write or
backend execution is involved. Without an explicit `name`, existing lexical
recipe search selects a unique best match; ties and misses return
`needs-selection`. Selection remains a candidate until its usage contract fits
the requested outcome. A `prepared` result still needs its validation calls and
host integration. Every mode includes prop-validation calls for the selected
fixture; replace their props with the final data and validate again. A2UI also
includes wire-message validation. Review `whenToUse`, particularly embedded-only recipes.

Pass `context.placement` as `inline`, `pane`, or `full-width`. Report the
usable content width in `context.widthPx` after subtracting the surrounding
chrome. With context, the tool considers variants that declare the placement,
meet their width requirements, and support the requested delivery mode. It
returns `needs-selection` if the strongest intent match lacks a fitting
variant or if more than one choice remains at that rank.
Omit context to use lexical selection and the preview default.

For individual steps or older servers, call `search_recipes` with the job the person wants to do, then `get_recipe`
to choose a variant. `render_recipe` accepts that variant in `html`, `a2ui`,
or `effect` mode and returns the installed package version, catalog id and
component imports. HTML needs both the markup and its bound `data`. Effect returns scoped TypeScript mounts.

For two instances of a design in one A2UI host, pass a distinct `surfaceId`
to each `render_recipe` call. This changes the two message envelopes without
changing the authored recipe. Validate the returned messages with
`validate_a2ui_payload` before mounting. Choose visual preferences separately
with `theme_overrides`; changing the style should preserve the host's data.

`dashboard/chat-summary` is a narrow inline result; `code-block-with-copy/agent-setup`
hands a coding agent the MCP server command. The Agent Workbench gallery is
the consumer for these variants. Examples use sample data. A2UI needs a host
with this catalog registered; an MCP Apps chat embed additionally needs a
negotiated widget resource. Return text and usage code in unsupported hosts.

## What a recipe is

```
packages/core/src/recipes/<group>/<name>.recipe.ts
```

`<group>` is `agent`, `application`, or `documentation` — the three Explore
groups. Each file's only job is one call:

```ts
import { defineRecipe } from '../define.js';

export const recipe = defineRecipe({
  name: 'approval-checkpoint',
  title: 'Approval checkpoint',
  summary: 'One decision a person must make, with the tool call behind it.',
  group: 'agent',
  category: 'approvals',
  uses: ['aui-approval-card', 'aui-stack', 'aui-tool-call-card'],
  variants: [
    {
      name: 'default',
      html: `
<aui-stack id="root">
  <aui-approval-card id="approval"></aui-approval-card>
  <aui-tool-call-card id="call"></aui-tool-call-card>
</aui-stack>
`.trim(),
      data: {
        root: { state: 'ready', direction: 'column', gap: '4' },
        approval: { title: 'Ship the 2.4 release', description: '…', risk: 'moderate', effects: ['…'], decision: 'pending', state: 'ready' },
        call: { toolName: 'deploy_release', phase: 'awaiting-approval', summary: '…', state: 'ready' },
      },
    },
  ],
  states: ['ready', 'loading'],
  whenToUse: ['Use for a single tool call a person must approve before it runs.'],
});
```

### The `html` and `data` split

`html` is nested `<aui-*>` tags and structure only — every element carries
an `id`, the top-level element's `id` is always `"root"` (the id the A2UI
runtime looks for), and there is no text and no attribute-encoded prop value.
`data` binds the actual props, keyed by element id, exactly as a controlled
consumer would set them as JS properties (`el.effects = [...]`) — the only
way to carry an array or object prop at all, since an HTML attribute can only
ever be a string. A nested child fills its parent's DEFAULT slot; a child that
should fill one of the generic named slots (`aui-split-shell`'s `primary`
and `secondary`, for instance) carries a plain `slot="primary"` attribute,
the same as ordinary light-DOM slot assignment. When a parent catalog entry
declares `slots`, recipe authoring checks each named child slot against that
list. Use an empty list for a component that accepts default children only.

Only catalog elements — nothing hand-styled, nothing that is not already a
registered component. A recipe that needs a composition the catalog cannot
express yet is the signal to promote it to a catalog entry of its own (see
[Authoring a component](authoring.md)), not to reach outside the catalog.

Use `Heading` to set the native document level independently of the visual
rank. Use `Section` to group related elements and supply a label if readers
need a landmark. The dashboard and review queue show both primitives.

Set `fit.placements` on a variant to list its supported placements. Add
`fit.minWidthPx` when the variant needs a measured minimum content width.
For example, the dashboard's full variant needs 560 CSS pixels, while
`chat-summary` declares inline placement.

### What `defineRecipe` derives

`packages/core/src/recipes/define.ts` validates the input against the REAL
catalog (`getCatalog()`) — every `uses` tag exists, every tag actually
composed across every variant is exactly the `uses` set, every bound prop
parses against that element's real props schema, every state is a real
designed state including `ready` plus at least one other — and then derives
two fields no recipe file writes by hand:

- **`effect`** generates scoped TypeScript mounts from each variant’s markup and data, including nested children and their slots.
- **`a2ui`** — the equivalent `createSurface`/`updateComponents` payload,
  derived from the same `html`/`data`, so the two delivery modes can never
  silently drift apart. `recipes-a2ui-round-trip.test.ts` still runs the REAL
  A2UI runtime end to end over it — deriving the payload removes the class of
  error where a hand-written one drifts from the html beside it; it does not
  make that guard vacuous.

The projections live on every variant. The recipe's top-level `a2ui` and
`effect` remain aliases of the first variant for compatibility. Older packages
only contain those aliases: `render_recipe` refuses a non-preview projection
that was not shipped instead of returning the wrong variant.

## Adding a recipe

1. Pick a `group` and `category` (a free lowercase-kebab string).
2. Write the file under `packages/core/src/recipes/<group>/<name>.recipe.ts`,
   composing only entries the catalog already has — check
   `packages/core/dist/catalog.json` (after `pnpm build:packages`) for exact
   prop names and shapes.
3. Add `group/name` to `RECIPE_MODULES` in `packages/core/src/recipes/index.ts`
   — a literal `import('./group/name.recipe.js')` line, not a computed path
   (Vite's dynamic-import analysis cannot resolve a two-segment computed
   specifier; `tools/guards/recipes-determinism.test.ts` checks the index
   matches the directory, in both directions).
4. `pnpm build:packages`, then `pnpm vitest run tools/guards/recipes-*.test.ts`.

## The five guards

Manifest-driven over `getRecipes()`, never a per-recipe opt-in — the same
shape as the catalog guards over `getCatalog()`. Full list with the exact
rule each enforces: [Guards → Recipes](guards.md#recipes).

1. **Tags and schemas** — every tag is a catalog tag; every bound prop
   parses against that entry's schema.
2. **A2UI round trip** — the derived `a2ui` payload resolves and renders
   through the real A2UI runtime with zero errors, and its rendered tag set
   equals the html variant's.
3. **Axe per state** — every declared state, mounted, zero axe violations.
4. **Tokens per theme** — mounted inside a real `aui-surface-shell` under
   light, dark and truedark, no unresolved `--aui-*` token.
5. **Determinism** — `recipes.json` serializes byte-identically twice; the
   committed index matches the directory.

## From a source file to the site

```mermaid
flowchart LR
    file@{ shape: docs, label: "group/name.recipe.ts\ndefineRecipe once" }
    build@{ shape: subproc, label: "build-packages\nderives effect + a2ui" }
    json@{ shape: cyl, label: "dist/recipes.json" }
    guards@{ shape: hex, label: "five recipe guards\ntags/schemas · a2ui · axe · tokens · determinism" }
    surfaces@{ shape: procs, label: "llms.txt · agent-ui skill" }
    site@{ shape: rect, label: "Explore on the site\ncard + page per recipe" }
    file --> build --> json
    json --> guards
    json --> surfaces
    json --> site
```

The [catalog MCP server](../mcp-apps/catalog-server.md) reads the same
`recipes.json` for discovery and rendering. The Workbench gallery consumes
the published file through `@ahling_dev/agent-ui-core/recipes.json`.

## Related

- [The catalog](catalog.md) — the entries a recipe composes.
- [Guards](guards.md) — every guard file, recipes included.
- [Authoring a component](authoring.md) — when a recipe should become a catalog entry instead.
