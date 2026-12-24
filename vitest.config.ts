import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  /**
   * NO `@layer aui.components` wrapper here, deliberately — the one CSS path
   * that does not get the one every shipping build path shares
   * (`scripts/css-layer.mts`).
   *
   * happy-dom's CSS parser has no cascade-layer support: it reads `@layer x {`
   * as an unknown at-rule and then drops every rule nested inside it (its
   * parser only pushes a style rule when there is no parent rule —
   * `node_modules/happy-dom/lib/css/utilities/CSSParser.js`). Wrapping the
   * stylesheets on this path therefore would not layer the component CSS in a
   * test, it would DELETE it: every component would render unstyled while the
   * suite claimed to be reading what ships. Serving the authored source keeps
   * the declarations the tests assert against present and unmoved, and the
   * shipped wrapper is asserted against `dist/` instead.
   *
   * `tools/guards/cascade-layers.test.ts` pins both halves of that reasoning,
   * so this exemption fails loudly if happy-dom ever learns the syntax.
   */
  resolve: {
    alias: [
      {
        // The Node entry, which is what the package's own "node" condition selects.
        find: /^@ahling_dev\/agent-ui-sdk$/,
        replacement: fileURLToPath(new URL('./packages/sdk/src/index.node.ts', import.meta.url)),
      },
      {
        find: '@ahling_dev/agent-ui-core/surface-element',
        replacement: fileURLToPath(
          new URL('./packages/core/src/surface-element.ts', import.meta.url),
        ),
      },
      {
        /**
         * Resolve a component's own bare specifier to its SOURCE in tests.
         *
         * A composite component must import its sibling by the package's bare
         * specifier, not a relative path: each component is bundled separately
         * with `@ahling_dev/agent-ui-core/*` external, so a relative path gets
         * inlined and `@customElement('aui-x')` then runs twice — the build
         * dies with "already been used with this registry"
         * (`tools/guards/component-reachability.test.ts` forbids it).
         *
         * Under Vitest that specifier would otherwise resolve through the
         * package `exports` map to `dist/`, while `load-real-components.ts`
         * walks and imports `src/`. Two module instances of the same component,
         * both calling `@customElement` — the identical duplicate-registration
         * failure arriving from the opposite direction, and it took 15 test
         * files down at collection time on 2026-08-18.
         *
         * Single path segment only: `…/components/surface-shell/host-bridge`
         * is a nested entry point, not `<name>/<name>.ts`, and must fall
         * through to normal resolution.
         */
        find: /^@ahling_dev\/agent-ui-core\/components\/([^/]+)$/,
        replacement: fileURLToPath(
          new URL('./packages/core/src/components/$1/$1.ts', import.meta.url),
        ),
      },
    ],
  },
  test: {
    environment: 'happy-dom',
    include: ['packages/**/*.test.ts', 'tools/**/*.test.ts'],
    css: true,
    // Fails the whole run, before any file is even collected, if
    // packages/core/dist has never been built. See tools/guards/dist-precondition.ts
    // for why an in-file check cannot replace this: two of the guards it
    // covers die at collection, on a static import, before their own
    // top-level code can run.
    globalSetup: ['./tools/guards/dist-precondition.ts'],
    // The built MCP server module loads every built component for its live
    // schemas. Node has to load that graph itself: through Vite, the component
    // alias above would mix source and dist and register each element twice.
    server: { deps: { external: [/\/packages\/core\/dist\/mcp-server\//] } },
    // Concurrent ww-linux runs have pushed otherwise-green axe cases just past
    // Vitest's 5 s default and real-catalog loading hooks just past its 10 s
    // default. One bounded step of headroom absorbs that measured runner load;
    // the workflows retain their independent 30-minute hung-job ceiling.
    testTimeout: 10_000,
    hookTimeout: 20_000,
  },
});
