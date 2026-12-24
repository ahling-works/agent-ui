# Review rules for Sourcery

These notes apply to Sourcery reviews in this repository. They add to
[AGENTS.md](AGENTS.md) and the guides it links, which remain the source of the
rules quoted here.

## Rules a change must follow

- Keep catalog changes additive within a catalog ID. Removing or renaming a
  component, prop, slot, event or enum value without a new catalog ID breaks
  existing payloads. See
  [the additive compatibility rule](docs/components/catalog.md#the-additive-compatibility-rule).
- A change to `contracts/typescript-public-api.json` must come with a matching,
  deliberate public API change. Flag a refreshed fingerprint that only
  makes a failing check pass, especially when an export path or type was removed.
  See [the API contract](docs/contributing/api-contract.md).
- Lit decorated fields use standard decorators and need `accessor`, for example
  `@property({ type: String }) accessor label = '';`. A plain decorated field
  throws at runtime. See [authoring](docs/components/authoring.md).
- Import sibling components by their bare package path, not a relative path, so
  per-component bundles do not register a custom element twice.
- A new component is registered in `COMPONENTS` in `scripts/package-config.mts`
  and in the `exports` map of `packages/core/package.json`.
- Product safety controls live in host-owned light DOM, projected through
  `aui-action-card`. Only `ToolCallCard` may render approve or decline
  controls in its shadow root, and only for a widget boundary that owns consent.
  See [the consent boundary](docs/components/consent-boundary.md).
- Component styles use `--aui-*` tokens with literal fallbacks and keep a
  `:focus-visible` ring.
- Keep protocol SDK types (A2UI, AG-UI, MCP) inside their own package
  boundaries. Do not add product-specific component forks or copies; extend the
  catalog or the token contract instead. See
  [boundaries](docs/contributing/boundaries.md).
- Shipped consumer skills, `AGENTS.fragment.md` and machine docs are generated
  by `scripts/llm-surfaces.mts`. Change the generator and keep its
  compatibility checks rather than weakening them.
- Every package tarball keeps its `LICENSE` and `NOTICE`.

## Do not report

- Style in `dist/`, `artifacts/`, `_site/` or other build output. These paths
  are generated and ignored.
- Missing changes in consuming applications. Screen composition, persistence,
  identity and consent records belong to consumers, not this repository.
