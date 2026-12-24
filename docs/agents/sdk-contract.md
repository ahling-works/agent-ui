# The SDK contract

Read this to build an SDK for another language, or to change what the existing
ones share. `@ahling_dev/agent-ui-core` publishes two JSON files for it:

| Export | Contents |
|---|---|
| `@ahling_dev/agent-ui-core/sdk-contract.json` | Every catalog entry with its props as JSON Schema (draft 7), slots, events, selection guidance and a valid example. |
| `@ahling_dev/agent-ui-core/sdk-conformance.json` | Fixtures an SDK must reproduce: accepted trees with their exact HTML and A2UI output, rejected trees with their issue codes, and a verdict for each props case. |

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

## Issue codes

| Code | Severity | Meaning |
|---|---|---|
| `invalid-shape` | error | The document is not a composition, or is over the size limit. |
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

Load `sdk-conformance.json` and check three things:

1. Each `accepted` tree produces the same `html`, `uses` and `a2ui`.
2. Each `rejected` tree produces the same `code`, `severity` and `nodeId` list.
3. Each `props` case gets the same `valid` verdict. A case is the entry's
   `preview` with `set` applied and `omit` removed.
