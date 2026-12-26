import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { COMPONENTS, PACKAGES, REPO_ROOT } from './package-config.mts';

export const API_CONTRACT_PATH = join(REPO_ROOT, 'contracts', 'typescript-public-api.json');

function normalizeText(text) {
  return text.replaceAll('\r\n', '\n').replace(/[ \t]+$/gm, '').trimEnd() + '\n';
}

function stableJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** What sits between a declaration's neighbours, without the punctuation that joins them. */
const memberText = (text) => text.trim().replace(/[;,]$/, '');

/**
 * One text for declarations that mean the same. TypeScript writes the members
 * of a union, or of the object type behind an enum, in the order it happened
 * to meet them, so a new component could change the digest of one nobody
 * touched. Interfaces, tuples, overloads and parameters keep their order.
 */
export function canonicalDeclaration(source) {
  const file = ts.createSourceFile('declaration.d.ts', source, ts.ScriptTarget.Latest, true);
  const render = (node) => {
    if (ts.isUnionTypeNode(node)) return ` ${node.types.map((type) => render(type).trim()).sort().join(' | ')}`;
    if (ts.isTypeLiteralNode(node) && node.members.every(ts.isPropertySignature)) {
      return ` { ${node.members.map((member) => memberText(render(member))).sort().join('; ')} }`;
    }
    let text = '';
    let at = node.getFullStart();
    ts.forEachChild(node, (child) => {
      text += source.slice(at, child.getFullStart()) + render(child);
      at = child.getEnd();
    });
    return text + source.slice(at, node.getEnd());
  };
  return render(file);
}

export function typedExportEntries(exportsMap) {
  return Object.entries(exportsMap ?? {})
    .flatMap(([specifier, target]) => {
      if (typeof target !== 'object' || target === null || !('types' in target) || typeof target.types !== 'string') {
        return [];
      }
      return [{ specifier, declaration: target.types.replace(/^\.\//, '') }];
    })
    .sort((left, right) => left.specifier.localeCompare(right.specifier));
}

export function assertRequiredTypedExports(packageName, entries) {
  const specifiers = new Set(entries.map((entry) => entry.specifier));
  if (!specifiers.has('.')) {
    throw new Error(`${packageName} must expose a typed package root`);
  }
  if (packageName !== '@ahling_dev/agent-ui-core') return;

  const missing = COMPONENTS.filter((component) => !specifiers.has(`./components/${component}`));
  if (missing.length > 0) {
    throw new Error(`@ahling_dev/agent-ui-core lacks typed component exports: ${missing.join(', ')}`);
  }
}

async function firstExisting(candidates) {
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Continue through TypeScript's relative declaration-file conventions.
    }
  }
  return undefined;
}

async function resolveRelativeDeclaration(fromFile, moduleName) {
  const modulePath = resolve(dirname(fromFile), moduleName);
  const extensionCandidates = modulePath.endsWith('.js')
    ? [modulePath.slice(0, -3) + '.d.ts']
    : modulePath.endsWith('.mjs')
      ? [modulePath.slice(0, -4) + '.d.mts']
      : modulePath.endsWith('.cjs')
        ? [modulePath.slice(0, -4) + '.d.cts']
        : [modulePath, `${modulePath}.d.ts`, join(modulePath, 'index.d.ts')];
  return firstExisting(extensionCandidates);
}

function assertInside(packageDirectory, file) {
  const path = relative(packageDirectory, file);
  if (path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path)) {
    throw new Error(`public declaration graph escaped its package: ${file}`);
  }
}

export async function declarationGraph(packageDirectory, entryFile) {
  const root = resolve(packageDirectory);
  const pending = [resolve(root, entryFile)];
  const sources = new Map();

  while (pending.length > 0) {
    const declaration = pending.pop();
    assertInside(root, declaration);
    if (sources.has(declaration)) continue;

    const source = normalizeText(await readFile(declaration, 'utf8'));
    sources.set(declaration, source);
    const references = ts.preProcessFile(source, true, true);
    for (const imported of [...references.importedFiles, ...references.referencedFiles]) {
      if (!imported.fileName.startsWith('.')) continue;
      const dependency = await resolveRelativeDeclaration(declaration, imported.fileName);
      if (!dependency) {
        throw new Error(`${relative(root, declaration)} references missing declaration ${imported.fileName}`);
      }
      pending.push(dependency);
    }
  }

  return [...sources.entries()]
    .map(([file, source]) => ({ file: relative(root, file).replaceAll('\\', '/'), source }))
    .sort((left, right) => left.file.localeCompare(right.file));
}

export async function createPackageContract(packageDirectory, packageName, exportsMap) {
  const publicExports = {};
  const entries = typedExportEntries(exportsMap);
  assertRequiredTypedExports(packageName, entries);
  for (const entry of entries) {
    const graph = await declarationGraph(packageDirectory, entry.declaration);
    const digest = createHash('sha256');
    for (const file of graph) digest.update(file.file).update('\0').update(canonicalDeclaration(file.source)).update('\0');
    publicExports[entry.specifier] = {
      declaration: entry.declaration,
      sha256: digest.digest('hex'),
      files: graph.map((file) => file.file),
    };
  }
  return { name: packageName, exports: publicExports };
}

export async function createApiContract(root = REPO_ROOT) {
  const packages = [];
  for (const pkg of PACKAGES) {
    const packageDirectory = join(root, pkg.directory);
    const packageJson = JSON.parse(await readFile(join(packageDirectory, 'package.json'), 'utf8'));
    packages.push(await createPackageContract(packageDirectory, pkg.name, packageJson.exports));
  }
  return { schemaVersion: 1, packages };
}

export async function verifyApiContract({ root = REPO_ROOT, baselinePath = API_CONTRACT_PATH } = {}) {
  const actual = stableJson(await createApiContract(root));
  const baseline = normalizeText(await readFile(baselinePath, 'utf8'));
  if (actual !== baseline) {
    throw new Error(
      'TypeScript public API differs from contracts/typescript-public-api.json. ' +
        'Review the declaration/export change for compatibility, then run pnpm snapshot:api-contract deliberately.',
    );
  }
}

export async function writeApiContract({ root = REPO_ROOT, baselinePath = API_CONTRACT_PATH } = {}) {
  await mkdir(dirname(baselinePath), { recursive: true });
  await writeFile(baselinePath, stableJson(await createApiContract(root)), 'utf8');
}

export function consumerTypecheckSource(packageEntrypoints) {
  const imports = packageEntrypoints.map(
    (entrypoint, index) => `import * as publicApi${index} from ${JSON.stringify(entrypoint)};`,
  );
  return `${imports.join('\n')}\nvoid [${packageEntrypoints.map((_, index) => `publicApi${index}`).join(', ')}];\n`;
}

export function consumerTsconfig(moduleResolution) {
  const module = moduleResolution === 'NodeNext' ? 'NodeNext' : 'ESNext';
  return {
    compilerOptions: {
      target: 'ES2022',
      lib: ['ES2022', 'DOM'],
      module,
      moduleResolution,
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      types: [],
    },
    files: ['consumer-proof.ts'],
  };
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
if (invokedPath === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write')) {
    await writeApiContract();
    console.log(`WROTE ${relative(REPO_ROOT, API_CONTRACT_PATH).replaceAll('\\', '/')}`);
  } else {
    await verifyApiContract();
    console.log('VERIFIED TypeScript public API contract');
  }
}
