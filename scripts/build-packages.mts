import { Effect, FileSystem } from 'effect';
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import * as NodeRuntime from '@effect/platform-node-shared/NodeRuntime';
import { writeControlledHost } from './controlled-host.mts';
import { writeReactBindings } from './react-bindings.mts';
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type BuildOptions } from 'esbuild';
import { componentCssLayerPlugin } from './css-layer.mts';
import { COMPONENTS, PACKAGES, REPO_ROOT } from './package-config.mts';
import { spawnCliSync } from './run-cli.mts';
import {
  readBuiltCatalog,
  stableCatalogJson,
} from './catalog.mts';
import {
  componentTokenUsage,
  customElementsManifest,
  stableCustomElementsJson,
} from './custom-elements-manifest.mts';
import {
  cssCustomData,
  htmlCustomData,
  readTokenNotes,
  stableEditorCustomDataJson,
} from './editor-custom-data.mts';
import { buildStudioApp } from './build-studio-app.mts';
import { writeCommunityRecipes } from './community-recipes.mts';
import { agentSkillMarkdown, agentsFragmentMarkdown, llmsTxt } from './llm-surfaces.mts';
import { stableRecipesJson } from './recipes-json.mts';
import { sdkConformance, sdkContract, stableSdkJson } from './sdk-contract.mts';

function runPnpm(args) {
  const result = spawnCliSync('pnpm', args, { cwd: REPO_ROOT, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`pnpm ${args.join(' ')} failed with exit code ${result.status}`);
  }
}

async function bundle(entry, outfile, options: BuildOptions = {}) {
  await mkdir(dirname(join(REPO_ROOT, outfile)), { recursive: true });
  const coreRuntime = join(REPO_ROOT, 'packages/core/dist/index.js');
  let coreImport = relative(dirname(join(REPO_ROOT, outfile)), coreRuntime).replaceAll('\\', '/');
  if (!coreImport.startsWith('.')) coreImport = `./${coreImport}`;

  await build({
    absWorkingDir: REPO_ROOT,
    entryPoints: [entry],
    outfile,
    bundle: true,
    charset: 'utf8',
    format: 'esm',
    legalComments: 'none',
    logLevel: 'info',
    minify: false,
    minifyWhitespace: true,
    platform: 'neutral',
    sourcemap: false,
    target: 'es2022',
    treeShaking: true,
    ...options,
    plugins: [
      ...(options.plugins ?? []),
      componentCssLayerPlugin(),
      {
        name: 'externalize-built-core-runtime',
        setup(buildContext) {
          buildContext.onResolve(
            { filter: /^@ahling_dev\/agent-ui-core$/ },
            () => ({ path: coreImport, external: true }),
          );
        },
      },
    ],
  });
}

/**
 * Bundles every entry in `components` in ONE esbuild call instead of one
 * call per entry. Same per-entry output as calling `bundle()` in a loop --
 * `bundle: true` without `splitting: true` still gives each entry its own
 * fully independent output file, no cross-entry deduplication -- just one
 * esbuild process/parser/resolver setup instead of `components.length` of
 * them. Requires every entry to land at the same depth under its outdir
 * (`<outdir>/<component>/<component>.js`), which is what makes ONE relative
 * import back to the built core runtime correct for the whole set; `bundle`
 * above recomputes that per call because its other callers (the embedded/
 * entries) sit at a different depth.
 */
async function bundleComponents(components, outdir, outbase, options: BuildOptions = {}) {
  const exampleOutfile = join(REPO_ROOT, outdir, components[0], `${components[0]}.js`);
  const coreRuntime = join(REPO_ROOT, 'packages/core/dist/index.js');
  let coreImport = relative(dirname(exampleOutfile), coreRuntime).replaceAll('\\', '/');
  if (!coreImport.startsWith('.')) coreImport = `./${coreImport}`;

  await build({
    absWorkingDir: REPO_ROOT,
    entryPoints: components.map((component) => `${outbase}/${component}/${component}.ts`),
    outbase,
    outdir,
    bundle: true,
    charset: 'utf8',
    format: 'esm',
    legalComments: 'none',
    logLevel: 'info',
    minify: false,
    minifyWhitespace: true,
    platform: 'neutral',
    sourcemap: false,
    target: 'es2022',
    treeShaking: true,
    ...options,
    plugins: [
      ...(options.plugins ?? []),
      componentCssLayerPlugin(),
      {
        name: 'externalize-built-core-runtime',
        setup(buildContext) {
          buildContext.onResolve(
            { filter: /^@ahling_dev\/agent-ui-core$/ },
            () => ({ path: coreImport, external: true }),
          );
          buildContext.onResolve({ filter: /(?:^|\/)localization\.js$/ }, args => {
            if (resolve(args.resolveDir, args.path) !== join(REPO_ROOT, 'packages/core/src/localization.js')) return;
            return { path: coreImport.replace(/index\.js$/, 'localization.js'), external: true };
          });
        },
      },
    ],
  });
}

async function transpilePackageModules(packageName, modules) {
  const sourceDir = `packages/${packageName}/src`;
  await build({
    absWorkingDir: REPO_ROOT,
    entryPoints: modules.map((module) => `${sourceDir}/${module}.ts`),
    outbase: sourceDir,
    outdir: `packages/${packageName}/dist`,
    bundle: false,
    charset: 'utf8',
    format: 'esm',
    legalComments: 'none',
    logLevel: 'info',
    minify: false,
    minifyWhitespace: true,
    platform: 'neutral',
    sourcemap: false,
    target: 'es2022',
  });
}

async function packageModules(packageName) {
  const sourceDir = join(REPO_ROOT, `packages/${packageName}/src`);
  const modules = [];
  async function visit(directory, prefix = '') {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        await visit(join(directory, entry.name), `${prefix}${entry.name}/`);
      } else if (
        entry.name.endsWith('.ts') &&
        !entry.name.endsWith('.test.ts') &&
        !entry.name.endsWith('.integration.test.ts')
      ) {
        modules.push(`${prefix}${entry.name.slice(0, -3)}`);
      }
    }
  }
  await visit(sourceDir);
  return modules.sort();
}

async function buildTokens() {
  await transpilePackageModules('tokens', await packageModules('tokens'));
  await mkdir(join(REPO_ROOT, 'packages/tokens/dist/adapters'), { recursive: true });
  await cp(
    join(REPO_ROOT, 'packages/tokens/src/root.css'),
    join(REPO_ROOT, 'packages/tokens/dist/root.css'),
  );
  await cp(
    join(REPO_ROOT, 'packages/tokens/src/adapters/a2ui.css'),
    join(REPO_ROOT, 'packages/tokens/dist/adapters/a2ui.css'),
  );
  await cp(
    join(REPO_ROOT, 'packages/tokens/src/adapters/mcp-apps.css'),
    join(REPO_ROOT, 'packages/tokens/dist/adapters/mcp-apps.css'),
  );
}

async function buildCore() {
  const coreExternal = [
    'lit',
    'lit/*',
    'zod',
    '@ahling_dev/agent-ui-core/*',
    '@ahling_dev/agent-ui-tokens',
    '@ahling_dev/agent-ui-tokens/*',
    '@ahling_dev/agent-ui-mcp-apps',
    '@ahling_dev/agent-ui-mcp-apps/*',
  ];

  // mcp-apps before core: the embedded surface-shell bridge imports it, and the
  // dist/ consumers (vitest, the widget-csp guard's esbuild run) resolve the
  // workspace link through the package's exports map to dist/.
  await transpilePackageModules('mcp-apps', await packageModules('mcp-apps'));

  // Hand-maintained, and it has to be: `packageModules('core')` would also
  // return `components/*` (bundled per component below, for the 12 KB budget)
  // and `mcp-server/*` (built separately, platform: 'node'). So a NEW top-level
  // core module must be added here by hand or `dist/index.js` ships an import
  // with no runtime module beside it -- which is not a type error, and shows up
  // as an esbuild resolve failure when a consumer loads the browser entry point.
  // `bundle: false` means one output per entry, so a module's own relative
  // imports each need their own line too: `resolver/index` re-exports
  // `resolver/resolver`, and both are listed for that reason.
  // `recipes/**` is scanned rather than hand-listed, unlike the rest of this
  // array: `tools/guards/recipes-determinism.test.ts` already guards the
  // SOURCE list (`recipes/index.ts`'s `RECIPE_MODULES`) against the directory,
  // so scanning here instead of hand-listing a 33rd, 34th, ... entry cannot
  // silently drift out of sync with either of those the way a third hand-typed
  // copy could.
  const recipeModules = (await packageModules('core')).filter((module) => module.startsWith('recipes/'));

  await transpilePackageModules('core', [
    'index',
    'controllers/form-value-controller',
    'controllers/overlay-controller',
    'controllers/roving-tabindex-controller',
    'check-value',
    'dev-warnings',
    'artifact-context',
    'prop-schemas',
    'expandable',
    'heading-level',
    'json-size',
    'keyboard-navigation',
    'passage-anchor',
    'controllers/focus-return-controller',
    'controllers/person-moved',
    'localization',
    'manifest',
    'resolver/index',
    'resolver/resolver',
    'states',
    'surface-element',
    'validation-messages',
    // The shared workflow surface imports it.
    'controllers/scroll-region-controller',
    // Every workflow component's declaration imports these. Their stylesheets
    // are inlined into each component bundle, so `workflow/styles` is not here.
    'workflow/board',
    'workflow/entry',
    'workflow/items',
    'workflow/metric',
    'workflow/surface',
    'workflow/table',
    'workflow/timeline',
    'workflow/view',
    'browser/agent-ui-elements.node',
    'browser/controlled',
    // The WorkbookBuilder public property declaration imports this model.
    'components/workbook-builder/workbook-model',
    'components/send-card/send-model',
    'components/deck-builder/deck-model',
    'components/document-builder/document-model',
    'components/message-composer/message-model',
    'components/record-editor/record-model',
    'components/rendered-page-viewer/rendered-page-model',
    'components/task-editor/task-model',
    'components/date-duration-input/date-duration-range',
    ...recipeModules,
  ]);

  // U-042: the read-only catalog MCP server. Node platform, ESM, and NOT
  // bundled -- one output module per source module, so each emitted `.d.ts`
  // still has the `.js` next to it that its own relative imports name
  // (verify-packages.mts refuses a declaration pointing at a missing runtime
  // module). It is built separately from the transpile above because that pass
  // targets `platform: 'neutral'`, and this is the one part of core that is
  // deliberately Node-only.
  await build({
    absWorkingDir: REPO_ROOT,
    entryPoints: await packageModules('core').then((modules) =>
      modules
        .filter((module) => module.startsWith('mcp-server/'))
        .map((module) => `packages/core/src/${module}.ts`),
    ),
    outbase: 'packages/core/src',
    outdir: 'packages/core/dist',
    bundle: false,
    charset: 'utf8',
    format: 'esm',
    legalComments: 'none',
    logLevel: 'info',
    minify: false,
    minifyWhitespace: true,
    platform: 'node',
    sourcemap: false,
    target: 'es2022',
  });

  await bundleComponents(COMPONENTS, 'packages/core/dist/components', 'packages/core/src/components', {
    external: coreExternal,
    loader: { '.css': 'text' },
    platform: 'browser',
  });

  // Helper modules that a component's public declaration re-exports. Each
  // component bundle inlines what it imports, so a `.d.ts` that says
  // `from './fuzzy-match.js'` needs that runtime module emitted beside it or the
  // packed package points at a file that does not exist.
  for (const module of [
    'surface-shell/host-bridge',
    'surface-shell/host-protocol',
    'surface-shell/embedded/strict-policy',
    'combobox/combobox-model',
    'command-palette/fuzzy-match',
    'markdown/markdown-parser',
    'people-picker/people-picker-model',
  ]) {
    await bundle(
      `packages/core/src/components/${module}.ts`,
      `packages/core/dist/components/${module}.js`,
      { external: coreExternal, platform: 'browser' },
    );
  }

  await bundle(
    'packages/core/src/components/surface-shell/embedded/widget-entry.ts',
    'packages/core/dist/components/surface-shell/embedded/widget-entry.js',
    { external: coreExternal, loader: { '.css': 'text' }, platform: 'browser' },
  );
  await bundle(
    'packages/core/src/components/surface-shell/embedded/build-widget.ts',
    'packages/core/dist/components/surface-shell/embedded/build-widget.js',
    { external: coreExternal, platform: 'node' },
  );
}

async function buildProtocols() {
  await transpilePackageModules('ag-ui', await packageModules('ag-ui'));
  await transpilePackageModules('a2ui', await packageModules('a2ui'));
  await transpilePackageModules('sdk', await packageModules('sdk'));
  await transpilePackageModules('react', await packageModules('react'));
}

/** Two trees: `draft/` runs in the server and the builder, `server/` in Node only. */
async function buildStudio() {
  const modules = (await packageModules('studio')).filter((module) => !module.startsWith('app/') && !module.endsWith('.test-helper'));
  await transpilePackageModules('studio', modules);
  await buildStudioApp();
}

async function buildDeclarations() {
  // One dependency-ordered build instead of separate `tsc -p` spawns run
  // in the PACKAGES array's hand-maintained order. `-b` reads each package's
  // own `references` (tsconfig.build.json declares a2ui and sdk -> core and
  // core -> mcp-apps, the only cross-package type dependencies) and
  // topologically sorts from that, so
  // build order is a fact of the project graph again, not an array a future
  // package addition could silently get wrong.
  runPnpm(['exec', 'tsc', '-b', 'tsconfig.build.json']);

  // Each tsconfig.build.json points its buildinfo cache at dist/ on purpose --
  // see the comment there -- so this script's own dist wipe above keeps the
  // cache and the outputs it describes from drifting apart. That means it has
  // to leave dist/ again before packing reads it: verify-packages.mts already
  // refuses a tarball containing a `.tsbuildinfo` (a build-time cache file, not
  // a shipped artifact), which is exactly the check that caught this leaking
  // in 2026-08-20.
  for (const pkg of PACKAGES) {
    await rm(join(REPO_ROOT, pkg.directory, 'dist/tsconfig.build.tsbuildinfo'), { force: true });
  }
}

async function writeCatalogArtifacts() {
  // Use module imports so per-component, controlled, and A2UI clients share one registry.
  await writeFile(join(REPO_ROOT, 'packages/core/dist/browser/agent-ui-elements.js'), [
    ...COMPONENTS.map(component => `import '../components/${component}/${component}.js';`),
    "export { CATALOG_ID, getCatalog } from '../index.js';",
    '',
  ].join('\n'));
  const catalog = await readBuiltCatalog();
  await writeFile(
    join(REPO_ROOT, 'packages/core/dist/catalog.json'),
    stableCatalogJson(catalog),
    'utf8',
  );
  const { TOKEN_DEFAULTS } = await import(
    pathToFileURL(join(REPO_ROOT, 'packages/tokens/dist/contract.js')).href
  );
  const customElements = customElementsManifest(
    catalog,
    TOKEN_DEFAULTS,
    await componentTokenUsage(catalog, REPO_ROOT),
  );
  await writeFile(
    join(REPO_ROOT, 'packages/core/dist/custom-elements.json'),
    stableCustomElementsJson(customElements),
    'utf8',
  );
  await writeControlledHost(catalog);
  await writeReactBindings(catalog);

  // U-164: recipes.json, from the SAME already-loaded dist registry every real
  // component's `registerComponent(...)` call above just populated -- the
  // dynamic import below resolves `getRecipes()`'s internal self-references
  // (`@ahling_dev/agent-ui-core`) to the module already in Node's module cache,
  // not a second, separately-registered instance.
  const recipeModule = await import(
    pathToFileURL(join(REPO_ROOT, 'packages/core/dist/recipes/index.js')).href
  );
  const recipes = await recipeModule.getRecipes();
  await writeFile(
    join(REPO_ROOT, 'packages/core/dist/recipes.json'),
    stableRecipesJson(recipes, catalog.catalogId, catalog.packageVersion),
    'utf8',
  );
  await writeSdkContract(catalog, recipes, recipeModule);

  // U-036: every packed tarball carries the root LICENSE at dist/LICENSE.
  // `files: ["dist"]` in each package.json already includes it, so no separate
  // listing is needed. npm's implicit LICENSE inclusion only applies to a
  // LICENSE file sitting in the package's own root (packages/<name>/LICENSE);
  // that is not this monorepo's root LICENSE, so it does not cover this case
  // and this explicit copy is what actually gets it into the tarball.
  for (const pkg of PACKAGES) {
    await cp(join(REPO_ROOT, 'LICENSE'), join(REPO_ROOT, pkg.directory, 'dist', 'LICENSE'));
    // Apache-2.0 section 4(d): redistributions carry the NOTICE file too.
    await cp(join(REPO_ROOT, 'NOTICE'), join(REPO_ROOT, pkg.directory, 'dist', 'NOTICE'));
  }

  // Editor tooling metadata (U-068) and LLM-facing surfaces (U-071): both are a
  // projection of the same built catalog.json plus the token contract, never a
  // hand-maintained parallel description of it.
  const tokenNotes = await readTokenNotes(REPO_ROOT);
  await writeFile(
    join(REPO_ROOT, 'packages/core/dist/html-custom-data.json'),
    stableEditorCustomDataJson(htmlCustomData(catalog)),
    'utf8',
  );
  await writeFile(
    join(REPO_ROOT, 'packages/core/dist/css-custom-data.json'),
    stableEditorCustomDataJson(cssCustomData(catalog, TOKEN_DEFAULTS, tokenNotes)),
    'utf8',
  );
  await writeFile(join(REPO_ROOT, 'packages/core/dist/llms.txt'), llmsTxt(catalog, recipes), 'utf8');
  await mkdir(join(REPO_ROOT, 'packages/core/dist/skills/agent-ui'), { recursive: true });
  await writeFile(
    join(REPO_ROOT, 'packages/core/dist/skills/agent-ui/SKILL.md'),
    agentSkillMarkdown(catalog, recipes),
    'utf8',
  );
  await writeFile(
    join(REPO_ROOT, 'packages/core/dist/AGENTS.fragment.md'),
    agentsFragmentMarkdown(catalog),
    'utf8',
  );
}

/** The JSON Schema contract and fixtures every SDK, in any language, is built against. */
async function writeSdkContract(catalog, recipes, recipeModule) {
  const { getCatalog } = await import(pathToFileURL(join(REPO_ROOT, 'packages/core/dist/index.js')).href);
  const entries = getCatalog();
  const contract = sdkContract(catalog, entries, {
    a2uiVersion: recipes[0].a2ui.createSurface.version,
    namedSlots: recipeModule.RECIPE_NAMED_SLOTS,
    limits: recipeModule.COMPOSITION_LIMITS,
  });
  const conformance = sdkConformance(catalog, entries, recipes, recipeModule);
  await writeFile(join(REPO_ROOT, 'packages/core/dist/sdk-contract.json'), stableSdkJson(contract), 'utf8');
  await writeFile(join(REPO_ROOT, 'packages/core/dist/sdk-conformance.json'), stableSdkJson(conformance), 'utf8');
}

async function writeConsumerGuides() {
  // U-166: the repository's own hand-written, CONSUMER-FACING guides, copied
  // verbatim into the tarball so the catalog MCP server can publish each one as
  // a `docs://` resource offline. This is an explicit allowlist, not a
  // "Markdown or no extension" pattern: docs/superpowers/** (plans, specs, the
  // sprint backlog) and docs/releasing/** are this repo's internal planning and
  // maintainer-process material — never meant to leave the repo, let alone be
  // served to any consumer that connects an agent to the catalog server — so
  // they are never candidates for the copy, no matter what they contain.
  const DOCS_ALLOWED_TOP_LEVEL = new Set([
    'README.md',
    'a2ui',
    'ag-ui',
    'agents',
    'components',
    'contributing',
    'effect',
    'mcp-apps',
    'tokens',
  ]);
  await cp(join(REPO_ROOT, 'docs'), join(REPO_ROOT, 'packages/core/dist/docs'), {
    recursive: true,
    filter: (source) => {
      const rel = relative(REPO_ROOT, source);
      const segments = rel.split(sep).slice(1); // drop leading "docs"
      if (segments.length === 0) return true; // the docs/ directory itself
      const top = segments[0];
      if (!DOCS_ALLOWED_TOP_LEVEL.has(top)) return false;
      if (segments.length === 1) return top === 'README.md' || !/\.[^/\\]+$/.test(top);
      // Inside an allowed directory: keep sub-directories and Markdown files only.
      const leaf = segments[segments.length - 1];
      return /\.md$/.test(leaf) || !/\.[^/\\]+$/.test(leaf);
    },
  });
}

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  yield* Effect.forEach(PACKAGES, pkg =>
    fs.remove(join(REPO_ROOT, pkg.directory, 'dist'), { recursive: true, force: true }),
  );
  yield* Effect.tryPromise(buildTokens);
  yield* Effect.tryPromise(buildCore);
  yield* Effect.tryPromise(buildProtocols);
  yield* Effect.tryPromise(buildStudio);
  yield* Effect.tryPromise(buildDeclarations);
  yield* Effect.tryPromise(writeCatalogArtifacts);
  // Checked against the catalog written above, so it cannot run with the rest of the studio.
  yield* Effect.tryPromise(writeCommunityRecipes);
  yield* Effect.tryPromise(writeConsumerGuides);
});

NodeRuntime.runMain(program.pipe(Effect.provide(NodeFileSystem.layer)));
