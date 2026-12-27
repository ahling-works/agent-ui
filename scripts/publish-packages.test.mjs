import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import { Effect, FileSystem } from 'effect';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { PACKAGES, PACKAGE_VERSION, REPO_ROOT, tarballName } from './package-config.mts';
import { PACK_PIN_FILE, writtenPackPin } from './pack-pin.mts';

const tarballs = PACKAGES.map(({ name }) => tarballName(name));
const integrity = (bytes) => 'sha512-' + createHash('sha512').update(bytes).digest('base64');
const existing = (bytes) => ({ versions: { [PACKAGE_VERSION]: { dist: { integrity: integrity(bytes) } } } });
const fresh = { versions: {} };
const commit = '1bc9abbdbbe1cc7ec6fbb12d747fd1498db7bf77e';

const publisherFixture = Effect.fnUntraced(function* ({
  lastResponse = fresh, status = 200, symlinkTarball = false, alterTarball = false, dirty = false, revision = commit,
} = {}) {
  const fs = yield* FileSystem.FileSystem;
  const temp = yield* fs.makeTempDirectoryScoped({ prefix: 'agent-ui-publish-' });
  const root = yield* fs.realPath(temp);
  const scripts = join(root, 'scripts');
  const artifacts = join(root, 'artifacts', 'packages');
  yield* fs.makeDirectory(scripts);
  yield* fs.makeDirectory(artifacts, { recursive: true });
  yield* fs.symlink(join(REPO_ROOT, 'node_modules'), join(root, 'node_modules'));
  for (const file of ['publish-packages.mjs', 'configure-trusted-publishers.mjs', 'package-config.mts', 'pack-pin.mts', 'run-cli.mts']) {
    yield* fs.copyFile(join(REPO_ROOT, 'scripts', file), join(scripts, file));
  }
  const rows = yield* Effect.forEach(PACKAGES, ({ name }) => Effect.gen(function* () {
    const filename = tarballName(name);
    yield* fs.writeFileString(join(artifacts, filename), filename);
    return {
      name, filename, version: PACKAGE_VERSION, size: Buffer.byteLength(filename), integrity: integrity(filename),
    };
  }));
  const pin = yield* writtenPackPin(artifacts, rows, { commit: revision, dirty });
  yield* fs.writeFileString(join(artifacts, PACK_PIN_FILE), JSON.stringify(pin));
  if (alterTarball) yield* fs.writeFileString(join(artifacts, tarballs.at(-1)), 'Changed after verification');
  if (symlinkTarball) {
    const last = tarballs.at(-1);
    const outside = join(root, last);
    yield* fs.writeFileString(outside, last);
    yield* fs.remove(join(artifacts, last));
    yield* fs.symlink(outside, join(artifacts, last));
  }

  const responses = PACKAGES.map((pkg, index) => [pkg.name, { body: index === 0 ? existing(tarballs[0]) : fresh, status: 200 }]);
  responses.at(-1)[1] = { body: lastResponse, status };
  const preload = `
    import { createRequire, syncBuiltinESMExports } from 'node:module';
    import { basename } from 'node:path';
    const responses = new Map(${JSON.stringify(responses)});
    const require = createRequire(process.cwd() + '/package.json');
    require('node:child_process').spawnSync = (_command, args) => {
      const [cli, action, tarball] = args;
      if (basename(cli) !== 'npm-cli.js' || action !== 'publish') throw Error('Unexpected CLI call');
      process.stdout.write('publish ' + basename(tarball) + '\\n');
      return { status: 0 };
    };
    syncBuiltinESMExports();
    globalThis.fetch = async (url) => {
      const response = responses.get(decodeURIComponent(new URL(url).pathname.slice(1)));
      return Response.json(response.body, { status: response.status });
    };
  `;
  const preloadPath = join(root, 'preload.mjs');
  yield* fs.writeFileString(preloadPath, preload);
  const result = spawnSync(process.execPath, ['--import', preloadPath, join(scripts, 'publish-packages.mjs'), commit], {
    cwd: root,
    encoding: 'utf8',
    timeout: 5_000,
    env: {
      ...process.env,
      GITHUB_ACTIONS: 'true',
      ACTIONS_ID_TOKEN_REQUEST_URL: 'https://actions.example.test/oidc',
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'fixture-token',
    },
  });
  if (result.error) throw result.error;
  return { ...result, published: result.stdout.split('\n').filter(line => line.startsWith('publish ')) };
});

const runPublisher = (options) => Effect.runPromise(
  publisherFixture(options).pipe(Effect.scoped, Effect.provide(NodeFileSystem.layer)),
);

test('a retry skips matching bytes and publishes dependencies first', async () => {
  const result = await runPublisher();
  assert.equal(result.status, 0, result.stderr);
  // The fixture already has the first package on the registry.
  assert.deepEqual(result.published, PACKAGES.slice(1).map(({ name }) => 'publish ' + tarballName(name)));
});

test('every package comes after the ones it depends on', () => {
  const names = PACKAGES.map(({ name }) => name);
  for (const [index, { directory, name }] of PACKAGES.entries()) {
    const manifest = JSON.parse(readFileSync(new URL(`../${directory}/package.json`, import.meta.url), 'utf8'));
    const needed = Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies }).filter((dependency) => names.includes(dependency));
    assert.deepEqual(needed.filter((dependency) => names.indexOf(dependency) >= index), [], name);
  }
});

for (const [name, options, expected] of [
  ['a missing package', { status: 404 }, /needs its first npm release/],
  ['a registry error', { status: 503 }, /returned HTTP 503/],
  ['different bytes for an existing version', { lastResponse: existing('different') }, /already exists with different bytes/],
  ['a malformed registry response', { lastResponse: { versions: [] } }, /Invalid versions from npm/],
  ['a malformed published entry', { lastResponse: { versions: { [PACKAGE_VERSION]: { dist: {} } } } }, /Invalid integrity from npm/],
  ['a tarball symlink outside the artifacts directory', { symlinkTarball: true }, /Tarball escapes the artifacts directory/],
  ['changed bytes in an unpublished tarball', { alterTarball: true }, /Vendor pin differs from tarball bytes/],
  ['a pin from another source revision', { revision: 'another' }, /Vendor pin describes another source revision/],
  ['a pin from a dirty checkout', { dirty: true }, /Vendor pin was recorded from a dirty checkout/],
]) {
  test(`preflight rejects ${name} before any publish`, async () => {
    const result = await runPublisher(options);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, expected);
    assert.deepEqual(result.published, []);
  });
}
