import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import { Effect } from 'effect';
import { resolve } from 'node:path';
import { PACKAGE_VERSION, REPO_ROOT } from './package-config.mts';
import { verifyPackPin } from './pack-pin.mts';
import { spawnCliSync } from './run-cli.mts';
import { assertTrustedPublishingEnvironment } from './configure-trusted-publishers.mjs';

const registry = 'https://registry.npmjs.org';
const artifactDir = resolve(REPO_ROOT, 'artifacts', 'packages');

async function readPublishedIntegrity(name) {
  const response = await fetch(`${registry}/${encodeURIComponent(name)}`, {
    headers: { accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 404) {
    throw new Error(`${name} needs its first npm release before configuring Trusted Publishing.`);
  }
  if (!response.ok) throw new Error(`npm lookup for ${name} returned HTTP ${response.status}.`);

  const versions = (await response.json())?.versions;
  if (!versions || typeof versions !== 'object' || Array.isArray(versions)) {
    throw new Error(`Invalid versions from npm for ${name}.`);
  }
  const published = Object.entries(versions).find(([version]) => version === PACKAGE_VERSION);
  if (!published) return undefined;

  const integrity = published[1]?.dist?.integrity;
  if (typeof integrity !== 'string' || integrity.length === 0) {
    throw new Error(`Invalid integrity from npm for ${name}@${PACKAGE_VERSION}.`);
  }
  return integrity;
}

const inspectPackage = Effect.fnUntraced(function* ({ name, path, integrity }) {
  const spec = `${name}@${PACKAGE_VERSION}`;
  const publishedIntegrity = yield* Effect.promise(() => readPublishedIntegrity(name));
  if (publishedIntegrity && publishedIntegrity !== integrity) {
    throw new Error(`${spec} already exists with different bytes. Prepare a new version.`);
  }
  return { spec, path, published: publishedIntegrity === integrity };
});

const publishPackages = Effect.gen(function* () {
  assertTrustedPublishingEnvironment();
  const commit = process.argv[2];
  if (!commit) return yield* Effect.fail(new Error('Pass the verified source commit to publish-packages.mjs.'));
  const tarballs = yield* verifyPackPin(artifactDir, { commit, requireClean: true });
  const packages = yield* Effect.forEach(tarballs, inspectPackage, { concurrency: 'unbounded' });
  for (const { spec, path, published } of packages) {
    if (published) {
      process.stdout.write(`Already published ${spec} with matching integrity.\n`);
      continue;
    }
    const result = spawnCliSync('npm', [
      'publish', path, '--registry', registry, '--access', 'public', '--provenance', '--ignore-scripts',
    ], { cwd: REPO_ROOT, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`npm publish failed for ${spec}.`);
  }
});

await Effect.runPromise(publishPackages.pipe(Effect.provide(NodeFileSystem.layer)));
