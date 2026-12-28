# Authoring a component

For anyone adding a component to the catalog. One component is one folder plus
one manifest entry; everything else derives. This page answers "what do I run,
what do I have to fill in by hand, and what will fail if I forget?"

## Scaffold it

```sh
pnpm new:component StatTile
```

The name must be PascalCase (`^[A-Z][A-Za-z0-9]*$`), and the command refuses to
overwrite an existing folder. It writes three files under
`packages/core/src/components/<kebab-name>/`:

| File | Contents |
|---|---|
| `<kebab>.ts` | The Lit element plus its `defineComponent` entry and `registerComponent` call. |
| `<kebab>.css` | Token-only styles with literal fallbacks, and a `:focus-visible` ring. |
| `<kebab>.test.ts` | A starting suite asserting all five states and described props. |

The scaffold already passes every guard, so anything that fails afterwards is
something you changed. Fill in the description and the props first — the
description is prompt surface a model reads, written imperatively.

### The PascalCase-to-kebab caveat

The generator's conversion assumes single-capital word boundaries, so
`StatTile` becomes `stat-tile`. A run of capitals collapses instead of
splitting: `MCPCard` becomes `mcpcard`, not `mcp-card`. Prefer `McpCard` if you
want the tag name to read as expected.

### Decorated fields need `accessor`

No tsconfig in this repository sets `experimentalDecorators`, so TypeScript and
esbuild both use TC39 standard decorators. Under those, Lit's `@property()` on a
plain field throws *"Unsupported decorator location: field"* at runtime — an
error message that never mentions the fix.

```ts
@property({ type: String }) accessor label = '';
```

The generator template already does this; a hand-written component must too.

## Register it in three places

A component's existence is asserted in three places and only the first is
automatic. `tools/guards/component-reachability.test.ts` asserts all three
agree, in both directions.

| # | Where | Decides | Maintained |
|---|---|---|---|
| 1 | the directory walk in `tools/guards/load-real-components.ts` | what every guard sees | automatic |
| 2 | `COMPONENTS` in `scripts/package-config.mts` | what esbuild builds | by hand |
| 3 | the `exports` map in `packages/core/package.json` | what a consumer can import | by hand |

Missing from (3), the component ships in the tarball and
`@ahling_dev/agent-ui-core/components/<name>` resolves to nothing. Missing from
(2) is worse: `tsc` still emits the declaration file, so the import
type-checks and the editor offers full completion for a component that has no
JavaScript at runtime. The lists stay explicit on purpose — deriving the
published surface from a directory walk would auto-publish a half-written
component.

## Write the schema

Import Zod as a namespace, `import * as z from 'zod'`. The braces form keeps all
of Zod in a browser bundle.

| For | Write | Why |
|---|---|---|
| text with a length limit | `limitedText().max(200)` | Zod counts an emoji as one character. The kit, `maxlength` and the Python SDK count what `String.length` returns. |
| a whole number | `wholeNumber()` | Zod's `.int()` stops at 2^53 - 1 and skips the number's other rules. |
| a date and time | `instant('When it ends.')` | Zod's `.datetime()` refuses a time without seconds. |
| choices that look like numbers | `z.literal(['4', '2', '1'])` | `z.enum()` puts them in numeric order, and the order is published. |
| an optional prop | `.optional().describe('…')` | The description has to come last, or the prop has none. |

`limitedText`, `wholeNumber` and `instant` come from
`@ahling_dev/agent-ui-core/prop-schemas`. Give every list a `.max()`. Zod
describes each bad item in a list, which takes hundreds of times the memory the
item took to send, and it only stops early at a limit.

## Write the element

- Extend `SurfaceElement` and declare `static stateCopy`. Seventy-two of the eighty-two
  components do; it provides the reflected `state` property, the live regions
  and the `.state` markup for free. The generator's scaffold extends
  `LitElement` directly and hand-rolls its state block, which is also valid.
- Extend `WorkflowSurface` from `packages/core/src/workflow` for a read-only
  industry surface, and spread `WORKFLOW_ENTRY` into its entry. It supplies the
  heading, the measure, the item rows and their schema. Override `renderItems`
  when the name promises a table, a timeline, a board or another form, and
  describe only what the component shows.
- A list for one line of work, such as a punch list or a care plan, is not a
  component. Write it as a recipe with `defineRecordListRecipe`: `RecordList`
  shows its named facts through `fields`. `tools/guards/list-recipes.test.ts`
  fails when one of those names is published as a component.
- Compose a sibling component by its **bare specifier**
  (`@ahling_dev/agent-ui-core/components/badge`), never a relative path. Each
  component is bundled separately with siblings external; a relative path
  inlines the sibling and `@customElement` then runs twice, which fails the
  build with a duplicate-registration error.
- Forward every prop. `defineComponent` refuses an entry whose `props` key is
  absent from `elementProperties`: a prop a model can send but the element never
  reads is a silent no-op at run time.
- Declare `personalization`, or `null` to opt out. Omitting the field throws.
- Put the shared state stylesheet FIRST in your styles list, so anything your
  own sheet says about your own state block still wins:

```ts
import { stateStyles } from '../../state-styles.js';

static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
```

- **Override `renderLoading()` with a silhouette of your ready layout.** The
  default is three grey lines, which is honest but generic; a placeholder only
  earns its place if it is the SIZE of the thing it stands in for, and a
  generic block that the real content then displaces is a layout jump with
  extra steps. Return the primitives only — the wrapper and its `aria-hidden`
  are supplied around whatever you return.

```ts
protected override renderLoading(): TemplateResult {
  // A row: avatar, then the name line. The same shape this component draws
  // when it has something to draw.
  return html`<span class="sk-row"><span class="sk-circle"></span
    ><span class="sk-line"></span></span>`;
}
```

  `.sk-line`, `.sk-block`, `.sk-circle` and `.sk-row` are the whole vocabulary,
  and they carry the shimmer, the reduced-motion fallback and the
  forced-colours fallback with them. See
  [designed states](states.md#the-state-design-language).

  A component that does not extend `SurfaceElement` passes its silhouette as
  the last argument of the free `renderStateBody(host, kind, title, detail,
  action, silhouette)` instead; twenty entries in the catalog draw a shaped
  one today, between them.

  Two rules `tools/guards/state-design.test.ts` holds you to, both derived from
  your own rendered DOM rather than from a list anyone maintains:

  - a silhouette is built from those four primitives and nothing else, and
    carries no text — it sits inside `aria-hidden`, so a word in it is a word
    no reader will ever hear;
  - if your ready layout leads with a round mark (an `<img>`, a
    `part="avatar"`, a `part="marker"`), your silhouette draws a `.sk-circle`.
    That is the case where three generic lines misdescribe the layout most.

## Add a development warning

Add one when a composition **renders plausibly and is still wrong** — the
designed state on screen is honest for the person and says nothing the developer
can act on. Do not add one for something the type system, the catalog schema or
a guard already refuses; those fail earlier and harder.

A `SurfaceElement` subclass overrides one hook. The base class handles the
switch, the deferral past the update, the detached-element case, and the
`ready`-only gate; deduplication is `warnDev`'s job, so state the condition
plainly.

```ts
import { hasAriaLabel, warnDev } from '@ahling_dev/agent-ui-core';

protected override reportCompositionDefects(): void {
  if (this.heading.trim() === '' && !hasAriaLabel(this)) {
    warnDev(this, 'no-accessible-name', 'is open with an empty heading …');
  }
}
```

Four rules:

- Import `warnDev` from the **bare specifier**, never `'../../dev-warnings.js'`.
  A relative import is inlined into the component's own bundle, giving it a
  private copy of the switch that `enableDevWarnings()` never flips. Only the
  package root survives per-component bundling as a shared module.
- The code is a short, stable kebab-case slug; it is what a consumer filters
  their console on. Reuse an existing one for the same defect
  (`no-accessible-name` is shared by Button, Dialog and Drawer).
- The message says what is wrong, what to do, and what renders instead. Same
  voice rules as the state copy — no apology, nothing vague.
- A component that is not a `SurfaceElement` writes the `devWarningsEnabled()`
  check and the `queueMicrotask` deferral itself in `updated()`; ActionCard is
  the worked example.

Add the case to `packages/core/src/dev-warnings.test.ts` in both directions: the
defect warns, and the legitimate composition next to it stays silent. The user-
facing table is in
[using-components.md](using-components.md#development-warnings).

## What derives automatically

Add the folder and the entry, and these follow with no further edits: the
protocol-neutral `catalog.json`, `custom-elements.json` for editors, the
generated controlled TypeScript bindings, A2UI registration, one `ui://` MCP Apps
widget document, a page on the generated documentation site, and coverage by
every guard in `tools/guards`.

## Before you open a pull request

```sh
pnpm snapshot      # refresh the records that follow from the catalog, then read the diff
pnpm gate          # typecheck plus the whole guard and test suite
pnpm visual:changed  # compare pixels of the components this change can redraw; CI does the same
```

`pnpm gate` is what CI runs. Add focused regression coverage for the behaviour
you confirmed rather than broad speculative suites; the broad suites are the
merge gate.

## Related

- [The catalog](catalog.md) — every field of the entry you are filling in.
- [Guards](guards.md) — what each failure means.
- [Designed states](states.md) — the copy rules the scaffold starts you with.
- [Contributing](../contributing/README.md) — branching, commits and review.
