/**
 * Turns `community/recipes` into the `community.json` the studio ships.
 *
 * The rules live in the studio (`packages/studio/src/server/community.ts`), so
 * a recipe is held to the same ones in this build and before it is shared. This
 * file reads the folder, and says what to fix in words a contributor can use.
 *
 * It runs last in the package build, because the recipes are checked against
 * the built catalog.
 */
import { lstat, readFile, readdir, writeFile } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from './package-config.mts';

const FOLDER = 'community/recipes';
const STUDIO_DIST = join(REPO_ROOT, 'packages/studio/dist');

type FoundFile = { readonly path: string; readonly regular: boolean; readonly bytes: number; readonly text: string };
type Problem = { readonly path: string; readonly message: string };

const builtModule = (path: string) => import(pathToFileURL(path).href);

async function entriesOf(directory: string): Promise<readonly Dirent[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return entries.sort((left, right) => (left.name < right.name ? -1 : 1));
}

async function foundFile(root: string, path: string, entry: Dirent, limit: number): Promise<FoundFile> {
  // A link is not a file here, so nothing outside the folder is ever read.
  if (!entry.isFile()) return { path, regular: false, bytes: 0, text: '' };
  const { size } = await lstat(join(root, path));
  return { path, regular: true, bytes: size, text: size > limit ? '' : await readFile(join(root, path), 'utf8') };
}

/** Everything in the folder and in each author's folder, including what does not belong there. */
export async function readCommunityFiles(root: string, limit: number): Promise<readonly FoundFile[]> {
  const folder = await lstat(root).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
  if (!folder) return [];
  if (!folder.isDirectory()) throw new Error(`${FOLDER} has to be a folder.`);
  const files: FoundFile[] = [];
  for (const entry of await entriesOf(root)) {
    if (!entry.isDirectory()) {
      files.push(await foundFile(root, entry.name, entry, limit));
      continue;
    }
    for (const inner of await entriesOf(join(root, entry.name))) {
      files.push(await foundFile(root, `${entry.name}/${inner.name}`, inner, limit));
    }
  }
  return files;
}

export function problemReport(problems: readonly Problem[]): string {
  const paths = [...new Set(problems.map(({ path }) => path))];
  return [
    'A community recipe needs a fix before this can be built.',
    ...paths.flatMap((path) => [
      '', `${FOLDER}/${path}`, ...problems.filter((problem) => problem.path === path).map(({ message }) => `  - ${message}`),
    ]),
    '', 'The rules are in community/README.md.',
  ].join('\n');
}

/** Checks every community recipe against the built catalog. Throws with what to fix. */
export async function checkedCommunityRecipes(root: string) {
  const { COMMUNITY_MAX_BYTES, checkCommunityRecipes } = await builtModule(join(STUDIO_DIST, 'server/community.js'));
  const { createRecipeLibrary } = await builtModule(join(STUDIO_DIST, 'server/library.js'));
  const { createRecipeStore } = await builtModule(join(STUDIO_DIST, 'server/recipe-store.js'));
  const { readCatalogSource } = await builtModule(join(REPO_ROOT, 'packages/core/dist/mcp-server/index.js'));
  const catalog = await createRecipeLibrary(readCatalogSource(), createRecipeStore(root));
  const { recipes, problems } = checkCommunityRecipes(await readCommunityFiles(root, COMMUNITY_MAX_BYTES), catalog);
  if (problems.length > 0) throw new Error(problemReport(problems));
  return recipes;
}

export async function writeCommunityRecipes(): Promise<void> {
  const recipes = await checkedCommunityRecipes(join(REPO_ROOT, FOLDER));
  await writeFile(join(STUDIO_DIST, 'community.json'), `${JSON.stringify(recipes, null, 2)}\n`, 'utf8');
}
