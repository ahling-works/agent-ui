import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DraftSession, DraftStorage } from './draft-sessions.js';

/**
 * Open drafts in a small database, for an app that runs more than one copy of
 * this server. Claude runs one for the chat and one for the builder on screen.
 * The database's own locks decide who goes first, and a crash releases them.
 */

/** How long one copy waits for another. Every transaction here takes milliseconds. */
const WAIT_MS = 5_000;
/** Reading a draft keeps it from being removed. The builder reads often, so this is written once a minute. */
const TOUCH_MS = 60_000;

function parseSession(text: string): DraftSession | undefined {
  try {
    return JSON.parse(text) as DraftSession;
  } catch {
    return undefined;
  }
}

export function createDraftDatabase(directoryPath: string, limit: number, waitMs = WAIT_MS): DraftStorage {
  // Loaded here, so a server that keeps drafts in memory never needs it.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const directory = resolve(directoryPath);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(join(directory, 'drafts-1.sqlite'));
  database.exec(`PRAGMA busy_timeout = ${waitMs}`);
  database.exec('CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, version INTEGER NOT NULL, used INTEGER NOT NULL, session TEXT NOT NULL) STRICT');

  const find = database.prepare('SELECT version, used, session FROM drafts WHERE id = ?');
  const touch = database.prepare('UPDATE drafts SET used = ? WHERE id = ?');
  const add = database.prepare('INSERT INTO drafts (id, version, used, session) VALUES (?, 1, ?, ?)');
  const replace = database.prepare('UPDATE drafts SET version = version + 1, used = ?, session = ? WHERE id = ? AND version = ?');
  const removeOldest = database.prepare('DELETE FROM drafts WHERE id NOT IN (SELECT id FROM drafts ORDER BY used DESC, rowid DESC LIMIT ?)');

  const exclusive: DraftStorage['exclusive'] = (work) => {
    database.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      database.exec('COMMIT');
      return result;
    } catch (error) {
      // A transaction left open would refuse every one after it.
      if (database.isTransaction) database.exec('ROLLBACK');
      throw error;
    }
  };

  return {
    exclusive,
    read(id) {
      const row = find.get(id);
      const session = row && parseSession(String(row['session']));
      if (!session) return undefined;
      const now = Date.now();
      if (now - Number(row['used']) > TOUCH_MS) touch.run(now, id);
      return { session, version: Number(row['version']) };
    },
    write(session, replaces) {
      const text = JSON.stringify(session);
      if (replaces > 0) return replace.run(Date.now(), text, session.id, replaces).changes === 1;
      exclusive(() => {
        add.run(session.id, Date.now(), text);
        removeOldest.run(limit);
      });
      return true;
    },
  };
}
