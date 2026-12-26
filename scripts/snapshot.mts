/**
 * Refresh every committed record that follows from the catalog, in dependency
 * order: `pnpm snapshot`. Run it after a deliberate change to a component's
 * properties, events or accessibility, then read the diff before committing.
 * Screenshots are separate, because they need the pinned container:
 * `pnpm visual:linux --update-snapshots`.
 */
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { join } from 'node:path';
import { REPO_ROOT } from './package-config.mts';
import { spawnCliSync } from './run-cli.mts';

const options = { cwd: REPO_ROOT, stdio: 'inherit' } as const;
const node = (...args: string[]) => () => spawnSync(process.execPath, args, options);
const vitest = (config: string) => () => spawnCliSync('pnpm', ['exec', 'vitest', 'run', '--config', config], options);
const build = node('scripts/build-packages.mts');

const STEPS: [name: string, run: () => SpawnSyncReturns<string | Buffer>][] = [
  ['packages', build],
  ['SDK types', node('scripts/sdk-types.mts', '--write')],
  ['catalog', vitest('vitest.snapshot.config.ts')],
  ['accessibility report', vitest('vitest.a11y-report.config.ts')],
  ['third-party notices', node('scripts/third-party-notices.mts')],
  // The SDK types above are source, so the packages the last two steps read are built again.
  ['packages', build],
  ['Python SDK', () => spawnSync('uv', ['run', '--locked', 'python', '-m', 'codegen'], { ...options, cwd: join(REPO_ROOT, 'python') })],
  ['TypeScript API contract', node('scripts/typescript-api-contract.mts', '--write')],
];

for (const [name, run] of STEPS) {
  console.log(`\n== ${name}`);
  const { error, status } = run();
  if (error && 'code' in error && error.code === 'ENOENT') {
    console.error(`${name}: uv is not installed. See https://docs.astral.sh/uv/`);
    process.exit(1);
  }
  if (error || status !== 0) {
    console.error(`${name}: ${error?.message ?? `exit ${status}`}. Later records were not refreshed.`);
    process.exit(1);
  }
}
