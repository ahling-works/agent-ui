import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import { Effect, FileSystem } from 'effect';
import { join, resolve } from 'node:path';
import { PACKAGES, PACKAGE_VERSION, REPO_ROOT } from './package-config.mts';
import { verifyPackPin } from './pack-pin.mts';
import { spawnCliSync } from './run-cli.mts';

const registry = 'https://registry.npmjs.org';
const artifactDir = resolve(REPO_ROOT, 'artifacts', 'packages');

function publishEnvironment(home) {
  const { GITHUB_ACTIONS, GITHUB_REPOSITORY_ID, GITHUB_EVENT_NAME, GITHUB_REF,
    ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN } = process.env;
  if (GITHUB_ACTIONS !== 'true' || GITHUB_REPOSITORY_ID !== '1485681641'
    || GITHUB_EVENT_NAME !== 'workflow_dispatch' || GITHUB_REF !== 'refs/heads/main'
    || !ACTIONS_ID_TOKEN_REQUEST_URL || !ACTIONS_ID_TOKEN_REQUEST_TOKEN) {
    throw Error('Publishing requires GitHub Actions OIDC on the main release workflow.');
  }
  // npm can fall back to a local login after a failed exchange. Give it only
  // the GitHub provenance fields and an empty directory outside the project.
  const allowed = ['PATH', 'CI', 'RUNNER_ENVIRONMENT', 'GITHUB_ACTIONS', 'GITHUB_REPOSITORY',
    'GITHUB_REPOSITORY_ID', 'GITHUB_REPOSITORY_OWNER_ID', 'GITHUB_REF', 'GITHUB_SHA',
    'GITHUB_RUN_ID', 'GITHUB_RUN_ATTEMPT', 'GITHUB_SERVER_URL', 'GITHUB_EVENT_NAME',
    'GITHUB_WORKFLOW_REF', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN', 'ACTIONS_ID_TOKEN_REQUEST_URL'];
  return {
    ...Object.fromEntries(allowed.map(key => [key, process.env[key]])),
    HOME: home, npm_config_userconfig: join(home, 'user.npmrc'), npm_config_globalconfig: join(home, 'global.npmrc'),
  };
}

function releasePin(commit) {
  // The approved 0.14.0 build predates React. Only that exact clean manifest
  // may use its seven-package roster. Every other build uses the full catalog.
  if (commit !== '0868bb6e8e5911ffd820fcd7b93641857f5a3ad5') {
    if (commit !== process.env.GITHUB_SHA) throw Error('Release source must match the workflow revision.');
    return { commit, requireClean: true };
  }
  return {
    commit, requireClean: true,
    release: {
      catalog: PACKAGES.filter(pkg => pkg.name !== '@ahling_dev/agent-ui-react'),
      manifestSha256: 'c9bbdbb4d2be4ad06917b2243fc169eff269ef5104a536cb4fccd387387133d2',
    },
  };
}

async function readPublishedIntegrity(name) {
  const response = await fetch(`${registry}/${encodeURIComponent(name)}`, {
    headers: { accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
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

function publishArgs(path) {
  return ['publish', path, '--registry', registry, '--access', 'public', '--provenance', '--ignore-scripts'];
}

// Pinned npm 11.16 exits zero on an unauthenticated dry run.
export function exchanged(stderr) {
  return /^npm verbose oidc Successfully retrieved and set token\r?$/m.test(stderr);
}

function checkAccess({ spec, path }, cwd, env) {
  // Keep verbose diagnostics out of CI and disk.
  const result = spawnCliSync('npm', [
    ...publishArgs(path), '--dry-run', '--loglevel=verbose', '--logs-max=0', '--no-color',
  ], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] });
  if (result.error) throw result.error;
  if (result.status !== 0 || !exchanged(result.stderr)) {
    throw Error(`npm could not confirm OIDC access to ${spec}. Check the trusted publisher and npm version.`);
  }
  process.stdout.write(`Confirmed npm OIDC exchange for ${spec}.\n`);
}

const publishPackages = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const cwd = yield* fs.makeTempDirectoryScoped({ prefix: 'agent-ui-npm-' });
  const env = publishEnvironment(cwd);
  const commit = process.argv[2];
  if (!commit) return yield* Effect.fail(new Error('Pass the verified source commit to publish-packages.mjs.'));
  const tarballs = yield* verifyPackPin(artifactDir, releasePin(commit));
  const packages = yield* Effect.forEach(tarballs, inspectPackage, { concurrency: 'unbounded' });
  for (const pkg of packages) {
    if (!pkg.published) checkAccess(pkg, cwd, env);
  }
  for (const { spec, path, published } of packages) {
    if (published) {
      process.stdout.write(`Already published ${spec} with matching integrity.\n`);
      continue;
    }
    const result = spawnCliSync('npm', publishArgs(path), { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`npm publish failed for ${spec}.`);
  }
});

if (import.meta.main) {
  await Effect.runPromise(publishPackages.pipe(Effect.scoped, Effect.provide(NodeFileSystem.layer)));
}
