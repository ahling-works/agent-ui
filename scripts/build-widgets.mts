/**
 * Emits the publishable MCP Apps artifacts: one self-contained HTML document
 * per catalog component, plus the generic surface and composed recipes, plus the
 * `resources/list` descriptors an MCP server registers them with.
 *
 * Component entries derive from the built catalog. Compositions identify
 * the catalog elements they use and the supported layout. The build asserts
 * that each document can boot because the checks below correspond to defects
 * that have produced a blank page in a real host.
 */
import { catalogComponentDirectory, WIDGET_URI_PREFIX, type CatalogComponentRecord, type CatalogDocument } from '../packages/core/src/mcp-server/catalog-document.ts';
import { avatarPreviewMeta, avatarPreviewPath, avatarPreviewReference } from '../packages/core/src/components/avatar/preview-image.ts';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { componentCssLayerPlugin } from './css-layer.mts';
import { REPO_ROOT } from './package-config.mts';
import { withoutZodAddresses } from './without-zod-addresses.mts';
import { artifactDraftApps } from '../examples/mcp-workspace/artifact-drafts.mjs';
import { flattenRecipeMarkup, parseRecipeMarkup } from '../packages/core/src/recipes/markup.ts';
import { findAppRecipe, recipeApps } from '../examples/mcp-workspace/recipe-views.mjs';

/** Where the emitted documents and their manifest land. */
export const WIDGETS_DIR = 'artifacts/widgets';
export const MANIFEST_FILE = 'manifest.json';

/** `ui://aui/<component>` -- the host authority the resources are served under. */
export { WIDGET_URI_PREFIX };

/**
 * The generic surface document: the shell with no component slotted into it,
 * for a host that drives the surface itself. It takes its prose from the
 * shell's own catalog entry rather than inventing any.
 */
export const GENERIC_SURFACE_ID = 'surface';
export const GENERIC_SURFACE_COMPONENT = 'SurfaceShell';

/**
 * A string only the real host bridge contains. Its absence means the bundle
 * is a stub, or tree-shaking removed the transport, and the document would
 * load without ever speaking to its host.
 */
export const BUNDLE_MARKER = 'ui/notifications/initialized';

const CORE_SOURCE = 'packages/core/src/components';
const WIDGET_ENTRY = `${CORE_SOURCE}/surface-shell/embedded/widget-entry.ts`;

const REVIEW_QUEUE = {
  id: 'review-queue',
  recipe: 'review-queue',
  variant: 'narrow',
  name: 'Review queue',
  description: 'Choose a team and see how many documents are waiting for review.',
  uses: ['SurfaceShell', 'Select', 'StatTile'],
  mount: 'mountReviewQueue',
};

const DISPATCH_WORKDAY = {
  id: 'dispatch-workday',
  recipe: 'dispatch-workday',
  variant: 'six-panes',
  name: 'Dispatch workday',
  description: 'Read the six Dispatch workday views in one app.',
  uses: ['SurfaceShell', 'ListRow', 'StatusPill', 'FactGrid'],
  mount: 'mountDispatchWorkday',
};

const REVIEW_SEARCH = {
  id: 'review-search',
  recipe: 'review-search',
  variant: 'results',
  name: 'Review document search',
  description: 'Read the document, team, due date, and reviewer for each match.',
  uses: ['SurfaceShell'],
  mount: 'mountReviewSearch',
};

/**
 * RFC 2606 / RFC 6761 reserve these names precisely so that software can hold
 * a syntactically real URL that is guaranteed never to resolve. Three
 * components legitimately do exactly that -- `new URL(relative, base)` needs
 * an absolute base to parse against, and sample data needs a link-shaped
 * string -- and none of them is a resource the document could load.
 */
const NON_RESOLVABLE_HOST = /(?:^|\.)(?:invalid|test|localhost|example)$|(?:^|\.)example\.(?:com|net|org)$/;

/**
 * Every `https://` reference the document could actually fetch. The document
 * ships under `default-src 'none'`, so a real one is not a slow load, it is a
 * hole in the page.
 */
export function externalHttpsReferences(html) {
  const found = new Set();
  for (const match of html.matchAll(/https:\/\/([A-Za-z0-9.-]*)/g)) {
    const host = match[1].replace(/\.$/, '').toLowerCase();
    if (host !== '' && NON_RESOLVABLE_HOST.test(host)) continue;
    found.add(match[0]);
  }
  return [...found].sort();
}

/**
 * Fails the build on the four blank-page classes plus the `</script>`
 * breakout the document's own escaping exists to prevent. Reports every
 * problem at once: fixing one and rebuilding to discover the next is how a
 * build assertion becomes something people stop running.
 */
export function assertWidgetDocument(id, html) {
  const problems = [];
  if (!html.trimStart().toLowerCase().startsWith('<!doctype html>')) {
    problems.push('has no doctype -- quirks mode breaks inherited table colours');
  }
  const nonAscii = /[^\u0000-\u007f]/u.exec(html);
  if (nonAscii) {
    problems.push(
      `contains the non-ASCII character U+${nonAscii[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}` +
        ` at index ${nonAscii.index}` +
        ' -- it renders as mojibake when the host serves the document without a charset header',
    );
  }
  const closers = html.match(/<\/script/gi) ?? [];
  if (closers.length !== 1) {
    problems.push(
      `contains ${closers.length} "</script" sequences; exactly one (the element's own closing tag)` +
        ' is correct -- any other is a breakout the inlined bundle should have escaped',
    );
  }
  const external = externalHttpsReferences(html);
  if (external.length > 0) {
    problems.push(
      `references ${external.join(', ')} -- the default CSP is default-src 'none', so nothing loads at runtime`,
    );
  }
  if (!html.includes(BUNDLE_MARKER)) {
    problems.push(`does not contain ${JSON.stringify(BUNDLE_MARKER)} -- the host bridge is missing from the bundle`);
  }
  if (problems.length > 0) {
    throw new Error(`${id}.html ${problems.join('\n  ')}`);
  }
}

/** kebab directory name for a catalog entry, from the module path it reports. */
export function componentDirectory(component) {
  const directory = catalogComponentDirectory(component);
  if (!directory) {
    throw new Error(`${component.name} has an unrecognised modulePath ${component.modulePath}`);
  }
  return directory;
}

/**
 * The `resources/list` descriptors, built through `createUiResource` so the
 * emitted documents are validated by the same code an MCP server validates
 * them with -- a document that is not an HTML5 document, or a uri that is not
 * a legal `ui://` uri, fails here rather than at a consumer's first
 * `resources/read`.
 */
export function widgetManifest(catalog: Pick<CatalogDocument, 'catalogId' | 'packageVersion'> & { components: readonly Pick<CatalogComponentRecord, 'name' | 'description'>[] }, documents, createUiResource) {
  const byName = new Map(catalog.components.map((component) => [component.name, component]));
  const widgets = [...documents]
    .sort((left, right) =>
      Number(Boolean(left.composition)) - Number(Boolean(right.composition)) || left.id.localeCompare(right.id),
    )
    .map((document) => {
      const recipe = document.composition;
      const names = recipe?.uses ?? [document.component];
      for (const name of names) {
        if (!byName.has(name)) throw new Error(`${document.id} names ${name}, which is not in the catalog`);
      }
      const descriptor = recipe ?? byName.get(document.component);
      const { resource } = createUiResource({
        uri: `${WIDGET_URI_PREFIX}${document.id}`,
        name: descriptor.name,
        description: descriptor.description,
        text: document.html,
        // The document paints a transparent body and relies on a host-provided
        // ground; the spec recommends saying so explicitly because host
        // defaults vary.
        prefersBorder: true,
      });
      const composition = recipe
        ? { recipe: recipe.recipe, variant: recipe.variant, uses: recipe.uses }
        : {};
      return { id: document.id, component: document.component, ...composition, file: `${document.id}.html`, resource };
    });
  if (widgets.length === 0) throw new Error('The widget manifest is empty.');
  return {
    schemaVersion: 1,
    packageVersion: catalog.packageVersion,
    catalogId: catalog.catalogId,
    widgets,
  };
}

/**
 * One entry module per document: the component's own module (so its element
 * is defined) plus the embedded entry. `startWidget` is published on
 * `globalThis` rather than left as an ES export because the document's
 * two-line bootstrap calls it by that name, and minification renames every
 * local binding in an esm bundle -- an exported-only name would be a
 * `ReferenceError` in the browser that no bundling assertion can see.
 */
function entrySource(entryPath, item) {
  const from = dirname(entryPath);
  const importPath = (target) => {
    const path = relative(from, join(REPO_ROOT, target)).replaceAll('\\', '/');
    return path.startsWith('.') || isAbsolute(path) ? path : `./${path}`;
  };
  // First, because the strict policy it sets only holds for schemas defined after it.
  const entry = `import { startWidget } from '${importPath(WIDGET_ENTRY)}';\n`;
  if (item.artifactDraft) return entry + artifactDraftSource(item.artifactDraft, importPath);
  if (item.snapshot) return entry + snapshotSource(item.snapshot, importPath);
  if (item.composition) {
    const { id, mount } = item.composition;
    const path = importPath(`${CORE_SOURCE}/surface-shell/embedded/${id}.ts`);
    return entry + `import { ${mount} } from '${path}';\n`
      + `globalThis.startWidget = () => { startWidget(); ${mount}(); };\n`;
  }
  const componentImport = item.directory === undefined ? ''
    : `import '${importPath(`${CORE_SOURCE}/${item.directory}/${item.directory}.ts`)}';\n`;
  return entry + componentImport + 'globalThis.startWidget = startWidget;\n';
}

function artifactDraftSource(app, importPath) {
  const component = importPath(`${CORE_SOURCE}/${app.directory}/${app.directory}.ts`);
  const mount = importPath(`${CORE_SOURCE}/surface-shell/embedded/artifact-draft.ts`);
  return `import { ${app.component}Entry as entry } from '${component}';
import { mountArtifactDraft } from '${mount}';
globalThis.startWidget = () => {
  startWidget();
  mountArtifactDraft({
    id: ${JSON.stringify(app.id)}, tagName: entry.tagName, property: ${JSON.stringify(app.property)},
    props: entry.props, event: entry.events.ChangeRequested,
  });
};`;
}

function snapshotSource({ tree, components }, importPath) {
  const imports = components.map(component => {
    const directory = componentDirectory(component);
    return `import { ${component.name}Entry } from '${importPath(`${CORE_SOURCE}/${directory}/${directory}.ts`)}';`;
  });
  const names = new Map(components.map(component => [component.tagName, component.name]));
  const schemas = flattenRecipeMarkup(tree).map(({ id, tag }) => `${JSON.stringify(id)}: ${names.get(tag)}Entry.props`);
  const mount = importPath(`${CORE_SOURCE}/surface-shell/embedded/recipe-snapshot.ts`);
  return `${imports.join('\n')}
import { mountRecipeSnapshot } from '${mount}';
globalThis.startWidget = () => {
  startWidget();
  mountRecipeSnapshot(${JSON.stringify(tree)}, { ${schemas.join(', ')} });
};\n`;
}

function snapshotPlan(catalog, recipes) {
  return recipeApps.map(app => {
    const { html } = findAppRecipe(recipes, app);
    const tree = parseRecipeMarkup(html);
    const tags = new Set(flattenRecipeMarkup(tree).map(node => node.tag));
    const components = catalog.components.filter(component => tags.has(component.tagName));
    return {
      id: app.recipe,
      component: GENERIC_SURFACE_COMPONENT,
      composition: {
        recipe: app.recipe, variant: app.variant, name: app.title, description: app.description,
        uses: ['SurfaceShell', ...components.map(component => component.name)],
      },
      snapshot: { tree, components },
    };
  });
}

async function main() {
  const catalogPath = join(REPO_ROOT, 'packages/core/dist/catalog.json');
  let catalog;
  try {
    catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
  } catch (error) {
    throw new Error(
      `No built catalog at ${relative(REPO_ROOT, catalogPath)}. Run pnpm build:packages first.`,
      { cause: error },
    );
  }

  const { buildWidgetHtml } = await import(
    pathToFileURL(
      join(REPO_ROOT, 'packages/core/dist/components/surface-shell/embedded/build-widget.js'),
    ).href
  );
  const { createUiResource } = await import(
    pathToFileURL(join(REPO_ROOT, 'packages/mcp-apps/dist/server.js')).href
  );
  const { recipes } = JSON.parse(await readFile(join(dirname(catalogPath), 'recipes.json'), 'utf8'));
  const previewPng = await readFile(join(REPO_ROOT, 'tools/preview-assets', avatarPreviewPath), 'base64');
  const previewMeta = `<meta name="${avatarPreviewMeta}" content="data:image/png;base64,${previewPng}">`;

  const plan = [
    ...artifactDraftApps.map(artifactDraft => ({
      id: artifactDraft.id, component: artifactDraft.component, artifactDraft,
    })),
    ...catalog.components.map((component) => ({
      id: componentDirectory(component),
      component: component.name,
      tagName: component.tagName,
      directory: componentDirectory(component),
      usesAvatarPreview: component.preview?.props.imageUrl === avatarPreviewReference,
    })),
    {
      id: GENERIC_SURFACE_ID,
      component: GENERIC_SURFACE_COMPONENT,
      tagName: undefined,
      directory: undefined,
    },
    ...[REVIEW_QUEUE, REVIEW_SEARCH, DISPATCH_WORKDAY].map(composition => ({
      id: composition.id,
      component: GENERIC_SURFACE_COMPONENT,
      composition,
    })),
    ...snapshotPlan(catalog, recipes),
  ];

  const output = resolve(REPO_ROOT, process.argv[2] ?? WIDGETS_DIR);
  const entryDir = await mkdtemp(join(tmpdir(), 'aui-widget-'));
  let bundled;
  try {
    const entryPoints = await writeEntries(plan, entryDir);
    bundled = await bundleEntries(entryPoints, entryDir);
  } finally {
    await rm(entryDir, { recursive: true, force: true });
  }

  const jsById = new Map(
    (bundled.outputFiles ?? []).map(file => [basename(file.path, '.js'), file.text]),
  );
  const documents = plan.map((item) => {
    const js = jsById.get(item.id);
    if (js === undefined) throw new Error(`esbuild produced no bundle for ${item.id}`);
    const document = buildWidgetHtml(js, undefined, { componentTagName: item.tagName });
    const html = item.usesAvatarPreview ? document.replace('</head>', `${previewMeta}\n</head>`) : document;
    assertWidgetDocument(item.id, html);
    return { id: item.id, component: item.component, composition: item.composition, html };
  });
  const manifest = widgetManifest(catalog, documents, createUiResource);
  if (process.argv[2] === undefined) await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  for (const document of documents) {
    await writeFile(join(output, `${document.id}.html`), document.html, 'utf8');
  }
  await writeFile(join(output, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const bytes = documents.reduce((total, document) => total + Buffer.byteLength(document.html), 0);
  console.log(`${output}: ${documents.length} ui:// documents, ${(bytes / 1024 / 1024).toFixed(1)}mb, manifest.json`);
}

async function writeEntries(plan, entryDir) {
  const paths = [];
  for (const item of plan) {
    const entryPath = join(entryDir, `${item.id}.js`);
    await writeFile(entryPath, entrySource(entryPath, item), 'utf8');
    paths.push(entryPath);
  }
  return paths;
}

function bundleEntries(entryPoints, entryDir) {
  // One esbuild call for the whole catalog rather than one per component:
  // without `splitting`, each entry still gets its own fully independent,
  // self-contained output, which is what a ui:// document requires.
  return build({
    absWorkingDir: REPO_ROOT,
    entryPoints,
    outbase: entryDir,
    outdir: join(entryDir, 'out'),
    bundle: true,
    minify: true,
    format: 'esm',
    // Standard decorators are a syntax error in every shipping browser, so
    // the target has to be low enough that esbuild lowers them.
    target: 'es2022',
    // The JS half of the ASCII-only document. `charset: 'ascii'` escapes
    // non-ASCII inside string literals but deliberately NOT inside template
    // literals, because escaping there would change a tagged template's `raw`
    // strings. Lowering template literals is what closes that gap: the
    // lowered form holds the same text in ordinary string literals, which
    // esbuild then escapes, and esbuild's own tagged-template helper hoists
    // one frozen strings array per call site -- the array identity Lit caches
    // templates by. Without this, every component with a glyph in its markup
    // (the ellipsis, the chevrons, the tick) ships raw UTF-8 bytes.
    charset: 'ascii',
    supported: { 'template-literal': false },
    loader: { '.css': 'text' },
    plugins: [componentCssLayerPlugin(), withoutZodAddresses],
    legalComments: 'none',
    logLevel: 'warning',
    platform: 'browser',
    sourcemap: false,
    treeShaking: true,
    write: false,
  });

}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}
