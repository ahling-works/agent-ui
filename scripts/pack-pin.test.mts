import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { Effect, FileSystem } from 'effect';
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import { PACK_PIN_FILE, PACK_PIN_SCHEMA, readNpmPackRow, readSourceState, verifyPackManifest, verifyPackPin, writtenPackPin } from './pack-pin.mts';
import { PACKAGES, PACKAGE_VERSION, tarballName } from './package-config.mts';

const tempDirectory = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const dir = yield* fs.makeTempDirectoryScoped({ prefix: 'aui-pin-' });
  return { fs, dir: yield* fs.realPath(dir) };
});

function runFixture<E>(effect: Effect.Effect<void, E, Effect.Services<typeof tempDirectory>>) {
  return Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(NodeFileSystem.layer)));
}

await test('pins the source commit and hashes the tarball bytes on disk', () => runFixture(Effect.gen(function* () {
  const { fs, dir } = yield* tempDirectory;
  const bytes = Buffer.from('tarball bytes');
  const rows = yield* Effect.forEach(PACKAGES, ({ name }) => Effect.gen(function* () {
    const filename = tarballName(name);
    yield* fs.writeFile(join(dir, filename), bytes);
    return {
      name, filename, version: PACKAGE_VERSION, size: bytes.length, unpackedSize: bytes.length,
      files: [], entryCount: 0, integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`,
    };
  }));
  const pin = yield* writtenPackPin(dir, rows, { commit: 'abc123', dirty: false });
  assert.equal(pin.schema, PACK_PIN_SCHEMA);
  assert.deepEqual(pin.source, { repository: 'https://github.com/ahling-works/agent-ui', commit: 'abc123', dirty: false });
  assert.equal(pin.packages[0]?.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(pin.packages[0]?.bytes, bytes.length);
  yield* fs.writeFileString(join(dir, PACK_PIN_FILE), JSON.stringify(pin));
  const verified = yield* verifyPackPin(dir, { commit: 'abc123', requireClean: true });
  assert.deepEqual(verified.map(({ name }) => name), PACKAGES.map(({ name }) => name));
  const manifest = join(dir, 'pack-manifest.json');
  yield* fs.writeFileString(manifest, JSON.stringify(rows));
  assert.deepEqual(yield* verifyPackManifest(dir, verified), rows);
  const incomplete = rows.slice(0, -1);
  const duplicate = [...incomplete, ...rows.slice(0, 1)];
  const altered = rows.map(row => ({ ...row, integrity: 'sha512-altered' }));
  for (const [invalid, message] of [
    [incomplete, /Expected exactly one tarball/u],
    [duplicate, /Expected exactly one tarball/u],
    [altered, /Pack manifest differs from the vendor pin/u],
  ] as const) {
    yield* fs.writeFileString(manifest, JSON.stringify(invalid));
    const error = yield* verifyPackManifest(dir, verified).pipe(Effect.flip);
    assert.ok(error.cause instanceof Error);
    assert.match(error.cause.message, message);
  }
})));

await test('counts untracked and ignored sources while allowing generated output', () => runFixture(Effect.gen(function* () {
  const { fs, dir } = yield* tempDirectory;
  execFileSync('git', ['init', '--quiet'], { cwd: dir });
  yield* fs.writeFileString(join(dir, '.gitignore'), 'dist/\n');
  execFileSync('git', ['add', '.gitignore'], { cwd: dir });
  execFileSync('git', [
    '-c', 'user.name=Pack Pin Test', '-c', 'user.email=pack-pin@example.test', '-c', 'commit.gpgsign=false',
    'commit', '--quiet', '-m', 'Fixture commit',
  ], { cwd: dir });

  const dist = join(dir, 'packages/mcp-apps/dist');
  yield* fs.makeDirectory(dist, { recursive: true });
  yield* fs.writeFileString(join(dist, 'index.js'), 'export {};\n');
  const source = readSourceState(dir);
  assert.equal(source.dirty, false);

  for (const input of ['package-entry.ts', 'packages/mcp-apps/src/dist/entry.ts', 'docs/dist/guide.md']) {
    const path = join(dir, input);
    yield* fs.makeDirectory(dirname(path), { recursive: true });
    yield* fs.writeFileString(path, 'build input\n');
    assert.deepEqual(readSourceState(dir), { commit: source.commit, dirty: true }, input);
    yield* fs.remove(path);
  }
})));

await test('rejects an npm filename outside the pack directory', () => {
  const pkg = PACKAGES[0];
  assert.ok(pkg);
  const { name } = pkg;
  const escaped = {
    name, filename: `../${tarballName(name)}`, version: PACKAGE_VERSION,
    size: 0, unpackedSize: 0, files: [], entryCount: 0, integrity: '',
  };
  assert.throws(() => readNpmPackRow([escaped], name), /Unexpected tarball identity/u);
});

await test('accepts valid npm pack metadata and rejects malformed rows', () => {
  const pkg = PACKAGES[0];
  assert.ok(pkg);
  const row = {
    name: pkg.name, filename: tarballName(pkg.name), version: PACKAGE_VERSION,
    size: 0, unpackedSize: 0, files: [{ path: 'package.json' }], entryCount: 1, integrity: '',
  };
  assert.deepEqual(readNpmPackRow([row], pkg.name), { packed: row, manifestEntry: row });
  assert.throws(() => readNpmPackRow([{ ...row, files: [{ path: 0 }] }], pkg.name), /Expected string/u);
});

await test('verifies the same tarballs through a symlinked parent directory', () => runFixture(Effect.gen(function* () {
  const { fs, dir } = yield* tempDirectory;
  const workspace = join(dir, 'workspace');
  const artifacts = join(workspace, 'artifacts');
  const alias = join(dir, 'checkout');
  yield* fs.makeDirectory(artifacts, { recursive: true });
  yield* fs.symlink(workspace, alias);
  const bytes = Buffer.from('archive');
  const integrity = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
  const rows = yield* Effect.forEach(PACKAGES, ({ name }) => Effect.gen(function* () {
    const filename = tarballName(name);
    yield* fs.writeFile(join(artifacts, filename), bytes);
    return { name, filename, version: PACKAGE_VERSION, size: bytes.length, integrity };
  }));
  const pin = yield* writtenPackPin(artifacts, rows, { commit: 'abc123', dirty: false });
  yield* fs.writeFileString(join(artifacts, PACK_PIN_FILE), JSON.stringify(pin));
  const verified = yield* verifyPackPin(join(alias, 'artifacts'), { commit: 'abc123' });
  assert.deepEqual(verified.map(entry => entry.path), rows.map(row => join(artifacts, row.filename)));
})));
