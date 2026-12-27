import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import { Effect, FileSystem } from 'effect';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { PACKAGES, PACKAGE_VERSION, REPO_ROOT, tarballName } from './package-config.mts';
import { PACK_PIN_FILE, writtenPackPin } from './pack-pin.mts';
import { confirmInstall } from './verify-npm-release.mjs';
import { accessFailure, exchanged } from './publish-packages.mjs';
import { resolveCliEntrypoint } from './run-cli.mts';

const tarballs = PACKAGES.map(({ name }) => tarballName(name));
const integrity = (bytes) => 'sha512-' + createHash('sha512').update(bytes).digest('base64');
const existing = (bytes) => ({ versions: { [PACKAGE_VERSION]: { dist: { integrity: integrity(bytes) } } } });
const fresh = { versions: {} };
const commit = '1bc9abbdbbe1cc7ec6fbb12d747fd1498db7bf77e';

test('the pinned npm CLI distinguishes a successful exchange even when both dry runs exit zero', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'agent-ui-cli-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await writeFile(join(cwd, 'package.json'), JSON.stringify({ name: '@fixture/cli', version: '1.0.0' }));
  let stage;
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url.startsWith('/actions?')) {
      if (stage === 'github') res.statusCode = 403;
      return res.end(JSON.stringify({ value: 'fixture' }));
    }
    if (req.url.startsWith('/-/npm/v1/oidc/token/exchange/package/')) {
      res.statusCode = stage === 'success' ? 200 : 403;
      return res.end(JSON.stringify(stage === 'success' ? { token: 'fixture' } : { message: 'private detail' }));
    }
    assert.equal(req.method, 'GET');
    res.end(JSON.stringify({ versions: {} }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const registry = `http://127.0.0.1:${server.address().port}`;
  const env = {
    PATH: process.env.PATH, HOME: cwd, CI: 'true', GITHUB_ACTIONS: 'true',
    ACTIONS_ID_TOKEN_REQUEST_URL: registry + '/actions', ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'fixture',
  };
  for (stage of ['github', 'registry', 'success']) {
    const { stderr } = await promisify(execFile)(process.execPath, [
      resolveCliEntrypoint('npm'), 'publish', '.', '--registry', registry, '--access', 'public',
      '--provenance', '--ignore-scripts', '--dry-run', '--loglevel=verbose', '--logs-max=0', '--no-color',
    ], { cwd, env, timeout: 15_000 });
    assert.equal(exchanged(stderr), stage === 'success');
    if (stage === 'github') assert.equal(accessFailure(stderr), 'GitHub did not issue a usable identity token');
    if (stage === 'registry') assert.equal(accessFailure(stderr), 'npm token exchange returned HTTP 403');
  }
});

test('public install must match the release version, registry and integrity for every package', () => {
  const entries = PACKAGES.map(({ name }) => ({ name, version: PACKAGE_VERSION, integrity: integrity(name) }));
  const packages = Object.fromEntries(entries.map(entry => [
    'node_modules/' + entry.name, { ...entry, resolved: 'https://registry.npmjs.org/' + tarballName(entry.name) },
  ]));
  confirmInstall(entries, { packages });
  const key = 'node_modules/' + entries.at(-1).name;
  for (const edit of [{ version: '0.0.0' }, { integrity: integrity('different') }, { resolved: 'file:local.tgz' }]) {
    const changed = { ...packages, [key]: { ...packages[key], ...edit } };
    assert.throws(() => confirmInstall(entries, { packages: changed }), /Public install differs/);
  }
  delete packages[key];
  assert.throws(() => confirmInstall(entries, { packages }), /Public install differs/);
  assert.throws(() => confirmInstall([], { packages }), /Missing release/);
});

const publisherFixture = Effect.fnUntraced(function* ({
  lastResponse = fresh, status = 200, symlinkTarball = false, alterTarball = false, dirty = false, revision = commit,
  source = commit, environment = {}, denyLast = false, denyAll = false, args = ['--publish'],
} = {}) {
  const fs = yield* FileSystem.FileSystem;
  const temp = yield* fs.makeTempDirectoryScoped({ prefix: 'agent-ui-publish-' });
  const root = yield* fs.realPath(temp);
  const scripts = join(root, 'scripts');
  const artifacts = join(root, 'artifacts', 'packages');
  yield* fs.makeDirectory(scripts);
  yield* fs.makeDirectory(artifacts, { recursive: true });
  yield* fs.symlink(join(REPO_ROOT, 'node_modules'), join(root, 'node_modules'));
  for (const file of ['publish-packages.mjs', 'package-config.mts', 'pack-pin.mts', 'run-cli.mts']) {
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
    require('node:child_process').spawnSync = (_command, args, options) => {
      const [cli, action, tarball] = args;
      if (basename(cli) !== 'npm-cli.js' || action !== 'publish') throw Error('Unexpected CLI call');
      const { cwd, env, stdio } = options;
      if (cwd === process.cwd() || env.HOME !== cwd || stdio[0] !== 'ignore') throw Error('Expected isolated npm');
      if (env.NODE_AUTH_TOKEN || env.NPM_TOKEN || env.NPM_ID_TOKEN || env.NPM_CONFIG_USERCONFIG) throw Error('Inherited npm credentials');
      if (!env.ACTIONS_ID_TOKEN_REQUEST_TOKEN || !env.ACTIONS_ID_TOKEN_REQUEST_URL) throw Error('Missing OIDC credentials');
      if (args.includes('--dry-run')) {
        if (!args.includes('--logs-max=0') || stdio[2] !== 'pipe') throw Error('Exposed diagnostics');
        process.stdout.write('check ' + basename(tarball) + '\\n');
        const denied = ${denyAll} || (${denyLast} && basename(tarball) === '${tarballs.at(-1)}');
        const failure = 'npm http fetch POST 404 https://registry.npmjs.org/-/npm/v1/oidc/token/exchange/package/private-detail 99ms\\n';
        return { status: 0, stderr: denied ? failure : 'npm verbose oidc Successfully retrieved and set token\\n' };
      }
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
  const result = spawnSync(process.execPath, ['--import', preloadPath, join(scripts, 'publish-packages.mjs'), source, ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 5_000,
    env: {
      PATH: process.env.PATH,
      NPM_CONFIG_USERCONFIG: 'inherited.npmrc',
      NODE_AUTH_TOKEN: 'ignored',
      NPM_TOKEN: 'ignored',
      NPM_ID_TOKEN: 'ignored',
      GITHUB_ACTIONS: 'true',
      GITHUB_REPOSITORY_ID: '1485681641',
      GITHUB_EVENT_NAME: 'workflow_dispatch',
      GITHUB_REF: 'refs/heads/main',
      GITHUB_SHA: commit,
      ACTIONS_ID_TOKEN_REQUEST_URL: 'https://actions.example.test/oidc',
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'fixture',
      ...environment,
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
  assert.deepEqual(result.stdout.split('\n').filter(line => /^(check|publish) /.test(line)), [
    ...tarballs.slice(1).map(file => 'check ' + file), ...result.published,
  ]);
});

test('access checks stop before publishing and report every denied package without raw diagnostics', async () => {
  for (const denyAll of [false, true]) {
    const result = await runPublisher({ args: ['--check-access'], denyAll });
    assert.equal(result.status, denyAll ? 1 : 0, result.stderr);
    assert.deepEqual(result.published, []);
    assert.deepEqual(result.stdout.split('\n').filter(line => line.startsWith('check ')), tarballs.slice(1).map(file => 'check ' + file));
    assert.doesNotMatch(result.stdout + result.stderr, /private-detail/);
    if (denyAll) {
      for (const { name } of PACKAGES.slice(1)) {
        assert.ok(result.stderr.includes(`${name}@${PACKAGE_VERSION}: npm token exchange returned HTTP 404`));
      }
    }
  }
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
  ['missing mode', { args: [] }, /exactly one/],
  ['unknown mode', { args: ['--check'] }, /exactly one/],
  ['mixed modes', { args: ['--publish', '--check-access'] }, /exactly one/],
  ['no OIDC grant', { environment: { ACTIONS_ID_TOKEN_REQUEST_TOKEN: '' } }, /requires GitHub Actions OIDC/],
  ['a pull request', { environment: { GITHUB_EVENT_NAME: 'pull_request' } }, /requires GitHub Actions OIDC/],
  ['a fork', { environment: { GITHUB_REPOSITORY_ID: 'other' } }, /requires GitHub Actions OIDC/],
  ['a tag', { environment: { GITHUB_REF: 'refs/tags/main' } }, /requires GitHub Actions OIDC/],
  ['an arbitrary revision', { source: 'another' }, /match the workflow revision/],
  ['a dry run without an OIDC exchange for the final package', { denyLast: true }, /could not confirm OIDC/],
  ['a replacement 0.14.0 manifest', { source: '0868bb6e8e5911ffd820fcd7b93641857f5a3ad5' }, /approved release manifest/],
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
