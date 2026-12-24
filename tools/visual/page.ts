/**
 * Bundles a self-contained HTML harness page that renders ONE catalog entry
 * in a real browser, selected entirely by URL query
 * (`?entry=DataGrid&state=ready&theme=dark&brand=brand-forward&mode=inline`).
 *
 * This is what the visual-regression gate points Playwright
 * at, and the only place `color-contrast` and `target-size` can run at all —
 * jsdom/happy-dom have no layout, so the a11y gate disables those two axe
 * rules by name and defers them here (`tools/guards/a11y-harness.ts`).
 *
 * Reuses `tools/specimen/build.mts`'s bundler settings rather than inventing
 * a second path — it already solved three defects that each produced a
 * blank page with an empty console the first time they were hit:
 *
 * 1. `target: 'es2022'`. The components use TC39 standard decorators, which
 *    no browser ships yet. At `target: 'esnext'` esbuild passes them through
 *    verbatim and the bundle is a syntax error before a single element
 *    registers. Naming a real target is what makes esbuild lower them.
 * 2. `charset: 'ascii'`. A host that serves this file without a charset
 *    header decodes any non-ASCII glyph as latin-1 and the script dies at
 *    parse time. Escaping to \uXXXX makes the bundle correct under any
 *    encoding rather than relying on a header this page won't control once
 *    it leaves this repo.
 * 3. The `<!doctype html>` at the top. Without it the browser is in quirks
 *    mode, where `<table>` does not inherit `color` from its ancestors, so
 *    a light-themed grid renders near-white text on white.
 *
 * Manifest-driven: the runtime module below never names a component. It
 * walks `packages/core/src/components/` at build time (the same walk
 * `tools/guards/load-real-components.ts` does for the guard suite) and
 * generates one static import per directory found, so a component added
 * later is covered here the moment it registers -- nothing to edit in this
 * file.
 */

import { build, type Plugin } from 'esbuild';
import { readFileSync, readdirSync, statSync, existsSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { componentCssLayerPlugin } from '../../scripts/css-layer.mts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../..');
const COMPONENTS_DIR = join(repoRoot, 'packages/core/src/components');

/**
 * Where a component's preview payload points a same-origin relative image
 * URL — Avatar's and UserCard's shared sample picture currently, and
 * anything a later component adds. `previewPayload()` is never rewritten to
 * fit wherever a caller happens to render, so the files it names have to
 * follow the built page instead: this is the one source directory every
 * writer of `buildPage()`'s output copies from, onto the SAME relative
 * path the preview payload already names. Miss a caller and its `<img>`
 * 404s and falls back to Avatar's own error handling, silently — the exact
 * defect this directory exists to close (see avatar-preview.png's own
 * history for how quietly that failure mode hides).
 */
export const PREVIEW_ASSETS_DIR = join(repoRoot, 'tools/preview-assets');

/**
 * Copies every file in {@link PREVIEW_ASSETS_DIR} next to a built page at
 * `destDir`, so a preview payload's same-origin relative URL (e.g.
 * `./avatar-preview.png`) resolves wherever that page is opened from —
 * `file://`, a Playwright navigation, or a manually built `page.html`.
 * Flat by design: nothing here nests a subdirectory, so a relative preview
 * URL never needs more than a bare filename.
 */
export function stagePreviewAssets(destDir: string): void {
  for (const name of readdirSync(PREVIEW_ASSETS_DIR)) {
    const source = join(PREVIEW_ASSETS_DIR, name);
    if (!statSync(source).isFile()) continue;
    copyFileSync(source, join(destDir, name));
  }
}

const sourceComponentResolver: Plugin = {
  name: 'source-component-registry',
  setup(buildContext) {
    buildContext.onResolve(
      { filter: /^@ahling_dev\/agent-ui-core\/components\/[^/]+$/ },
      (args) => {
        const component = args.path.slice(args.path.lastIndexOf('/') + 1);
        const sourcePath = join(COMPONENTS_DIR, component, `${component}.ts`);
        return existsSync(sourcePath) ? { path: sourcePath } : null;
      },
    );
  },
};

/**
 * The axis values the visual-regression suite sweeps.
 *
 * Pruned relative to the full space; the current reasons are recorded here:
 *
 * - themes: all three kept. Each one redefines the token set, not just a
 *   hue -- light, dark and truedark are three distinct visual surfaces.
 * - brands: all three kept. `inherit-host`, `blend`, and `brand-forward`
 *   now own deliberately different shell chrome, so a brand regression is
 *   visible and a baseline can fail for it.
 * - modes: `inline` and `fullscreen` kept, `pip` dropped. `pip` differs
 *   from `inline` only by a box-shadow (`surface-shell.css`), already
 *   asserted structurally by the existing token guards. Unlike brand, this
 *   axis is real: `fullscreen` sets `border-radius: 0` and
 *   `min-block-size: 100vb`. It is invisible in the cells where the shell's
 *   ground matches the page's (truedark paints both `#000000`), which is a
 *   render that happens to be unremarkable, not a prop that does nothing.
 * - states: `ready` and `error` kept, the other four dropped. The a11y
 *   sweep already mounts all six states; the other four change state copy
 *   (text), not layout, which is the only thing a real browser adds over
 *   jsdom/happy-dom.
 *
 * Recorded here so a pruned matrix stays auditable
 * in the code that enforces it rather than becoming an unpruned claim.
 */
/** Every `brand-strength` the shell accepts and the visual gate sweeps. */
export const BRAND_STRENGTHS = ['inherit-host', 'blend', 'brand-forward'] as const;

export const MATRIX = {
  themes: ['light', 'dark', 'truedark'],
  brands: BRAND_STRENGTHS,
  modes: ['inline', 'fullscreen'],
  states: ['ready', 'error'],
} as const;

/**
 * Every component directory under `packages/core/src/components/` that has
 * a `<dir>/<dir>.ts` entry file -- the same walk and the same file-exists
 * check `tools/guards/load-real-components.ts` uses to decide what to
 * `import()`. That loader dynamically imports each file for its Node-side
 * `registerComponent(...)` side effect; here the walk instead produces one
 * static `import` specifier per directory, because the module being built
 * has to run in a browser bundle, where a runtime-computed dynamic import
 * path can't be followed by esbuild at bundle time. Both walks exist so
 * that a component added later needs zero edits in either place.
 */
function findComponentDirs(): string[] {
  if (!existsSync(COMPONENTS_DIR)) return [];
  return readdirSync(COMPONENTS_DIR).filter(
    (entry) =>
      statSync(join(COMPONENTS_DIR, entry)).isDirectory() &&
      existsSync(join(COMPONENTS_DIR, entry, `${entry}.ts`)),
  );
}

/**
 * Source for the module esbuild bundles into the page's inline `<script>`.
 *
 * Plain JS, not TS: it is never type-checked by `tsc -b` (it exists only as
 * a string until esbuild parses it), so it is kept deliberately small and
 * close to the pattern already proven in `tools/guards/a11y-harness.ts`
 * (mount through the entry's own `render()`, props from `previewPayload`
 * with `state` applied last, await `updateComplete` before trusting the
 * shadow root) rather than inventing new mounting logic here.
 */
function buildRuntimeSource(componentDirs: string[]): string {
  const componentImports = componentDirs.map(
    (dir) => `import '@ahling_dev/agent-ui-core/components/${dir}';`,
  );

  return [
    "import { html, nothing, render } from 'lit';",
    "import { getCatalog } from '@ahling_dev/agent-ui-core';",
    "import { previewPayload } from '../preview-payload.js';",
    "import { toTokenOverrides } from '@ahling_dev/agent-ui-tokens';",
    ...componentImports,
    '',
    'function readQuery() {',
    '  const params = new URLSearchParams(location.search);',
    '  return {',
    "    entry: params.get('entry') ?? '',",
    "    state: params.get('state') ?? 'ready',",
    "    theme: params.get('theme') ?? 'dark',",
    "    brand: params.get('brand') ?? 'inherit-host',",
    "    mode: params.get('mode') ?? 'inline',",
    "    accent: params.get('accent') ?? '',",
    "    density: params.get('density') ?? '',",
    "    textScale: params.get('textScale') ?? '',",
    '  };',
    '}',
    '',
    "// Exposes the catalog this bundle actually registered to whatever loads",
    '// this page -- the only way anything outside the bundle\'s own module',
    '// scope (a Playwright `page.evaluate`, chiefly) can see what',
    '// `getCatalog()` returned, since `main()` below only reads it',
    '// internally. Runs unconditionally at module scope, before `main()` and',
    '// independent of whether the query string names a valid entry, so',
    "// `tools/visual/visual.spec.ts` can discover every real entry name by",
    '// asking the browser rather than maintaining a second, hand-written',
    '// list that could drift from the real catalog.',
    'window.__CATALOG_NAMES__ = getCatalog().map((entry) => entry.name);',
    '',
    'async function main() {',
    '  const query = readQuery();',
    '',
    "  // The root element (document.documentElement, ':root' in root.css) is",
    '  // what a theme name actually keys off of.',
    "  document.documentElement.setAttribute('data-theme', query.theme);",
    '',
    '  const found = getCatalog().find((entry) => entry.name === query.entry);',
    '  if (!found) {',
    "    throw new Error('visual harness: unknown catalog entry \"' + query.entry + '\"');",
    '  }',
    '',
    '  // state applied LAST so it always wins over whatever previewPayload',
    '  // generated for that key -- same rule as mountEntry() in',
    '  // tools/guards/a11y-harness.ts.',
    '  const props = Object.assign({}, previewPayload(found), {',
    '    state: query.state,',
    '    displayMode: query.mode,',
    '  });',
    '',
    '  // SurfaceShell is the one catalog entry that projects children. Giving',
    '  // every render call this tiny generic child keeps the harness manifest-',
    '  // driven while making its ready state an actual visible surface rather',
    '  // than a blank baseline that cannot prove brand chrome changed.',
    '  const app = document.querySelector("#app");',
    "  if (!app) throw new Error('visual harness: #app mount point is missing');",
    "  const standaloneShell = found.name === 'SurfaceShell';",
    "  const wrapper = standaloneShell ? null : document.createElement('aui-surface-shell');",
    '  if (wrapper) app.append(wrapper);',
    '  const previewChildren = (id) => {',
    "    if (found.name === 'Toolbar') return html`",
    '      <aui-button label="Bold" variant="outline" .pressed=${true} state="ready"></aui-button>',
    '      <aui-button label="Italic" variant="outline" .pressed=${false} state="ready"></aui-button>`;',
    "    if (!['primary', 'secondary'].includes(id) && found.slots?.some((slot) => slot.name === id)) return nothing;",
    '    return html`<span data-visual-harness-content>Sample surface content</span>`;',
    '  };',
    '  render(',
    '    found.render({',
    '      props: props,',
    '      // Generic text proves ordinary child projection, including the layout',
    '      // panes. Other named slots can have a different contract, such as',
    '      // the decorative send glyph.',
    '      // Focused contract specs mount valid named-slot content instead.',
    '      children: previewChildren,',
    '      dispatch: () => undefined,',
    '    }),',
    '    wrapper ?? app,',
    '  );',
    '',
    '  const mounted = (wrapper ?? app).firstElementChild;',
    '  if (!mounted) {',
    "    throw new Error('visual harness: ' + query.entry + ' rendered no element for state \"' + query.state + '\"');",
    '  }',
    '',
    "  // SurfaceShell's contract says never to nest one Surface inside another.",
    '  // When SurfaceShell itself is the catalog entry, configure that rendered',
    '  // element directly; every other entry receives one host shell wrapper.',
    '  const shell = standaloneShell ? mounted : wrapper;',
    "  shell.setAttribute('display-mode', query.mode);",
    "  shell.setAttribute('brand-strength', query.brand);",
    '  if (wrapper) shell.setAttribute("state", "ready");',
    '  const preferences = {',
    '    accent: query.accent || undefined,',
    '    density: query.density || undefined,',
    '    textScale: query.textScale ? Number(query.textScale) : undefined,',
    '  };',
    '  for (const [token, value] of Object.entries(toTokenOverrides(preferences))) {',
    '    shell.style.setProperty(token, value);',
    '  }',
    '  window.__VISUAL_SHELL__ = shell;',
    '',
    "  // Lit's shadow root populates on the element's first update, which Lit",
    '  // schedules as a microtask -- requestUpdate() alone does not flush it',
    '  // before a caller reads shadowRoot (this bit the a11y guard once: every',
    '  // shadow root came back empty). Awaiting updateComplete on BOTH the',
    '  // mounted entry and the wrapping shell is what actually flushes both',
    '  // renders before the readiness signal below fires.',
    '  await Promise.all(',
    '    [mounted, wrapper]',
    '      .filter((el) => el && el.updateComplete)',
    '      .map((el) => el.updateComplete),',
    '  );',
    '',
    '  // The designed states arrive through a short entrance animation',
    '  // (state-styles.css: opacity and a 4px rise). A measurement taken while',
    '  // it is still running reads a blended colour or a shifted box -- the',
    '  // near-white accent cells once failed color-contrast at 4.2:1 on a text',
    '  // colour that measures 4.5:1 at rest. Wait for every finite animation',
    '  // to finish before signalling readiness; the infinite loading pulse is',
    '  // deliberately left running. document.getAnimations() does not report',
    '  // animations inside shadow trees in Chromium (measured: the state block',
    '  // sat at opacity 0.39 while the list was empty), so walk the composed',
    '  // tree and ask each element for its own.',
    '  const settling = [];',
    '  const walk = (root) => {',
    '    for (const el of root.querySelectorAll("*")) {',
    '      for (const animation of el.getAnimations()) {',
    '        const timing = animation.effect?.getComputedTiming();',
    '        if (!timing || !Number.isFinite(timing.iterations) || !Number.isFinite(timing.endTime)) continue;',
    '        settling.push(animation.finished.catch(() => undefined));',
    '      }',
    '      if (el.shadowRoot) walk(el.shadowRoot);',
    '    }',
    '  };',
    '  walk(document);',
    '  await Promise.all(settling);',
    '',
    '  // Load-bearing: Playwright waits on this attribute rather than a',
    '  // timeout. Screenshotting on a timer is the commonest source of visual',
    '  // flake, and a flaky baseline trains people to re-record until the',
    '  // gate never fails again.',
    "  document.body.dataset.ready = 'true';",
    '}',
    '',
    'main();',
    '',
  ].join('\n');
}

/**
 * esbuild's `charset: 'ascii'` does not reach the contents of TAGGED
 * template literals -- verified empirically: it escapes a plain template
 * literal and a minified string, but a `` html`...` `` tag (exactly how
 * every component writes its markup, including the chevron glyph in
 * `tool-call-card.ts`) is left untouched, because esbuild preserves a
 * tagged template's exact source text so a tag function's `strings.raw`
 * never changes. `build.mts`'s comment about the chevron only holds because
 * that page always ships its own `<meta charset="utf-8">` -- the exact
 * "what if a host serves this with no charset" case this escaping exists
 * for is still open there. Sweeping the bundle text after esbuild, rather
 * than trusting `charset` alone, is what actually closes it. `\u{...}` for
 * astral code points, `\uXXXX` for BMP -- both are valid inside a tagged
 * template's cooked text and inside an identifier, so this is safe to run
 * over the whole bundle unconditionally rather than trying to detect which
 * characters sit inside a tag.
 *
 * Exported so `tools/specimen/build.mts` can reuse it rather than duplicate
 * it -- that page has the exact same tagged-template gap (same components,
 * same `charset: 'ascii'` esbuild option) and was masked only by always
 * shipping its own `<meta charset="utf-8">`, which doesn't help a host that
 * serves the file without one.
 */
export function escapeNonAscii(source: string): string {
  return [...source]
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      if (code < 128) return ch;
      return code > 0xffff ? `\\u{${code.toString(16)}}` : `\\u${code.toString(16).padStart(4, '0')}`;
    })
    .join('');
}

/**
 * Builds the harness document. Takes no parameters: the page it returns is
 * generic, and the query string chosen when it is OPENED (by Playwright, or
 * by hand) is what selects the entry/state/theme/brand/mode cell to render.
 */
export async function buildPage(): Promise<string> {
  const componentDirs = findComponentDirs();
  const runtimeSource = buildRuntimeSource(componentDirs);

  const result = await build({
    stdin: {
      contents: runtimeSource,
      resolveDir: here,
      sourcefile: 'visual-harness-entry.js',
      loader: 'js',
    },
    bundle: true,
    minify: true,
    // IIFE, not ESM -- see tools/specimen/build.mts for why a type="module"
    // inline script is the wrong choice for a document meant to also open
    // straight off disk (a file:// document has a null origin).
    format: 'iife',
    // Below esnext: lowers the standard decorators the components use. See
    // the module docstring above.
    target: 'es2022',
    write: false,
    // tools now inherits the root path mappings so protocol-acceptance code
    // typechecks against source. Resolve every component subpath to source too:
    // otherwise the five explicitly mapped components register against the
    // source manifest while the rest fall through to dist and register against
    // a second manifest, shrinking visual discovery to five entries.
    plugins: [sourceComponentResolver, componentCssLayerPlugin()],
    loader: { '.css': 'text' },
    define: { 'process.env.NODE_ENV': '"production"' },
    // Escape every non-ASCII character to \uXXXX. See the module docstring
    // above.
    charset: 'ascii',
  });

  const script = result.outputFiles?.[0];
  if (!script) throw new Error('esbuild produced no output for the visual harness page');
  const scriptText = escapeNonAscii(script.text);

  const tokens = readFileSync(join(repoRoot, 'packages/tokens/src/root.css'), 'utf8');

  // The doctype is load-bearing, not decoration -- see the module docstring
  // above for what quirks mode breaks without it.
  //
  // The <div id="app"> before <script> is load-bearing too, not filler:
  // <meta>, <title> and <style> are all valid in the implicit <head> the
  // parser builds, so with nothing but those before it a non-deferred
  // <script> runs while `document.body` is still null -- verified
  // empirically opening the built page in a real browser, where
  // `document.body.append(shell)` threw "Cannot read properties of null".
  // One body-flow element ahead of the script is what forces the parser
  // into "in body" mode first. `tools/specimen/build.mts`'s `<div id="app">`
  // does the same job there for the same reason.
  return `<!doctype html>
<meta charset="utf-8">
<title>Agent UI Visual Harness</title>
<style>
${tokens}

body { margin: 0; background: var(--aui-surface-base, #060b14); }
</style>
<div id="app"></div>
<script>
${scriptText}
</script>
`;
}
