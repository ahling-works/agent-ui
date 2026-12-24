import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { EMPTY_DRAFT } from '../draft/draft.js';
import { createDraftFiles } from './draft-files.js';
import { createDraftMemory, createDraftSessions, type DraftStorage } from './draft-sessions.js';

const scratch = mkdtempSync(join(tmpdir(), 'aui-drafts-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

let run = 0;
const STORAGE: readonly (readonly [string, (limit: number) => DraftStorage])[] = [
  ['memory', (limit) => createDraftMemory(limit)],
  ['files', (limit) => createDraftFiles(join(scratch, `limit-${run += 1}`), limit)],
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
    });
    slow.apply(id, [{ op: 'set-details', summary: 'Mine' }], { by: 'agent' });
    expect(drafts.read(id)?.session).toMatchObject({ revision: 3, draft: { title: 'Theirs', summary: 'Mine' } });
  });
});

it('keeps the newest drafts and a few versions of each', () => {
  const directory = join(scratch, 'kept');
  const sessions = createDraftSessions(createDraftFiles(directory, 2));
  const opened = [1, 2, 3].map(() => sessions.open(EMPTY_DRAFT).id);
  expect(readdirSync(directory)).toHaveLength(2);
  const last = opened.at(-1)!;
  for (let edit = 1; edit <= 20; edit += 1) sessions.apply(last, [{ op: 'set-details', title: `Title ${edit}` }], { by: 'person' });
  expect(sessions.read(last)).toMatchObject({ session: { revision: 21, draft: { title: 'Title 20' } } });
  expect(readdirSync(join(directory, last))).toHaveLength(8);
});
