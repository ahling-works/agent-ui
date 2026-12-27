/**
 * Runs the visual suite for the components a change can redraw.
 *
 *   pnpm visual:changed                       # against origin/main, uncommitted work included
 *   pnpm visual:changed --update-snapshots    # re-record just those components
 *   node tools/visual/changed.mts --plan      # what CI should run, as GitHub job outputs
 *
 * `--base=<ref>` compares with another ref and `--all` takes every component.
 * Any other argument goes to `playwright test`.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { REPO_ROOT, selectEntries, skipOtherEntries, type Selection } from './affected.mts';

/** Above this many components the work is split over several runners. */
const ONE_RUNNER = 25;
const SHARDS = ['1/4', '2/4', '3/4', '4/4'];

function git(...args: string[]): string[] {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
}

function changedFiles(base: string): string[] {
  const mergeBase = execFileSync('git', ['merge-base', base, 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  return [
    ...git('diff', '--name-only', '--no-renames', '-z', mergeBase),
    ...git('ls-files', '--others', '--exclude-standard', '-z'),
  ];
}

function describe({ run, all, entries }: Selection): string {
  if (!run) return 'Nothing in this change can redraw a component.';
  if (all) return `This change can redraw every component (${entries.length}).`;
  return entries.length ? `Components to check (${entries.length}): ${entries.join(', ')}` : 'Only the behaviour specs changed.';
}

const args = process.argv.slice(2);
const own = (arg: string) => arg === '--all' || arg === '--plan' || arg.startsWith('--base=');
const base = args.find((arg) => arg.startsWith('--base='))?.slice('--base='.length) ?? 'origin/main';
const selection = selectEntries(args.includes('--all') ? ['playwright.config.ts'] : changedFiles(base));

if (args.includes('--plan')) {
  const shards = selection.entries.length > ONE_RUNNER ? SHARDS : ['1/1'];
  console.log(`run=${selection.run}\nshards=${JSON.stringify(shards)}`);
  console.error(describe(selection));
} else {
  console.log(describe(selection));
  if (selection.run) {
    const skip = skipOtherEntries(selection);
    const result = spawnSync(
      process.execPath,
      [join(REPO_ROOT, 'tools/visual/in-linux.mts'), ...(skip ? ['--grep-invert', skip] : []), ...args.filter((arg) => !own(arg))],
      { cwd: REPO_ROOT, stdio: 'inherit' },
    );
    process.exitCode = result.status ?? 1;
  }
}
