import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './package-config.mts';
import { spawnCliSync } from './run-cli.mts';

const registry = 'https://registry.npmjs.org/';

export function confirmInstall(entries, lock) {
  if (!entries.length) throw Error('Missing release packages.');
  for (const { name, version, integrity } of entries) {
    const installed = lock.packages?.[`node_modules/${name}`];
    if (!installed?.resolved?.startsWith(registry) || installed.version !== version
      || !integrity || installed.integrity !== integrity) {
      throw Error(`Public install differs from verified tarball for ${name}@${version}.`);
    }
  }
}

// Run only after the protected job has verified the same immutable artifact.
export function installRelease(entries) {
  const cwd = mkdtempSync(join(tmpdir(), 'agent-ui-public-'));
  try {
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({
      private: true, dependencies: Object.fromEntries(entries.map(({ name, version }) => [name, version])),
    }));
    const env = {
      PATH: process.env.PATH, HOME: cwd, npm_config_cache: join(cwd, 'cache'),
      npm_config_userconfig: join(cwd, 'user.npmrc'), npm_config_globalconfig: join(cwd, 'global.npmrc'),
    };
    const result = spawnCliSync('npm', [
      'install', '--registry', registry, '--ignore-scripts', '--no-audit', '--no-fund',
    ], { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] });
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error('Anonymous npm installation failed.');
    confirmInstall(entries, JSON.parse(readFileSync(join(cwd, 'package-lock.json'), 'utf8')));
    console.log(`Verified ${entries.length} public npm packages against the release artifact.`);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const pin = join(REPO_ROOT, 'artifacts', 'packages', 'vendor-pin.json');
  installRelease(JSON.parse(readFileSync(pin, 'utf8')).packages);
}
