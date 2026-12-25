import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { EMPTY_DRAFT } from '../draft/draft.js';
import { createDraftDatabase } from './draft-database.js';
import { createDraftMemory, createDraftSessions, type DraftStorage } from './draft-sessions.js';

const scratch = mkdtempSync(join(tmpdir(), 'aui-drafts-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

let run = 0;
const STORAGE: readonly (readonly [string, (limit: number) => DraftStorage])[] = [
  ['memory', (limit) => createDraftMemory(limit)],
  ['a database', (limit) => createDraftDatabase(join(scratch, `limit-${run += 1}`), limit)],
];

describe.each(STORAGE)('open drafts in %s', (_name, storage) => {
  it('refuses a write that was based on an older version', () => {
    const drafts = storage(4);
    const session = createDraftSessions(drafts).open(EMPTY_DRAFT);
    expect(drafts.write({ ...session, revision: 2 }, 1)).toBe(true);
    expect(drafts.write({ ...session, revision: 99 }, 1)).toBe(false);
    expect(drafts.read(session.id)).toMatchObject({ version: 2, session: { revision: 2 } });
  });

  it('makes a change again when another copy of the server got there first', () => {
    const drafts = storage(4);
    const { id } = createDraftSessions(drafts).open(EMPTY_DRAFT);
    let interrupted = false;
    const slow = createDraftSessions({
      read(wanted) {
        const found = drafts.read(wanted);
        if (!interrupted) {
          interrupted = true;
          createDraftSessions(drafts).apply(id, [{ op: 'set-details', title: 'Theirs' }], { by: 'person' });
        }
        return found;
      },
      write: drafts.write,
      exclusive: drafts.exclusive,
    });
    slow.apply(id, [{ op: 'set-details', summary: 'Mine' }], { by: 'agent' });
    expect(drafts.read(id)?.session).toMatchObject({ revision: 3, draft: { title: 'Theirs', summary: 'Mine' } });
  });
});

it('keeps the newest drafts, and never brings one back that was removed', () => {
  const drafts = createDraftDatabase(join(scratch, 'kept'), 2);
  const sessions = createDraftSessions(drafts);
  const [first, second, third] = [1, 2, 3].map(() => sessions.open(EMPTY_DRAFT));
  expect(sessions.read(first!.id).ok).toBe(false);
  expect(drafts.write({ ...first!, revision: 2 }, 1)).toBe(false);
  expect([second!, third!].map(({ id }) => sessions.read(id).ok)).toEqual([true, true]);
});

const SERVER_COPY = `
  import { DatabaseSync } from 'node:sqlite';
  const database = new DatabaseSync(process.argv[1]);
  database.exec('BEGIN IMMEDIATE');
  process.stdout.write('locked');
  setTimeout(() => { database.exec('COMMIT'); }, 300);
`;

it('waits for another copy of the server instead of writing at the same time', async () => {
  const directory = join(scratch, 'locked');
  const drafts = createDraftDatabase(directory, 4);
  const other = spawn(process.execPath, ['--input-type=module', '-e', SERVER_COPY, join(directory, 'drafts-1.sqlite')]);
  await once(other.stdout, 'data');
  const started = performance.now();
  expect(drafts.exclusive(() => 'mine')).toBe('mine');
  expect(performance.now() - started).toBeGreaterThan(100);
});

it('carries on after a write that failed, and after a draft that cannot be read', () => {
  const directory = join(scratch, 'failed');
  const drafts = createDraftDatabase(directory, 4, 20);
  const sessions = createDraftSessions(drafts);
  const { id } = sessions.open(EMPTY_DRAFT);
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const other = new DatabaseSync(join(directory, 'drafts-1.sqlite'));
  other.exec('BEGIN');
  other.prepare('SELECT id FROM drafts').all();
  expect(() => sessions.open(EMPTY_DRAFT)).toThrow(/locked/);
  other.exec('COMMIT');
  expect(sessions.read(sessions.open(EMPTY_DRAFT).id).ok).toBe(true);

  other.prepare('UPDATE drafts SET session = ? WHERE id = ?').run('{bad', id);
  expect(sessions.read(id)).toMatchObject({ ok: false, reason: 'not-found' });
});
