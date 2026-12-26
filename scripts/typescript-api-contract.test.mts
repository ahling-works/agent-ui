import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  assertRequiredTypedExports,
  canonicalDeclaration,
  consumerTsconfig,
  consumerTypecheckSource,
  createPackageContract,
  typedExportEntries,
  verifyApiContract,
  writeApiContract,
} from './typescript-api-contract.mts';
import { COMPONENTS } from './package-config.mts';

test('discovers every typed public export and ignores asset-only subpaths', () => {
  assert.deepEqual(
    typedExportEntries({
      './root.css': './dist/root.css',
      './components/button': {
        import: './dist/components/button/button.js',
        types: './dist/components/button/button.d.ts',
      },
      '.': { import: './dist/index.js', types: './dist/index.d.ts' },
    }),
    [
      { specifier: '.', declaration: 'dist/index.d.ts' },
      {
        specifier: './components/button',
        declaration: 'dist/components/button/button.d.ts',
      },
    ],
  );
});

test('requires typed roots and all catalog component subpaths independently of the baseline', () => {
  assert.throws(
    () => assertRequiredTypedExports('@ahling_dev/agent-ui-tokens', []),
    /typed package root/,
  );
  assert.throws(
    () =>
      assertRequiredTypedExports('@ahling_dev/agent-ui-core', [
        { specifier: '.', declaration: 'dist/index.d.ts' },
      ]),
    /lacks typed component exports/,
  );
});

test('hashes the complete relative declaration graph behind a public entrypoint', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'agent-ui-api-contract-'));
  try {
    await mkdir(join(scratch, 'dist'));
    await writeFile(join(scratch, 'dist/index.d.ts'), "export * from './model.js';\n", 'utf8');
    await writeFile(join(scratch, 'dist/model.d.ts'), 'export interface Model { id: string }\n', 'utf8');
    const exportsMap = { '.': { types: './dist/index.d.ts', import: './dist/index.js' } };
    const before = await createPackageContract(scratch, '@example/package', exportsMap);

    await writeFile(
      join(scratch, 'dist/model.d.ts'),
      'export interface Model { id: string; label: string }\n',
      'utf8',
    );
    const after = await createPackageContract(scratch, '@example/package', exportsMap);

    assert.deepEqual(before.exports['.'].files, ['dist/index.d.ts', 'dist/model.d.ts']);
    assert.notEqual(before.exports['.'].sha256, after.exports['.'].sha256);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});

test('ignores only the order TypeScript is free to choose', () => {
  const same = (left: string, right: string) => assert.equal(canonicalDeclaration(left), canonicalDeclaration(right));
  const differs = (left: string, right: string) => assert.notEqual(canonicalDeclaration(left), canonicalDeclaration(right));
  same("declare const a: z.ZodEnum<{ start: 'start'; end: 'end'; }>;", "declare const a: z.ZodEnum<{ end: 'end'; start: 'start'; }>;");
  same("type A = 'x' | ('y' | 'z')[];", "type A = ('z' | 'y')[] | 'x';");
  differs("type A = 'x' | 'y';", "type A = 'x' | 'y' | 'z';");
  differs('type A = { a?: string };', 'type A = { a: string };');
  differs('type A = { readonly a: string };', 'type A = { a: string };');
  differs('type A = [string, number];', 'type A = [number, string];');
  differs('declare function f(a: string): 1;\ndeclare function f(a: number): 2;', 'declare function f(a: number): 2;\ndeclare function f(a: string): 1;');
});

test('emits strict installed-consumer checks for Bundler and NodeNext', () => {
  const source = consumerTypecheckSource([
    '@ahling_dev/agent-ui-core',
    '@ahling_dev/agent-ui-core/components/button',
  ]);
  assert.match(source, /from "@ahling_dev\/agent-ui-core"/);
  assert.match(source, /from "@ahling_dev\/agent-ui-core\/components\/button"/);
  assert.deepEqual(consumerTsconfig('Bundler').compilerOptions, {
    target: 'ES2022',
    lib: ['ES2022', 'DOM'],
    module: 'ESNext',
    moduleResolution: 'Bundler',
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    types: [],
  });
  assert.equal(consumerTsconfig('NodeNext').compilerOptions.module, 'NodeNext');
  assert.equal(consumerTsconfig('NodeNext').compilerOptions.moduleResolution, 'NodeNext');
});

test('fails closed when a built public declaration differs from the committed baseline', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'agent-ui-api-baseline-'));
  const packages = [
    ['packages/tokens', '@ahling_dev/agent-ui-tokens'],
    ['packages/mcp-apps', '@ahling_dev/agent-ui-mcp-apps'],
    ['packages/core', '@ahling_dev/agent-ui-core'],
    ['packages/ag-ui', '@ahling_dev/agent-ui-ag-ui'],
    ['packages/a2ui', '@ahling_dev/agent-ui-a2ui'],
    ['packages/sdk', '@ahling_dev/agent-ui-sdk'],
    ['packages/react', '@ahling_dev/agent-ui-react'],
    ['packages/studio', '@ahling_dev/agent-ui-studio'],
  ];
  const baselinePath = join(scratch, 'contract.json');
  try {
    for (const [directory, name] of packages) {
      await mkdir(join(scratch, directory, 'dist'), { recursive: true });
      const componentExports =
        name === '@ahling_dev/agent-ui-core'
          ? Object.fromEntries(
              COMPONENTS.map((component) => [
                `./components/${component}`,
                { types: './dist/index.d.ts' },
              ]),
            )
          : {};
      await writeFile(
        join(scratch, directory, 'package.json'),
        `${JSON.stringify({
          name,
          exports: { '.': { types: './dist/index.d.ts' }, ...componentExports },
        })}\n`,
        'utf8',
      );
      await writeFile(join(scratch, directory, 'dist/index.d.ts'), 'export type Stable = string;\n');
    }
    await writeApiContract({ root: scratch, baselinePath });
    await verifyApiContract({ root: scratch, baselinePath });

    await writeFile(
      join(scratch, 'packages/tokens/dist/index.d.ts'),
      'export type Stable = number;\n',
      'utf8',
    );
    await assert.rejects(
      verifyApiContract({ root: scratch, baselinePath }),
      /TypeScript public API differs/,
    );
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});
