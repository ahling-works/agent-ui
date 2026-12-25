import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseCustomRecipe, type CustomRecipe } from '@ahling_dev/agent-ui-core/recipes';

/**
 * Custom recipes as one JSON file each, in one directory of the user's own
 * project, so they are reviewed and versioned like any other source file.
 *
 * A name is kebab-case before it ever becomes a file name, which is what keeps
 * a recipe from being written outside the directory. Every write names the
 * revision it was based on, so two editors cannot silently overwrite each other.
 */

const SUFFIX = '.recipe.json';
const NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const MAX_FILE_BYTES = 2_000_000;

export type SavedRecipe = { readonly recipe: CustomRecipe; readonly revision: string; readonly path: string };
export type UnreadableRecipe = { readonly file: string; readonly message: string };
export type StoreFailure = {
  readonly ok: false;
  readonly reason: 'not-found' | 'conflict' | 'invalid';
  readonly message: string;
  readonly revision?: string;
};
export type StoreResult<T> = { readonly ok: true; readonly value: T } | StoreFailure;

export interface RecipeStore {
  readonly directory: string;
  readonly list: () => { readonly recipes: readonly SavedRecipe[]; readonly unreadable: readonly UnreadableRecipe[] };
  readonly read: (name: string) => StoreResult<SavedRecipe>;
  /** `baseRevision` is the revision being replaced. Omit it only to create a new recipe. */
  readonly save: (recipe: CustomRecipe, baseRevision?: string) => StoreResult<SavedRecipe>;
  readonly remove: (name: string, revision: string) => StoreResult<{ readonly name: string }>;
}

function revisionOf(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
}

function failure(reason: StoreFailure['reason'], message: string, revision?: string): StoreFailure {
  return { ok: false, reason, message, ...(revision ? { revision } : {}) };
}

function readFile(path: string, file: string): StoreResult<SavedRecipe> {
  let text: string;
  try {
    const stats = lstatSync(path);
    if (!stats.isFile()) return failure('invalid', `${file} is not a regular file.`);
    if (stats.size > MAX_FILE_BYTES) return failure('invalid', `${file} is larger than ${MAX_FILE_BYTES} bytes.`);
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if (isMissing(error)) return failure('not-found', `No saved recipe is named "${file.replace(SUFFIX, '')}".`);
    throw error;
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return failure('invalid', `${file} is not valid JSON.`);
  }
  const parsed = parseCustomRecipe(value);
  if (!parsed.ok) return failure('invalid', `${file}: ${parsed.issues.map((issue) => issue.message).join('; ')}`);
  if (`${parsed.value.name}${SUFFIX}` !== file) {
    return failure('invalid', `${file} contains a recipe named "${parsed.value.name}". The file and recipe names must match.`);
  }
  return { ok: true, value: { recipe: parsed.value, revision: revisionOf(text), path } };
}

/** `exclusive` keeps another copy of the server from saving between a check and the write that relies on it. */
export function createRecipeStore(directoryPath: string, exclusive: <T>(work: () => T) => T = (work) => work()): RecipeStore {
  const directory = resolve(directoryPath);

  const read: RecipeStore['read'] = (name) =>
    NAME.test(name)
      ? readFile(join(directory, `${name}${SUFFIX}`), `${name}${SUFFIX}`)
      : failure('not-found', `"${name}" is not a recipe name. Names are kebab-case.`);

  const list: RecipeStore['list'] = () => {
    let files: readonly string[];
    try {
      files = readdirSync(directory).filter((file) => file.endsWith(SUFFIX)).sort();
    } catch (error) {
      if (isMissing(error)) return { recipes: [], unreadable: [] };
      throw error;
    }
    const recipes: SavedRecipe[] = [];
    const unreadable: UnreadableRecipe[] = [];
    for (const file of files) {
      const result = readFile(join(directory, file), file);
      if (result.ok) recipes.push(result.value);
      else unreadable.push({ file, message: result.message });
    }
    return { recipes, unreadable };
  };

  const save: RecipeStore['save'] = (recipe, baseRevision) => {
    const parsed = parseCustomRecipe(recipe);
    if (!parsed.ok) return failure('invalid', parsed.issues.map((issue) => issue.message).join('; '));
    const { name } = parsed.value;
    const current = read(name);
    if (!current.ok && current.reason === 'invalid') return current;
    const currentRevision = current.ok ? current.value.revision : undefined;
    if (currentRevision !== baseRevision) return conflict(name, currentRevision, baseRevision);

    const path = join(directory, `${name}${SUFFIX}`);
    const text = `${JSON.stringify(parsed.value, null, 2)}\n`;
    mkdirSync(directory, { recursive: true });
    // Written beside the target and renamed over it, so a crash part-way
    // through leaves the previous recipe intact.
    const temporary = join(directory, `.${name}.${randomUUID()}.tmp`);
    try {
      writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx' });
      renameSync(temporary, path);
    } finally {
      rmSync(temporary, { force: true });
    }
    return { ok: true, value: { recipe: parsed.value, revision: revisionOf(text), path } };
  };

  const remove: RecipeStore['remove'] = (name, revision) => {
    const current = read(name);
    if (!current.ok) return current;
    if (current.value.revision !== revision) return conflict(name, current.value.revision, revision);
    rmSync(current.value.path);
    return { ok: true, value: { name } };
  };

  return {
    directory, list, read,
    save: (recipe, baseRevision) => exclusive(() => save(recipe, baseRevision)),
    remove: (name, revision) => exclusive(() => remove(name, revision)),
  };
}

function conflict(name: string, current: string | undefined, base: string | undefined): StoreFailure {
  if (current === undefined) return failure('conflict', `"${name}" was deleted since you opened it. Save it without a base revision to create it again.`);
  if (base === undefined) return failure('conflict', `A recipe named "${name}" already exists. Pick another name, or open that recipe and save over it.`, current);
  return failure('conflict', `"${name}" changed since you opened it. Open the current version before saving.`, current);
}
