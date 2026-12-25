/**
 * Load one generated page and run the real client bundle inside it.
 *
 * Shared by the docs-site runtime tests. The point of going through the built
 * artifacts rather than importing `client/runtime.ts` directly is that both
 * defects these tests pin were invisible to anything that did not run the
 * shipped bundle against the shipped markup: one was a selector that only
 * collided once the page's own `<html>` carried a runtime-set attribute, the
 * other only showed up once a component's shadow root existed and its named
 * slots could be asked what had been assigned to them.
 *
 * Requires `pnpm docs:site` (or at least `node docs-site/build.mts`) to have
 * run, exactly as `site.test.mts` does.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');

export const dist = join(here, 'dist');

let built = false;

/**
 * Build the site once per test process.
 *
 * Every suite here reads `docs-site/dist`, and depending on some OTHER test
 * file having produced it is a hidden inter-file dependency: `node --test`
 * gives no ordering guarantee between files, so the suites failed in CI --
 * sub-millisecond, on the missing-file check -- while passing locally purely
 * because a build had happened first. Each file now makes itself sufficient.
 *
 * Rebuilding rather than reusing an existing `dist` is deliberate: a stale
 * directory from an older commit would otherwise be asserted against, which is
 * the failure mode where a suite reports on code that is no longer the code.
 * `build.mjs` needs the packages built, the same assumption `site.test.mts`
 * makes when it invokes the same script.
 */
export function ensureBuilt() {
  if (built) return;
  execFileSync(process.execPath, [join(here, 'build.mts')], { cwd: repoRoot, stdio: 'pipe' });
  built = true;
}

/**
 * @param {string} relativeHtmlPath page under docs-site/dist, e.g. 'index.html'
 * @returns {Promise<object>} the happy-dom Window, after the runtime settled
 */
/**
 * Serve `docs-site/dist` from a SEPARATE PROCESS, once per test process.
 *
 * The client bundle is split: the shell resolves per-component chunks relative
 * to its own script URL, so a component page fetches its component chunk plus
 * SurfaceShell's plus the shared chunks they import. Eval-ing the shell off
 * disk cannot satisfy those requests, and with resource loading switched off
 * the components never register -- the stage renders "No registered component
 * named X" and every shadow-root assertion here goes vacuous instead of
 * failing honestly.
 *
 * The server has to be out-of-process. happy-dom loads a page's scripts
 * synchronously: `document.write()` (and `Browser.goto()`) block the thread
 * until the fetch resolves, so an in-process `http` server never gets a turn
 * to answer and the call hangs until the test runner kills the file -- two to
 * five minutes per suite, with no failure message. Measured both ways before
 * settling on this.
 *
 * Nothing here names a chunk. The chunk filenames are content-hashed and the
 * hashes differ between a Linux and a Windows build of the same commit, so a
 * hardcoded filename would be a platform-specific test.
 */
const SERVER_SOURCE = `
const { createServer } = require('node:http');
const { readFileSync, existsSync, statSync } = require('node:fs');
const { join, extname, resolve } = require('node:path');
const root = resolve(process.argv[1]);
const MIME = ${JSON.stringify({
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain',
  '.txt': 'text/plain',
  '.xml': 'application/xml',
})};
createServer((request, response) => {
  const path = decodeURIComponent((request.url || '/').split('?')[0]);
  // happy-dom cannot parse the minified module chunks. Refusing them sends the
  // shell down its own fallback, the classic catalog script, with the same components.
  if (path.startsWith('/assets/chunks/component/')) { response.writeHead(404); response.end(); return; }
  const target = resolve(join(root, path.endsWith('/') ? path + 'index.html' : path));
  if (!target.startsWith(root) || !existsSync(target) || !statSync(target).isFile()) {
    response.writeHead(404); response.end('not found'); return;
  }
  response.writeHead(200, { 'Content-Type': MIME[extname(target)] || 'application/octet-stream' });
  response.end(readFileSync(target));
}).listen(0, '127.0.0.1', function () { console.log(this.address().port); });
`;

let serving = null;

async function distServer() {
  if (serving) return serving;
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, ['-e', SERVER_SOURCE, dist], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const port = await new Promise((resolve, reject) => {
    let buffer = '';
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      // The child prints only the port, then nothing else.
      const line = buffer.trim();
      if (line) resolve(Number(line));
    });
    child.on('error', reject);
    child.on('exit', (code) => reject(new Error(`docs-site: dist server exited early (${code})`)));
  });
  // The test process must not outlive it, and must not be held open by it.
  child.unref();
  if ('unref' in child.stdout && typeof child.stdout.unref === 'function') child.stdout.unref();
  process.on('exit', () => child.kill());
  serving = { child, port };
  return serving;
}

export async function renderPage(relativeHtmlPath) {
  ensureBuilt();
  const htmlFile = join(dist, relativeHtmlPath);
  if (!existsSync(htmlFile)) {
    throw new Error(`docs-site: ${htmlFile} is missing after building the site.`);
  }

  const { port } = await distServer();
  const happyDom = await import(
    pathToFileURL(join(repoRoot, 'node_modules/happy-dom/lib/index.js')).href
  );
  // Script loading is ON -- the page's own `<script defer src>` and the chunks
  // it pulls are the thing under test. Stylesheets stay off: nothing here
  // asserts on computed style, and parsing them on every page is pure cost.
  const win = new happyDom.Window({
    url: `http://127.0.0.1:${port}/${relativeHtmlPath.split('\\').join('/')}`,
    settings: {
      disableCSSFileLoading: true,
      // Off by default since happy-dom 20. The only scripts here are our own build output.
      enableJavaScriptEvaluation: true,
      suppressInsecureJavaScriptEnvironmentWarning: true,
    },
  });
  win.document.write(readFileSync(htmlFile, 'utf8'));

  // Wait for the page's OWN completion signal, not for the document to fall
  // quiet. `start()` sets `body.dataset.ready` once every example has finished
  // its first render, and `runtime.js` calls that out as the signal for
  // anything driving these pages.
  //
  // `waitUntilComplete()` cannot be used here: the split bundle installs
  // long-lived observers (the lazy diagram loader keeps an IntersectionObserver
  // alive), so happy-dom's task manager never settles and the await hangs until
  // the test runner kills the file -- four minutes per suite, not a failure
  // message. Polling a flag the page sets itself is both faster and honest
  // about what it is waiting for.
  const deadline = Date.now() + 120_000;
  while (win.document.body?.dataset?.ready !== 'true') {
    if (Date.now() > deadline) {
      const stage = win.document.querySelector('[data-example-stage]')?.textContent?.trim() ?? '';
      throw new Error(
        `docs-site: ${relativeHtmlPath} never signalled ready. Stage text: ${stage.slice(0, 200)}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return win;
}

/**
 * Everything the browser could execute, as one string.
 *
 * The shell alone is no longer the whole client: an assertion about what the
 * bundle does NOT contain has to read the chunks too, or it passes by looking
 * in the wrong file.
 */
export function bundleSource() {
  ensureBuilt();
  const assets = join(dist, 'assets');
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (full.endsWith('.js') || full.endsWith('.mjs')) files.push(full);
    }
  };
  walk(assets);
  return files.map((file) => readFileSync(file, 'utf8')).join('\n');
}
