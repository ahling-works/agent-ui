import { randomUUID } from 'node:crypto';
import type { RecipeDraft } from '../draft/draft.js';
import { applyOperations, type DraftOperation } from '../draft/operations.js';
import type { CommunityCredit } from './library.js';

/**
 * The drafts that are open right now. The builder and the model edit the same
 * one, which is what lets a change asked for in chat appear in the builder that
 * is already on screen. Only the newest are kept: saving is what makes one last.
 */

export type DraftAuthor = 'person' | 'agent';

/** What a draft was opened from. */
export type DraftOrigin = {
  /** The saved revision, when it was a saved recipe. */
  readonly saved?: { readonly name: string; readonly revision: string };
  /** Who shared it, when it was a community recipe, so its text keeps that label. */
  readonly community?: CommunityCredit;
};

export type DraftSession = DraftOrigin & {
  readonly id: string;
  readonly revision: number;
  readonly draft: RecipeDraft;
  readonly lastChange?: { readonly by: DraftAuthor; readonly summary: string; readonly touched: readonly string[] };
};

export type SessionResult =
  | { readonly ok: true; readonly session: DraftSession }
  | { readonly ok: false; readonly reason: 'not-found' | 'stale' | 'rejected'; readonly message: string; readonly session?: DraftSession };

export type ApplyOptions = {
  readonly by: DraftAuthor;
  readonly summary?: string | undefined;
  /** Refuse the change unless the draft is still at this revision. */
  readonly expectedRevision?: number | undefined;
};

export interface DraftSessions {
  readonly open: (draft: RecipeDraft, origin?: DraftOrigin) => DraftSession;
  readonly read: (id: string) => SessionResult;
  readonly apply: (id: string, operations: readonly DraftOperation[], options: ApplyOptions) => SessionResult;
  readonly markSaved: (id: string, saved: NonNullable<DraftSession['saved']>) => void;
}

/** Where open drafts are kept. `version` counts the writes to one draft, starting at 1. */
export interface DraftStorage {
  readonly read: (id: string) => { readonly session: DraftSession; readonly version: number } | undefined;
  /** Returns false, and stores nothing, unless version `replaces` is still the current one. 0 stores a new draft. */
  readonly write: (session: DraftSession, replaces: number) => boolean;
  /** Runs work that no other copy of the server may run at the same time. */
  readonly exclusive: <T>(work: () => T) => T;
}

export const MAX_DRAFTS = 32;

/** For a server that runs as one process. */
export function createDraftMemory(limit = MAX_DRAFTS): DraftStorage {
  const drafts = new Map<string, { readonly session: DraftSession; readonly version: number }>();

  // Re-inserting moves a draft to the end, so the first key is always the one
  // used longest ago.
  function put(session: DraftSession, version: number): void {
    drafts.delete(session.id);
    drafts.set(session.id, { session, version });
    if (drafts.size > limit) drafts.delete(drafts.keys().next().value!);
  }

  return {
    read(id) {
      const found = drafts.get(id);
      if (found) put(found.session, found.version);
      return found;
    },
    write(session, replaces) {
      if ((drafts.get(session.id)?.version ?? 0) !== replaces) return false;
      put(session, replaces + 1);
      return true;
    },
    exclusive: (work) => work(),
  };
}

// The model and the person both read this.
const NOT_FOUND = {
  ok: false, reason: 'not-found', message: 'This draft is no longer open, so changes to it are not kept. Open the recipe builder again to carry on.',
} as const;

export function createDraftSessions(storage: DraftStorage = createDraftMemory()): DraftSessions {
  /** Makes a change on the current version, again when another copy of the server got there first. */
  function change(id: string, next: (session: DraftSession) => SessionResult): SessionResult {
    for (;;) {
      const found = storage.read(id);
      if (!found) return NOT_FOUND;
      const result = next(found.session);
      if (!result.ok || storage.write(result.session, found.version)) return result;
    }
  }

  return {
    read(id) {
      const found = storage.read(id);
      return found ? { ok: true, session: found.session } : NOT_FOUND;
    },
    open(draft, origin) {
      const session = { ...origin, id: randomUUID(), revision: 1, draft };
      storage.write(session, 0);
      return session;
    },
    apply: (id, operations, { by, summary, expectedRevision }) => change(id, (session) => {
      if (expectedRevision !== undefined && expectedRevision !== session.revision) {
        return { ok: false, reason: 'stale', message: 'The draft changed in the meantime.', session };
      }
      const result = applyOperations(session.draft, operations);
      if (!result.ok) return { ok: false, reason: 'rejected', message: result.message, session };
      return {
        ok: true,
        session: {
          ...session,
          revision: session.revision + 1,
          draft: result.draft,
          lastChange: { by, summary: summary ?? '', touched: result.touched },
        },
      };
    }),
    markSaved(id, saved) {
      change(id, (session) => ({ ok: true, session: { ...session, saved } }));
    },
  };
}
