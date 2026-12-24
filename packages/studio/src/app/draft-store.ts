import { parseComposition, type CompositionIssue, type CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import { EMPTY_DRAFT, type RecipeDraft } from '../draft/draft.js';
import { applyOperations, parseOperations, type DraftOperation } from '../draft/operations.js';
import { findNode, findParent } from '../draft/tree.js';
import { callHostTool, type BuilderHost, type ToolResult } from './host.js';

/**
 * The open recipe. Every edit shows at once and is sent in the background. When
 * the assistant changes the same recipe, its version comes first and the
 * person's unsent edits are applied on top, so neither side loses work.
 */

export type SyncState = 'synced' | 'sending' | 'offline';

export type SavedAs = { readonly name: string; readonly revision: string };

export type AssistantChange = { readonly revision: number; readonly summary: string; readonly touched: readonly string[] };

export type BuilderState = {
  readonly draftId: string;
  readonly revision: number;
  readonly draft: RecipeDraft;
  readonly issues: readonly CompositionIssue[];
  readonly selectedId: string | undefined;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly sync: SyncState;
  readonly saved: SavedAs | undefined;
  /** Edited since it was last saved as a recipe. */
  readonly unsaved: boolean;
  readonly assistantChange: AssistantChange | undefined;
  readonly notice: string | undefined;
};

type Snapshot = { readonly draft: RecipeDraft; readonly selectedId: string | undefined };

export type EditOptions = {
  /** Edits in a row with the same key undo together, such as typing in one setting. */
  readonly group?: string;
  readonly select?: string;
};

export type DraftStoreOptions = {
  readonly host: BuilderHost;
  readonly validate: (root: CompositionNode) => readonly CompositionIssue[];
  readonly onChange: (state: BuilderState) => void;
};

const MAX_HISTORY = 100;

function record(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Readonly<Record<string, unknown>> : undefined;
}

type ServerDraft = {
  readonly draftId: string;
  readonly revision: number;
  readonly draft: RecipeDraft;
  readonly saved: SavedAs | undefined;
  readonly assistantChange: AssistantChange | undefined;
};

function readSaved(value: unknown): SavedAs | undefined {
  const saved = record(value);
  return saved && typeof saved['name'] === 'string' && typeof saved['revision'] === 'string'
    ? { name: saved['name'], revision: saved['revision'] }
    : undefined;
}

function readAssistantChange(value: unknown, revision: number): AssistantChange | undefined {
  const change = record(value);
  if (change?.['by'] !== 'agent') return undefined;
  const touched = Array.isArray(change['touched']) ? change['touched'].filter((id): id is string => typeof id === 'string') : [];
  return { revision, summary: typeof change['summary'] === 'string' ? change['summary'] : '', touched };
}

type Look = Pick<RecipeDraft, 'theme' | 'page'>;

/** The operations that put a whole look in place, or take one away. */
function lookOperations({ theme, page }: Look): readonly DraftOperation[] {
  return [
    { op: 'set-theme', replace: true, base: theme?.base, tokens: { ...theme?.tokens } },
    { op: 'set-page', replace: true, ...page },
  ];
}

/** A look the operations would refuse is not shown either. */
function readLook(recipe: Readonly<Record<string, unknown>>): Look | undefined {
  const parsed = parseOperations([
    { op: 'set-theme', replace: true, ...record(recipe['theme']) },
    { op: 'set-page', replace: true, ...record(recipe['page']) },
  ]);
  const applied = parsed.ok ? applyOperations(EMPTY_DRAFT, parsed.operations) : undefined;
  if (!applied?.ok) return undefined;
  const { theme, page } = applied.draft;
  return { ...(theme ? { theme } : {}), ...(page ? { page } : {}) };
}

/** Reads the server's description of a draft. Anything malformed is refused, never half-applied. */
export function readServerDraft(value: unknown): ServerDraft | undefined {
  const payload = record(value);
  const recipe = record(payload?.['recipe']);
  const draftId = payload?.['draftId'];
  const revision = payload?.['revision'];
  if (!recipe || typeof draftId !== 'string' || typeof revision !== 'number') return undefined;
  const root = parseComposition(recipe['root']);
  const look = readLook(recipe);
  if (!root.ok || !look) return undefined;
  const text = (key: string) => (typeof recipe[key] === 'string' ? recipe[key] : '');
  const uses = recipe['whenToUse'];
  return {
    draftId,
    revision,
    saved: readSaved(payload?.['saved']),
    assistantChange: readAssistantChange(payload?.['lastChange'], revision),
    draft: {
      name: text('name'),
      title: text('title'),
      summary: text('summary'),
      category: text('category') || EMPTY_DRAFT.category,
      whenToUse: Array.isArray(uses) ? uses.filter((use): use is string => typeof use === 'string') : [],
      ...look,
      root: root.value,
    },
  };
}

function same(left: unknown, right: unknown): boolean {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}

/** Undo and redo travel as ordinary operations, so the assistant sees them like any other edit. */
function operationsBetween(from: RecipeDraft, to: RecipeDraft): readonly DraftOperation[] {
  const { root, theme, page, ...details } = to;
  const { root: previousRoot, theme: previousTheme, page: previousPage, ...previousDetails } = from;
  const operations: DraftOperation[] = [];
  if (root !== previousRoot) operations.push({ op: 'replace', id: 'root', node: root as Extract<DraftOperation, { op: 'replace' }>['node'] });
  if (!same(details, previousDetails)) operations.push({ op: 'set-details', ...details, whenToUse: [...details.whenToUse] });
  if (!same([theme, page], [previousTheme, previousPage])) operations.push(...lookOperations(to));
  return operations;
}

export class DraftStore {
  readonly #options: DraftStoreOptions;
  #state: BuilderState;
  #past: Snapshot[] = [];
  #future: Snapshot[] = [];
  #lastGroup: string | undefined;
  #queue: DraftOperation[] = [];
  #inFlight: Promise<void> | undefined;

  constructor(options: DraftStoreOptions) {
    this.#options = options;
    this.#state = {
      draftId: '', revision: 0, draft: EMPTY_DRAFT, issues: [], selectedId: undefined, canUndo: false, canRedo: false,
      sync: 'synced', saved: undefined, unsaved: false, assistantChange: undefined, notice: undefined,
    };
  }

  get state(): BuilderState {
    return this.#state;
  }

  /** Opens the draft a tool result describes. Returns false when the result is not one. */
  open(payload: unknown): boolean {
    const server = readServerDraft(payload);
    if (!server) return false;
    if (server.draftId === this.#state.draftId) {
      this.#adopt(server);
      return true;
    }
    this.#past = [];
    this.#future = [];
    this.#queue = [];
    this.#lastGroup = undefined;
    this.#set({ ...server, selectedId: undefined, sync: 'synced', unsaved: !server.saved && server.draft.root.children !== undefined, notice: undefined });
    return true;
  }

  /** Applies an edit, or explains why it cannot be made. */
  edit(operations: readonly DraftOperation[], options: EditOptions = {}): boolean {
    const result = applyOperations(this.#state.draft, operations);
    if (!result.ok) {
      this.#set({ notice: result.message });
      return false;
    }
    if (same(result.draft, this.#state.draft)) return true;
    const continues = options.group !== undefined && options.group === this.#lastGroup;
    if (!continues) this.#remember();
    this.#lastGroup = options.group;
    this.#future = [];
    this.#queue.push(...operations);
    const selectedId = options.select ?? this.#keepSelection(result.draft, operations, result.touched);
    this.#set({ draft: result.draft, selectedId, unsaved: true, notice: undefined });
    void this.flush();
    return true;
  }

  select(id: string | undefined): void {
    if (id === this.#state.selectedId) return;
    this.#lastGroup = undefined;
    this.#set({ selectedId: id });
  }

  undo(): void {
    this.#travel(this.#past, this.#future);
  }

  redo(): void {
    this.#travel(this.#future, this.#past);
  }

  dismissNotice(): void {
    this.#set({ notice: undefined });
  }

  /** Sends what is waiting. Calls made while one is running share its result. */
  flush(): Promise<void> {
    this.#inFlight ??= this.#sendAll().finally(() => { this.#inFlight = undefined; });
    return this.#inFlight;
  }

  /** Picks up the assistant's edits, and retries anything the server missed. */
  async refresh(): Promise<void> {
    if (!this.#state.draftId || this.#inFlight) return;
    if (this.#queue.length > 0) return this.flush();
    const answer = await this.#sync();
    if (this.#inFlight || this.#queue.length > 0) return;
    this.#receive(answer);
  }

  markSaved(saved: SavedAs): void {
    this.#set({ saved, unsaved: false, notice: undefined });
  }

  #set(patch: Partial<BuilderState>): void {
    const next = { ...this.#state, ...patch };
    const issues = next.draft.root === this.#state.draft.root && next.issues.length === this.#state.issues.length && patch.draft === undefined
      ? next.issues
      : this.#options.validate(next.draft.root);
    this.#state = { ...next, issues, canUndo: this.#past.length > 0, canRedo: this.#future.length > 0 };
    this.#options.onChange(this.#state);
  }

  #remember(): void {
    this.#past.push({ draft: this.#state.draft, selectedId: this.#state.selectedId });
    if (this.#past.length > MAX_HISTORY) this.#past.shift();
  }

  #travel(from: Snapshot[], to: Snapshot[]): void {
    const target = from.pop();
    if (!target) return;
    const { draft, selectedId } = this.#state;
    to.push({ draft, selectedId });
    this.#lastGroup = undefined;
    this.#queue.push(...operationsBetween(draft, target.draft));
    this.#set({ draft: target.draft, selectedId: target.selectedId, unsaved: true, notice: undefined });
    void this.flush();
  }

  /** After a removal the parent is selected, so the next key press has somewhere to act. */
  #keepSelection(draft: RecipeDraft, operations: readonly DraftOperation[], touched: readonly string[]): string | undefined {
    const { selectedId, draft: previous } = this.#state;
    if (selectedId === undefined || findNode(draft.root, selectedId)) return selectedId;
    if (operations.some((operation) => operation.op === 'replace')) return touched.at(-1);
    return findParent(previous.root, selectedId)?.id;
  }

  async #sendAll(): Promise<void> {
    while (this.#queue.length > 0) {
      // The server takes at most 100 changes at once.
      const batch = this.#queue.slice(0, MAX_HISTORY);
      this.#set({ sync: 'sending' });
      const answer = await this.#sync(batch);
      if (!answer.ok && answer.reason === 'unreachable') {
        this.#set({ sync: 'offline' });
        return;
      }
      this.#settle(batch.length, answer);
    }
  }

  #sync(operations?: readonly DraftOperation[]): Promise<ToolResult> {
    const { draftId, revision } = this.#state;
    return callHostTool(this.#options.host, 'sync_recipe_draft', { draftId, knownRevision: revision, ...(operations ? { operations } : {}) });
  }

  #settle(sent: number, answer: ToolResult): void {
    if (!answer.ok) {
      this.#queue = [];
      this.#set({ sync: 'synced', notice: answer.message });
      return;
    }
    const server = readServerDraft(answer.value);
    if (!server) {
      this.#queue.splice(0, sent);
      return;
    }
    // Refused because the assistant got there first: keep the edits queued and
    // put them on top of its version. Refused for any other reason: drop them.
    if (answer.value['rejected'] === 'stale') return this.#adopt(server);
    this.#queue.splice(0, sent);
    if (answer.value['rejected']) this.#set({ notice: typeof answer.value['message'] === 'string' ? answer.value['message'] : undefined });
    if (answer.value['rejected']) return this.#adopt(server);
    this.#set({ revision: server.revision, sync: this.#queue.length > 0 ? 'sending' : 'synced' });
  }

  #receive(answer: ToolResult): void {
    if (!answer.ok) {
      this.#set(answer.reason === 'unreachable' ? { sync: 'offline' } : { sync: 'synced', notice: answer.message });
      return;
    }
    const server = answer.value['changed'] === true ? readServerDraft(answer.value) : undefined;
    if (server) this.#adopt(server);
    else if (this.#state.sync !== 'synced') this.#set({ sync: 'synced' });
  }

  /** Takes the server's version as one undoable step, then reapplies unsent edits. */
  #adopt(server: ServerDraft): void {
    const rebased = this.#queue.length > 0 ? applyOperations(server.draft, this.#queue) : undefined;
    if (rebased && !rebased.ok) this.#queue = [];
    const draft = rebased?.ok ? rebased.draft : server.draft;
    const changed = !same(draft, this.#state.draft);
    if (changed) {
      this.#remember();
      this.#future = [];
      this.#lastGroup = undefined;
    }
    const { selectedId } = this.#state;
    this.#set({
      revision: server.revision,
      draft: changed ? draft : this.#state.draft,
      selectedId: selectedId !== undefined && findNode(draft.root, selectedId) ? selectedId : undefined,
      saved: server.saved ?? this.#state.saved,
      unsaved: this.#state.unsaved || changed,
      assistantChange: server.assistantChange ?? this.#state.assistantChange,
      sync: this.#queue.length > 0 ? 'sending' : 'synced',
      ...(rebased && !rebased.ok ? { notice: 'The assistant changed that part first, so your last edit was not kept.' } : {}),
    });
  }
}
