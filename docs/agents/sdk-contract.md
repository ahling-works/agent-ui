# The SDK contract

Read this to build an SDK for another language, or to change what the existing
ones share. `@ahling_dev/agent-ui-core` publishes two JSON files for it:

| Export | Contents |
|---|---|
| `@ahling_dev/agent-ui-core/sdk-contract.json` | Every catalog entry with its props as JSON Schema (draft 7), slots, events, selection guidance and a valid example. |
| `@ahling_dev/agent-ui-core/sdk-conformance.json` | Fixtures an SDK must reproduce: accepted trees with their exact HTML and A2UI output, rejected trees with their issue codes, custom recipes to keep or refuse, and a verdict for each props case. |

Both are generated from the live component registry by `pnpm build:packages`.

## The composition format

A composition is one tree of catalog entries, as JSON:

```json
{
  "id": "root",
  "component": "Stack",
  "props": { "state": "ready", "gap": "4" },
  "children": [
    { "id": "status", "component": "Badge", "props": { "label": "Ready to ship", "state": "ready" } }
  ]
}
```

The top element always has the id `root`. A child that fills one of its
parent's named slots carries `slot`. A tree holds at most 500 elements in 32
levels.

A **custom recipe** wraps a composition with `schemaVersion`, `name`, `title`,
`summary`, `category` and `whenToUse`, so it can be found later. The TypeScript
helpers are in `@ahling_dev/agent-ui-core/recipes`: `parseCustomRecipe`,
`validateComposition` and `projectComposition`. The [TypeScript SDK](typescript-sdk.md)
builds on them.

A custom recipe can also carry its look. Both keys are optional:

```json
{
  "theme": { "base": "dark", "tokens": { "--aui-color-accent": "#6d28d9" } },
  "page": { "title": "Release", "description": "One release.", "language": "en", "direction": "ltr", "image": "https://example.com/release.png" }
}
```

- `theme.base` is `light`, `dark`, `truedark` or `system`.
- `theme.tokens` holds up to 200 `--aui-*` tokens. A value is one plain CSS value
  of up to 400 characters. It cannot load anything, so `url()` and references to
  variables other than `--aui-*` are refused.
- `page` describes a whole page around the surface.

An SDK keeps both when it opens and saves a recipe. It sends `theme` in the
`createSurface` message. The host decides how to apply it.

## Issue codes

| Code | Severity | Meaning |
|---|---|---|
| `invalid-shape` | error | The document is not a composition, is over the size limit, or has a theme or page details that are not allowed. |
| `root-id` | error | The top element's id is not `root`. |
| `duplicate-id` | error | Two elements share an id. |
| `unknown-component` | error | The catalog has no entry with that name. |
| `children-not-allowed` | error | The entry does not accept children. |
| `unknown-slot` | error | The parent does not declare that slot, or the root names one. |
| `invalid-props` | error | The props fail the entry's schema. |
| `unknown-prop` | warning | The entry does not declare that prop, so it is left out of every output. |

## Rules JSON Schema cannot express

Some entries add a rule in code, such as "option values are unique".
`refinedPaths` lists the prop paths that carry one. An SDK that validates with
JSON Schema alone reports those paths as unchecked. The `validate_props` MCP
tool runs the full check.

Two more points follow JavaScript, not JSON Schema:

- `minLength` and `maxLength` count UTF-16 code units, so one emoji can count as
  two.
- Some props are trimmed before they are measured. Where that matters, the
  schema carries a `pattern` that refuses blank text.

## Proving an SDK

Load `sdk-conformance.json` and check four things:

1. Each `accepted` tree produces the same `html`, `uses` and `a2ui`.
2. Each `rejected` tree produces the same `code`, `severity` and `nodeId` list.
3. Each `recipes` document that is `valid` saves back as `saved` and opens with
   the same `createSurface`. The others are refused.
4. Each `props` case gets the same `valid` verdict. A case is the entry's
   `preview` with `set` applied and `omit` removed.
