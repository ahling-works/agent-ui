import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/**
 * Writes an exported recipe into the user's project and nowhere else.
 *
 * The path comes from a person or a model, so it is held to visible folders
 * inside the project, to the one file ending the format uses, and to real
 * folders: a link that leads out of the project is refused.
 */

export type WriteResult =
  | { readonly ok: true; readonly path: string; readonly change: 'created' | 'replaced' | 'unchanged' }
  | { readonly ok: false; readonly reason: 'exists' | 'refused'; readonly message: string };

export interface ProjectFiles {
  readonly directory: string;
  /** An existing file with other content is only replaced when `replace` is true. */
  readonly write: (file: string, ending: string, text: string, replace: boolean) => WriteResult;
}

function refused(message: string): WriteResult {
  return { ok: false, reason: 'refused', message };
}

function pathProblem(file: string, ending: string): string | undefined {
  if (isAbsolute(file) || /^[a-z]:/i.test(file)) return 'Give a path inside the project, such as "src/approval.ts".';
  const parts = file.split(/[\\/]/);
  if (parts.includes('..')) return `"${file}" leads out of the project.`;
  if (parts.some((part) => part === '' || part.startsWith('.') || part === 'node_modules')) return `"${file}" is not a folder and file name this can write to.`;
  return file.endsWith(ending) && parts.at(-1) !== ending ? undefined : `The file name has to end in ${ending}.`;
}

function stats(path: string) {
  return lstatSync(path, { throwIfNoEntry: false });
}

/** The deepest folder on the way to `path` that is already there, with every link followed. */
function existingFolder(path: string): string {
  const folder = dirname(path);
  return stats(folder) ? realpathSync(folder) : existingFolder(folder);
}

function isInside(directory: string, path: string): boolean {
  const steps = relative(directory, path);
  return steps !== '..' && !steps.startsWith(`..${sep}`) && !isAbsolute(steps);
}

function writeWhole(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = join(dirname(path), `.${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx' });
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function createProjectFiles(directoryPath: string): ProjectFiles {
  const directory = resolve(directoryPath);
  return {
    directory,
    write(file, ending, text, replace) {
      const problem = pathProblem(file, ending);
      if (problem) return refused(problem);
      const path = resolve(directory, file);
      if (!isInside(realpathSync(directory), existingFolder(path))) return refused(`"${file}" leads out of the project.`);
      const current = stats(path);
      if (current && !current.isFile()) return refused(`"${file}" is not a regular file.`);
      if (current && readFileSync(path, 'utf8') === text) return { ok: true, path, change: 'unchanged' };
      if (current && !replace) return { ok: false, reason: 'exists', message: `${file} already exists.` };
      writeWhole(path, text);
      return { ok: true, path, change: current ? 'replaced' : 'created' };
    },
  };
}
