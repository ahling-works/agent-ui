/**
 * Runs the Playwright visual suite inside the Linux container CI uses, and
 * forwards any extra arguments to `playwright test`.
 *
 *   node tools/visual/in-linux.mts                     # verify against baselines
 *   node tools/visual/in-linux.mts --update-snapshots  # re-record them
 *
 * **Why this exists at all.** A screenshot baseline is a picture of one
 * operating system's font rasterizer. The same DOM, the same browser build and
 * the same pinned viewport still produce different pixels on Windows and on
 * Linux, because the glyph hinting and subpixel geometry are the OS's, not the
 * page's. So a baseline recorded on a developer's Windows machine and verified
 * on GitHub's `ubuntu-latest` does not fail on regressions -- it fails on
 * everything, immediately and permanently, which is the same as having no gate
 * at all but noisier.
 *
 * The fix is to have exactly ONE recording environment and make every verifier
 * be that environment. `mcr.microsoft.com/playwright:v<version>-noble` is that
 * environment: this script runs the suite in it, wherever the script itself
 * runs. A baseline recorded on one machine is byte-comparable on another because
 * nothing about the renderer differs between the two -- same OS image, same
 * fonts, same Chromium build shipped inside the tag.
 *
 * The image tag is read from the installed `@playwright/test` version rather
 * than hardcoded, so bumping Playwright cannot silently leave the container on
 * an older Chromium than the one the config pins. A mismatch there would
 * reintroduce exactly the drift this script exists to remove.
 *
 * **The node_modules masking.** The repo is bind-mounted, so the container
 * would otherwise see the HOST's `node_modules` -- and `esbuild`, which
 * `page.ts` needs to build the harness, ships a platform-native binary. A
 * win32 esbuild inside a Linux container throws at import. Each `node_modules`
 * directory is therefore masked by a named Docker volume, giving the container
 * its own Linux install while the host's install is left untouched. Mutable
 * module volumes are namespaced per workflow run (and per local process) and
 * removed afterward: two runner registrations sharing one Docker daemon must
 * never purge each other's node_modules or harness cache. The content-addressed
 * pnpm store remains shared because pnpm supports concurrent store writers. The
 * workspace list is derived rather than hardcoded, so new packages are masked
 * automatically.
 */
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { proxyArguments } from './docker-proxy.mts';
import {
  moduleVolumeNames,
  moduleVolumeNamespace,
  PNPM_STORE_VOLUME,
  removeModuleVolumes,
} from './docker-volumes.mts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../..');

const playwrightVersion = JSON.parse(
  readFileSync(join(repoRoot, 'node_modules/@playwright/test/package.json'), 'utf8'),
).version;
// The one pnpm version this repository names, so the container cannot lag behind it.
const { packageManager } = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'));
const image = `mcr.microsoft.com/playwright:v${playwrightVersion}-noble`;

/**
 * Every directory that gets a `node_modules` in this workspace: the root, each
 * `packages/*`, and `tools` (see pnpm-workspace.yaml).
 */
function workspaceDirs() {
  const packagesDir = join(repoRoot, 'packages');
  const packages = existsSync(packagesDir)
    ? readdirSync(packagesDir).filter((entry) => statSync(join(packagesDir, entry)).isDirectory())
    : [];
  return ['', ...packages.map((name) => `packages/${name}`), 'tools'];
}

const directories = workspaceDirs();
const namespace = moduleVolumeNamespace({ repoRoot });
const containerName = `agent-ui-kit-visual-${namespace}`;
const moduleVolumes = moduleVolumeNames(
  namespace,
  directories,
);
const mounts = directories.flatMap((dir, index) => {
  const containerPath = dir ? `/work/${dir}/node_modules` : '/work/node_modules';
  return ['-v', `${moduleVolumes[index]}:${containerPath}`];
});

const githubActionsEnvironment =
  process.env.GITHUB_ACTIONS === 'true' ? ['-e', 'GITHUB_ACTIONS=true'] : [];

// `confirmModulesPurge=false`: pnpm otherwise refuses to rebuild a modules
// directory it did not create (one a different pnpm version wrote) when there
// is no TTY to ask on, and aborts the whole run.
const script = [
  `npm i -g ${packageManager} --silent >/dev/null 2>&1`,
  'pnpm install --frozen-lockfile --config.store-dir=/pnpm-store --config.confirmModulesPurge=false',
  'pnpm build:packages',
  'pnpm exec playwright test "$@"',
].join(' && ');

const args = [
  'run',
  '--rm',
  '--init',
  '--name',
  containerName,
  '-v',
  `${repoRoot}:/work`,
  ...mounts,
  '-v',
  `${PNPM_STORE_VOLUME}:/pnpm-store`,
  // CI=1, always. Playwright treats a MISSING snapshot differently by
  // environment: under CI it fails, and everywhere else it silently WRITES the
  // baseline and reports the test as passed. Without this the container --
  // whose entire purpose is to be the same environment CI runs -- could not
  // detect a missing baseline at all, and a verification run would keep
  // self-healing and printing green.
  //
  // Measured 2026-08-18: a plain verification run took the screenshot count
  // from 1258 to 1296 and exited 0. Thirty-eight cells had no baseline, the run
  // created them, and nothing said so. `--update-snapshots` still works under
  // CI=1; what changes is that an unintended gap now fails instead of healing.
  '-e',
  'CI=1',
  ...githubActionsEnvironment,
  ...proxyArguments(),
  '-w',
  '/work',
  image,
  'bash',
  '-lc',
  script,
  // Consumed as "$0" by `bash -lc`; the forwarded arguments start at "$1", so
  // they arrive as "$@" without ever being pasted into the script string.
  'visual-in-linux',
  ...process.argv.slice(2),
];

// Keep the event loop available for cancellation. Killing only the Docker CLI
// can leave its daemon-owned container writing into the runner's next checkout.
const child = spawn('docker', args, { stdio: 'inherit' });
let cancelledSignal;
function cancel(signal) {
  cancelledSignal ??= signal;
  child.kill(signal);
  spawnSync('docker', ['rm', '--force', containerName], { stdio: 'ignore', timeout: 5000 });
}
const interrupt = () => cancel('SIGINT');
const terminate = () => cancel('SIGTERM');
process.once('SIGINT', interrupt);
process.once('SIGTERM', terminate);
const result = await new Promise<{ error: Error; status?: never } | { error?: never; status: number | null }>((resolve) => {
  child.once('error', (error) => resolve({ error }));
  child.once('close', (status) => resolve({ status }));
});
process.removeListener('SIGINT', interrupt);
process.removeListener('SIGTERM', terminate);
if (cancelledSignal) {
  // Also cover cancellation while the daemon was still creating the container.
  spawnSync('docker', ['rm', '--force', containerName], { stdio: 'ignore', timeout: 5000 });
}
const cleanup = result.error ? undefined : removeModuleVolumes(spawnSync, moduleVolumes);
if (result.error) {
  console.error(
    `\nCould not run docker: ${result.error.message}\n` +
      'The visual gate needs the pinned Linux container -- see the header of\n' +
      'this file for why baselines are not portable across operating systems.',
  );
  process.exit(1);
}
if (cleanup?.error || cleanup?.status !== 0) {
  console.error(
    '\nCould not remove this visual run\'s isolated node_modules volumes.\n' +
      'They are not shared with another run, but leaving them behind can exhaust Docker storage.',
  );
  process.exit(1);
}
process.exit(cancelledSignal === 'SIGINT' ? 130 : cancelledSignal === 'SIGTERM' ? 143 : result.status ?? 1);
