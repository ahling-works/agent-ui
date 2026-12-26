# Designed states

For anyone rendering a component while an agent is still working. Every
component in the catalog declares copy for six states and can render all of
them; five are mandatory. This page answers "which state do I set, what will
the component say, and what may I write in my own state copy?"

The rule exists because the interval between asking and answering is most of an
agent interaction, and it is where agent user interfaces are consistently
worst. A component that ships without those states is not finished.

## The six states

`SURFACE_STATES` in
[`../../packages/core/src/states.ts`](../../packages/core/src/states.ts) is the
whole vocabulary. `REQUIRED_STATES` is the same list without `ready`.

| State | Set it when | Typical rendering |
|---|---|---|
| `loading` | Work is in flight and nothing has arrived yet. | The state block replaces the body; a shimmer belongs here. A component that [reserves its size](#reserved-size) lays the shimmer over the body's box instead. |
| `streaming` | Partial content has arrived and more is coming. | Content already received stays visible, with a notice beside it. |
| `empty` | The request succeeded and there is nothing to show. | The state block, with an action — an empty screen is an invitation. |
| `error` | The component cannot render what it was given. | The state block, announced assertively. |
| `offline` | The connection dropped; what is on screen may be stale. | Last known content stays visible, with the warning. |
| `ready` | There is something to draw. | The component itself. |

`ready` is not in `REQUIRED_STATES` but every entry still declares copy for it:
components decide "is this a state I know?" by looking the value up in their
own copy object, so a missing `ready` would fall through to `error`. A value
outside the six is coerced to `error` rather than indexed blindly — being
honest that something is wrong beats a blank frame.

`offline` deliberately keeps showing the figure or the rows. A stale number
with a clear warning beats an empty tile, which reads as zero.

## State copy

Each state maps to a `StateCopy`: a required `title`, plus an optional `detail`
and `action`.

```ts
const STATE_COPY = {
  loading: { title: 'Loading rows' },
  streaming: {
    title: 'Rows are still arriving',
    detail: 'The rows already shown are complete; more are on the way.',
  },
  empty: {
    title: 'No rows match',
    detail: 'Nothing in this data set fits the current filter.',
    action: 'Widen the filter',
  },
  error: {
    title: 'Could not load these rows',
    detail: 'The data source returned nothing usable.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last rows received',
    detail: 'The connection dropped, so this may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Rows' },
} as const;
```

## The voice rules

`assertStateCopy` runs at definition time, so a violation fails where it was
written rather than in a later sweep.

| Rule | Rejected |
|---|---|
| No state apologises. | "sorry", "apology"/"apologise"/"apologize", "oops", "whoops", "unfortunately" in the title or detail. |
| An error names what failed. | "an error occurred", "something went wrong", "unknown error", or a title that is exactly "failed". |
| An empty state invites an action. | `empty` with no `action`. |

"Upload failed" and "Payment failed" pass: they name what failed. Bare
"Failed." does not. The wider copy rules — an action keeps its name through
the whole flow, so a control labelled "Approve" produces "Approved" — are in
[`../../README.md`](../../README.md).

## The state design language

Declaring five states is not the same as being able to tell them apart. Until
2026-09 every non-ready state rendered the same three lines of text — title,
detail, action — so `loading` and `empty` were the same grey block, `streaming`
showed nothing moving while something was very much moving, and `error` and
`offline` differed only in their words. A person had to READ a state to know
which one they were in, which is the work a designed state exists to save them.

[`../../packages/core/src/state-styles.css`](../../packages/core/src/state-styles.css)
gives each kind a shape once — exported as `stateStyles` from
[`state-styles.ts`](../../packages/core/src/state-styles.ts) beside it — and
every component adopts it by putting `stateStyles` first in its own styles
list. It is a `.css` file rather than a template literal so that it ships in
`@layer aui.components` with the component stylesheets: unlayered, a shared
default would outrank all eighty of them
([layers](../tokens/layers.md#how-the-wrapper-is-applied)). Adopting it changes
no class names:
`.state`, `.state-title`, `.state-detail` and `.state-action` are exactly where
they were.

| Kind | Mark | Tone | Why |
|---|---|---|---|
| `loading` | a shimmering skeleton silhouette | quiet — muted text, no glyph | Nothing has arrived; the placeholder is the shape of what is coming, and a glyph on top of it would be a second mark saying "not yet". |
| `streaming` | three pulsing dots | the accent role | The one thing streaming must not do is look finished, so its mark is the only one that moves. |
| `empty` | a plus in a ring | a soft hairlined tile | An empty screen is an invitation, not a void: the tile reads as a surface that is waiting, and the action sits in primary text. |
| `error` | a bang in a triangle | danger — a hairline and a `color-mix()` tint | A failure has earned the interruption; the title takes the danger role so the kind is legible before the words are read. |
| `offline` | a struck ring, plus a stale dot | warning — the same treatment in warning | Warning, not danger: the surface did not fail, it went quiet, and what is beside it may be out of date. |

Colour is never the only signal. Every kind carries its own MARK as well as its
own tone, so the five stay distinguishable in a forced-colours palette and to a
reader who cannot separate the two tints.

```mermaid
stateDiagram-v2
    direction LR
    state "loading - muted text, skeleton silhouette" as loading
    state "streaming - accent, three pulsing dots" as streaming
    state "empty - soft tile, glyph, primary action" as empty
    state "error - danger tint and hairline" as error
    state "offline - warning tint and stale marker" as offline
    state "ready - the component itself" as ready
    loading --> streaming : first partial content
    loading --> empty : nothing to show
    loading --> error : cannot render
    streaming --> ready : run completes
    ready --> offline : connection drops
    offline --> ready : reconnects
    error --> ready : host retries
    empty --> ready : content arrives
```

### The hooks

Five hooks and one event, all on `SurfaceElement`. A component that extends
`LitElement` directly calls the exported `renderStateBody(this, …)`,
`stateMark(kind)` and `renderArrivingLayout(kind, ready, block, true)`
instead; the markup is identical.

```ts
// The silhouette shown while loading. Return the PRIMITIVES only — the
// wrapper and its aria-hidden are supplied around whatever you return.
protected override renderLoading(): TemplateResult {
  return html`<span class="sk-row"><span class="sk-circle"></span
    ><span class="sk-line"></span></span>`;
}

// Reserve the ready box: both arrival states render renderReady() in flow
// underneath the state, so the box cannot change when the content arrives.
// See "Reserved size" below for what it asks of renderReady().
protected override get reservesReadyBox(): boolean {
  return true;
}

// What is drawn while streaming. The notice alone by default; override it to
// keep the content that already arrived. Open the template with a real
// element, never with an interpolation.
protected override renderStreaming(): TemplateResult {
  return html`<div class="root">
    ${this.renderReady()}${this.renderStateBlock('streaming')}
  </div>`;
}

// Keep the body under offline: a stale figure with a clear warning beats an
// empty tile that reads as zero. The base class composes body + marked block.
protected override get keepsContentWhenOffline(): boolean {
  return true;
}

// A component with its OWN action event dispatches both, so an existing
// listener keeps working.
protected override emitStateAction(state: SurfaceState, action: string): void {
  super.emitStateAction(state, action);
  this.activateAction(action);
}
```

The state block's action is a real `<button part="state-action" type="button">`.
Pressing it dispatches a composed, bubbling `aui-state-action` carrying
`{ state, action }`. It REPORTS; it does not act — nothing in the component
retries, reconnects or widens a filter. The copy names what the host should do,
and the host does it.

```ts
document.addEventListener('aui-state-action', (event) => {
  const { state, action } = (event as CustomEvent).detail;
  if (state === 'offline') reconnect();
});
```

The skeleton primitives are `.sk-line`, `.sk-block`, `.sk-circle`, and `.sk-row`
to lay a group out horizontally. They carry the shimmer, the reduced-motion
fallback and the forced-colours fallback with them, so a silhouette built from
them cannot forget any of the three.

### Silhouettes, and what the guard asks of them

A silhouette is the SHAPE of the layout that is coming, not a generic block the
real content then displaces. Most catalog entries draw a shaped one — `user-card` and `list-row` a portrait beside a name,
`record-header` a portrait over a title and its facts, `data-grid` its header
rule above three rows of cells at its own column count, `chart` bars above an
axis, `stepper` its markers in a row, `breadcrumb` its trail of links,
`stat-tile` and `honest-state` a label above a figure, `transcript` and
`task-list` three rows behind their marks, `activity-line`, `separator`,
`nav-item` and `resize-handle` the single line each of them is, `card` a
heading over a body block, `app-host` and `surface-shell` the one panel their
content will occupy, `split-shell` its two panels side by side, and the eight
remaining layout primitives — `box`, `center`, `container`, `flex`, `grid`,
`simple-grid`, `stack`, `wrap` — plus `aspect-ratio` the single block their
children will fill. A few — `flow`, `menu`, `number-input`,
`page-header`, `pagination`, `skeleton` and `spacer` — keep the honest default
of three lines, because three lines is what they are.

A silhouette stands in only for what is actually MISSING. `chart`'s header and
`stat-tile`'s label render in every state, so neither silhouette repeats them;
drawing a placeholder directly under the thing it stands in for is a second
copy, not a preview. `stat-tile`'s block is the figure, which is the part that
has not arrived.

A silhouette drawn into a compact notice is held to the size of the chip, not
the size of the surface: `approval-card`, `agent-form` and `interrupt-prompt`
pin their notice to a corner at under half the card's width, so their
silhouettes are two bars rather than a panel the height of the card behind
them.

A component outside `SurfaceElement` passes its silhouette as the last argument
of `renderStateBody(host, kind, title, detail, action, silhouette)`.

```mermaid
flowchart TD
  ready[Ready layout] --> lead{Leads with a round mark}
  lead -->|avatar, image or marker| circle[Silhouette draws sk-circle]
  lead -->|no| stack{Stack of text lines}
  stack -->|yes| default[Default three sk-line]
  stack -->|no| shaped[Shaped silhouette from the primitives]
```

Two rules are held per component by
[`../../tools/guards/state-design.test.ts`](../../tools/guards/state-design.test.ts),
both read from the component's own rendered DOM rather than from a list:
a silhouette contains only the four primitives and no text, since it sits
inside `aria-hidden`; and a component whose ready layout leads with a round
mark draws a `.sk-circle` while loading.

### Reserved size

A silhouette that is the shape of what is coming is still not the SIZE of it
unless something makes it so. Measured across the catalog
([`../../tools/visual/geometry-stability.spec.ts`](../../tools/visual/geometry-stability.spec.ts)),
a `aui-button` grew from 40px to 94px the moment it started loading, a
`aui-badge` from 26px to 63px, a `aui-eyebrow` from 10px to 66px: the
state block has its own padding and its own line of copy, and none of that is
the height of a pill. That is the reflow this whole language exists to
remove, and it happened at the one moment a person was reading.

The cure is the **reserved-size contract**: an arrival state occupies exactly
the box the ready render occupies, *by construction*. A component opts in by
returning `true` from `reservesReadyBox`, and the base class then renders
`loading` and `streaming` through `renderArrivingLayout` — the same mechanism
the eight layout primitives already used for themselves — instead of through a
state block of their own:

- `renderReady()` is rendered **in flow**, underneath the state, as the
  spacer. Under `loading` its ink is hidden (`visibility`, which keeps the box)
  and it is `inert` and `aria-hidden`, because it is last render's content and
  a reader must not reach it; under `streaming` it is readable and live,
  because what is on screen is real and current.
- The state block is laid **over** it, out of flow (`.state-keep` in
  [`state-styles.css`](../../packages/core/src/state-styles.css)), so it
  contributes no height. The host becomes the containing block for exactly
  those two states, at `:host`'s own specificity — a host positioned for its
  own reasons, like `aui-unread-dot`, keeps its rule.
- The silhouette fills that box: `.sk-line` and `.sk-block` stretch to the
  space reserved, so a placeholder is the control's size at every size token
  and every `--aui-density`, and a component's stylesheet states at most a
  radius (`button.css`, `badge.css`) or a fixed thickness for one line
  (`progress.css` keeps its second line the track's height).
- The streaming notice is the compact mark alone — the three dots in a chip
  small enough for a 16px mark, centred on the block axis at the inline end —
  with the title kept in the DOM for the accessible name and out of sight
  (`.state-reserved`). The layout primitives keep the worded chip; a Stack
  has room for a sentence and a Tag does not.

The box is therefore `ready`'s box on any font rasterizer, with no size to
declare and nothing to drift: the same render is measured on both sides. That
is why this is the primary mechanism rather than a per-component
`min-block-size` — a size written by hand agrees with the ready render by
coincidence of a font, and the pinned CI image and a developer's machine
measure `aui-textarea`'s loading box 21px apart.

What opting in asks of a component. `renderReady()` is now called BEFORE its
data has arrived, so it must render an honest empty shape from blank props
rather than throw — a pill with no label, an indeterminate bar. A control it
draws stays in the tree while streaming and must refuse a press:
`aui-button` reports `aria-busy` and drops the activation the way `busy`
does; `aui-toggle` disables its switch. `offline` is unaffected — that is
`keepsContentWhenOffline`'s question — and so are `empty` and `error`, which
are destinations rather than placeholders. A component that has NOT opted in
gets the default: the one-line silhouette in a state block of its own, which
is the smallest honest placeholder but not the size of what is coming.

Two escape hatches remain, and both are documented rather than implied.
`renderLoading()` still shapes the silhouette inside the reserved box (a
component that reserves its size and draws a round lead still draws a
`.sk-circle`). And a component whose ready render cannot be drawn without its
data overrides `renderStreaming()` or `renderStateView()` and composes its own
box-stable arrival — the `renderArrivingLayout` function is exported for
exactly that, and `aui-toggle`, which extends `LitElement` directly, calls
it with its own switch and its own roled block.

The first batch to adopt it — `badge`, `button`, `eyebrow`, `progress`,
`separator`, `spinner`, `status-pill`, `tag`, `toggle` and `unread-dot` —
measured zero drift in both arrival states afterwards, and their tuples left
the ratchet in
[`../../tools/visual/geometry-stability-baseline.ts`](../../tools/visual/geometry-stability-baseline.ts).
The second batch — `accordion`, `action-card`, `activity-line`, `avatar`,
`banner`, `breadcrumb`, `callout`, `card`, `checkbox` and `radio-group` —
closed the same way through `SurfaceElement.reservesReadyBox`. The third —
`chart`, `data-grid`, `diff-view`, `empty-state`, `fact-grid`, `field`,
`filter-bar`, `honest-state`, `list-row` and `members-table` — used
`reservesReadyBox` for the seven that extend the base class (`honest-state`
overrides `render()` wholesale for its offline-keeps-a-measured-reading
composition, so it calls the free `renderArrivingLayout` itself rather than
picking up the base class's routing — the same shape, the same result), and
the free `renderArrivingLayout` directly, the way `toggle` already did, for
`chart`, `data-grid` and `diff-view`, which extend `LitElement` and never
wanted the base class. `data-grid` also dropped a placeholder row it used to
add under `streaming` to hold a row's worth of height against the next one
landing — that row grew the table past `ready`'s own box, which the reserved
contract now holds directly. The fourth batch — `nav-item`, `page-header`,
`prompt-composer`, `record-header`, `record-list`, `skeleton`,
`source-chips`, `split-shell`, `stat-tile` and `stepper` — and the fifth —
`surface-shell`, `toast` and `user-card` — followed; `nav-item` drops native
navigation and its kept control reports `aria-busy` while streaming, and
`user-card` keeps its composed avatar out of the tab order while arriving.
`tool-call-card` stays in the ratchet on purpose: its tested
no-disclosure-while-arguments-are-partial guarantee conflicts with rendering
`renderReady()` as the arrival spacer, a product decision this contract does
not make. Every entry still listed in the ratchet is debt this contract is
meant to close, ten at a time.

### The motion rules

- Duration comes only from `--aui-dur-*` and easing only from
  `--aui-ease-*`. The guards reject a typed `200ms` or a bare `ease`.
- The state block enters on `--aui-dur-base` and `--aui-ease-entrance`: a
  few pixels of translate and a fade, no more. A state arriving is information,
  not an event.
- The token layer flattens every duration to `0ms` under
  `prefers-reduced-motion: reduce`, which is enough for a transition and NOT
  enough for an `@keyframes` animation — its `animation-name` keeps running at
  zero duration. So every animation is also switched off explicitly, and each
  leaves a resting frame that still says what it was there to say: the dots stay
  lit, the skeleton stays a solid bar, the block is simply already there.
- [`../../tools/guards/state-design.test.ts`](../../tools/guards/state-design.test.ts)
  holds all of this per component and per state, and extends
  `motion-contract.test.ts`: every `@keyframes` must be switched off for the
  selector that RUNS it, not merely accompanied by a reduced-motion block
  somewhere in the same sheet.

### The compact notice

Ten components keep their content on screen and show a chip beside it rather
than replacing the surface with a state block — a transcript still arriving,
a clipboard whose control is briefly disabled. A chip gets the same
marks in miniature through `stateMark(kind)`: one shimmering line for
`loading`, the same three dots for `streaming`, the stale dot alone for
`offline`.

Others keep their content and put the full block under it instead.
Twenty-seven do it by returning `true` from `keepsContentWhenOffline`, so the
base class composes body plus marked block: the nine layout primitives — `box`,
`center`, `container`, `flex`, `grid`, `simple-grid`, `stack`, `wrap` and
`split-shell` — plus `aspect-ratio`, `accordion`, `avatar`, `badge`,
`breadcrumb`, `card`, `eyebrow`, `fact-grid`, `list-row`, `members-table`,
`page-header`, `record-header`, `record-list`, `source-chips`, `status-pill`,
`tabs`, `tag` and `unread-dot`. Twenty of those override `renderStreaming` as
well, so streaming keeps what has already arrived too. `activity-line`,
`callout`, `tool-call-card` and `honest-state` compose the same shape inside
their own render rather than through the hook.

Which form a surface takes is a layout question; what is not optional is that
`streaming` and `offline` keep what has already arrived wherever keeping it is
honest. The exceptions are the controls: `prompt-composer` and `action-card`
replace themselves entirely, because a draft nobody sent and a consent gate
with half its controls missing are the two things a stale marker cannot make
safe to read. `honest-state` keeps only a MEASURED figure: its other three
statuses are each a claim about a read that has just stopped being true, and
"nothing is here yet" left standing while the source is unreachable is the
empty-versus-unavailable confusion the component exists to prevent.

Two things follow from keeping content, and both are part of the change rather
than polish on top of it. The state COPY has to describe the screen the person
is actually looking at — `honest-state`'s `offline` detail names the reading it
kept, and says the other true thing when there was no reading to keep, because
a surface that keeps a stale figure while announcing that nothing is drawn is
the defect that component exists to prevent. And a CONTROL that is kept is
inert: `tool-call-card`'s summary row stays visible while the call streams or
the line is down, so it is `disabled`, drops its `aria-expanded`, unrotates its
chevron and gives up the pointer cursor and the hover highlight — an affordance
on a control nothing can press is the same lie in a different register.

## How a state reaches assistive technology

```mermaid
stateDiagram-v2
    direction LR
    [*] --> ready : first render, live regions mount empty
    ready --> loading : host sets state
    loading --> streaming : partial content arrives
    streaming --> ready : run completes
    loading --> empty : nothing to show
    loading --> error : cannot render
    ready --> offline : connection drops
    offline --> ready : reconnects
    error --> ready : host retries
    empty --> ready : content arrives
    state "any value outside the six" as unknown
    unknown --> error : coerced, never indexed blindly
    note right of error
        announced assertively:
        role=alert, aria-live=assertive
    end note
    note left of loading
        loading, streaming, empty, offline
        announce politely: role=status
    end note
```

The host chooses the state; the base class chooses the channel. Only a change
after the first render is announced, and `ready` clears both channels.

## The base class and live regions

Seventy-two of the eighty-two components extend `SurfaceElement`
([`../../packages/core/src/surface-element.ts`](../../packages/core/src/surface-element.ts)),
which owns the state machinery so a component only has to know how to draw
itself when it has something to draw. It gives every subclass:

- a reflected `state` property, so `:host([state='loading'])` matches in the
  component's own stylesheet;
- a reflected `liveRegionMode` / `live-region-mode` ownership switch. Its
  `standalone` default keeps the component's channels; `delegated` removes
  them because a composing host owns one equivalent conditional announcement;
- two visually hidden live regions — `role="status"` with `aria-live="polite"`,
  and `role="alert"` with `aria-live="assertive"` — both `aria-atomic`;
- an empty live region on first render, because initial content is ordinary
  page content and not a change to announce, followed by an announcement on
  every subsequent state change;
- the class names each component's stylesheet already targets: `.state`,
  `.state-title`, `.state-detail`, `.state-action`, plus the shared shape
  (`.state-glyph`, `.state-text`, `.state-stale`, `.state-skeleton`, `.sk-*`).
  The stylesheet itself is a separate export, `stateStyles` — see
  [the state design language](#the-state-design-language).

Each subclass declares its own `static stateCopy`. Inheriting a parent's copy
is treated as a defect — a component's voice is its own — and construction
throws if the field is not the subclass's own.

## One announcement per transition

The two channels **own** the announcement. The visible state block is plain
content: it keeps `.state`, `part="state"` and `data-kind`, and carries no ARIA
role at all. So does a transient state notice a component shows beside its body.

That is the whole of #96. Before, the channel and the visible block said the
same words at the same moment, and a screen reader read every transition twice.
Urgency now travels through **which channel speaks** rather than through a role
on the block: assertive for `error`, polite for every other state, and `ready`
clears both.

```mermaid
stateDiagram-v2
    [*] --> ready
    ready --> error: assertive channel speaks
    ready --> loading: polite channel speaks
    ready --> streaming: polite channel speaks
    ready --> empty: polite channel speaks
    ready --> offline: polite channel speaks
    error --> ready: both channels cleared
    loading --> ready: both channels cleared
    streaming --> ready: both channels cleared
    empty --> ready: both channels cleared
    offline --> ready: both channels cleared
```

A surface may still keep a live region for a fact that is NOT a state
transition — a form's validation summary, an approval decision, a per-file
upload status, a flow's blocked reason, `HonestState`'s measured / empty /
unavailable / unwired reading. What is forbidden is a second exposed live
region repeating the words the channel has just announced.

`tools/guards/announcements.test.ts` drives every catalog entry through
`ready` → each required state → `ready` and asserts exactly that. Ten entries
predate `SurfaceElement` and have no channels — `ActionCard`, `Chart`,
`ChoiceRow`, `DataGrid`, `DiffView`, `StatTile`, `Stepper`, `SurfaceShell`,
`Toggle`, `ToolCallCard` — so they keep the role on their own state block,
which is their single announcement; the guard holds them to the same
once-per-transition rule through a list that may shrink and never grow. A
structural surface with nothing to say opts out of announcing entirely by
overriding `announcesStateTransitions`.

## Delegating announcement ownership

Use delegation when a host composes several framework surfaces beneath one
stage announcement:

```html
<output role="status" aria-live="polite" aria-atomic="true">
  Checking the local model
</output>
<aui-tabs live-region-mode="delegated">
  <aui-fact-grid></aui-fact-grid>
</aui-tabs>
```

The delegated parent and projected `SurfaceElement` children render their
visible state truth but no state channels. `FactGrid` also removes
`aria-live` from its `<dl>`, preventing the facts and the host stage from being
announced together. Switching a component back to `standalone` mounts empty
channels; an old delegated transition is never replayed. The next state change
uses the usual polite channel, or the assertive channel for an error.

`liveRegionMode` is a controlled host property rather than a model-authored
component prop. The controlled host exposes the same property.

## Related

- [The catalog](catalog.md) — the `states` field and where it is validated.
- [Accessibility](accessibility.md) — how states are swept by the axe and keyboard guards.
- [Authoring a component](authoring.md) — the copy the generator starts you with.
- [`packages/core/src/states.ts`](../../packages/core/src/states.ts)
