/**
 * Works out which catalog entries a set of changed files can redraw, by
 * following imports from the changed file up to every component that uses it.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

export type Selection = {
  /** Whether the change can reach the visual suite at all. */
  readonly run: boolean;
  /** Whether every entry has to be drawn. */
  readonly all: boolean;
  /** The entries to draw, sorted. */
  readonly entries: readonly string[];
};

const COMPONENTS = 'packages/core/src/components';
const SCREENSHOTS = 'tools/visual/__screenshots__/';
/** What the page is built from. Whatever these import can change every entry. */
const PAGE_ROOTS = ['tools/visual/page.ts', 'tools/visual/harness.ts'];
/** Decides what every entry is drawn with or compared by, and is not reached by an import. */
const EVERY_ENTRY = [
  /^packages\/tokens\/(?!.*\.test\.)/,
  /^pnpm-lock\.yaml$/,
  /^playwright\.config\.ts$/,
  /^\.github\/workflows\/visual\.yml$/,
  /^tools\/visual\/(in-linux\.mts|affected\.mts|changed\.mts|layout-rules\.ts|geometry-stability-baseline\.ts)$/,
  /^tools\/visual\/(visual|axe-layout|geometry-stability|non-text-contrast)\.spec\.ts$/,
];
const IMPORT = /(?:\bfrom|\bimport|@import)\s*\(?\s*['"]([^'"]+)['"]/g;

const entryName = (directory: string) =>
  directory.split('-').map((word) => word[0]!.toUpperCase() + word.slice(1)).join('');

const mainFile = (directory: string) => `${COMPONENTS}/${directory}/${directory}.ts`;

const isFile = (path: string) => /\.\w+$/.test(path) && existsSync(join(REPO_ROOT, path));

/** The repository file an import names, or undefined for a package from npm. */
function resolveImport(from: string, specifier: string): string | undefined {
  const path = specifier.replace(/\?.*$/, '');
  const own = /^@ahling_dev\/agent-ui-([\w-]+)(?:\/(.+))?$/.exec(path);
  if (!own && !path.startsWith('.')) return undefined;
  const component = /^components\/([\w-]+)$/.exec(own?.[2] ?? '');
  if (component) return mainFile(component[1]!);
  const target = own
    ? `packages/${own[1]}/src/${own[2] ?? 'index'}`
    : posix.join(posix.dirname(from), path);
  return [target, target.replace(/\.js$/, '.ts'), `${target}.ts`].find(isFile);
}

const importsOf = new Map<string, readonly string[]>();
function imports(file: string): readonly string[] {
  const known = importsOf.get(file);
  if (known) return known;
  const source = readFileSync(join(REPO_ROOT, file), 'utf8');
  const found = [...source.matchAll(IMPORT)]
    .map(([, specifier]) => resolveImport(file, specifier!))
    .filter((path) => path !== undefined);
  importsOf.set(file, found);
  return found;
}

/** Every file reached from `roots`, themselves included. */
export function reachedFrom(roots: readonly string[]): ReadonlySet<string> {
  const reached = new Set<string>();
  const queue = [...roots];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (reached.has(file)) continue;
    reached.add(file);
    queue.push(...imports(file));
  }
  return reached;
}

function componentDirectories(): string[] {
  return readdirSync(join(REPO_ROOT, COMPONENTS), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && isFile(mainFile(entry.name)))
    .map(({ name }) => name)
    .sort();
}

/** The files to look for in each entry's imports: a change inside a component's folder counts as that component. */
function changedSources(files: readonly string[]): ReadonlySet<string> {
  const sources = files.filter((file) => !/\.test\.\w+$/.test(file));
  const owners = sources.flatMap((file) => {
    const directory = file.startsWith(`${COMPONENTS}/`) ? file.split('/')[4] : undefined;
    return directory ? [mainFile(directory)] : [];
  });
  return new Set([...sources, ...owners]);
}

export function selectEntries(files: readonly string[]): Selection {
  const directories = componentDirectories();
  const names = new Set(directories.map(entryName));
  const changed = changedSources(files);
  const touches = (reached: ReadonlySet<string>) => [...changed].some((file) => reached.has(file));

  if (files.some((file) => EVERY_ENTRY.some((pattern) => pattern.test(file))) || touches(reachedFrom(PAGE_ROOTS))) {
    return { run: true, all: true, entries: [...names].sort() };
  }
  const drawn = directories.filter((directory) => touches(reachedFrom([mainFile(directory)]))).map(entryName);
  const pictured = files
    .filter((file) => file.startsWith(SCREENSHOTS))
    .map((file) => file.slice(SCREENSHOTS.length).split('--')[0]!)
    .filter((name) => names.has(name));
  const entries = [...new Set([...drawn, ...pictured])].sort();
  const specs = files.some((file) => /^tools\/visual\/[^/]+\.spec\.ts$/.test(file));
  return { run: entries.length > 0 || specs, all: false, entries };
}

/**
 * A Playwright `--grep-invert` pattern that leaves out the whole-catalog tests
 * of every other entry. The specs about one behaviour always run: they are few,
 * and a component they use is not always named in their titles.
 */
export function skipOtherEntries({ all, entries }: Selection): string | undefined {
  if (all) return undefined;
  const sweep = '\\w+ (?:theme=\\S+ (?:brand=\\S+ mode=|paints no boundary)|occupies the same box in every state|fills the visible shell slot)';
  return entries.length ? ` (?!(?:${entries.join('|')}) )${sweep}` : ` ${sweep}`;
}
