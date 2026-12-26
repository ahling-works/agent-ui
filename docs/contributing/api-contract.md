# The TypeScript API contract

Read this when `pnpm test` fails on the API contract, or before you change a
public type, an `exports` map or a declaration that another package imports.
[`contracts/typescript-public-api.json`](../../contracts/typescript-public-api.json)
is a fingerprint of everything a consumer can see through the packages' typed
export paths. Refreshing it is a compatibility-review action; the gate only
verifies it.

## What it fingerprints

[`scripts/typescript-api-contract.mts`](../../scripts/typescript-api-contract.mts)
walks every published package and, for every entry in each `exports`
map that declares a `types` target, records:

| Field | Meaning |
|---|---|
| `declaration` | The declaration file that export path resolves to, relative to the package. |
| `sha256` | A digest over the whole transitive declaration graph reachable from it — every file path and every file's normalized text. |
| `files` | The sorted list of declaration files in that graph. |

The document is `{ schemaVersion: 1, packages: [...] }`, written as stable
pretty-printed JSON. Text is normalized before hashing — carriage returns
removed, trailing whitespace trimmed — so a line-ending difference is not a
contract change. That normalization assumes the `eol=lf` pin in
[`.gitattributes`](../../.gitattributes). The members of unions and of object
type literals are sorted first, because TypeScript writes them in the order it
happened to meet them. Interfaces, tuples, overloads and parameters are not.

Three structural rules are enforced while building it, independently of the
baseline:

- Every package must expose a typed package root (`.`).
- `@ahling_dev/agent-ui-core` must expose `./components/<name>` for every
  component in `COMPONENTS`.
- A declaration graph may not escape its own package directory. A public type
  that reaches a file outside the package would not ship in the tarball.

Because the digest covers the transitive graph, a change to an internal
declaration that a public type references is a contract change. That is the
point: a consumer's compiler sees those files too.

## Verify versus snapshot

```bash
pnpm verify:api-contract    # build, compare, fail on any difference
pnpm snapshot:api-contract  # build, rewrite the baseline
```

`verify` runs as the first step of `pnpm test`, so it is part of every gate. On
a difference it fails with the reason and tells you to review the change for
compatibility before snapshotting. Nothing rewrites the baseline
automatically — a baseline that updates itself cannot detect the removal it
exists to catch.

## When to snapshot deliberately

Snapshot when you have decided the API change is correct and compatible for the
release you are heading toward, not to make a red run green. Before running it:

1. Read the diff the failure describes. An added optional field is different
   from a removed export path.
2. Decide whether the change is additive. Removals and renames are breaking and
   need the coordinated version bump and the migration note in
   [`UPGRADING.md`](../../UPGRADING.md), not a quiet refresh.
3. Run `pnpm snapshot:api-contract` and commit the baseline in the same commit
   as the source change, so review sees both halves together.
4. Run `pnpm verify:packages`. The contract proves declarations agree with the
   baseline; only the isolated consumer proves those declarations actually
   resolve from an installed tarball.

## How it relates to the package proof

`pnpm verify:packages` reuses this script's helpers to build its consumer:
`typedExportEntries` enumerates the installed packages' typed export paths,
`consumerTypecheckSource` imports every one of them, and `consumerTsconfig`
typechecks that file twice — once under `Bundler` resolution and once under
`NodeNext`, both with `strict: true` and `skipLibCheck: false`. So the contract
answers "did the public types change", and the package proof answers "do they
work for someone outside this workspace".

## Related

- [Gates](gates.md) — where verification runs.
- [Commands](commands.md) — the two scripts in context.
- [Releasing](../contributing/gates.md) — version coordination and migration notes.
