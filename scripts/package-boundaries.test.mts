import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { BOUNDARY_MATRIX, checkPackageBoundaries } from './package-boundaries.mts';
import { PACKAGES, REPO_ROOT } from './package-config.mts';

const NAMES = {
  tokens: '@ahling_dev/agent-ui-tokens',
  'mcp-apps': '@ahling_dev/agent-ui-mcp-apps',
  core: '@ahling_dev/agent-ui-core',
  'ag-ui': '@ahling_dev/agent-ui-ag-ui',
  a2ui: '@ahling_dev/agent-ui-a2ui',
  sdk: '@ahling_dev/agent-ui-sdk',
  react: '@ahling_dev/agent-ui-react',
  studio: '@ahling_dev/agent-ui-studio',
} as const;

/**
 * Create a synthetic package tree. Every package directory gets a manifest
 * (the guard fails loudly on a missing one, mirroring the real tree); pass
 * real dependencies to exercise the manifest edge check.
 */
async function makeTree(
  files: Record<string, string>,
  dependencies: Record<string, Record<string, string>> = {},
): Promise<string> {
  const root = join(tmpdir(), `aui-boundaries-${process.pid}-${Math.random().toString(36).slice(2)}`);
  for (const { directory } of PACKAGES) {
    const deps = dependencies[directory] ?? {};
    const manifest: Record<string, unknown> = { name: 'synthetic', version: '0.0.0' };
    if (Object.keys(deps).length > 0) manifest.dependencies = deps;
    await mkdir(join(root, directory), { recursive: true });
    await writeFile(join(root, directory, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  }
  for (const [rel, content] of Object.entries(files)) {
    await mkdir(join(root, dirname(rel)), { recursive: true });
    await writeFile(join(root, rel), content, 'utf8');
  }
  return root;
}

await test('the matrix encodes the one-way direction: leaves, core, adapters', () => {
  assert.deepEqual(BOUNDARY_MATRIX[NAMES.tokens], []);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES['mcp-apps']], []);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES['ag-ui']], []);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES.core], [NAMES.tokens, NAMES['mcp-apps']]);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES.a2ui], [NAMES.core]);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES.sdk], [NAMES.core]);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES.react], [NAMES.core]);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES.studio], [NAMES.core, NAMES['mcp-apps'], NAMES.tokens]);
});

await test('the real tree respects the one-way package import direction', async () => {
  const result = await checkPackageBoundaries(REPO_ROOT, PACKAGES);
  assert.deepEqual(result.violations, []);
  // The existing one-way edges must be visible, and their topology is pinned:
  // adding a new cross-package edge must fail this fixture and force a
  // reviewed BOUNDARY_MATRIX change.
  assert.deepEqual(result.edgePairs, [
    `${NAMES.a2ui} -> ${NAMES.core}`,
    `${NAMES.core} -> ${NAMES['mcp-apps']}`,
    `${NAMES.core} -> ${NAMES.tokens}`,
    `${NAMES.react} -> ${NAMES.core}`,
    `${NAMES.sdk} -> ${NAMES.core}`,
    `${NAMES.studio} -> ${NAMES.core}`,
    `${NAMES.studio} -> ${NAMES['mcp-apps']}`,
    `${NAMES.studio} -> ${NAMES.tokens}`,
  ]);
  // Guard against a vacuously-passing scan: the real trees are large.
  assert.ok(result.filesScanned >= 500, `expected 500+ source files, saw ${result.filesScanned}`);
  // Non-literal dynamic imports are not statically checkable, so the guard
  // surfaces their count instead. The current six are: core
  // mcp-server/runtime-catalog.ts (2), core mcp-server/validation.ts
  // defaultA2uiLoader (the one deliberate call-time core -> a2ui load, see
  // its design note) and the ag-ui projection tests (3).
  assert.equal(result.uncheckedDynamicImports, 6);
});

await test('reverse, skipping and manifest-only imports are reported with a location', async () => {
  const root = await makeTree(
    {
      'packages/tokens/src/index.ts':
        `import { forbidden } from '${NAMES.core}';\n` +
        `require('${NAMES.core}');\n` +
        `export const a = 1;\n`,
      'packages/mcp-apps/src/index.ts':
        `import { forbidden } from '${NAMES.core}';\nexport const b = 2;\n`,
      'packages/core/src/index.ts':
        `import { forbidden } from '${NAMES.a2ui}';\nexport const c = 3;\n`,
      'packages/core/src/relative-bypass.ts':
        `import { forbidden } from '../../a2ui/src/index.js';\nexport const d = 4;\n`,
      'packages/core/src/allowed-relative.ts':
        `import { ok } from '../../mcp-apps/src/index.js';\nexport const e = 5;\n`,
      'packages/a2ui/src/index.ts':
        `import { skipped } from '${NAMES.tokens}';\nimport { sibling } from '${NAMES['ag-ui']}';\nexport const f = 6;\n`,
      'packages/ag-ui/src/index.ts': `export const leaf = 1;\n`,
      // Type-position import in a leaf: `typeof import(...)` parses as an
      // ImportTypeNode, not a call expression, and is checked the same way.
      'packages/ag-ui/src/type-position.ts':
        `export type Core = typeof import('${NAMES.core}');\n`,
    },
    {
      // A forbidden edge that exists only in a manifest, not in source.
      'packages/mcp-apps': { [NAMES['ag-ui']]: '*' },
      'packages/tokens': { [NAMES.core]: '*' },
    },
  );
  try {
    const result = await checkPackageBoundaries(root, PACKAGES);
    // Every violation is pinned by exact file AND line (manifest edges have
    // no line): an off-by-one or constant line in the scanner fails this.
    assert.deepEqual(
      result.violations
        .map((v) => `${v.file}:${v.line ?? 'manifest'} ${v.fromPackage} -> ${v.toPackage}`)
        .sort(),
      [
        `packages/a2ui/src/index.ts:1 ${NAMES.a2ui} -> ${NAMES.tokens}`,
        `packages/a2ui/src/index.ts:2 ${NAMES.a2ui} -> ${NAMES['ag-ui']}`,
        `packages/ag-ui/src/type-position.ts:1 ${NAMES['ag-ui']} -> ${NAMES.core}`,
        `packages/core/src/index.ts:1 ${NAMES.core} -> ${NAMES.a2ui}`,
        `packages/core/src/relative-bypass.ts:1 ${NAMES.core} -> ${NAMES.a2ui}`,
        `packages/mcp-apps/package.json:manifest ${NAMES['mcp-apps']} -> ${NAMES['ag-ui']}`,
        `packages/mcp-apps/src/index.ts:1 ${NAMES['mcp-apps']} -> ${NAMES.core}`,
        `packages/tokens/package.json:manifest ${NAMES.tokens} -> ${NAMES.core}`,
        `packages/tokens/src/index.ts:1 ${NAMES.tokens} -> ${NAMES.core}`,
        `packages/tokens/src/index.ts:2 ${NAMES.tokens} -> ${NAMES.core}`,
      ].sort(),
    );
    // The topology counts allowed edges too, deduplicated and sorted.
    assert.deepEqual(result.edgePairs, [
      `${NAMES.a2ui} -> ${NAMES['ag-ui']}`,
      `${NAMES.a2ui} -> ${NAMES.tokens}`,
      `${NAMES.core} -> ${NAMES.a2ui}`,
      `${NAMES.core} -> ${NAMES['mcp-apps']}`,
      `${NAMES['ag-ui']} -> ${NAMES.core}`,
      `${NAMES['mcp-apps']} -> ${NAMES['ag-ui']}`,
      `${NAMES['mcp-apps']} -> ${NAMES.core}`,
      `${NAMES.tokens} -> ${NAMES.core}`,
    ].sort());
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test('the existing edges pass, including relative paths and shared tooling escapes', async () => {
  const root = await makeTree(
    {
      'packages/tokens/src/index.ts': `export const leaf = 1;\n`,
      'packages/mcp-apps/src/index.ts': `export const leaf2 = 2;\n`,
      'packages/ag-ui/src/index.ts': `export const leaf3 = 3;\n`,
      'packages/core/src/index.ts':
        `import { t } from '${NAMES.tokens}';\nimport { m } from '${NAMES['mcp-apps']}';\n` +
        `const css = require.resolve('${NAMES.tokens}/root.css');\n` +
        `export const ok = t + m + css;\n`,
      'packages/core/src/relative.ts':
        `import { m } from '../../mcp-apps/src/index.js';\nexport const ok2 = m;\n`,
      'packages/a2ui/src/index.ts': `import { c } from '${NAMES.core}';\nexport const ok3 = c;\n`,
      // Integration tests reach into the shared repo tools/ workspace; that is
      // outside every package directory and stays allowed.
      'packages/a2ui/src/catalog.integration.test.ts':
        `import { loadRealCatalog } from '../../../tools/guards/load-real-components.js';\nexport const ok4 = loadRealCatalog;\n`,
    },
    {
      'packages/core': { [NAMES.tokens]: '*', [NAMES['mcp-apps']]: '*' },
      'packages/a2ui': { [NAMES.core]: '*' },
    },
  );
  try {
    const result = await checkPackageBoundaries(root, PACKAGES);
    assert.deepEqual(result.violations, []);
    // Five source edges (three named, one relative, one require.resolve)
    // plus three manifest edges, deduplicated into the three legal pairs.
    assert.equal(result.edges, 8);
    assert.deepEqual(result.edgePairs, [
      `${NAMES.a2ui} -> ${NAMES.core}`,
      `${NAMES.core} -> ${NAMES['mcp-apps']}`,
      `${NAMES.core} -> ${NAMES.tokens}`,
    ]);
    assert.equal(result.uncheckedDynamicImports, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test('comments and string contents cannot create or hide edges', async () => {
  const root = await makeTree({
    'packages/tokens/src/index.ts':
      `// import { forbidden } from '${NAMES.core}';\n` +
      `/* import { alsoForbidden } from '${NAMES.core}'; */\n` +
      `const s = "import { hidden } from '${NAMES.core}'";\n` +
      `export const clean = 1;\n`,
  });
  try {
    const result = await checkPackageBoundaries(root, PACKAGES);
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.edgePairs, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test('a package without src/ still gets its manifest checked', async () => {
  const root = await makeTree(
    {
      // mcp-apps deliberately has no src/ directory at all.
      'packages/tokens/src/index.ts': `export const leaf = 1;\n`,
    },
    { 'packages/mcp-apps': { [NAMES['ag-ui']]: '*' } },
  );
  try {
    const result = await checkPackageBoundaries(root, PACKAGES);
    assert.deepEqual(
      result.violations.map((v) => `${v.file} ${v.fromPackage} -> ${v.toPackage}`),
      [`packages/mcp-apps/package.json ${NAMES['mcp-apps']} -> ${NAMES['ag-ui']}`],
    );
    assert.equal(result.filesScanned, 1);
    assert.deepEqual(result.edgePairs, [`${NAMES['mcp-apps']} -> ${NAMES['ag-ui']}`]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
