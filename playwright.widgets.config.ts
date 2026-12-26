import { defineConfig } from '@playwright/test';

/**
 * The built-widget smoke gate, deliberately separate from `playwright.config.ts`.
 *
 * It is a different kind of test with a different input: the visual suite
 * renders components from source through its own harness and compares
 * screenshots against committed baselines. This suite runs the built widgets
 * under the real MCP Apps CSP and checks MembersTable's responsive layout
 * and keyboard behavior without comparing screenshots.
 *
 * Run it with `pnpm smoke:widgets`, which builds the artifacts first.
 */
export default defineConfig({
  testDir: './tools/visual',
  testMatch: '**/{widget-smoke,app-host,members-table-keyboard,industry-workflows}.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.GITHUB_ACTIONS === 'true' ? 'github' : 'list',
  use: {
    browserName: 'chromium',
    /**
     * Escape hatch for an image that ships its own Chromium instead of
     * Playwright's pinned download -- a container with browsers baked in, or
     * an air-gapped runner. Unset (the normal case) this is `undefined` and
     * Playwright resolves its own build as usual. The path stays in the
     * environment rather than in this file, because a machine-absolute path
     * is never a committed value here.
     */
    launchOptions: process.env.AUI_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.AUI_CHROMIUM_EXECUTABLE }
      : {},
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    timezoneId: 'UTC',
    locale: 'en-US',
  },
  projects: [{ name: 'chromium' }],
});
