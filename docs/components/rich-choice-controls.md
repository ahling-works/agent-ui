# Rich choice controls

`aui-button` and `aui-radio-group` can show visual information without
making that visual content part of the control's name or behavior. Both keep a
native control as the only focus and activation target.

## Button

The visible `label` remains mandatory and is the fallback whenever a host does
not support rich content. Controlled hosts can also set
`iconSvg` to a monochrome SVG with a positive `viewBox`. The component accepts
at most 8,192 characters and 64 geometry elements, rebuilds the SVG in a new
document, and rejects scripts, links, event handlers, external resources,
styles, transforms, text, and unsupported attributes. Invalid SVG leaves the
labelled button usable.

```ts
const action = document.querySelector('aui-button');
Object.assign(action, {
  label: 'Open report',
  accessibleLabel: 'Open the quarterly report',
  iconSvg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M4 12h16M14 6l6 6-6 6"/></svg>',
  iconPlacement: 'end',
  expanded: false,
  controls: 'quarterly-report-panel',
  opensInBrowser: true,
});
```

`accessibleLabel` names the inner native button. `pressed` maps to
`aria-pressed`, while `expanded` and `controls` map to `aria-expanded` and
`aria-controls`. Use `null` for `pressed` or `expanded` when the action does not
have that semantic. `opensInBrowser` adds the accessible description “Opens in
your browser” without changing the action name.

`iconSvg` is excluded from the A2UI schema so model-authored payloads cannot
supply markup. The other Button properties are bounded scalar values and are
available to A2UI. Button still accepts no children, which prevents projected
interactive descendants.

## RadioGroup

Each option can carry an optional `visual` value. The visual is inert and
`aria-hidden`; the required `label` remains the radio's spoken name.

```ts
group.options = [
  {
    value: 'deep-water',
    label: 'Deep water',
    visual: {
      kind: 'swatch',
      colors: [
        { red: 13, green: 111, blue: 106 },
        { red: 250, green: 246, blue: 239 },
      ],
    },
  },
  {
    value: 'large-humanist',
    label: 'Large humanist text',
    visual: { kind: 'text', text: 'Aa', scale: 'xl', font: 'humanist' },
  },
];
```

A swatch accepts one or two RGB records whose integer channels are each bound
to 0–255. A text sample accepts at most 16 characters, a scale of `sm`, `md`, `lg`, or `xl`, and a font stack of
`system`, `humanist`, `geometric`, `serif`, or `mono`. No HTML, CSS, URLs, or
event bindings are accepted. This structured value is part of the catalog and
A2UI schema and is accepted by the typed `options` property.

The native radios still own focus, Space, and arrow-key behavior. The component
keeps the controlled value and form association unchanged, and forced-colors
mode reduces samples to platform canvas ink while keeping their borders.

## Combobox

Use `aui-combobox` when the host needs to look up choices as people type.
The input keeps focus during search and list navigation. Down and Up move
through available options, Enter requests a choice, and Escape closes the
list while keeping the query. Use `aui-select` for a complete static list.

Listen for `aui-combobox-query-changed` and echo its `requestId` and `query` in
the `result` property. Set the result kind to `loading` while searching,
`ready` with an options array on completion, or `error` if the lookup fails.
The input stays usable in each of these states. Use an empty options array
when the search finds no matches.

Keep the most recent request ID in the host. Cancel or discard earlier
requests before writing `result`. The picker also ignores results for earlier
edits, even when the person types the same query again.

Listen for `aui-combobox-option-selected` to accept the opaque `value`.
Set `query` to the option label once you accept it. The host owns data lookup,
selection, and form submission.
