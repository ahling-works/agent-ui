/**
 * Shared setup for the browser-based gates: builds the harness page once,
 * discovers the real catalog through it, and hands back a URL to navigate.
 *
 * Two spec files need this (`visual.spec.ts` and `axe-layout.spec.ts`), and
 * Playwright gives each spec file its own worker PROCESS. Both would otherwise
 * build to the same path and delete it from under each other in `afterAll`, so
 * the output directory is keyed by a caller-supplied name -- the race is
 * designed out rather than papered over with `workers: 1`, which would also
 * serialise everything else for no reason.
 *
 * **Why the catalog is discovered through a browser** rather than imported
 * here: `loadRealCatalog()` (what the a11y and catalog guards use) only works
 * under Vitest's happy-dom environment. It dynamically imports every
 * component's real .ts module, each of which imports a .css file, which plain
 * Node -- and Playwright's TypeScript transform, which is not a bundler --
 * cannot load; and Lit's `customElements.define` needs a DOM that Node does
 * not have. So the one place the catalog is unambiguously real is the built
 * page itself, running in an actual browser. `page.ts` exposes
 * `window.__CATALOG_NAMES__` for exactly this. A component added later is
 * discovered, and swept, the moment it registers -- nothing to edit here.
 */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildPage, stagePreviewAssets } from './page.js';

const here = dirname(fileURLToPath(import.meta.url));

export type Harness = {
  /** `file://` URL of the built page. Append a query to select a cell. */
  readonly pageUrl: string;
  /** Every catalog entry name the built bundle actually registered, sorted. */
  readonly entryNames: string[];
};

type HarnessEnvironment = Readonly<Record<string, string | undefined>>;

/**
 * Names one worker PROCESS's scratch directory.
 *
 * Playwright reuses a parallel slot when it replaces a worker after a
 * failure, but gives every worker process a unique worker index. Keying the
 * directory by the reusable slot lets the exiting worker's `afterAll`
 * cleanup delete the replacement worker's newly built page. The process
 * index keeps those lifetimes disjoint.
 */
export function harnessDirectoryName(
  name: string,
  environment: HarnessEnvironment = process.env,
  processId: number = process.pid,
): string {
  const workerProcess = environment.TEST_WORKER_INDEX ?? 'main';
  return `visual-harness-${name}-${workerProcess}-${processId}`;
}

/**
 * @param name Distinguishes this caller's scratch directory from every other
 *   spec file's. Use the spec's own name.
 */
export async function startHarness(name: string): Promise<Harness> {
  // NOT under test-results/. That directory belongs to Playwright, which
  // cleans it at the start of a run -- and under CI it runs more workers, so
  // one worker's cleanup can delete the directory between another worker's
  // mkdirSync and its writeFileSync. That surfaces as a bare
  // "ENOENT: no such file or directory, open '.../page.html'" from a line that
  // just created the directory, which reads like a filesystem bug rather than
  // a race. Measured 2026-08-18, the first time this suite ran with CI=1.
  //
  // node_modules/.cache is gitignored, is nobody else's scratch space, and no
  // test runner truncates it mid-run. One page still serves every cell: the
  // harness page is generic (see page.ts) and the query string alone selects
  // entry/theme/brand/mode/state.
  //
  // Keyed by spec name, worker index, AND OS process. `fullyParallel: true`
  // fans one spec file's tests across several worker PROCESSES, and each worker
  // re-executes the module top level -- so each worker calls this function with
  // the same `name`. A name-only key made every worker of a file share one directory:
  // concurrent writeFileSync to the same page.html (a navigating reader can
  // catch a truncated file), and the first worker to finish its share runs
  // `afterAll` -> dispose() and deletes the page out from under the others.
  // TEST_WORKER_INDEX is unique within one Playwright invocation, including
  // replacements after a failure, but it restarts at zero in the next
  // invocation. A runner can return while a child process is still executing
  // its exit hook, so an immediate second invocation must not reuse that
  // directory. The OS process id closes that cross-invocation seam.
  // TEST_PARALLEL_INDEX is not sufficient: a replacement reuses the old slot.
  // The runner's collection pass loads spec files outside any worker, where
  // the worker variable is unset -- 'main'.
  const outDir = join(here, '../../node_modules/.cache', harnessDirectoryName(name));
  const pagePath = join(outDir, 'page.html');

  mkdirSync(outDir, { recursive: true });
  writeFileSync(pagePath, await buildPage(), 'utf8');
  // Same-origin relative preview images (Avatar's, UserCard's) are named
  // relative to wherever page.html lands, not to this file -- so every
  // caller that writes the page also stages the files it points at.
  stagePreviewAssets(outDir);
  const pageUrl = pathToFileURL(pagePath).href;

  // `fullyParallel` can run a file's `afterAll` once per parallel test group,
  // then reuse that same worker process for another group from the file. A
  // file-level disposer can therefore remove this page between two tests in
  // the same worker. Tie cleanup to the worker PROCESS instead: its unique
  // TEST_WORKER_INDEX directory remains valid for the process's whole life,
  // while replacement workers still use a different directory.
  process.once('exit', () => rmSync(outDir, { recursive: true, force: true }));

  // A short-lived browser, launched once, purely to read the registered
  // catalog off the built page. Any query works: `window.__CATALOG_NAMES__` is
  // set at module scope in the bundled script, before it even looks at
  // `entry`, so it is there whether or not this query names a real entry.
  const executablePath = process.env.AUI_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  const page = await browser.newPage();
  await page.goto(
    `${pageUrl}?${new URLSearchParams({
      entry: '__harness_discovery__',
      theme: 'light',
      brand: 'inherit-host',
      mode: 'inline',
      state: 'ready',
    })}`,
  );
  const entryNames = (await page.evaluate('window.__CATALOG_NAMES__')) as string[];
  await browser.close();
  entryNames.sort();

  return {
    pageUrl,
    entryNames,
  };
}
