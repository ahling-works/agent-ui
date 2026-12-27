import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PACKAGES } from './package-config.mts';
import { spawnCliSync } from './run-cli.mts';

export const TRUSTED_PUBLISHER = Object.freeze({
  provider: 'github',
  repository: 'ahling-works/agent-ui',
  file: 'npm-publish.yml',
  environment: 'npm-publish',
  permission: '--allow-publish',
});

// React is part of the catalog, but has not been published yet. npm requires a
// package to exist before its first trusted-publisher relationship is created.
// Keep the initial bootstrap safe by targeting only packages that already exist.
const UNPUBLISHED_PACKAGES = new Set(['@ahling_dev/agent-ui-react']);

export function packageNames(includeUnpublished = false) {
  return PACKAGES
    .map(({ name }) => name)
    .filter((name) => includeUnpublished || !UNPUBLISHED_PACKAGES.has(name));
}

export function trustArgs(packageName) {
  return [
    'trust', TRUSTED_PUBLISHER.provider, packageName,
    '--repo', TRUSTED_PUBLISHER.repository,
    '--file', TRUSTED_PUBLISHER.file,
    '--env', TRUSTED_PUBLISHER.environment,
    TRUSTED_PUBLISHER.permission,
    '--yes',
  ];
}

function parseArguments(args) {
  const apply = args.includes('--apply');
  const selected = args.find((arg) => arg.startsWith('--packages='))?.slice('--packages='.length);
  const names = selected ? selected.split(',').map((name) => name.trim()).filter(Boolean) : packageNames();
  const unknown = names.filter((name) => !packageNames(true).includes(name));
  if (unknown.length > 0) throw new Error(`Unknown package(s): ${unknown.join(', ')}`);
  return { apply, names };
}

export function buildPlan(names = packageNames()) {
  return names.map((name) => ({ package: name, command: ['npm', ...trustArgs(name)] }));
}

export function assertTrustedPublishingEnvironment(env = process.env) {
  const missing = ['ACTIONS_ID_TOKEN_REQUEST_URL', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN']
    .filter((name) => !env[name]);
  if (env.GITHUB_ACTIONS !== 'true' || missing.length > 0) {
    const detail = missing.length > 0 ? ` Missing ${missing.join(' and ')}.` : '';
    throw new Error(`Publishing requires GitHub Actions OIDC; local npm credentials are disabled.${detail}`);
  }
}

function runTrust(name) {
  const result = spawnCliSync('npm', trustArgs(name), { cwd: process.cwd(), stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`npm trust failed for ${name} (exit ${result.status ?? 'unknown'}).`);
}

export function main(args = process.argv.slice(2)) {
  const { apply, names } = parseArguments(args);
  const plan = buildPlan(names);
  if (!apply) {
    console.log(JSON.stringify({ ...TRUSTED_PUBLISHER, packages: plan }, null, 2));
    console.log('Dry plan only. Re-run with --apply after confirming the repository and environment.');
    return;
  }
  for (const [index, name] of names.entries()) {
    if (index > 0) spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 2000)'], { stdio: 'ignore' });
    runTrust(name);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
