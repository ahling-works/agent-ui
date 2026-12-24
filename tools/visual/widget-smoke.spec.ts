import { test, expect, type Page } from '@playwright/test';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { buildMcpAppCsp } from '../../packages/mcp-apps/src/server.js';

/**
 * Plan 9's acceptance test: a built widget loads in a real browser from a
 * `file://` origin, under the documented CSP, with zero console errors, and
 * renders. Every unit test in this repo bundles the widget and asserts over
 * the resulting string; none of them can tell a document that runs from one
 * that throws on line one and shows a blank page -- which is exactly what an
 * unlowered decorator, a mis-escaped glyph or a missing doctype produced.
 *
 * `file://` is the origin, not a convenience: it is the least privileged one
 * a host can hand the document (an opaque origin, no server, `'self'`
 * matching nothing fetchable), so a document that runs here runs anywhere.
 */
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WIDGETS_DIR = join(REPO_ROOT, 'artifacts/widgets');

/**
 * Keyed by worker PROCESS, not by widget id -- the same race `harness.ts`
 * documents on `harnessDirectoryName()`. `playwright.widgets.config.ts` sets
 * `fullyParallel: true`, so this file's own tests fan across several worker
 * processes, and every one of them calls `withHostCsp('stat-tile.html')`
 * because `SMOKE_ID` is constant. A path keyed only by the widget id let two
 * workers `writeFile` the same `stat-tile.html` at once; a third worker's
 * `page.goto` could then navigate to a file mid-truncation, so
 * `aui-stat-tile` never registered and the failure surfaced as a 30s
 * `waitForFunction` timeout instead of as a file race. `TEST_WORKER_INDEX` is
 * unique within one Playwright invocation (a replacement worker after a
 * failure still gets a fresh index), so it alone is enough to separate
 * workers within a single run; unlike `harnessDirectoryName()`, nothing here
 * deletes this directory once the run ends, so there is no cross-invocation
 * reuse to guard against and no need to fold in `process.pid` as well.
 * Measured 2026-09-03: 1 pass in 3 runs before this fix, 3 different tests
 * failing across the runs; 3 passes in 3 runs after.
 */
const SCRATCH_DIR = join(REPO_ROOT, 'test-results/widget-smoke', `worker-${process.env.TEST_WORKER_INDEX ?? 'main'}`);

/** One component widget, chosen because it renders data it is given. */
const SMOKE_ID = 'stat-tile';

type WidgetManifest = {
  readonly widgets: readonly {
    readonly id: string;
    readonly file: string;
    readonly resource: { readonly uri: string; readonly mimeType: string };
  }[];
};

async function readManifest(): Promise<WidgetManifest> {
  try {
    return JSON.parse(await readFile(join(WIDGETS_DIR, 'manifest.json'), 'utf8')) as WidgetManifest;
  } catch (cause) {
    throw new Error('No artifacts/widgets/manifest.json. Run `pnpm build:widgets` first.', { cause });
  }
}

/**
 * The host applies its CSP as a response header the view cannot see. There is
 * no response header on `file://`, so the policy goes in as a `<meta
 * http-equiv>` -- the same policy, enforced by the same code path, in a copy
 * written to `test-results/` so the shipped artifact stays byte-identical to
 * what the build emitted.
 *
 * It is added ahead of everything in `<head>`, because a policy that lands
 * after the script it governs does not govern it.
 */
async function withHostCsp(file: string): Promise<string> {
  const html = await readFile(join(WIDGETS_DIR, file), 'utf8');
  const meta = `<meta http-equiv="Content-Security-Policy" content="${buildMcpAppCsp()}">`;
  const policed = html.replace('<head>', `<head>\n${meta}`);
  expect(policed, 'the emitted document has a <head> to police').toContain(meta);
  await mkdir(SCRATCH_DIR, { recursive: true });
  const target = join(SCRATCH_DIR, file);
  await writeFile(target, policed, 'utf8');
  return pathToFileURL(target).href;
}

test('the manifest points at a real emitted document for the smoke component', async () => {
  const manifest = await readManifest();
  const widget = manifest.widgets.find((entry) => entry.id === SMOKE_ID);
  expect(widget, `${SMOKE_ID} is missing from the widget manifest`).toBeDefined();
  expect(widget!.resource.uri).toBe(`ui://aui/${SMOKE_ID}`);
  expect(widget!.resource.mimeType).toBe('text/html;profile=mcp-app');
  await expect(readFile(join(WIDGETS_DIR, widget!.file), 'utf8')).resolves.toContain('<!doctype html>');
});

test('a built widget runs under the host CSP from file:// with no console errors', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));

  await page.goto(await withHostCsp(`${SMOKE_ID}.html`));

  // Both custom elements upgraded: the shell the document ships, and the
  // catalog element the build slotted inside it.
  await page.waitForFunction(
    () =>
      customElements.get('aui-surface-shell') !== undefined &&
      customElements.get('aui-stat-tile') !== undefined,
  );

  // The shell rendered: its state region is the part that exists in every
  // state, so this is "Lit ran and produced DOM", not "one state happened to
  // be selected". Read through the shell's own shadow root rather than with a
  // descendant selector -- the slotted component has a `state` part of its
  // own, and a selector that pierces into it would pass on the wrong element.
  const stateRegion = await page.locator('aui-surface-shell').evaluate((shell) => {
    const region = shell.shadowRoot?.querySelector('[part="state"]');
    return region ? { role: region.getAttribute('role'), text: region.textContent?.trim() } : null;
  });
  expect(stateRegion, 'aui-surface-shell rendered no state region').not.toBeNull();
  expect(stateRegion!.role).toBe('status');
  expect(stateRegion!.text).not.toBe('');

  expect(problems, problems.join('\n')).toEqual([]);
});

test('a tool result binds its structuredContent onto the slotted component', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));

  await page.goto(await withHostCsp(`${SMOKE_ID}.html`));
  await page.waitForFunction(() => customElements.get('aui-stat-tile') !== undefined);

  // A top-level document is its own `window.parent`, which is what makes the
  // widget addressable here at all: the bridge listens for host notifications
  // on this window, so posting one to ourselves is the host's half of the
  // conversation.
  await page.evaluate(() => {
    window.postMessage(
      {
        jsonrpc: '2.0',
        method: 'ui/notifications/tool-result',
        // `params` is the spec's CallToolResult, whose `content` array is
        // required; the bridge drops a result without one.
        params: {
          content: [],
          structuredContent: { label: 'Open incidents', value: 12, unit: 'today', innerHTML: '<script>' },
        },
      },
      '*',
    );
  });

  const tile = page.locator('aui-stat-tile');
  await expect(page.locator('aui-surface-shell')).toHaveAttribute('state', 'ready');
  // The declared properties arrived as properties (Lit does not reflect these
  // to attributes), and the element rendered them.
  await expect
    .poll(async () => tile.evaluate((element) => (element as unknown as { label?: string }).label))
    .toBe('Open incidents');
  expect(await tile.evaluate((element) => (element as unknown as { value?: unknown }).value)).toBe(12);
  await expect(tile).toContainText('Open incidents');
  await expect(tile).toContainText('12');

  // `innerHTML` is not a declared catalog property, so the binding ignores it
  // rather than writing remote text into the element as markup.
  expect(await tile.evaluate((element) => element.innerHTML)).toBe('');
  expect(problems, problems.join('\n')).toEqual([]);
});

for (const component of ['avatar', 'person-profile', 'user-card']) {
  test(`${component} decodes its preview portrait without an asset server`, async ({ page }) => {
    await page.goto(await withHostCsp(`${component}.html`));
    await page.waitForFunction(tag => customElements.get(tag) !== undefined, `aui-${component}`);
    const setPortrait = (imageUrl: string) => page.evaluate(imageUrl => {
      window.dispatchEvent(new MessageEvent('message', { source: window, data: {
        jsonrpc: '2.0',
        method: 'ui/notifications/tool-result',
        params: { content: [], structuredContent: {
          state: 'ready', personId: 'maya', name: 'Maya Chen', imageUrl,
        } },
      } }));
    }, imageUrl);
    await setPortrait('./avatar-preview.png#aui-catalog-preview');

    const portrait = page.locator('aui-avatar img');
    await expect(portrait).toBeVisible();
    await expect.poll(() => portrait.evaluate(image => image instanceof HTMLImageElement && image.naturalWidth)).toBe(64);

    await setPortrait('./avatar-preview.png');
    await expect(portrait).toHaveAttribute('src', './avatar-preview.png');
  });
}

test('a recipe app discards its previous view when a replacement result is invalid', async ({ page }) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': buildMcpAppCsp() });
    const fixture = createReadStream(join(WIDGETS_DIR, 'quota-usage.html'));
    fixture.on('error', () => { response.destroy(); });
    response.on('close', () => { fixture.destroy(); });
    fixture.pipe(response);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a loopback widget server.');
    await page.goto(`http://127.0.0.1:${address.port}`);
    await exerciseRecipeApp(page);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      server.close(error => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
});

async function exerciseRecipeApp(page: Page) {
  await page.waitForFunction(() => customElements.get('aui-meter') !== undefined);

  const deliver = (structuredContent: object) => page.evaluate(data => {
    window.postMessage({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: { content: [], structuredContent: data },
    }, { targetOrigin: window.location.origin });
  }, structuredContent);
  const valid = {
    root: { state: 'ready' },
    header: { title: 'Workspace quotas', state: 'ready' },
    storage: { label: 'Storage', value: 72, state: 'ready' },
    exports: { label: 'Exports', value: 12, max: 10, state: 'ready' },
    note: { text: 'The quota resets at midnight UTC.', state: 'ready' },
  };

  await deliver(valid);
  const shell = page.locator('aui-surface-shell');
  const meter = page.getByRole('meter', { name: 'Exports' });
  await expect(meter).toHaveAttribute('aria-valuenow', '10');
  await expect(meter).toHaveAttribute('aria-valuetext', '12 / 10');

  await deliver({ ...valid, exports: { ...valid.exports, max: 0 } });
  await expect(shell).toHaveAttribute('state', 'error');
  await expect(page.locator('aui-meter')).toHaveCount(0);

  await deliver(valid);
  await expect(meter).toBeVisible();
}

test('a content-sized DataGrid reports its rows beyond the initial viewport', async ({ page }) => {
  await page.setViewportSize({ width: 590, height: 80 });
  await page.goto(await withHostCsp('data-grid.html'));
  await page.waitForFunction(() => customElements.get('aui-data-grid') !== undefined);

  // The page loads from a file, whose opaque origin cannot be a postMessage target, so the host's messages are dispatched directly.
  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', { source: window, data: {
      jsonrpc: '2.0',
      method: 'ui/notifications/host-context-changed',
      params: { displayMode: 'inline', containerDimensions: { width: 590, maxHeight: 2000 } },
    } }));
    window.dispatchEvent(new MessageEvent('message', { source: window, data: {
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: {
        content: [],
        structuredContent: {
          state: 'ready',
          label: 'Review queue',
          columns: [{ key: 'name', label: 'Document' }],
          rows: [{ name: 'Field guide' }, { name: 'Retention plan' }, { name: 'Release notes' }],
        },
      },
    } }));
  });

  const grid = page.locator('aui-data-grid');
  await expect(grid.getByText('Release notes')).toBeVisible();
  const heights = await grid.evaluate(element => {
    const scroll = element.shadowRoot?.querySelector('.scroll');
    if (!scroll) throw new Error('The Data Grid has no scroll area.');
    return { scroller: scroll.clientHeight, rows: scroll.scrollHeight, body: document.body.scrollHeight };
  });
  expect(heights.scroller).toBe(heights.rows);
  expect(heights.body).toBeGreaterThan(80);

  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', { source: window, data: {
      jsonrpc: '2.0',
      method: 'ui/notifications/host-context-changed',
      params: { displayMode: 'inline', containerDimensions: { width: 590, maxHeight: 100 } },
    } }));
  });
  await expect.poll(() => grid.evaluate(element => {
    const scroll = element.shadowRoot?.querySelector('.scroll');
    if (!scroll) throw new Error('The Data Grid has no scroll area.');
    return scroll.clientHeight <= 100 && scroll.scrollHeight > scroll.clientHeight;
  })).toBe(true);

  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', { source: window, data: {
      jsonrpc: '2.0',
      method: 'ui/notifications/host-context-changed',
      params: { displayMode: 'inline', containerDimensions: { width: 590, height: 80 } },
    } }));
  });
  await expect.poll(() => grid.evaluate(element => {
    const scroll = element.shadowRoot?.querySelector('.scroll');
    if (!scroll) throw new Error('The Data Grid has no scroll area.');
    return scroll.clientHeight;
  })).toBe(48);
});
