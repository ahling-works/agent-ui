import { randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DraftSession, DraftStorage } from './draft-sessions.js';

/**
 * Open drafts in a private folder, for an app that runs more than one copy of
 * this server. Claude runs one for the chat and one for the builder on screen.
 *
 * Each write is a new numbered file, linked into place whole. A link never
 * replaces a file, so when two copies build on the same version only one of
 * them gets the next number, and the other has to read again.
 */

const FORMAT = 1;
const DRAFT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const WRITE = /^(\d+)\.json$/;
/** Older versions are kept for a while, so a slow copy cannot take a number that was already used. */
const KEPT_WRITES = 8;

function names(directory: string): readonly string[] {
  try {
    return readdirSync(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

function readSession(path: string): DraftSession | undefined {
  try {
    const { format, session } = JSON.parse(readFileSync(path, 'utf8')) as { readonly format?: unknown; readonly session?: DraftSession };
    return format === FORMAT ? session : undefined;
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Links the text into place. False when that number is already taken. */
function claim(path: string, temporary: string, text: string): boolean {
  try {
    writeFileSync(temporary, text, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    linkSync(temporary, path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function createDraftFiles(directoryPath: string, limit: number): DraftStorage {
  const directory = resolve(directoryPath);

  function removeOldest(): void {
    const drafts = names(directory)
      .filter((name) => DRAFT_ID.test(name))
      .map((name) => ({ path: join(directory, name), changed: statSync(join(directory, name), { throwIfNoEntry: false })?.mtimeMs ?? 0 }))
      .sort((left, right) => right.changed - left.changed);
    for (const { path } of drafts.slice(limit)) rmSync(path, { recursive: true, force: true });
  }

  return {
    read(id) {
      if (!DRAFT_ID.test(id)) return undefined;
      const version = Math.max(0, ...names(join(directory, id)).map((name) => Number(WRITE.exec(name)?.[1] ?? 0)));
      const session = version > 0 ? readSession(join(directory, id, `${version}.json`)) : undefined;
      return session && { session, version };
    },
    write(session, replaces) {
      const folder = join(directory, session.id);
      const version = replaces + 1;
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      const written = claim(join(folder, `${version}.json`), join(folder, `.${randomUUID()}.tmp`), JSON.stringify({ format: FORMAT, session }));
      if (written) rmSync(join(folder, `${version - KEPT_WRITES}.json`), { force: true });
      if (replaces === 0) removeOldest();
      return written;
    },
  };
}
