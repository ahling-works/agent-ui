import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { PACKAGES, REPO_ROOT } from './package-config.mts';
import { spawnCliSync } from './run-cli.mts';

const registry = 'https://registry.npmjs.org/';
const target = {
  type: 'github',
  repository: 'ahling-works/agent-ui',
  file: 'npm-publish.yml',
  environment: 'npm-publish',
};

export function selection(args) {
  const { values } = parseArgs({
    args: args[0] === '--' ? args.slice(1) : args,
    options: { apply: { type: 'boolean', default: false }, packages: { type: 'string', multiple: true } },
  });
  if (values.packages?.length > 1) throw Error('Specify --packages only once.');
  const catalog = PACKAGES.map(pkg => pkg.name);
  const names = values.packages?.[0].split(',').map(name => name.trim()) ?? catalog;
  if (new Set(names).size !== names.length || names.some(name => !catalog.includes(name))) {
    throw Error('Select distinct package names from scripts/package-config.mts.');
  }
  return { names, explicit: values.packages !== undefined, apply: values.apply };
}

export function trustArgs(name) {
  return [
    'trust', target.type, name, '--repo', target.repository, '--file', target.file,
    '--env', target.environment, '--allow-publish', '--yes', '--registry', registry,
  ];
}

async function published(name) {
  const response = await fetch(new URL(encodeURIComponent(name), registry), {
    headers: { accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  });
  if (response.status === 404) return false;
  if (!response.ok || (await response.json()).name !== name) {
    throw Error(`Cannot verify ${name} on npm (HTTP ${response.status}).`);
  }
  return true;
}

function npm(args, capture) {
  const result = spawnCliSync('npm', args, {
    cwd: REPO_ROOT, encoding: 'utf8', stdio: capture ? ['inherit', 'pipe', 'inherit'] : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`npm trust ${args[1]} failed for ${args[2]}.`);
  return result.stdout?.trim();
}

function readTrust(name) {
  // npm 11 emits whitespace for an empty list in JSON mode.
  const text = npm(['trust', 'list', name, '--json', '--registry', registry], true);
  return text ? JSON.parse(text) : [];
}

// npm adds createStagedPackage to every publisher and offers no way to turn it off, so it may appear beside
// createPackage. A staged upload still waits for a maintainer's approval. Anything else is unexpected.
function publishOnly(permissions) {
  return Array.isArray(permissions) && permissions.includes('createPackage')
    && new Set(permissions).size === permissions.length
    && permissions.every(permission => ['createPackage', 'createStagedPackage'].includes(permission));
}

function configured(name, value) {
  const rows = Array.isArray(value) ? value : [value];
  if (!rows.length) return false;
  const [row] = rows;
  if (rows.length !== 1 || !Object.entries(target).every(([key, expected]) => row?.[key] === expected)
    || !publishOnly(row.permissions)) {
    throw Error(`Unexpected publisher or permissions for ${name}. Review npm trust list before continuing.`);
  }
  return true;
}

async function discover({ names, explicit, apply }, exists) {
  const packages = [];
  const unpublished = [];
  for (const name of names) {
    if (await exists(name)) packages.push(name);
    else unpublished.push(name);
  }
  if (!packages.length || (explicit && unpublished.length)) {
    throw Error(`First npm publication required for ${unpublished.join(', ')}.`);
  }
  return { ...target, apply, packages, unpublished };
}

export async function configure(args, {
  exists = published, read = readTrust, create = name => npm(trustArgs(name), false),
  pace = () => delay(2000),
} = {}) {
  const plan = await discover(selection(args), exists);
  if (!plan.apply) return plan;

  const missing = [];
  for (const name of plan.packages) {
    if (!configured(name, await read(name))) missing.push(name);
  }
  for (const [index, name] of missing.entries()) {
    if (index > 0) await pace();
    await create(name);
    if (!configured(name, await read(name))) throw Error(`npm did not confirm the publisher for ${name}.`);
  }
  return { ...plan, created: missing };
}

if (import.meta.main) {
  console.log(JSON.stringify(await configure(process.argv.slice(2)), null, 2));
}
