import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { PACKAGES, REPO_ROOT } from './package-config.mts';

/**
 * Package import boundary guard.
 *
 * The published packages form a one-way dependency direction
 * (see docs/contributing/gates.md, npm publish order):
 *
 *   tokens, mcp-apps, ag-ui   leaves — import no other agent-ui package
 *   core                      may import tokens and mcp-apps only
 *   a2ui, sdk                 may import core only
 *   studio                    may import core, mcp-apps and tokens
 *
 * The guard enforces that direction, deny-by-default, over:
 * - the `src/` tree of every package (`packages/<name>/src`, all
 *   `.ts` and `.tsx` files), parsed with the TypeScript compiler:
 *   static imports, side-effect imports, export-from,
 *   `import x = require(...)`, literal dynamic `import()`, type-position
 *   `import(...)` (including `typeof import(...)`), and literal
 *   `require` / `require.resolve` calls.
 *   Comments and string contents cannot create or hide edges.
 * - each package manifest's published dependency edges
 *   (`dependencies`, `peerDependencies`, `optionalDependencies`), so a
 *   forbidden edge cannot exist only in package.json. The manifest is
 *   checked even when `src/` is absent or empty.
 *
 * Known, documented limits:
 * - Non-literal `import()` arguments are resolved at call time and are
 *   not checkable statically; the guard counts them in its summary. One
 *   intentional instance exists: `defaultA2uiLoader` in
 *   `packages/core/src/mcp-server/validation.ts`, whose design note
 *   explains why core must never declare a build-time dependency on
 *   `packages/a2ui` (consumer-side, opt-in, call-time only).
 * - `createRequire(...)` results are tracked only at their call sites.
 *
 * A new edge means a manifest dependency plus a reviewed BOUNDARY_MATRIX
 * change in the same PR.
 */

export interface BoundaryPackage {
  directory: string;
  name: string;
}

export interface BoundaryViolation {
  /** Path relative to the checked root (a manifest edge has no line). */
  file: string;
  line: number | null;
  specifier: string;
  fromPackage: string;
  toPackage: string;
}

export interface BoundaryCheckResult {
  violations: BoundaryViolation[];
  filesScanned: number;
  /** Counted cross-package edges: source + manifest. */
  edges: number;
  /**
   * The deduplicated topology of counted cross-package edges,
   * `"<from> -> <to>"`, sorted. Pins the direction in the fixture.
   */
  edgePairs: string[];
  /** Counted non-literal dynamic imports (not statically checkable). */
  uncheckedDynamicImports: number;
}

/**
 * Deny-by-default import matrix, keyed by package name. A missing entry
 * allows no cross-package imports at all.
 */
export const BOUNDARY_MATRIX: Record<string, string[]> = {
  '@ahling_dev/agent-ui-tokens': [],
  '@ahling_dev/agent-ui-mcp-apps': [],
  '@ahling_dev/agent-ui-ag-ui': [],
  '@ahling_dev/agent-ui-core': [
    '@ahling_dev/agent-ui-tokens',
    '@ahling_dev/agent-ui-mcp-apps',
  ],
  '@ahling_dev/agent-ui-a2ui': ['@ahling_dev/agent-ui-core'],
  '@ahling_dev/agent-ui-sdk': ['@ahling_dev/agent-ui-core'],
  '@ahling_dev/agent-ui-react': ['@ahling_dev/agent-ui-core'],
  '@ahling_dev/agent-ui-studio': [
    '@ahling_dev/agent-ui-core',
    '@ahling_dev/agent-ui-mcp-apps',
    '@ahling_dev/agent-ui-tokens',
  ],
};

const PACKAGE_PREFIX = '@ahling_dev/agent-ui-';

/** Map an import specifier to the agent-ui package it names, or null. */
export function packageForSpecifier(specifier: string): string | null {
  if (!specifier.startsWith(PACKAGE_PREFIX)) return null;
  const name = PACKAGE_PREFIX + specifier.slice(PACKAGE_PREFIX.length).split('/')[0];
  return name.startsWith(PACKAGE_PREFIX) && name !== PACKAGE_PREFIX ? name : null;
}

function isLiteral(node: ts.Node): node is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
}

/**
 * A dynamic `import()` call. Written against the public API: TS 5.9's
 * runtime exports `isImportCall`, but its declaration file does not, so the
 * check uses the stable `SyntaxKind.ImportKeyword` the runtime guard wraps.
 */
function isImportCall(node: ts.Node): node is ts.CallExpression {
  return ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword;
}

function requireCallee(node: ts.CallExpression): boolean {
  const { expression } = node;
  if (ts.isIdentifier(expression)) return expression.text === 'require';
  if (
    ts.isPropertyAccessExpression(expression) &&
    ts.isIdentifier(expression.expression) &&
    expression.expression.text === 'require' &&
    expression.name.text === 'resolve'
  ) {
    return true;
  }
  return false;
}

interface Edge {
  specifier: string;
  line: number;
}

interface ScanSummary {
  edges: Edge[];
  /** Non-literal dynamic imports, not statically checkable. */
  unchecked: number;
}

/**
 * Every import/export form that can create a module edge, in one pass:
 * static and side-effect imports, `export ... from`, `import x = require(...)`,
 * literal dynamic `import()`, type-position `import(...)` (including
 * `typeof import(...)`), and literal `require` / `require.resolve` calls.
 * Non-literal dynamic import arguments are counted, not resolved.
 */
function scanSourceFile(sourceFile: ts.SourceFile): ScanSummary {
  const edges: Edge[] = [];
  let unchecked = 0;
  const visit = (node: ts.Node): void => {
    if (
      ts.isImportDeclaration(node) &&
      node.moduleSpecifier &&
      isLiteral(node.moduleSpecifier)
    ) {
      edges.push({ specifier: node.moduleSpecifier.text, line: lineOf(sourceFile, node) });
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      isLiteral(node.moduleSpecifier)
    ) {
      edges.push({ specifier: node.moduleSpecifier.text, line: lineOf(sourceFile, node) });
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      isLiteral(node.moduleReference.expression)
    ) {
      edges.push({ specifier: node.moduleReference.expression.text, line: lineOf(sourceFile, node) });
    } else if (isImportCall(node)) {
      const arg = node.arguments[0];
      if (arg && isLiteral(arg)) {
        edges.push({ specifier: arg.text, line: lineOf(sourceFile, node) });
      } else {
        unchecked += 1;
      }
    } else if (ts.isImportTypeNode(node)) {
      // Type-position import(): the parsed argument is a LiteralType whose
      // `literal` is the module specifier (TS 5.9 AST).
      const arg = node.argument;
      if (ts.isLiteralTypeNode(arg) && isLiteral(arg.literal)) {
        edges.push({ specifier: arg.literal.text, line: lineOf(sourceFile, node) });
      } else {
        unchecked += 1;
      }
    } else if (ts.isCallExpression(node) && requireCallee(node)) {
      const arg = node.arguments[0];
      if (arg && isLiteral(arg)) {
        edges.push({ specifier: arg.text, line: lineOf(sourceFile, node) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return { edges, unchecked };
}

function lineOf(sourceFile: ts.SourceFile, node: ts.Node): number {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
}

async function collectFiles(directory: string, out: string[]): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      await collectFiles(full, out);
    } else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))) {
      out.push(full);
    }
  }
}

/** Which scanned package's directory does an absolute path land in? */
function packageDirectoryOf(absolute: string, root: string, packages: BoundaryPackage[]): string | null {
  for (const { directory } of packages) {
    const base = resolve(root, directory);
    if (absolute === base || absolute.startsWith(base + sep)) return base;
  }
  return null;
}

function packageNameForDirectory(
  base: string,
  root: string,
  packages: BoundaryPackage[],
): string | null {
  return packages.find(({ directory }) => resolve(root, directory) === base)?.name ?? null;
}

function relativePath(file: string, root: string): string {
  return file.slice(root.length + sep.length).split(sep).join('/');
}

interface EdgeTarget {
  target: string | null;
  /** Non-literal dynamic import: not statically checkable. */
  unchecked?: boolean;
}

function targetForSpecifier(
  specifier: string,
  file: string,
  root: string,
  fromDirectory: string,
  packages: BoundaryPackage[],
): EdgeTarget {
  if (specifier.startsWith(PACKAGE_PREFIX)) {
    return { target: packageForSpecifier(specifier) };
  }
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const base = packageDirectoryOf(resolve(dirname(file), specifier), root, packages);
    if (base !== null && base !== resolve(root, fromDirectory)) {
      return { target: packageNameForDirectory(base, root, packages) };
    }
    return { target: null };
  }
  // baseUrl bare paths (tsconfig.base.json sets baseUrl to the repo root):
  // `packages/<name>/...` names a package without its import specifier.
  if (specifier.startsWith('packages/')) {
    const base = packageDirectoryOf(resolve(root, specifier), root, packages);
    if (base !== null && base !== resolve(root, fromDirectory)) {
      return { target: packageNameForDirectory(base, root, packages) };
    }
  }
  return { target: null };
}

async function manifestDependencyEdges(
  root: string,
  from: BoundaryPackage,
): Promise<Array<{ specifier: string; target: string }>> {
  // A missing or unparseable manifest is a gate failure, not an empty edge
  // set: a forbidden edge must not be able to hide in a manifest the guard
  // silently skips.
  const manifest = JSON.parse(
    await readFile(join(root, from.directory, 'package.json'), 'utf8'),
  ) as {
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
  };
  const edges: Array<{ specifier: string; target: string }> = [];
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies'] as const) {
    for (const dep of Object.keys(manifest[field] ?? {})) {
      const target = packageForSpecifier(dep);
      if (target !== null) edges.push({ specifier: dep, target });
    }
  }
  return edges;
}

export async function checkPackageBoundaries(
  root: string = REPO_ROOT,
  packages: BoundaryPackage[] = PACKAGES,
): Promise<BoundaryCheckResult> {
  const violations: BoundaryViolation[] = [];
  const edgePairSet = new Set<string>();
  let filesScanned = 0;
  let edges = 0;
  let uncheckedDynamicImports = 0;

  const record = (
    file: string,
    line: number | null,
    specifier: string,
    fromName: string,
    target: string,
  ): void => {
    edges += 1;
    edgePairSet.add(`${fromName} -> ${target}`);
    const allowed = BOUNDARY_MATRIX[fromName] ?? [];
    if (!allowed.includes(target)) {
      violations.push({ file, line, specifier, fromPackage: fromName, toPackage: target });
    }
  };

  for (const { directory, name } of packages) {
    const src = join(root, directory, 'src');
    const srcStats = await stat(src).catch((error: unknown) => {
      if (error instanceof Error && (error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null; // no src/ yet
      }
      throw error; // unreadable trees must not pass the gate silently
    });
    if (srcStats?.isDirectory()) {
      const files: string[] = [];
      await collectFiles(src, files); // propagation: a failed scan fails the gate
      for (const file of files) {
        filesScanned += 1;
        const text = await readFile(file, 'utf8');
        const scriptKind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
        const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, scriptKind);
        const { edges: fileEdges, unchecked } = scanSourceFile(sourceFile);
        uncheckedDynamicImports += unchecked;
        for (const { specifier, line } of fileEdges) {
          const { target } = targetForSpecifier(specifier, file, root, directory, packages);
          if (target === null || target === name) continue;
          record(relativePath(file, root), line, specifier, name, target);
        }
      }
    }

    // Manifest edges are checked regardless of src/ presence: a forbidden
    // dependency must not be able to hide in a package whose source
    // directory is absent or empty.
    for (const { specifier, target } of await manifestDependencyEdges(root, { directory, name })) {
      if (target === name) continue;
      record(`${directory}/package.json`, null, specifier, name, target);
    }
  }

  return {
    violations,
    filesScanned,
    edges,
    edgePairs: [...edgePairSet].sort(),
    uncheckedDynamicImports,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const result = await checkPackageBoundaries();
  if (result.violations.length > 0) {
    for (const v of result.violations) {
      const location = v.line === null ? v.file : `${v.file}:${v.line}`;
      const allowed = (BOUNDARY_MATRIX[v.fromPackage] ?? []).join(', ') || 'none (leaf package)';
      console.error(`package boundary violation: ${location} imports '${v.specifier}'`);
      console.error(`  ${v.fromPackage} may import only: ${allowed}`);
    }
    console.error(
      `\n${result.violations.length} violation(s) in ${result.filesScanned} files. ` +
        'One-way direction: tokens, mcp-apps, ag-ui are leaves; core -> tokens, mcp-apps; a2ui, sdk -> core; studio -> core, mcp-apps, tokens.',
    );
    process.exit(1);
  }
  console.log(
    `PACKAGE-BOUNDARIES-OK files=${result.filesScanned} edges=${result.edges} ` +
      `uncheckedDynamicImports=${result.uncheckedDynamicImports}`,
  );
}
