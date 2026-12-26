# Repository map

Where everything lives, and what owns what. Use this when you know what you want
to change but not which folder holds it, or when you are deciding where a new
file belongs. Anything generated is rebuilt from source and never committed.

## Top level

| Path | Owns |
|---|---|
| `packages/` | The published npm packages. One workspace package per directory. |
| `python/` | The Python SDK. Its component functions and bundled data are generated from a core build and committed, so it installs without Node. |
| `scripts/` | Build, pack, verify and release tooling, plus its own `node --test` suites. |
| `tools/` | Everything that tests or generates the library rather than shipping in it. |
| `fixtures/` | Recorded host payloads used as test input. |
| `contracts/` | The committed public-API fingerprint. |
| `docs/` | This documentation tree, including the design of record and the plans. |
| `docs-site/` | The generator for the component documentation site. |
| `.github/` | Workflows, code owners, and dependency updates. |
| `artifacts/` | Generated release output. Ignored by git. |

## `packages/`

| Directory | Package | Ships |
|---|---|---|
| `packages/tokens` | `@ahling_dev/agent-ui-tokens` | The `--aui-*` token cascade (`root.css`), the token contract and host adapters. |
| `packages/core` | `@ahling_dev/agent-ui-core` | The Lit component catalog. One component is one folder plus one manifest entry. |
| `packages/ag-ui` | `@ahling_dev/agent-ui-ag-ui` | The versioned AG-UI event boundary, reducer and host state store. |
| `packages/a2ui` | `@ahling_dev/agent-ui-a2ui` | The declarative A2UI catalog, payload, wire and secure surface runtime. |
| `packages/sdk` | `@ahling_dev/agent-ui-sdk` | Typed factories, validation, exports and recipes for hosts that build surfaces in code. |
| `packages/react` | `@ahling_dev/agent-ui-react` | One typed React component per catalog entry, generated from the built catalog. |
| `packages/studio` | `@ahling_dev/agent-ui-studio` | The recipe cookbook over MCP and the visual recipe builder. |
| `packages/mcp-apps` | `@ahling_dev/agent-ui-mcp-apps` | MCP Apps negotiation, the postMessage bridge, and `ui://` resource helpers. |

Each package publishes only `dist` plus its `package.json` and `README.md`.

## `tools/`

`tools` is itself a workspace package with its own `tsconfig`.

| Path | Purpose |
|---|---|
| `tools/guards/` | The Vitest guard suites and their shared harnesses. See [Guards](guards.md). |
| `tools/visual/` | The Playwright specs, the page harness, the container runner, and `__screenshots__/` baselines. See [Visual regression](visual-regression.md). |
| `tools/generator/` | `pnpm new:component` — the scaffold that starts guard-clean. |
| `tools/specimen/` | The specimen gallery build. |
| `tools/protocol-acceptance/` | The cross-protocol scenario used by render-equivalence checks. |
| `tools/preview-assets/` | Real assets the preview payloads reference, staged next to every built harness page. |
| `tools/snapshot-catalog.gen.ts` | The deliberate catalog-snapshot regenerator, run only through `pnpm snapshot:catalog`. |
| `tools/a11y-report.gen.ts` | The deliberate accessibility-report regenerator, run only through `pnpm snapshot:a11y`. |

## `docs/`

Each `docs/<section>/` directory is one section of the documentation site. Current
guard behavior and rationale live in `tools/guards/`, `tools/visual/`, and the
contributor runbooks.

The rest of `docs/` is the documentation tree this page belongs to, one folder
per audience.

## Generated output

| Path | Produced by |
|---|---|
| `artifacts/packages/` | `pnpm pack:packages` — coordinated package tarballs, `pack-manifest.json` and `vendor-pin.json` (source commit and sha256 per tarball). |
| `artifacts/widgets/` | `pnpm build:widgets` — one `ui://` document per component, `surface.html`, and `manifest.json`. |
| `docs-site/dist/` | `pnpm docs:build`. |
| `packages/*/dist/` | `pnpm build:packages`. |
| `test-results/` | The Playwright runs. |

## Root files worth knowing

`README.md` is the overview and task entry point. `SUPPORT.md` carries the
compatibility and support baselines, `UPGRADING.md` the coordinated-version
migrations. `AGENTS.md` holds repository contracts; `CLAUDE.md` imports it.
Toolchain pins live in `.node-version` and the
`packageManager` field; `.npmrc` sets `engine-strict` and the scope registry;
`.gitattributes` pins line endings.

## Related

- [Boundaries](boundaries.md) — what does not live here at all.
- [Commands](commands.md) — the script that builds each generated path.
- [Documentation home](../README.md) — the rest of the documentation.
