/**
 * The studio's browser files.
 *
 * `builder.html` is the recipe builder's one MCP App document. `page.js` and
 * `page.css` are what an exported web page is made of. Both hold every catalog
 * component, read from the same list the packages are built from, so a new
 * component is in the builder and in exported pages after the next build.
 *
 * Core is bundled from source: the workspace resolves the same package to
 * source and to dist, and two copies would register each element twice.
 *
 * An MCP resource has a hard size limit, and the whole catalog comes close to
 * it. The builder document therefore carries its program compressed.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { build, type Plugin } from 'esbuild';
import { CATEGORIES } from '../docs-site/lib/categories.mts';
import { loadTokenModel } from '../docs-site/lib/tokens.mts';
import { assertWidgetDocument } from './build-widgets.mts';
import { componentCssLayerPlugin } from './css-layer.mts';
import { COMPONENTS, REPO_ROOT } from './package-config.mts';
import { withoutZodAddresses } from './without-zod-addresses.mts';

const CORE_SOURCE = join(REPO_ROOT, 'packages/core/src');
const CORE_COMPONENTS = join(CORE_SOURCE, 'components');
const STUDIO_APP = join(REPO_ROOT, 'packages/studio/src/app');
const STUDIO_DIST = join(REPO_ROOT, 'packages/studio/dist');
const CORE_IMPORT = /^@ahling_dev\/agent-ui-core(?:\/(components|recipes)(?:\/(.+))?)?$/;
/** `createUiResource` refuses a longer document. */
const MAX_CHARACTERS = 2_000_000;

function sourceOf(specifier: string): string {
  const [, area, name] = CORE_IMPORT.exec(specifier)!;
  if (area === undefined) return join(CORE_SOURCE, 'index.ts');
  if (area === 'recipes') return join(CORE_SOURCE, 'recipes/index.ts');
  return join(CORE_COMPONENTS, `${name!.includes('/') ? name! : `${name!}/${name!}`}.ts`);
}

const coreFromSource: Plugin = {
  name: 'core-from-source',
  setup(context) {
    context.onResolve({ filter: CORE_IMPORT }, ({ path }) => ({ path: sourceOf(path) }));
    // The builder asks its server for recipes, so the shipped ones stay out.
    context.onLoad({ filter: /\.recipe\.ts$/ }, () => ({ contents: 'export {};', loader: 'ts' }));
  },
};

const allComponents = () => COMPONENTS.map((name) => `import '${CORE_COMPONENTS}/${name}/${name}.ts';`);

/** The contract's own section titles are notes to its maintainers. A section not named here keeps its title. */
const TOKEN_GROUPS: Readonly<Record<string, string>> = {
  Foreground: 'Text', Roles: 'Colors', 'Categorical series': 'Chart colors', Type: 'Fonts and text sizes', Space: 'Spacing',
  'Radius The rung BELOW sm': 'Corners', 'Interaction states': 'Hover and press', Stacking: 'Layer order', 'Aspect ratios': 'Picture shapes',
  'Cursors as ROLES': 'Pointers', 'The scrim': 'Backdrop', Elevation: 'Shadows', Palette: 'Tinted parts',
};

/** Read from the token package, so a token added there can be edited after the next build. */
async function themeSource(): Promise<string> {
  const [{ groups }, { THEME_PRESETS, presetTokens }] = await Promise.all([loadTokenModel(REPO_ROOT), import('../docs-site/client/theme-presets.ts')]);
  return JSON.stringify({
    groups: groups.map(({ title, tokens }) => ({ title: TOKEN_GROUPS[title] ?? title, tokens: tokens.map(({ name, value, kind }) => ({ name, value, kind })) })),
    presets: THEME_PRESETS.map((preset) => ({ name: preset.name, scheme: preset.scheme, tokens: presetTokens(preset) })),
  });
}

async function builderSource(): Promise<string> {
  const themes = await themeSource();
  const groups = CATEGORIES.map(({ id, label, members }) => ({ id, label, members }));
  return [
    `import '${CORE_COMPONENTS}/surface-shell/embedded/strict-policy.ts';`,
    ...allComponents(),
    `import { getCatalog } from '@ahling_dev/agent-ui-core';`,
    `import { startWidget } from '${CORE_COMPONENTS}/surface-shell/embedded/widget-entry.ts';`,
    `import { widgetConnections } from '${CORE_COMPONENTS}/surface-shell/embedded/widget-connection.ts';`,
    `import { mountRecipeBuilder } from '${STUDIO_APP}/mount.ts';`,
    `import styles from '${STUDIO_APP}/styles.css';`,
    'globalThis.startWidget = () => {',
    '  startWidget();',
    `  const shell = document.querySelector('aui-surface-shell');`,
    '  const connection = shell && widgetConnections.get(shell);',
    `  if (connection) mountRecipeBuilder(shell, connection, { entries: getCatalog(), groups: ${JSON.stringify(groups)}, themes: ${themes}, styles });`,
    '};',
  ].join('\n');
}

async function bundle(contents: string): Promise<string> {
  const result = await build({
    absWorkingDir: REPO_ROOT,
    stdin: { contents, resolveDir: join(REPO_ROOT, 'packages/studio'), loader: 'ts' },
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    // The same ASCII-only settings as every widget document; see build-widgets.mts.
    target: 'es2022',
    charset: 'ascii',
    supported: { 'template-literal': false },
    loader: { '.css': 'text' },
    plugins: [coreFromSource, componentCssLayerPlugin(), withoutZodAddresses],
    legalComments: 'none',
    logLevel: 'warning',
    write: false,
  });
  return result.outputFiles[0]!.text;
}

/**
 * A program that unpacks `program` and runs it. The document's own policy only
 * runs scripts it names by hash, so the unpacked program is named there too.
 */
function packed(program: string): { readonly loader: string; readonly hash: string } {
  const data = gzipSync(program, { level: 9 }).toString('base64');
  if (gunzipSync(Buffer.from(data, 'base64')).toString('utf8') !== program) throw new Error('The recipe builder did not survive compression.');
  return {
    hash: createHash('sha256').update(program).digest('base64'),
    loader: [
      'globalThis.startWidget = async () => {',
      `  const bytes = Uint8Array.from(atob('${data}'), (character) => character.charCodeAt(0));`,
      `  const unpacked = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));`,
      `  const script = document.createElement('script');`,
      `  script.type = 'module';`,
      '  script.textContent = await new Response(unpacked).text();',
      '  document.head.append(script);',
      '};',
    ].join('\n'),
  };
}

function allowScript(html: string, hash: string): string {
  const policy = /content="script-src 'sha256-[^']+'/g;
  if (html.match(policy)?.length !== 1) throw new Error('The widget document no longer states its script policy the way this build extends it.');
  return html.replace(policy, (found) => `${found} 'sha256-${hash}'`);
}

async function buildBuilder(): Promise<void> {
  const { buildWidgetHtml } = await import(
    pathToFileURL(join(REPO_ROOT, 'packages/core/dist/components/surface-shell/embedded/build-widget.js')).href
  ) as typeof import('../packages/core/src/components/surface-shell/embedded/build-widget.ts');
  const program = await bundle(await builderSource());
  // The rules for a widget document are about what runs, so they are checked before it is packed.
  assertWidgetDocument('recipe-builder', buildWidgetHtml(program));
  const { loader, hash } = packed(`${program}\nstartWidget();`);
  const html = allowScript(buildWidgetHtml(loader), hash);
  if (html.length >= MAX_CHARACTERS) {
    throw new Error(`The recipe builder is ${html.length} characters. An MCP resource holds fewer than ${MAX_CHARACTERS}.`);
  }
  await writeFile(join(STUDIO_DIST, 'builder.html'), html, 'utf8');
  console.log(`packages/studio/dist/builder.html: ${(html.length / 1_000_000).toFixed(2)}M of ${MAX_CHARACTERS / 1_000_000}M characters`);
}

const PAGE_LAYOUT = `
body { background: var(--aui-surface-base); color: var(--aui-text); font-family: var(--aui-font-sans); margin: 0; }
main { box-sizing: border-box; margin-inline: auto; max-inline-size: 60rem; padding: clamp(16px, 4vw, 40px); }
`;

async function buildPageParts(): Promise<void> {
  const script = await bundle(allComponents().join('\n'));
  if (/<\/script/i.test(script)) throw new Error('The page program would close its own script element.');
  const tokens = await readFile(join(REPO_ROOT, 'packages/tokens/src/root.css'), 'utf8');
  await writeFile(join(STUDIO_DIST, 'page.js'), script, 'utf8');
  await writeFile(join(STUDIO_DIST, 'page.css'), `${tokens.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*\n/g, '\n')}${PAGE_LAYOUT}`, 'utf8');
}

/** Needs the built core package: the document wrapper comes from its dist. */
export async function buildStudioApp(): Promise<void> {
  await Promise.all([buildBuilder(), buildPageParts()]);
}
