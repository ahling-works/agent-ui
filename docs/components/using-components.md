# Using components

Build a review queue with a Select and a StatTile. Changing the team updates the count through a host event. The theme control applies the shipped token stylesheet.

[Open the starter example](../../examples/first-component/index.html)

## Install

Clone the repository for [the example](../../examples/first-component), copy it into a new folder, and install the published packages it uses at the same version:

```sh
git clone https://github.com/ahling-works/agent-ui.git
mkdir document-review
cd document-review
cp ../agent-ui/examples/first-component/{index.html,main.js,review-queue.mjs,workspace.css,build.mjs} .
npm init -y
npm install @ahling_dev/agent-ui-tokens@0.14.0 @ahling_dev/agent-ui-core@0.14.0 @ahling_dev/agent-ui-mcp-apps@0.14.0 @ahling_dev/agent-ui-ag-ui@0.14.0 @ahling_dev/agent-ui-a2ui@0.14.0 effect@4.2.0
npm install --save-dev esbuild@0.24.2
node build.mjs
```

`effect` is a peer dependency (`^4.1.7`): the host owns one copy and every Agent UI package shares it. Effect 3 hosts are not supported.

Open `dist/index.html` in Chromium. The queue starts at **12** for **Operations**. Focus **Team** and press **End** to see **27** for **Research**. Change **Theme** to **Light** or **Dark** to see the same components use the matching tokens. In a checkout, `pnpm verify:packages` builds this example from freshly packed tarballs and exercises both actions in Chromium.

## In a React app

Install `@ahling_dev/agent-ui-react@0.14.0` and render the catalog entries as components. Props are assigned as properties, so arrays and objects need no serializing, and each catalog event is a typed handler:

```tsx
import '@ahling_dev/agent-ui-tokens/root.css';
import { StatTile, Tabs } from '@ahling_dev/agent-ui-react';

<Tabs tabs={views} current={view} onTabSelected={({ detail }) => setView(detail.id)}>
  <StatTile label="Active agents" value={12} />
</Tabs>
```

The [workboard example](../../examples/react-workboard) is a controlled Kanban with a composer; `pnpm verify:packages` typechecks it, builds it from the packed tarballs and drives it in Chromium. The [package README](../../packages/react/README.md) covers refs, slots, server rendering and wrapping an element of your own.

## Add a component to an existing app

Import the token stylesheet and each component you render. For example:

```js
import '@ahling_dev/agent-ui-tokens/root.css';
import '@ahling_dev/agent-ui-core/components/stat-tile';
```

```html
<main class="aui-ui-root" data-theme="system">
  <aui-stat-tile label="Active agents" value="12" state="ready"></aui-stat-tile>
</main>
```

`root.css` declares the cascade on `:root` and on `[data-theme]`. The
`aui-ui-root` class is the convention for the element a consumer scopes its
own overrides to; override only public `--aui-*` properties there. See
[`../tokens/README.md`](../tokens/README.md).

## Import one component, not the catalog

Each component is its own entry point. Importing the subpath registers that
one custom element and pulls in that component alone.

```ts
import '@ahling_dev/agent-ui-core/components/data-grid';
```

The package root (`@ahling_dev/agent-ui-core`) deliberately does **not** re-export
`components/*`. A barrel there would make every consumer — including one that
only wants `defineComponent` or a type — load every registered element as an
unremovable side effect, defeating tree-shaking and the per-component
[bundle budget](bundle-budget.md).

| Subpath | What it is |
|---|---|
| `.` | Catalog, state, localization and [development-warning](#development-warnings) contracts. Registers no elements. |
| `./components/<kebab-name>` | One custom element, registered on import. |
| `./localization` | The locale context and formatting helpers alone. |
| `./surface-element` | `SurfaceElement`, `SurfaceStateCopy`, and the `LiveRegionMode` host-ownership type. |
| `./catalog.json` | The protocol-neutral catalog as data. |
| `./custom-elements.json` | The custom-elements manifest as data. |
| `./html-custom-data.json`, `./css-custom-data.json` | VS Code custom data for tag/attribute and `--aui-*`/`::part()` completion. |
| `./controlled` | Effect mount with typed properties, events, focus and scoped cleanup. |
| Four nested `./components/surface-shell/…` paths (`host-bridge`, `host-protocol`, `embedded/widget-entry`, `embedded/build-widget`) | Embedded-mode entry points. See [`../mcp-apps/README.md`](../mcp-apps/README.md). |

## Setting values

Use the attribute name and converter shown on the component's reference page. Set arrays, objects, and mixed types such as Select's `value` with JavaScript properties. The catalog describes each value's shape. [Catalog](catalog.md)

```ts
const grid = document.querySelector('aui-data-grid');
grid.columns = [{ key: 'customer', label: 'Customer', kind: 'text' }];
grid.rows = [{ customer: 'Northwind Traders' }];
grid.state = 'ready';
```

Every `SurfaceElement` also accepts `liveRegionMode`. Its default is
`standalone`; use `delegated` only when the composing host owns one equivalent
conditional announcement.

### Dialog variants and panel identity

`aui-dialog` has three explicit variants. `modal` is the existing blocking
task panel, `anchored` is a nonmodal panel positioned beside the element, and
`alert` is a modal `role="alertdialog"` for an urgent or destructive decision.
The element remains controlled in every variant: dismissal events ask the host
to change `open`; they never change it themselves.

Place an anchored dialog immediately after its trigger. `panelId` lands on the
actual element carrying `role="dialog"`, while `labelledBy` and `describedBy`
land on that same element. These values are bounded ID or IDREF tokens; invalid
values are ignored by the element and rejected by the catalog schema.

```html
<button id="account-trigger" aria-controls="account-panel" aria-expanded="true">
  Account
</button>
<aui-dialog
  open
  variant="anchored"
  placement="bottom"
  panelId="account-panel"
  labelledBy="account-trigger"
  heading="Account settings"
  dismissible
  state="ready"
></aui-dialog>
```

For an alert dialog, supply both `heading` and `description`. Set
`initialFocusId` to the light-DOM id of the least destructive projected action.
Without that explicit target, a dismissible alert initially focuses its Close
control; a nondismissible alert initially focuses the panel so its warning is
announced before any action.

```html
<aui-dialog
  open
  variant="alert"
  heading="Delete this project?"
  description="This action cannot be undone."
  initialFocusId="keep-project"
  state="ready"
>
  <button id="delete-project" slot="actions">Delete project</button>
  <button id="keep-project" slot="actions">Keep project</button>
</aui-dialog>
```

## Typing json properties

Every `kind: 'json'` property whose entries are objects has a named
TypeScript type exported from its own component module — the entry shape,
not a bag of `unknown`. Each type is `z.infer` of the same Zod schema the
component validates props against, so the shape can never drift from what
the element actually accepts. (A handful of `kind: 'json'` properties —
`stat-tile`'s `trend`, `approval-card`'s `effects`, `agent-form`'s
`validationErrors` — are plain `readonly string[]`; a named type would add
nothing over the array type itself, so none is exported for them.) Import
the type from the component's subpath alongside the value you build:

```ts
import '@ahling_dev/agent-ui-core/components/data-grid';
import type { DataGridColumn, DataGridRow } from '@ahling_dev/agent-ui-core/components/data-grid';

const columns: DataGridColumn[] = [{ key: 'customer', label: 'Customer', kind: 'text' }];
const rows: DataGridRow[] = [{ customer: 'Northwind Traders' }];
```

| Component | Prop | Exported type |
|---|---|---|
| `data-grid` | `columns` | `DataGridColumn` |
| `data-grid` | `rows` | `DataGridRow` |
| `select` | `options` | `SelectOption` |
| `choice-row` | `options` | `ChoiceRowOption` |
| `chart` | `series` | `ChartSeries` |
| `accordion` | `items` | `AccordionItem` |
| `transcript` | `entries` | `TranscriptEntry` |
| `timeline` | `entries` | `TimelineEntry` |
| `task-list` | `tasks` | `TaskListItem` |
| `tabs` | `tabs` | `TabsTab` |
| `list-row` | `actions` | `ListRowAction` |
| `list-row` | `menuItems` | `ListRowMenuItem` |
| `page-header` | `badges` | `PageHeaderBadge` |
| `page-header` | `meta` | `PageHeaderMetaFact` |
| `tool-call-card` | `input`, `output` | `ToolCallCardPayload` |
| `breadcrumb` | `items` | `Crumb` |
| `fact-grid` | `facts` | `FactGridItem` |
| `work-item-card` | `facts` | `WorkItemCardFact` |
| `filter-bar` | `options` | `FilterOption` |
| `flow` | `steps` | `FlowStep` |
| `interrupt-prompt` | `choices` | `InterruptChoice` |
| `menu` | `items` | `MenuItem` |
| `radio-group` | `options` | `RadioOption` |
| `record-list` | `records` | `RecordListItem` |
| `source-chips` | `sources` | `SourceRef` |
| `stepper` | `steps` | `Step` |
| `file-upload` | `selectedFiles` | `FileUploadItem` |
| `members-table` | `members` | `Member` |

`ToolCallCardPayload` is `unknown` — the component accepts any
JSON-serializable value and renders it as formatted JSON, so there is no
narrower shape to declare.

Every row in the table is pinned by a `<component>.types.test.ts` beside the
component: `expectTypeOf` proves the exported type is assignable to the
element's own inferred prop entry, and a `@ts-expect-error` counter-example
proves a wrong-shaped literal is rejected, so the name and the shape cannot
drift apart under `pnpm typecheck`.

### List row actions and intent

`ListRowAction` accepts plain text only: `label`, an optional decorative
`icon`, a fuller `ariaLabel`, an announced `description`, and optional
`pressed` toggle state. The element creates the inner ARIA relationship; do
not pass HTML or query its shadow root.

```ts
row.actions = [{
  id: 'pin',
  label: 'Pin',
  icon: '★',
  ariaLabel: 'Pin Northwind service agreement',
  description: 'Keeps this trail at the top of the list.',
  pressed: false,
}];
```

`aui-list-row-menu` keeps the original numeric `x` and `y` anchor fields and
adds `intent` plus `reason`. Handle `intent: 'rename'` from `reason: 'f2'`
directly; the other reasons request the host-owned menu. `pointerX` and
`pointerY` appear only for a real pointer context-menu, so keyboard and menu
button requests cannot be mistaken for pointer gestures.

## Forms

Ten entries are form-associated custom elements: put one in a `<form>` and it
submits its own value, answers `form.checkValidity()`, and is reset, disabled
and restored by the browser like a native control. No listener, no parallel
copy of the value, no hand-rolled submit.

The entry is keyed by the element's `name` **attribute**, and `required` is
read as an attribute too — the form entry list is built from attributes, so a
property-only host submits under an empty key and is never required.

```html
<form id="brief">
  <aui-text-input name="email" label="Work email" required></aui-text-input>
  <aui-select name="region" label="Region" required></aui-select>
  <aui-checkbox name="archive" label="Include archived documents"></aui-checkbox>
  <aui-slider name="timeout" label="Timeout" min="0" max="60"></aui-slider>
  <button type="submit">Send</button>
  <button type="reset">Reset</button>
</form>
```

```js
const form = document.getElementById('brief');
form.querySelector('aui-select').options = [
  { value: 'eu', label: 'Europe' },
  { value: 'us', label: 'United States' },
];
form.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(form); // email=…&region=eu&archive=on&timeout=30
});
```

### What each one submits

| Element | Value prop | Entry in the submitted `FormData` |
|---|---|---|
| `aui-text-input` | `value` | the text, always present — an empty box submits `''` |
| `aui-textarea` | `value` | the text, always present |
| `aui-number-input` | `value` | the number as a string; no entry when the value is not a finite number |
| `aui-slider` | `value` | the position on screen as a string |
| `aui-select` | `value` | the picked value; one entry per pick when `multiple`; no entry when nothing is picked |
| `aui-choice-row` | `value` | the chosen value; one entry per chip when `multiple` |
| `aui-radio-group` | `value` | the picked option value |
| `aui-checkbox` | `checked` | `on` when ticked; no entry at all when not |
| `aui-toggle` | `checked` | `on` when on; no entry at all when off |
| `aui-file-upload` | `selectedFiles` | one entry per chosen file **name** — never the bytes |

`aui-file-upload` is the one deliberate difference from its native
counterpart. The element never retains a `File` (it reads inert metadata and
clears the native input immediately), so it has no bytes to submit and does not
pretend otherwise. The names and the `valueMissing` check are what a form gets;
the bytes belong to the host that accepted the request.

`aui-radio-group` has two names, and they are different things: the `name`
**prop** groups the native radios inside its shadow root, the `name`
**attribute** is the form entry key. In a form, set both.

### Validity

| Flag | When it is raised |
|---|---|
| `valueMissing` | `required` on the element and no answer in it |
| `rangeUnderflow`, `rangeOverflow` | `aui-number-input` and `aui-slider`, when the value is outside `min`/`max` |
| `badInput` | `aui-number-input`, when the value is not a number at all |
| `tooLong` | `aui-textarea`, when the value is longer than `maxlength` |

Each element supplies its own message: the host's `error` (or `errorMessage`)
copy when it has one, and its own written line otherwise. An invalid element
blocks submission and matches `:invalid` exactly as a native control does.

Set a textarea's `maxlength` to `0` only when the host intentionally accepts an
unlimited response. In that mode the component omits the native `maxlength`,
reports the complete proposed value, and never raises `tooLong`. Positive limits
remain capped at 100,000 characters for embedded hosts.

`aui-field` activates its visible label like a native label: clicking it calls
the public `focus()` contract on the first enabled control in its default slot.
`aui-text-input`, `aui-select`, and `aui-textarea` forward that call to
their native shadow control. Read-only controls remain focusable; disabled
controls do not receive focus.

### Reset, disable, restore

<figure class="form-lifecycle" aria-label="Form lifecycle">
  <ul>
    <li><strong>First render</strong><span>Capture the initial value</span><span>The form can restore that value</span></li>
    <li><strong>Value changes</strong><span><span><code>setFormValue</code> and <code>setValidity</code></span></span><span>The submitted value and validity update</span></li>
    <li><strong>Form reset</strong><span><code>formResetCallback</code></span><span>The control returns to its initial value</span></li>
    <li><strong>Fieldset disabled</strong><span><code>formDisabledCallback</code></span><span>The control becomes disabled</span></li>
    <li><strong>Session restore</strong><span><code>formStateRestoreCallback</code></span><span>The control adopts the last submitted value</span></li>
  </ul>
</figure>

The initial value is snapshotted on the first render, not in the constructor:
parsed attributes arrive after a custom element's constructor runs, so an
earlier snapshot would reset the element to its class default instead of what
the markup said. `aui-file-upload` cannot restore — a list of names is not a
list of identified files — so a restore clears its selection.

On a runtime with no `ElementInternals` the ten behave exactly as they did
before form association existed: nothing throws, and nothing is submitted.



## Show terminal output and keyboard shortcuts

Use `aui-terminal-output` for numbered plain-text lines. Set `firstLine` to
the first loaded line number. Put loading, clipboard, and command actions in
the host. Use `revealLine(number, true)` to focus a loaded line after a
keyboard-initiated jump.

Use `aui-key-chord` to display a shortcut the host already supports. Supply
the active binding as `keys`, with visible `label` and spoken `spoken`
values. Use `kind="sequence"` for keys pressed in order. The host registers
the shortcut and chooses the binding for the active platform.

## Development warnings

Components never render a lie: a Button with an empty `label`, a Dialog with an
empty `heading` and a Select with no `options` all fall back to a designed state
that says what is missing. That copy is written for the person looking at the
screen, so it names the symptom and not the cause. Switch on development
warnings and the cause is printed once, to `console.warn`.

```ts
import { enableDevWarnings } from '@ahling_dev/agent-ui-core';

if (import.meta.env?.DEV) enableDevWarnings();
```

Off is the default and the shipped state; `disableDevWarnings()` turns it off
again. There is no `process.env` check and no global — a browser bundle has no
`process`, and one exported switch is one place the state can be set from. While
it is off the cost is a boolean read per update: no slot is walked, no attribute
is read, no message is built.

Every message is prefixed `[agent-ui-kit]` and carries the element's tag and a
stable code, so one console filter finds all of them:

```
[agent-ui-kit] aui-select (no-options): is ready with no options. …
```

Each element reports each code at most once, however many times it re-renders;
two broken elements on one page are two separate messages. Checks run after an
update, in the `ready` state the host asked for — enable the switch before your
surfaces mount.

| Code | Fires when |
|---|---|
| `unknown-state` | Any surface is given a `state` outside the six designed ones. The `error` state renders; the message names the value. |
| `missing-actions` | An ActionCard is `phase="offered"` with nothing in its `actions` slot. The card supplies no confirm control of its own — see [the consent boundary](consent-boundary.md) — so the gate is simply absent. |
| `no-accessible-name` | A Dialog or Drawer is open, or a Button is ready, with its naming prop empty and no `aria-label`/`aria-labelledby` on the host. |
| `no-options` | A Select is ready with an empty `options` array — usually `options` set as an attribute, which arrays do not have. |

The a11y and visual gates never enable it, so neither pays for it.

## Editor and tooling metadata

`package.json` declares `"customElements": "./dist/custom-elements.json"`, the
field web-component tooling looks for, so editors discover every catalog element
with no configuration. The generated manifest (schema version 2.1.0) carries
typed properties and their real attribute names, typed custom events, slots,
CSS Shadow Parts, the designed states with their copy, and the semantic tokens
each element consumes. The same file is importable as
`@ahling_dev/agent-ui-core/custom-elements.json`.

Two more generated files feed editors that read the [VS Code custom data
format](https://github.com/microsoft/vscode-custom-data) instead: `<aui-*>`
tag and attribute completion (`html-custom-data.json`) and `--aui-*` custom
property completion plus `::part()` names (`css-custom-data.json`), both
importable the same way (`@ahling_dev/agent-ui-core/html-custom-data.json`,
`@ahling_dev/agent-ui-core/css-custom-data.json`). Point VS Code at the copies
installed in `node_modules`:

```json
{
  "html.customData": ["./node_modules/@ahling_dev/agent-ui-core/dist/html-custom-data.json"],
  "css.customData": ["./node_modules/@ahling_dev/agent-ui-core/dist/css-custom-data.json"]
}
```

## LLM-facing surfaces

For an agent, not an editor: `@ahling_dev/agent-ui-core` ships
`dist/llms.txt` (one line per component — description, import path, docs
link, and `whenToUse`/`doNotUse`/`alternatives` where the catalog sets them),
the `agent-ui` skill at `dist/skills/agent-ui/SKILL.md` (how to pick an
entry, the three delivery modes, the consent boundary, the five states, the
token rule), and `dist/AGENTS.fragment.md` — a short block to paste into a
consumer's own `AGENTS.md`. All three are generated from `catalog.json`, never
hand-written, and cover every catalog entry. The docs site republishes the
same `llms.txt` at its own root (`docs-site/dist/llms.txt`).

## Related

- [The catalog](catalog.md) — where every one of those facts is declared.
- [Design tokens](../tokens/README.md) — the cascade `root.css` installs.
- [Events and parts](events-and-parts.md) — listening and restyling.
- [`packages/core/README.md`](../../packages/core/README.md) — the package-level reference.
