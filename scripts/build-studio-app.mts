/**
 * The recipe builder's one HTML document, `packages/studio/dist/builder.html`.
 *
 * It holds every catalog component, because any of them can be dragged in, so
 * it is far larger than a single widget. Two things follow. Core is bundled
 * from source: the workspace resolves the same package to source and to dist,
 * and two copies would register each element twice. And the build measures the
 * result, because an MCP resource has a hard size limit.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin } from 'esbuild';
import { CATEGORIES } from '../docs-site/lib/categories.mts';
import { assertWidgetDocument } from './build-widgets.mts';
import { componentCssLayerPlugin } from './css-layer.mts';
import { COMPONENTS, REPO_ROOT } from './package-config.mts';

const CORE_SOURCE = join(REPO_ROOT, 'packages/core/src');
const CORE_COMPONENTS = join(CORE_SOURCE, 'components');
const STUDIO_APP = join(REPO_ROOT, 'packages/studio/src/app');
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

function entrySource(): string {
  const groups = CATEGORIES.map(({ id, label, members }) => ({ id, label, members }));
  return [
    ...COMPONENTS.map((name) => `import '${CORE_COMPONENTS}/${name}/${name}.ts';`),
    `import { getCatalog } from '@ahling_dev/agent-ui-core';`,
    `import { startWidget } from '${CORE_COMPONENTS}/surface-shell/embedded/widget-entry.ts';`,
    `import { widgetConnections } from '${CORE_COMPONENTS}/surface-shell/embedded/widget-connection.ts';`,
    `import { mountRecipeBuilder } from '${STUDIO_APP}/mount.ts';`,
    `import styles from '${STUDIO_APP}/styles.css';`,
    'globalThis.startWidget = () => {',
    '  startWidget();',
    `  const shell = document.querySelector('aui-surface-shell');`,
    '  const connection = shell && widgetConnections.get(shell);',
    `  if (connection) mountRecipeBuilder(shell, connection, { entries: getCatalog(), groups: ${JSON.stringify(groups)}, styles });`,
    '};',
  ].join('\n');
}

/** Needs the built core package: the document wrapper comes from its dist. */
export async function buildStudioApp(): Promise<void> {
  const { buildWidgetHtml } = await import(
    pathToFileURL(join(REPO_ROOT, 'packages/core/dist/components/surface-shell/embedded/build-widget.js')).href
  ) as typeof import('../packages/core/src/components/surface-shell/embedded/build-widget.ts');
  const result = await build({
    absWorkingDir: REPO_ROOT,
    stdin: { contents: entrySource(), resolveDir: join(REPO_ROOT, 'packages/studio'), loader: 'ts' },
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    // The same ASCII-only settings as every widget document; see build-widgets.mts.
    target: 'es2022',
    charset: 'ascii',
    supported: { 'template-literal': false },
    loader: { '.css': 'text' },
    plugins: [coreFromSource, componentCssLayerPlugin()],
    legalComments: 'none',
    logLevel: 'warning',
    write: false,
  });
  const html = buildWidgetHtml(result.outputFiles[0]!.text);
  assertWidgetDocument('recipe-builder', html);
  if (html.length >= MAX_CHARACTERS) {
    throw new Error(`The recipe builder is ${html.length} characters. An MCP resource holds fewer than ${MAX_CHARACTERS}.`);
  }
  await writeFile(join(REPO_ROOT, 'packages/studio/dist/builder.html'), html, 'utf8');
  console.log(`packages/studio/dist/builder.html: ${(html.length / 1_000_000).toFixed(2)}M characters`);
}
