import { randomUUID } from 'node:crypto';
import type { RecipeDraft } from '../draft/draft.js';
import { applyOperations, type DraftOperation } from '../draft/operations.js';

/**
 * The drafts that are open right now. The builder and the model edit the same
 * one, which is what lets a change asked for in chat appear in the builder that
 * is already on screen. Drafts live in memory: saving is what makes them last.
 */

export type DraftAuthor = 'person' | 'agent';

export type DraftSession = {
  readonly id: string;
  readonly revision: number;
  readonly draft: RecipeDraft;
  /** The saved revision this draft was opened from, when it was. */
  readonly saved?: { readonly name: string; readonly revision: string };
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
  readonly open: (draft: RecipeDraft, saved?: DraftSession['saved']) => DraftSession;
  readonly read: (id: string) => SessionResult;
  readonly apply: (id: string, operations: readonly DraftOperation[], options: ApplyOptions) => SessionResult;
  readonly markSaved: (id: string, saved: NonNullable<DraftSession['saved']>) => void;
}

const MAX_SESSIONS = 32;

export function createDraftSessions(limit = MAX_SESSIONS): DraftSessions {
  const sessions = new Map<string, DraftSession>();

  // Re-inserting moves a session to the end, so the first key is always the
  // one used longest ago.
  function put(session: DraftSession): DraftSession {
    sessions.delete(session.id);
    sessions.set(session.id, session);
    if (sessions.size > limit) sessions.delete(sessions.keys().next().value!);
    return session;
  }

  const read: DraftSessions['read'] = (id) => {
    const session = sessions.get(id);
    if (session) return { ok: true, session: put(session) };
    return { ok: false, reason: 'not-found', message: 'That draft is no longer open. Call open_recipe_builder to start again from a saved recipe.' };
  };

  return {
    read,
    open: (draft, saved) => put({ id: randomUUID(), revision: 1, draft, ...(saved ? { saved } : {}) }),
    apply(id, operations, { by, summary, expectedRevision }) {
      const found = read(id);
      if (!found.ok) return found;
      const { session } = found;
      if (expectedRevision !== undefined && expectedRevision !== session.revision) {
        return { ok: false, reason: 'stale', message: 'The draft changed in the meantime.', session };
      }
      const result = applyOperations(session.draft, operations);
      if (!result.ok) return { ok: false, reason: 'rejected', message: result.message, session };
      return {
        ok: true,
        session: put({
          ...session,
          revision: session.revision + 1,
          draft: result.draft,
          lastChange: { by, summary: summary ?? '', touched: result.touched },
        }),
      };
    },
    markSaved(id, saved) {
      const session = sessions.get(id);
      if (session) put({ ...session, saved });
    },
  };
}
