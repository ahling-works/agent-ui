# Setup

Use Node 24.18.1 and pnpm 10.34.5. From an isolated checkout run `pnpm install --frozen-lockfile` and `pnpm build:packages`. This generates the catalog, TypeScript declarations and machine-readable guides. Run `pnpm gate` before handing the checkout to a consumer.

Install the pinned browser with `pnpm exec playwright install chromium` before running isolated package consumers or browser tests.
