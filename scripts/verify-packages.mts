import { verifyHosts } from "./consumer/verify-hosts.mts";
import { SDK_EXAMPLES, verifySdk, writeSdkExamples } from './consumer/verify-sdk.mts';
import { verifyStarter } from './consumer/verify-starter.mts';
import { verifyReact } from './consumer/verify-react.mts';
import { verifyStudio } from './consumer/verify-studio.mts';
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import { Effect } from 'effect';
import { constants as FS, existsSync, readdirSync } from 'node:fs';
import {
  access,
  cp,
  lstat,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';
import type { RecipesDocument } from '../packages/core/src/mcp-server/recipes-document.js';
import { spawnCliSync } from './run-cli.mts';
import { readNpmPackRow, readSourceState, verifyPackManifest, verifyPackPin, verifyRepackedTarball } from './pack-pin.mts';
import {
  COMPONENTS,
  PACKAGES,
  PACKAGE_VERSION,
  REPO_ROOT,
} from './package-config.mts';
import {
  assertCustomElementsManifest,
  componentTokenUsage,
  customElementsManifest,
} from './custom-elements-manifest.mts';
import {
  consumerTsconfig,
  consumerTypecheckSource,
  typedExportEntries,
} from './typescript-api-contract.mts';

const artifactDir = join(REPO_ROOT, 'artifacts', 'packages');
const repositoryHomepage = 'https://github.com/ahling-works/agent-ui#readme';
const repositoryIssues = 'https://github.com/ahling-works/agent-ui/issues';
const supportUrl = 'https://github.com/ahling-works/agent-ui/blob/main/SUPPORT.md';
const upgradingUrl = 'https://github.com/ahling-works/agent-ui/blob/main/UPGRADING.md';

/** Packed packages that must declare effect as a peer and never as a dependency. */
const EFFECT_PEER_PACKAGES = new Set([
  "@ahling_dev/agent-ui-core",
  "@ahling_dev/agent-ui-mcp-apps",
  "@ahling_dev/agent-ui-ag-ui",
  "@ahling_dev/agent-ui-a2ui",
]);

/** Every installed directory of `name`, at any depth, hoisted or nested. */
function findPackageCopies(modulesDir: string, name: string): string[] {
  if (!existsSync(modulesDir)) return [];
  return readdirSync(modulesDir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory() || entry.name.startsWith('.')) return [];
    const dir = join(modulesDir, entry.name);
    if (entry.name.startsWith('@')) {
      return readdirSync(dir, { withFileTypes: true }).filter((inner) => inner.isDirectory())
        .flatMap((inner) => copiesUnder(join(dir, inner.name), `${entry.name}/${inner.name}`, name));
    }
    return copiesUnder(dir, entry.name, name);
  });
}

function copiesUnder(dir: string, installedAs: string, name: string): string[] {
  const own = installedAs === name ? [dir] : [];
  return [...own, ...findPackageCopies(join(dir, 'node_modules'), name)];
}

function fail(message) {
  throw new Error(`Package verification failed: ${message}`);
}

/** Every relative import in the built modules must name a file that ships, or loading it fails for a consumer. */
async function assertRuntimeImports(modules: string[]) {
  for (const module of modules) {
    const { importedFiles } = ts.preProcessFile(await readFile(module, 'utf8'), true, true);
    const missing = importedFiles.find(({ fileName }) => fileName.startsWith('.') && !existsSync(resolve(dirname(module), fileName)));
    if (missing) fail(`${module} imports missing module ${missing.fileName}`);
  }
}

function runNpm(args, cwd, capture = false) {
  const result = spawnCliSync('npm', args, {
    cwd,
    encoding: capture ? 'utf8' : undefined,
    stdio: capture ? 'pipe' : 'inherit',
    env: { ...process.env, NO_COLOR: '1' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    fail(`npm ${args.join(' ')} exited ${result.status}${capture ? `:\n${result.stderr || result.stdout}` : ''}`);
  }
  return result.stdout;
}

function runNode(args, cwd) {
  const result = spawnSync(process.execPath, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) fail(`node ${args.join(' ')} exited ${result.status}`);
}

function runTypeScript(configPath, cwd) {
  const compiler = join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  const result = spawnSync(process.execPath, [compiler, '--project', configPath], {
    cwd,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) fail(`TypeScript consumer check ${configPath} exited ${result.status}`);
}

function exportTargets(value) {
  if (typeof value === 'string') return [value];
  return Object.values(value).flatMap(exportTargets);
}

function requiredMatch(source, pattern, description) {
  const match = source.match(pattern);
  if (!match) fail(`cannot read ${description} from its source contract`);
  return match[1];
}

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectFiles(path));
    else files.push(path);
  }
  return files;
}

const tarballs = await Effect.runPromise(verifyPackPin(artifactDir, readSourceState(REPO_ROOT))
  .pipe(Effect.provide(NodeFileSystem.layer)));
const packManifest = await Effect.runPromise(verifyPackManifest(artifactDir, tarballs)
  .pipe(Effect.provide(NodeFileSystem.layer)));

const rootPackageJson = JSON.parse(await readFile(join(REPO_ROOT, 'package.json'), 'utf8'));
const reactPackageJson = JSON.parse(await readFile(join(REPO_ROOT, 'packages/react/package.json'), 'utf8'));
// The consumer brings its own React, at the versions the wrapper is built and tested against.
const reactConsumerPackages = ['react', 'react-dom', '@types/react', '@types/react-dom']
  .map((name) => `${name}@${reactPackageJson.devDependencies[name]}`);
const exactNodeVersion = (await readFile(join(REPO_ROOT, '.node-version'), 'utf8')).trim();
const exactPnpmVersion = requiredMatch(rootPackageJson.packageManager, /^pnpm@(.+)$/, 'pnpm version');
const packageNodeEngine = JSON.parse(
  await readFile(join(REPO_ROOT, 'packages', 'tokens', 'package.json'), 'utf8'),
).engines.node;
const catalogId = requiredMatch(
  await readFile(join(REPO_ROOT, 'packages', 'core', 'src', 'manifest.ts'), 'utf8'),
  /export const CATALOG_ID = '([^']+)'/,
  'core catalog ID',
);
const officialAgUiVersion = requiredMatch(
  await readFile(join(REPO_ROOT, 'packages', 'ag-ui', 'src', 'protocol.ts'), 'utf8'),
  /export const OFFICIAL_AG_UI_CORE_VERSION = '([^']+)'/,
  'AG-UI boundary version',
);
const a2uiProtocol = await readFile(
  join(REPO_ROOT, 'packages', 'a2ui', 'src', 'protocol.ts'),
  'utf8',
);
const a2uiVersionsSource = requiredMatch(
  a2uiProtocol,
  /export const SUPPORTED_A2UI_PROTOCOL_VERSIONS = \[([^\]]+)\]/,
  'A2UI supported versions',
);
const a2uiVersions = [...a2uiVersionsSource.matchAll(/'([^']+)'/g)].map((match) => match[1]);
if (a2uiVersions.length === 0) fail('A2UI supported versions are empty');
const mcpAppsVersion = requiredMatch(
  await readFile(join(REPO_ROOT, 'packages', 'mcp-apps', 'src', 'types.ts'), 'utf8'),
  /export const MCP_APPS_PROTOCOL_VERSION = '([^']+)'/,
  'MCP Apps protocol version',
);
const catalogMcpVersion = requiredMatch(
  await readFile(join(REPO_ROOT, 'packages', 'core', 'src', 'mcp-server', 'server.ts'), 'utf8'),
  /export const CATALOG_MCP_PROTOCOL_VERSION = '([^']+)'/,
  'catalog MCP server protocol version',
);
const rootLicense = await readFile(join(REPO_ROOT, 'LICENSE'), 'utf8');
const rootNotice = await readFile(join(REPO_ROOT, 'NOTICE'), 'utf8');
const supportDocument = await readFile(join(REPO_ROOT, 'SUPPORT.md'), 'utf8');
const upgradingDocument = await readFile(join(REPO_ROOT, 'UPGRADING.md'), 'utf8');
const rootReadme = await readFile(join(REPO_ROOT, 'README.md'), 'utf8');
for (const link of ['[`SUPPORT.md`](SUPPORT.md)', '[`UPGRADING.md`](UPGRADING.md)']) {
  if (!rootReadme.includes(link)) fail(`root README does not link ${link}`);
}
const supportRows = [
  `| Development and release | Node \`${exactNodeVersion}\`; pnpm \`${exactPnpmVersion}\` | Use the pinned versions for local builds. |`,
  `| npm execution | Node \`${packageNodeEngine}\`; ESM only | Every packed root export is installed and executed from isolated tarballs. |`,
  `| Browser components | ES2022; modern Chromium | Playwright \`${rootPackageJson.devDependencies['@playwright/test']}\` in the pinned Noble container plus an isolated esbuild browser bundle. |`,
  `| Core catalog | \`${catalogId}\` | Entries and props remain additive within this catalog ID. |`,
  `| AG-UI | \`@ag-ui/core@${officialAgUiVersion}\` | The SDK dependency is exact-pinned at the package boundary. |`,
  `| A2UI | ${a2uiVersions.map((version) => `\`${version}\``).join(', ')} | Wire versions are parsed into framework-owned runtime messages; The Effect host defaults to the production \`v0.9\`/\`v0.9.1\` line and requires explicit opt-in for the candidate \`v1.0\` and final \`1.0\` surface messages. |`,
  `| MCP Apps | \`${mcpAppsVersion}\` | Support is capability-negotiated; a host name never implies a capability. |`,
  `| MCP (catalog server) | \`${catalogMcpVersion}\` | The [catalog MCP server](docs/mcp-apps/catalog-server.md) answers a version it does not speak with one it does; every tool is read-only except \`add_component\` (\`apply: true\`), which writes only inside the project directory it is explicitly pointed at. |`,
];
for (const row of supportRows) {
  if (!supportDocument.includes(row)) fail(`SUPPORT.md is missing current matrix row: ${row}`);
}
for (const requiredText of [
  `Coordinated version: ${PACKAGE_VERSION}`,
  `@ahling_dev/agent-ui-ag-ui@${PACKAGE_VERSION}`,
  `@ahling_dev/agent-ui-mcp-apps@${PACKAGE_VERSION}`,
  catalogId,
]) {
  if (!upgradingDocument.includes(requiredText)) {
    fail(`UPGRADING.md is missing current migration contract: ${requiredText}`);
  }
}

const proof = [];
for (const pkg of PACKAGES) {
  const sourceDir = join(REPO_ROOT, pkg.directory);
  const packageJson = JSON.parse(await readFile(join(sourceDir, 'package.json'), 'utf8'));
  const packageReadme = await readFile(join(sourceDir, 'README.md'), 'utf8');
  const packed = packManifest.find((entry) => entry.name === pkg.name);
  if (!packed) fail(`${pkg.name} is missing from the pack manifest`);
  if (packageJson.version !== PACKAGE_VERSION) {
    fail(`${pkg.name} is not coordinated at ${PACKAGE_VERSION}`);
  }
  if (packageJson.private !== undefined) fail(`${pkg.name} must be publishable`);
  if (packageJson.license !== 'Apache-2.0') fail(`${pkg.name} is not Apache-2.0`);
  if (packageJson.homepage !== repositoryHomepage) fail(`${pkg.name} homepage is not canonical`);
  if (packageJson.bugs?.url !== repositoryIssues) fail(`${pkg.name} bugs URL is not canonical`);
  if (
    !Array.isArray(packageJson.keywords) ||
    packageJson.keywords.length < 3 ||
    !packageJson.keywords.includes('agent-ui') ||
    new Set(packageJson.keywords).size !== packageJson.keywords.length
  ) {
    fail(`${pkg.name} keywords are missing, duplicated, or do not identify agent-ui`);
  }
  if (packageJson.publishConfig?.registry !== 'https://registry.npmjs.org/') {
    fail(`${pkg.name} does not target the public npm registry`);
  }
  if (packageJson.publishConfig?.access !== 'public') {
    fail(`${pkg.name} is not published with public access`);
  }
  if (JSON.stringify(packageJson.files) !== JSON.stringify(['dist'])) {
    fail(`${pkg.name} must include only dist through its files allowlist`);
  }
  for (const requiredText of [
    pkg.name,
    `${pkg.name}@${PACKAGE_VERSION}`,
    supportUrl,
    upgradingUrl,
  ]) {
    if (!packageReadme.includes(requiredText)) {
      fail(`${pkg.name} README is missing ${requiredText}`);
    }
  }

  const files = packed.files.map((file) => file.path).sort();
  const forbidden = files.filter(
    (path) =>
      path !== 'package.json' &&
      path !== 'README.md' &&
      (!path.startsWith('dist/') ||
        /(^|\/)(src|tests?)(\/|$)|\.test\.|\.integration\.test\.|\.tsbuildinfo$|\.map$/i.test(path)),
  );
  if (forbidden.length > 0) fail(`${pkg.name} contains forbidden files: ${forbidden.join(', ')}`);
  if (
    !files.includes('package.json') ||
    !files.includes('README.md') ||
    !files.includes('dist/index.js') ||
    !files.includes('dist/index.d.ts')
  ) {
    fail(`${pkg.name} is missing its production entry points`);
  }
  // U-036: the root LICENSE ships in every tarball at dist/LICENSE, byte-for-byte.
  if (!files.includes('dist/LICENSE')) fail(`${pkg.name} tarball is missing dist/LICENSE`);
  if ((await readFile(join(sourceDir, 'dist', 'LICENSE'), 'utf8')) !== rootLicense) {
    fail(`${pkg.name} dist/LICENSE does not match the root LICENSE`);
  }
  if (!files.includes('dist/NOTICE')) fail(`${pkg.name} tarball is missing dist/NOTICE`);
  if ((await readFile(join(sourceDir, 'dist', 'NOTICE'), 'utf8')) !== rootNotice) {
    fail(`${pkg.name} dist/NOTICE does not match the root NOTICE`);
  }
  for (const target of exportTargets(packageJson.exports)) {
    const normalized = target.replace(/^\.\//, '');
    if (!files.includes(normalized)) fail(`${pkg.name} export target ${target} is absent from the tarball`);
  }
  if (pkg.name === '@ahling_dev/agent-ui-core') {
    if (packageJson.customElements !== './dist/custom-elements.json') {
      fail('core customElements field does not identify the standard manifest');
    }
    if (!files.includes('dist/custom-elements.json')) {
      fail('core tarball does not contain dist/custom-elements.json');
    }
  }

  const tarball = tarballs.find(entry => entry.name === pkg.name);
  if (!tarball) fail(`${pkg.name} is missing from the vendor pin`);
  proof.push({
    ...tarball,
    files: files.length,
    unpackedSize: packed.unpackedSize,
  });
}

if (
  JSON.parse(await readFile(join(REPO_ROOT, 'packages/core/package.json'), 'utf8')).dependencies[
    '@ahling_dev/agent-ui-tokens'
  ] !== PACKAGE_VERSION
) {
  fail('core does not depend on the exact coordinated tokens version');
}
if (
  JSON.parse(await readFile(join(REPO_ROOT, 'packages/core/package.json'), 'utf8')).dependencies[
    '@ahling_dev/agent-ui-mcp-apps'
  ] !== PACKAGE_VERSION
) {
  fail('core does not depend on the exact coordinated mcp-apps version');
}
if (
  JSON.parse(await readFile(join(REPO_ROOT, 'packages/a2ui/package.json'), 'utf8')).dependencies[
    '@ahling_dev/agent-ui-core'
  ] !== PACKAGE_VERSION
) {
  fail('a2ui does not depend on the exact coordinated core version');
}
if (
  JSON.parse(await readFile(join(REPO_ROOT, 'packages/sdk/package.json'), 'utf8')).dependencies[
    '@ahling_dev/agent-ui-core'
  ] !== PACKAGE_VERSION
) {
  fail('sdk does not depend on the exact coordinated core version');
}
if (
  JSON.parse(await readFile(join(REPO_ROOT, 'packages/ag-ui/package.json'), 'utf8')).dependencies[
    '@ag-ui/core'
  ] !== officialAgUiVersion
) {
  fail(`ag-ui does not exact-pin the verified @ag-ui/core boundary version ${officialAgUiVersion}`);
}

for (const relative of ['root.css', 'adapters/a2ui.css', 'adapters/mcp-apps.css']) {
  const source = await readFile(join(REPO_ROOT, 'packages/tokens/src', relative));
  const built = await readFile(join(REPO_ROOT, 'packages/tokens/dist', relative));
  if (!source.equals(built)) fail(`tokens ${relative} was not copied byte-for-byte`);
}

for (const pkg of PACKAGES) {
  const dist = join(REPO_ROOT, pkg.directory, 'dist');
  const files = await collectFiles(dist);
  await assertRuntimeImports(files.filter((path) => path.endsWith('.js')));
  const declarations = files.filter((path) => path.endsWith('.d.ts'));
  for (const declaration of declarations) {
    const source = await readFile(declaration, 'utf8');
    for (const match of source.matchAll(/['"](\.[^'"]+\.js)['"]/g)) {
      const runtimeModule = resolve(dirname(declaration), match[1]);
      try {
        await access(runtimeModule);
      } catch {
        fail(`${declaration} references missing runtime module ${match[1]}`);
      }
    }
  }
}

for (const component of COMPONENTS) {
  const componentPath = join(
    REPO_ROOT,
    `packages/core/dist/components/${component}/${component}.js`,
  );
  const componentJs = await readFile(componentPath, 'utf8');
  for (const dependency of ['"lit"', '"lit/decorators.js"', '"zod"']) {
    if (!componentJs.includes(dependency)) fail(`${component} did not externalize ${dependency}`);
  }
  let coreImport = relative(
    dirname(componentPath),
    join(REPO_ROOT, 'packages/core/dist/index.js'),
  ).replaceAll('\\', '/');
  if (!coreImport.startsWith('.')) coreImport = `./${coreImport}`;
  if (!componentJs.includes(`"${coreImport}"`)) {
    fail(`${component} did not externalize its exact built core runtime (${coreImport})`);
  }
  if (componentJs.includes('?inline') || componentJs.includes(`${component}.css`)) {
    fail(`${component} still refers to source CSS instead of inlining it`);
  }
  if (!componentJs.includes(':host')) fail(`${component} bundle does not contain its CSS text`);
}

const genericCatalog = JSON.parse(
  await readFile(join(REPO_ROOT, 'packages/core/dist/catalog.json'), 'utf8'),
);
const builtCustomElements = JSON.parse(
  await readFile(join(REPO_ROOT, 'packages/core/dist/custom-elements.json'), 'utf8'),
);
const { TOKEN_DEFAULTS } = await import(
  pathToFileURL(join(REPO_ROOT, 'packages/tokens/dist/contract.js')).href
);
const expectedCustomElements = customElementsManifest(
  genericCatalog,
  TOKEN_DEFAULTS,
  await componentTokenUsage(genericCatalog, REPO_ROOT),
);
try {
  assertCustomElementsManifest(expectedCustomElements, builtCustomElements);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}

const scratch = await mkdtemp(join(tmpdir(), 'agent-ui-package-proof-'));
try {
  const repackDir = join(scratch, 'repack');
  await mkdir(repackDir);
  for (const tarball of tarballs) {
    const pkg = PACKAGES.find(entry => entry.name === tarball.name);
    if (!pkg) fail(`${tarball.name} is missing from the package configuration`);
    const packedJson = runNpm(
      ['pack', '--json', '--pack-destination', repackDir, join(REPO_ROOT, pkg.directory)],
      REPO_ROOT,
      true,
    );
    const { packed: repacked } = readNpmPackRow(JSON.parse(packedJson), pkg.name);
    await Effect.runPromise(verifyRepackedTarball(repackDir, repacked, tarball)
      .pipe(Effect.provide(NodeFileSystem.layer)));
  }

  const consumerDir = join(scratch, 'consumer');
  await mkdir(consumerDir);
  await writeFile(
    join(consumerDir, 'package.json'),
    '{"name":"published-package-proof","private":true,"type":"module"}\n',
    'utf8',
  );
  runNpm(
    ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--package-lock=false', ...tarballs.map(entry => entry.path), `esbuild@${rootPackageJson.devDependencies.esbuild}`, `effect@${rootPackageJson.devDependencies.effect}`, ...reactConsumerPackages],
    consumerDir,
  );
  for (const pkg of PACKAGES) {
    const installed = await lstat(join(consumerDir, 'node_modules', ...pkg.name.split('/')));
    if (installed.isSymbolicLink()) fail(`${pkg.name} consumer resolved a workspace symlink`);
    // A direct effect dependency at the host's exact version would dedupe and
    // hide from the copy count below, so read the packed declaration itself.
    const packed = JSON.parse(await readFile(join(consumerDir, 'node_modules', ...pkg.name.split('/'), 'package.json'), 'utf8'));
    if (packed.dependencies?.effect !== undefined) fail(`${pkg.name} declares effect as a dependency instead of a peer`);
    const usesEffect = packed.peerDependencies?.effect !== undefined;
    if (EFFECT_PEER_PACKAGES.has(pkg.name) !== usesEffect) fail(`${pkg.name} effect peer declaration differs from the expected set`);
  }
  // Effect is a peer: the consumer's own copy must be the only one anywhere in the tree.
  const effectCopies = findPackageCopies(join(consumerDir, 'node_modules'), 'effect');
  if (effectCopies.length !== 1) {
    fail(`consumer resolved ${effectCopies.length} effect copies instead of the host's one peer: ${effectCopies.join(', ')}`);
  }

  // Follow only the standard package.json discovery field, exactly as an IDE does.
  const installedCoreRoot = join(
    consumerDir,
    'node_modules',
    '@ahling_dev',
    'agent-ui-core',
  );
  const installedCorePackage = JSON.parse(
    await readFile(join(installedCoreRoot, 'package.json'), 'utf8'),
  );
  const discoveredManifestPath = resolve(installedCoreRoot, installedCorePackage.customElements);
  const discoveredManifest = JSON.parse(await readFile(discoveredManifestPath, 'utf8'));
  if (discoveredManifest.modules?.length !== COMPONENTS.length) {
    fail(
      `IDE-discovered custom-elements.json has ${discoveredManifest.modules?.length ?? 0} modules, expected ${COMPONENTS.length}`,
    );
  }
  const discoveredDeclarations = discoveredManifest.modules.flatMap(
    (module) => module.declarations ?? [],
  );
  const discoveredTags = new Set(discoveredDeclarations.map((declaration) => declaration.tagName));
  if (discoveredTags.size !== COMPONENTS.length) {
    fail(`IDE-discovered custom-elements.json has ${discoveredTags.size} unique tags, expected ${COMPONENTS.length}`);
  }
  for (const module of discoveredManifest.modules) {
    await access(resolve(installedCoreRoot, module.path));
  }
  try {
    assertCustomElementsManifest(expectedCustomElements, discoveredManifest);
  } catch (error) {
    fail(
      `installed IDE manifest is invalid: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const typedEntrypoints = [];
  for (const pkg of PACKAGES) {
    const installedManifest = JSON.parse(
      await readFile(join(consumerDir, 'node_modules', ...pkg.name.split('/'), 'package.json'), 'utf8'),
    );
    for (const entry of typedExportEntries(installedManifest.exports)) {
      typedEntrypoints.push(
        entry.specifier === '.' ? pkg.name : `${pkg.name}/${entry.specifier.slice(2)}`,
      );
    }
  }
  await writeFile(
    join(consumerDir, 'consumer-proof.ts'),
    consumerTypecheckSource(typedEntrypoints) + [
      "import { mountControlled } from '@ahling_dev/agent-ui-core/controlled';",
      "declare const parent: HTMLElement;",
      "mountControlled('aui-button', { parent, props: { label: 'Continue', state: 'ready' },",
      "  on: { 'aui-button-activated': event => event.detail.label.toUpperCase() } });",
      "// @ts-expect-error the required label is missing",
      "mountControlled('aui-button', { parent, props: { state: 'ready' } });",
      "// @ts-expect-error properties from another component are rejected",
      "mountControlled('aui-button', { parent, props: { label: 'Send', state: 'ready', resourceUri: 'wrong' } });",
      "// @ts-expect-error an event detail key from another component is rejected",
      "mountControlled('aui-button', { parent, props: { label: 'Send', state: 'ready' }, on: { 'aui-button-activated': e => e.detail.surfaceId } });",
    ].join('\n'),
    'utf8',
  );
  await writeSdkExamples(consumerDir);
  for (const resolution of ['Bundler', 'NodeNext']) {
    const configName = `tsconfig.${resolution.toLowerCase()}.json`;
    const config = consumerTsconfig(resolution);
    await writeFile(
      join(consumerDir, configName),
      `${JSON.stringify({ ...config, files: [...config.files, ...SDK_EXAMPLES] }, null, 2)}\n`,
      'utf8',
    );
    runTypeScript(configName, consumerDir);
  }

  const runtimeProof = join(consumerDir, 'runtime-proof.mjs');
  await writeFile(
    runtimeProof,
    [
      "import * as tokens from '@ahling_dev/agent-ui-tokens';",
      "import * as core from '@ahling_dev/agent-ui-core';",
      "import * as agui from '@ahling_dev/agent-ui-ag-ui';",
      "import { openEffectRunSession } from '@ahling_dev/agent-ui-ag-ui/effect-stream';",
      "import { mountEffectSurface } from '@ahling_dev/agent-ui-a2ui/effect-surface';",
      "import { Effect } from 'effect';",
      "import * as a2ui from '@ahling_dev/agent-ui-a2ui';",
      "import * as mcpApps from '@ahling_dev/agent-ui-mcp-apps';",
      "import * as studio from '@ahling_dev/agent-ui-studio';",
      "import '@ahling_dev/agent-ui-core/browser/agent-ui-elements';",
      "import { readFile } from 'node:fs/promises';",
      "if (tokens.PACKAGE_NAME !== '@ahling_dev/agent-ui-tokens') throw new Error('tokens name mismatch');",
      "if (core.PACKAGE_NAME !== '@ahling_dev/agent-ui-core') throw new Error('core name mismatch');",
      "if (agui.PACKAGE_NAME !== '@ahling_dev/agent-ui-ag-ui') throw new Error('ag-ui name mismatch');",
      "if (a2ui.PACKAGE_NAME !== '@ahling_dev/agent-ui-a2ui') throw new Error('a2ui name mismatch');",
      "if (mcpApps.PACKAGE_NAME !== '@ahling_dev/agent-ui-mcp-apps') throw new Error('mcp-apps name mismatch');",
      "if (typeof studio.createStudioMcpServer !== 'function') throw new Error('studio export mismatch');",
      "const css = await readFile(new URL(import.meta.resolve('@ahling_dev/agent-ui-tokens/root.css')), 'utf8');",
      "if (!css.includes('--aui-surface-base')) throw new Error('root.css export mismatch');",
      "if (typeof mountEffectSurface !== 'function') throw new Error('Effect surface export mismatch');",
      "const identity = { threadId: 'consumer', runId: 'run' };",
      "const store = agui.createAgentRunStore();",
      "const response = (id, type, props) => new Response('id: ' + id + '\\ndata: ' + JSON.stringify({ type, ...identity, ...props }) + '\\n\\n');",
      "await Effect.runPromise(Effect.scoped(Effect.gen(function* () {",
      "  const session = yield* openEffectRunSession(store, identity);",
      "  const first = yield* session.connect({ ...identity, response: response('1', 'RUN_STARTED'), replay: { kind: 'full' } });",
      "  if (first.kind !== 'disconnected' || session.lastEventId() !== '1') throw new Error('expected a resumable run');",
      "  const terminal = response('2', 'RUN_FINISHED', { outcome: { type: 'cancelled' } });",
      "  const result = yield* session.connect({ ...identity, response: terminal, replay: { kind: 'suffix', after: '1' } });",
      "  if (result.kind !== 'finished' || store.getSnapshot().status !== 'cancelled') throw new Error('expected confirmed cancellation');",
      "})));",
    ].join('\n'),
    'utf8',
  );
  runNode([runtimeProof], consumerDir);

  // U-042: the catalog MCP server, driven the way a desktop MCP host drives
  // it — the bin the INSTALLED package declares, a real child process, real
  // stdio, a real handshake. Everything before this proves the server against
  // the working tree; this is the only check that proves the thing a consumer
  // actually receives can start at all, read the catalog packed beside it, and
  // report the same number of entries that catalog contains.
  const installedBinPath = installedCorePackage.bin?.['agent-ui-kit-mcp'];
  if (typeof installedBinPath !== 'string') {
    fail('core does not declare the agent-ui-kit-mcp bin');
  }
  // U-166: renamed from `agent-ui-kit-catalog-mcp`, which stays declared as
  // an alias to the exact same file — both names must resolve, both must
  // survive pack/install with a real shim, so a host already configured with
  // the old name keeps working.
  const aliasBinPath = installedCorePackage.bin?.['agent-ui-kit-catalog-mcp'];
  if (typeof aliasBinPath !== 'string') {
    fail('core does not declare the agent-ui-kit-catalog-mcp alias bin');
  }
  if (aliasBinPath !== installedBinPath) {
    fail(`the agent-ui-kit-catalog-mcp alias points at ${aliasBinPath}, not the same file as agent-ui-kit-mcp (${installedBinPath})`);
  }
  const catalogMcpBin = resolve(installedCoreRoot, installedBinPath);
  await access(catalogMcpBin);
  // Spawn the way a host does — the shim npm linked into `node_modules/.bin`,
  // executed by the OS (cmd.exe for npm's Windows shim), not `node <path>`.
  // That is the only form that proves
  // the packed `cli.js` survived pack/install with its shebang and its execute
  // bit; `node <path>` would pass on a file no shell could ever launch.
  const [catalogMcpShebang] = (await readFile(catalogMcpBin, 'utf8')).split('\n', 1);
  if (catalogMcpShebang !== '#!/usr/bin/env node') {
    fail(`catalog MCP bin starts with ${JSON.stringify(catalogMcpShebang)}, not a node shebang`);
  }
  await access(catalogMcpBin, FS.X_OK);
  const shimExtension = process.platform === 'win32' ? '.cmd' : '';
  const catalogMcpShim = join(consumerDir, 'node_modules', '.bin', `agent-ui-kit-mcp${shimExtension}`);
  await access(catalogMcpShim, FS.X_OK);
  const catalogMcpAliasShim = join(consumerDir, 'node_modules', '.bin', `agent-ui-kit-catalog-mcp${shimExtension}`);
  await access(catalogMcpAliasShim, FS.X_OK);
  const packedCatalog = JSON.parse(
    await readFile(join(installedCoreRoot, 'dist', 'catalog.json'), 'utf8'),
  );

  // U-164: recipes.json ships beside catalog.json in the SAME tarball, with
  // the count including host-supported run controls -- and the package's separate
  // "./recipes" export (data plus the a2ui payload, no Lit/DOM import) loads
  // as an isolated npm consumer would load it, not just from the working tree.
  const packedRecipes: RecipesDocument = JSON.parse(
    await readFile(join(installedCoreRoot, 'dist', 'recipes.json'), 'utf8'),
  );
  const expectedRecipeCount = 35;
  if (packedRecipes.count !== expectedRecipeCount || packedRecipes.recipes.length !== expectedRecipeCount) {
    fail(`installed recipes.json has count ${packedRecipes.count} (${packedRecipes.recipes.length} entries), expected ${expectedRecipeCount}`);
  }
  const reviewQueue = packedRecipes.recipes.find((recipe) => recipe.name === 'review-queue');
  if (!reviewQueue?.variants[0]?.fit?.placements.includes('inline')) {
    fail('installed review-queue recipe is missing its inline placement');
  }
  if (packedRecipes.catalogId !== packedCatalog.catalogId) {
    fail('installed recipes.json catalogId does not match catalog.json');
  }
  const recipesRuntimeProof = join(consumerDir, 'recipes-runtime-proof.mjs');
  await writeFile(
    recipesRuntimeProof,
    [
      "import * as recipes from '@ahling_dev/agent-ui-core/recipes';",
      "if (typeof recipes.defineRecipe !== 'function') throw new Error('recipes export is missing defineRecipe');",
      "if (typeof recipes.getRecipes !== 'function') throw new Error('recipes export is missing getRecipes');",
      `if (!Array.isArray(recipes.RECIPE_MODULES) || recipes.RECIPE_MODULES.length !== ${expectedRecipeCount}) {`,
      `  throw new Error('recipes export RECIPE_MODULES does not list ${expectedRecipeCount} recipes');`,
      '}',
    ].join('\n'),
    'utf8',
  );
  runNode([recipesRuntimeProof], consumerDir);

  // validate_a2ui_payload's DEFAULT loader is a real dynamic import() of
  // '@ahling_dev/agent-ui-a2ui' resolved from the REAL path of the file that
  // calls it (packages/core/dist/mcp-server/validation.js), not from this
  // script -- so the only way to prove it actually resolves is a
  // consumer-shaped node_modules with both packages installed side by side.
  // consumerDir already is that layout: every entry in PACKAGES, a2ui
  // included, was installed above from a packed tarball (not a workspace
  // symlink), so this reuses it rather than reconstructing it. See
  // tools/mcp-server-a2ui-integration.ts for the fuller narrative proof.
  const a2uiRuntimeProof = join(consumerDir, 'a2ui-runtime-proof.mjs');
  await writeFile(
    a2uiRuntimeProof,
    [
      "import { validateA2uiPayload } from '@ahling_dev/agent-ui-core/mcp-server';",
      'const valid = await validateA2uiPayload({',
      "  payload: { version: 'v1.0', createSurface: { surfaceId: 'surface-1', catalogId: 'aui://agent-ui/v1' } },",
      '});',
      "if (!valid.ok || valid.payload?.valid !== true) {",
      "  throw new Error('expected the valid createSurface payload to be accepted: ' + JSON.stringify(valid));",
      '}',
      "const invalid = await validateA2uiPayload({ payload: { version: 'v1.0' } });",
      "if (!invalid.ok || invalid.payload?.valid !== false || !Array.isArray(invalid.payload?.issues)) {",
      "  throw new Error('expected a well-formed reject with issues: ' + JSON.stringify(invalid));",
      '}',
    ].join('\n'),
    'utf8',
  );
  runNode([a2uiRuntimeProof], consumerDir);
  console.log(
    'VERIFIED validate_a2ui_payload resolved the real @ahling_dev/agent-ui-a2ui from a consumer-shaped ' +
      'node_modules and validated both a real accept and a real reject.',
  );

  const mcpCommand = process.platform === 'win32' ? (process.env.ComSpec ?? 'cmd.exe') : catalogMcpShim;
  const mcpArgs = process.platform === 'win32' ? ['/d', '/s', '/c', `"${catalogMcpShim}"`] : [];
  const mcpSession = spawnSync(mcpCommand, mcpArgs, {
    ...(process.platform === 'win32' ? { windowsVerbatimArguments: true } : {}),
    cwd: consumerDir,
    encoding: 'utf8',
    input: `${[
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: catalogMcpVersion,
          capabilities: {},
          clientInfo: { name: 'verify-packages', version: PACKAGE_VERSION },
        },
      },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_components', arguments: {} } },
    ]
      .map((message) => JSON.stringify(message))
      .join('\n')}\n`,
  });
  if (mcpSession.error) throw mcpSession.error;
  if (mcpSession.status !== 0) {
    fail(`catalog MCP server exited ${mcpSession.status}: ${mcpSession.stderr}`);
  }
  const mcpAnswers = new Map();
  for (const line of mcpSession.stdout.split('\n')) {
    if (line.trim() === '') continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      fail(`catalog MCP server wrote a line that is not JSON: ${line}`);
    }
    if (message.jsonrpc !== '2.0') fail('catalog MCP server wrote a non-JSON-RPC message');
    mcpAnswers.set(message.id, message);
  }
  // Three requests, one notification: a notification that drew a response
  // would be a protocol violation, so the count is part of the proof.
  if (mcpAnswers.size !== 3) {
    fail(`catalog MCP server answered ${mcpAnswers.size} messages, expected 3`);
  }
  const handshake = mcpAnswers.get(1)?.result;
  if (handshake?.protocolVersion !== catalogMcpVersion) {
    fail(`catalog MCP server negotiated ${handshake?.protocolVersion}, expected ${catalogMcpVersion}`);
  }
  if (handshake?.serverInfo?.version !== PACKAGE_VERSION) {
    fail(`catalog MCP server reported version ${handshake?.serverInfo?.version}`);
  }
  if (!handshake?.capabilities?.tools || !handshake?.capabilities?.resources || !handshake?.capabilities?.prompts) {
    fail('catalog MCP server did not declare tools, resources and prompts capabilities');
  }
  const mcpToolNames = (mcpAnswers.get(2)?.result?.tools ?? []).map((tool) => tool.name).sort();
  const expectedToolNames = [
    'add_component',
    'contrast_check',
    'generate_usage',
    'get_component_examples',
    'get_component_schema',
    'get_recipe',
    'get_tokens',
    'list_components',
    'list_recipes',
    'prepare_surface',
    'render_recipe',
    'search_components',
    'search_recipes',
    'theme_overrides',
    'validate_a2ui_payload',
    'validate_props',
    'widget_resource_metadata',
  ];
  if (JSON.stringify(mcpToolNames) !== JSON.stringify(expectedToolNames)) {
    fail(`catalog MCP server listed tools ${mcpToolNames.join(', ')}`);
  }
  const listed = mcpAnswers.get(3)?.result?.structuredContent;
  if (listed?.count !== packedCatalog.components.length) {
    fail(
      `catalog MCP server listed ${listed?.count} entries; the packed catalog has ${packedCatalog.components.length}`,
    );
  }
  if (listed.components.length !== COMPONENTS.length) {
    fail(`catalog MCP server returned ${listed.components.length} entries, expected ${COMPONENTS.length}`);
  }
  if (listed.catalogId !== packedCatalog.catalogId) {
    fail('catalog MCP server reported a catalog identity the packed catalog does not carry');
  }
  console.log(
    `VERIFIED catalog MCP server ${installedBinPath} protocol=${catalogMcpVersion} ` +
      `tools=${mcpToolNames.length} entries=${listed.count}`,
  );

  await verifySdk(consumerDir);
  console.log('VERIFIED packed SDK runs its README in Node and Chromium');

  await verifyStudio(consumerDir, PACKAGE_VERSION);
  await verifyHosts(consumerDir);
  console.log("VERIFIED packed Effect hosts and sandboxed widget in Chromium");

  const starter = join(consumerDir, 'first-component');
  await mkdir(starter);
  for (const file of ['build.mjs', 'index.html', 'main.js', 'review-queue.mjs', 'workspace.css']) {
    await cp(join(REPO_ROOT, 'examples/first-component', file), join(starter, file));
  }
  runNode(['build.mjs'], starter);
  await verifyStarter(join(starter, 'dist'));
  console.log('VERIFIED packed starter renders, responds to keyboard input and switches themes at 1320px and 390px');

  const workboard = join(consumerDir, 'react-workboard');
  await mkdir(workboard);
  for (const file of ['board.ts', 'build.mjs', 'index.html', 'main.tsx', 'tsconfig.json', 'workboard.css']) {
    await cp(join(REPO_ROOT, 'examples/react-workboard', file), join(workboard, file));
  }
  runTypeScript('tsconfig.json', workboard);
  runNode(['build.mjs'], workboard);
  await verifyReact(join(workboard, 'dist'));
  console.log('VERIFIED packed React components typecheck, render and report catalog events at 1320px and 390px');
} finally {
  await rm(scratch, { recursive: true, force: true });
}

for (const entry of proof) {
  console.log(
    `VERIFIED ${entry.name}@${entry.version} ${entry.filename} ` +
      `sha256=${entry.sha256} integrity=${entry.integrity} files=${entry.files} bytes=${entry.unpackedSize}`,
  );
}
