import type { DraftOperation } from '../draft/operations.js';
import type { AskStatus } from './ask.js';
import type { DraftStore } from './draft-store.js';
import type { Field } from './fields.js';
import type { BuilderHost } from './host.js';
import { fieldsToWrite, fitText, readAnswer, writePrompt } from './write-prompt.js';

/** Fills in settings with the app's own model. One press writes, and one undo takes it back. */

type Values = Readonly<Record<string, unknown>>;

/** A set of settings that can be written: a part's, or the recipe's own. */
export type Writable = {
  readonly key: string;
  /** What the fields belong to, as the end of a sentence. */
  readonly about: string;
  readonly purpose?: string | undefined;
  readonly fields: readonly Field[];
  /** Read again when the answer arrives. Undefined when the part is gone by then. */
  readonly values: () => Values | undefined;
  readonly accepts: (name: string, value: unknown) => boolean;
  readonly toOperation: (values: Values) => DraftOperation;
};

export type WriteState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'writing'; readonly key: string; readonly names: ReadonlySet<string> }
  | { readonly kind: 'written' | 'told'; readonly key: string; readonly message: string };

export type WriterOptions = {
  readonly host: BuilderHost;
  readonly store: DraftStore;
  readonly onChange: () => void;
  /** For apps that will not let the builder use their model: ask in the chat instead. */
  readonly askInChat: (request: string) => Promise<AskStatus>;
};

const MAX_TOKENS = 3000;
const NO_ANSWER = 'The assistant did not answer. Try again.';
const NO_FIT = 'The answer did not fit these fields. Try again.';

const CHAT_MESSAGES: Partial<Record<AskStatus['kind'], string>> = {
  waiting: 'Asked in the chat. The words will show up here.',
  copied: 'This app can’t write here, so the request was copied. Paste it in the chat.',
  failed: 'This app can’t write here. Ask in the chat instead.',
};

function same(left: unknown, right: unknown): boolean {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}

export class Writer {
  readonly #options: WriterOptions;
  #state: WriteState = { kind: 'idle' };
  #running: AbortController | undefined;
  /** The draft right after writing. Undo is offered until anything else changes. */
  #wrote: unknown;

  constructor(options: WriterOptions) {
    this.#options = options;
    options.host.signal.addEventListener('abort', () => this.stop(), { once: true });
  }

  stateFor(key: string): WriteState {
    return this.#state.kind !== 'idle' && this.#state.key === key ? this.#state : { kind: 'idle' };
  }

  get canUndo(): boolean {
    return this.#state.kind === 'written' && this.#wrote === this.#options.store.state.draft;
  }

  /** Writes one field, or as many as make sense. */
  async write(target: Writable, name?: string): Promise<void> {
    this.stop();
    const before = target.values() ?? {};
    const fields = name === undefined ? fieldsToWrite(target.fields, before) : target.fields.filter((field) => field.name === name);
    if (fields.length === 0) return;
    if (!this.#options.host.canComplete()) return this.#askInstead(target, fields);
    const running = new AbortController();
    this.#running = running;
    this.#set({ kind: 'writing', key: target.key, names: new Set(fields.map((field) => field.name)) });
    const { draft } = this.#options.store.state;
    const { system, text } = writePrompt({ draft, about: target.about, purpose: target.purpose, fields, values: before });
    const answer = await this.#options.host.complete({ system, text, maxTokens: MAX_TOKENS, signal: running.signal }).catch(() => undefined);
    if (running.signal.aborted) return;
    this.#running = undefined;
    this.#apply(target, fields, before, answer);
  }

  stop(): void {
    this.#running?.abort();
    this.#running = undefined;
    if (this.#state.kind === 'writing') this.#set({ kind: 'idle' });
  }

  #apply(target: Writable, fields: readonly Field[], before: Values, answer: string | undefined): void {
    const tell = (message: string) => this.#set({ kind: 'told', key: target.key, message });
    if (answer === undefined) return tell(NO_ANSWER);
    const written = readAnswer(answer) ?? {};
    const now = target.values();
    if (!now) return this.#set({ kind: 'idle' });
    const kept = fields.flatMap(({ name, control }) => {
      const value = fitText(written[name], control);
      // Whatever a person typed while waiting stays.
      return value !== undefined && same(now[name], before[name]) && target.accepts(name, value) ? [[name, value] as const] : [];
    });
    if (kept.length === 0) return tell(NO_FIT);
    this.#options.store.edit([target.toOperation(Object.fromEntries(kept))]);
    this.#wrote = this.#options.store.state.draft;
    this.#set({ kind: 'written', key: target.key, message: 'Written.' });
  }

  async #askInstead(target: Writable, fields: readonly Field[]): Promise<void> {
    const names = fields.map((field) => `${field.label} (${field.name})`).join(', ');
    const status = await this.#options.askInChat(`Write believable content for ${target.about}: ${names}.`);
    this.#set({ kind: 'told', key: target.key, message: CHAT_MESSAGES[status.kind] ?? NO_ANSWER });
  }

  #set(state: WriteState): void {
    this.#state = state;
    this.#options.onChange();
  }
}
