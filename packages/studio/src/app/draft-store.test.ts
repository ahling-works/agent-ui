import { describe, expect, it } from 'vitest';
import { EMPTY_DRAFT } from '../draft/draft.js';
import { parseOperations, type DraftOperation } from '../draft/operations.js';
import { createDraftSessions, type DraftSession } from '../server/draft-sessions.js';
import { DraftStore } from './draft-store.js';
import type { BuilderHost } from './host.js';

const badge = (label: string): DraftOperation => ({ op: 'insert', parentId: 'root', node: { component: 'Badge', props: { label } } });
const labels = (store: DraftStore) => (store.state.draft.root.children ?? []).map((child) => child.props['label']);

/** The server's own draft sessions behind a host whose connection can drop. */
function connect() {
  const sessions = createDraftSessions();
  const { id } = sessions.open(EMPTY_DRAFT);
  const line = { up: true };
  const describeSession = (session: DraftSession) => ({ changed: true, draftId: session.id, revision: session.revision, recipe: session.draft, ...(session.lastChange ? { lastChange: session.lastChange } : {}) });
  const host: BuilderHost = {
    canCallTools: () => true,
    async callTool(_name, args) {
      await Promise.resolve();
      if (!line.up) throw new Error('connection lost');
      // The real bridge carries JSON and refuses anything else, such as a key set to undefined.
      expect(args).toStrictEqual(JSON.parse(JSON.stringify(args)));
      const { knownRevision, operations } = args as { knownRevision: number; operations?: unknown };
      const current = sessions.read(id);
      if (!current.ok) return { isError: true, content: [{ type: 'text', text: current.message }] };
      if (!operations) return { structuredContent: current.session.revision === knownRevision ? { changed: false } : describeSession(current.session) };
      const parsed = parseOperations(operations);
      if (!parsed.ok) return { isError: true, content: [{ type: 'text', text: parsed.message }] };
      const result = sessions.apply(id, parsed.operations, { by: 'person', expectedRevision: knownRevision });
      if (result.ok) return { structuredContent: describeSession(result.session) };
      return { structuredContent: { ...describeSession(result.session!), rejected: result.reason, message: result.message } };
    },
    canSendMessages: () => false, sendMessage: async () => false,
    canShareContext: () => false, shareContext: async () => {},
    canComplete: () => false, complete: async () => { throw new Error('no model'); },
    canOpenLinks: () => false, openLink: async () => false,
    canShow: () => false, requestDisplayMode: async (mode) => mode,
    signal: new AbortController().signal,
  };
  const store = new DraftStore({ host, validate: () => [], onChange: () => {} });
  const current = () => { const found = sessions.read(id); if (!found.ok) throw new Error(found.message); return found.session; };
  store.open(describeSession(current()));
  const assistant = (operations: DraftOperation[], summary = '') => sessions.apply(id, operations, { by: 'agent', summary });
  return { store, line, assistant, current, serverLabels: () => (current().draft.root.children ?? []).map((child) => child.props['label']) };
}

describe('draft store', () => {
  it('shows an edit at once and sends it', async () => {
    const { store, serverLabels } = connect();
    store.edit([badge('One')]);
    expect(labels(store)).toEqual(['One']);
    await store.flush();
    expect(serverLabels()).toEqual(['One']);
    expect(store.state.sync).toBe('synced');
  });

  it('keeps both sides when the assistant edits at the same moment', async () => {
    const { store, assistant, serverLabels } = connect();
    assistant([badge('Assistant')], 'Added a badge');
    store.edit([badge('Person')]);
    await store.flush();
    expect(labels(store)).toEqual(['Assistant', 'Person']);
    expect(serverLabels()).toEqual(['Assistant', 'Person']);
  });

  it('brings in an assistant edit as one undoable step', async () => {
    const { store, assistant, serverLabels } = connect();
    store.edit([badge('Person')]);
    await store.flush();
    assistant([badge('A'), badge('B')], 'Added two badges');
    await store.refresh();
    expect(labels(store)).toEqual(['Person', 'A', 'B']);
    expect(store.state.assistantChange?.summary).toBe('Added two badges');
    store.undo();
    await store.flush();
    expect(labels(store)).toEqual(['Person']);
    expect(serverLabels()).toEqual(['Person']);
    store.redo();
    expect(labels(store)).toEqual(['Person', 'A', 'B']);
  });

  it('says so when the assistant removed what the person was editing', async () => {
    const { store, assistant } = connect();
    store.edit([badge('One')]);
    await store.flush();
    assistant([{ op: 'remove', id: 'badge' }]);
    store.edit([{ op: 'set-props', id: 'badge', props: { label: 'Changed' } }]);
    await store.flush();
    expect(labels(store)).toEqual([]);
    expect(store.state.notice).toContain('The assistant changed that part first');
  });

  it('keeps edits made while offline and sends them on the next refresh', async () => {
    const { store, line, serverLabels } = connect();
    line.up = false;
    store.edit([badge('One')]);
    await store.flush();
    store.edit([badge('Two')]);
    await store.flush();
    expect(store.state.sync).toBe('offline');
    expect(labels(store)).toEqual(['One', 'Two']);
    line.up = true;
    await store.refresh();
    expect(serverLabels()).toEqual(['One', 'Two']);
    expect(store.state.sync).toBe('synced');
  });

  it('undoes a run of typing in one setting together', () => {
    const { store } = connect();
    store.edit([badge('')]);
    for (const label of ['H', 'He', 'Hey']) store.edit([{ op: 'set-props', id: 'badge', props: { label } }], { group: 'badge.label' });
    expect(labels(store)).toEqual(['Hey']);
    store.undo();
    expect(labels(store)).toEqual(['']);
  });

  it('selects the parent after the selected element is removed', () => {
    const { store } = connect();
    store.edit([badge('One')], { select: 'badge' });
    store.edit([{ op: 'remove', id: 'badge' }]);
    expect(store.state.selectedId).toBe('root');
  });

  it('refuses a payload that is not a draft', () => {
    const { store } = connect();
    expect(store.open({ draftId: 'x', revision: 1, recipe: { root: { component: 'Badge' } } })).toBe(false);
  });

  it('takes a theme and page details back one step at a time, here and on the server', async () => {
    const { store, current } = connect();
    store.edit([{ op: 'set-theme', replace: true, base: 'dark', tokens: { '--aui-text': '#eeeeee' } }]);
    await store.flush();
    store.edit([{ op: 'set-page', language: 'ar', direction: 'rtl' }]);
    await store.flush();
    expect(current().draft).toMatchObject({ theme: { base: 'dark', tokens: { '--aui-text': '#eeeeee' } }, page: { language: 'ar', direction: 'rtl' } });
    store.undo();
    await store.flush();
    expect(current().draft.theme).toEqual({ base: 'dark', tokens: { '--aui-text': '#eeeeee' } });
    expect(current().draft.page).toBeUndefined();
    store.undo();
    await store.flush();
    expect(current().draft.theme).toBeUndefined();
    expect(store.state.draft).toEqual(current().draft);
    store.redo();
    await store.flush();
    expect(current().draft.theme).toEqual({ base: 'dark', tokens: { '--aui-text': '#eeeeee' } });
  });
});
