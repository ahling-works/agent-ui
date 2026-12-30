# Development commands

| Command | Output |
|---|---|
| `pnpm build:packages` | Every published package, the catalog, generated bindings and consumer guides. |
| `pnpm new:component <PascalName>` | Scaffold a catalog component. |
| `pnpm snapshot` | Refresh every committed record after a catalog change: SDK types, catalog, accessibility report, notices, Python SDK and API contract. Needs [uv](https://docs.astral.sh/uv/). |
| `pnpm snapshot:sdk-types` | Refresh only the SDK's typed factories. |
| `pnpm docs:site` | Local documentation and playground in `_site/`. |
| `pnpm build:widgets` | Standalone widget documents and MCP resource descriptors. |
| `pnpm pack:packages` | Rebuilds the packages and writes one tarball per package in `artifacts/packages/` with npm's `pack-manifest.json` and `vendor-pin.json`. The pin records the source commit, checkout status including Git-ignored inputs, and each tarball's SHA-256 and SHA-512 integrity. Use a clean checkout for a consumer pin. |
| `pnpm verify:packages` | Install packed consumers, typecheck them and exercise hosts in Chromium. |
| `pnpm gate` | Type checking, contract and component tests, package CLI and clean visual build. |
| `pnpm visual:linux` | Visual comparison in the pinned Linux browser environment. |
| `pnpm visual:changed` | The same, for only the components your change can redraw. |

## Publish the documentation site

The site runs on Cloudflare as the Worker `agent-ui-docs`, described in
[`wrangler.json`](../../docs-site/hosting/wrangler.json). A merge publishes nothing.

1. From a clean checkout of the commit you want live, run
   `SITE_URL=https://agent-ui.ahling.dev pnpm docs:site`. The address goes into every canonical link,
   the sitemap and `llms.txt`.
2. Run `pnpm docs:rules` to write Cloudflare's header and folder rules from
   [`headers.json`](../../docs-site/headers.json).
3. With `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` set, run
   `npx wrangler@4.173.1 deploy --config docs-site/hosting/wrangler.json`.
4. Open the live site and check a component page, the playground and `/llms.txt`.

To go back, run `npx wrangler@4.173.1 rollback --config docs-site/hosting/wrangler.json`.

## Collect release evidence

The npm release workflow carries the vendor pin with the tarballs and checks
their bytes against the clean source revision before registry preflight.

1. Open the candidate in a clean worktree using its exact commit.
2. Run `pnpm docs:showcase` on a dedicated local port. Keep the preview running.
3. From the same worktree, run `pnpm release:readiness http://127.0.0.1:4173/ /path/to/readiness.json`.
   Replace the port with the one shown by the preview. Use a new output file for each run.

The report records the source commit, verified tarball digests, matching preview
bytes, working-example files, documentation, and private package declarations.
The packed-consumer checks exercise the starter and packed hosts in Chromium.
Open the Plan Review example to verify the new workflow in the browser.

If you have an appearance decision for this commit, append the full commit SHA
and the decision reference as two arguments. The report records the reference
for that revision or leaves appearance pending. Keep the report and package
tarballs with the private candidate.
