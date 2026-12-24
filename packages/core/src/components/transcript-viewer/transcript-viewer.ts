import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, stateMark, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import '@ahling_dev/agent-ui-core/components/avatar';
import styles from './transcript-viewer.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the transcript' },
  streaming: { title: 'The transcript is still arriving', detail: 'New turns appear at the end.' },
  empty: { title: 'Nothing was transcribed', detail: 'This recording has no speech to show.', action: 'Choose another recording' },
  error: { title: 'Could not show this transcript', detail: 'A turn is missing its speaker, time or words, or turns are out of order.', action: 'Retry' },
  offline: { title: 'Showing the transcript received so far', detail: 'Reconnect to load the rest.', action: 'Reconnect' },
  ready: { title: 'Transcript' },
} as const satisfies SurfaceStateCopy;

/** Selected text handed to the host is bounded; the turn ids carry the full span. */
export const TRANSCRIPT_SELECTION_TEXT_LIMIT = 4_096;

const turnSchema = z.object({
  id: limitedText().trim().min(1).max(128).describe('Stable turn id, handed back in selection and seek events.'),
  speaker: limitedText().trim().min(1).max(160).describe('Who spoke. Also the avatar initials and accessible name.'),
  speakerImageUrl: limitedText().max(2048).optional().describe('Optional speaker picture; remote pictures follow aui-avatar host approval.'),
  start: z.number().min(0).describe('Seconds from the start of the media where the turn begins.'),
  end: z.number().min(0).optional().describe('Seconds from the start of the media where the turn ends.'),
  text: limitedText().min(1).max(20_000).describe('What was said, as plain text.'),
});

const actionSchema = z.object({
  id: limitedText().trim().min(1).max(64).describe('Host action id handed back when chosen.'),
  label: limitedText().trim().min(1).max(60).describe('Verb a person reads, e.g. "Create task".'),
});

export type TranscriptTurn = z.infer<typeof turnSchema>;
export type TranscriptAction = z.infer<typeof actionSchema>;
export interface TranscriptSelection { turnIds: string[]; text: string; start: number; end: number }

/** Turns in order: ids unique, starts never decreasing, ends never before their start. Returns the parsed (trimmed) turns, or null. */
export function parseTurns(turns: unknown): TranscriptTurn[] | null {
  if (!Array.isArray(turns)) return null;
  const ids = new Set<string>();
  const parsed: TranscriptTurn[] = [];
  let previous = 0;
  for (const raw of turns) {
    const result = turnSchema.safeParse(raw);
    if (!result.success) return null;
    const turn = result.data;
    if (ids.has(turn.id) || turn.start < previous || (turn.end ?? turn.start) < turn.start) return null;
    ids.add(turn.id);
    previous = turn.start;
    parsed.push(turn);
  }
  return parsed;
}

export function turnsAreValid(turns: readonly TranscriptTurn[]): boolean {
  return parseTurns(turns) !== null;
}

/** Index of the turn playing at `seconds`, or -1. Binary search: turns are ordered by start. */
export function activeTurnIndex(turns: readonly TranscriptTurn[], seconds: number): number {
  let low = 0;
  let high = turns.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (turns[middle]!.start <= seconds) { found = middle; low = middle + 1; } else high = middle - 1;
  }
  const turn = turns[found];
  return turn && (turn.end === undefined || seconds < turn.end) ? found : -1;
}

/** The event detail for turns `from..to` (inclusive, any order) and the text a person selected. */
export function selectionDetail(turns: readonly TranscriptTurn[], from: number, to: number, text?: string): TranscriptSelection {
  const first = Math.min(from, to);
  const last = Math.max(from, to);
  const span = turns.slice(first, last + 1);
  const words = (text ?? span.map((turn) => turn.text).join('\n')).slice(0, TRANSCRIPT_SELECTION_TEXT_LIMIT);
  return {
    turnIds: span.map((turn) => turn.id),
    text: words,
    start: turns[first]!.start,
    end: turns[last]!.end ?? turns[last + 1]?.start ?? turns[last]!.start,
  };
}

export function formatOffset(seconds: number): string {
  const whole = Math.floor(seconds);
  const pad = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  return `${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad(whole % 60)}`;
}

/**
 * A meeting transcript a person can read, search, follow against playback,
 * and lift a passage out of.
 *
 * ### The host owns the media
 *
 * `currentTime` comes in; `aui-transcript-viewer-seek-requested` goes out.
 * This element never touches an audio or video element. Changing
 * `currentTime` re-renders only when the playing turn changes, so a host can
 * forward every `timeupdate` without re-diffing a long transcript.
 *
 * ### Long transcripts: every turn stays in the DOM
 *
 * Turns render with `content-visibility: auto`, not a window. Search with
 * match navigation, a text selection that spans turns, find-in-page and a
 * screen reader's grid navigation all need the off-screen turns to exist;
 * windowing removes exactly those (roadmap B8 names them as virtualization's
 * failure modes). The browser still skips layout and paint for off-screen
 * turns. Consecutive turns by one speaker draw one avatar, not one each.
 *
 * ### Selection
 *
 * A mouse selection, or Space and Shift+Arrow on the focused turn, selects a
 * span of turns and emits `aui-transcript-viewer-selection-changed`. The
 * host's actions then apply to that span. Nothing here creates a task.
 */
@customElement('aui-transcript-viewer')
export class TranscriptViewer extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name for the transcript, e.g. the meeting title. */
  @property({ type: String }) accessor label = '';

  /** Turns in playback order. */
  @property({ attribute: false }) accessor turns: readonly TranscriptTurn[] = [];

  /** Host playback position in seconds; the turn playing now is highlighted. */
  @property({ type: Number, attribute: 'current-time' }) accessor currentTime = -1;

  /** Actions offered for a selected span, e.g. Create task. */
  @property({ attribute: false }) accessor actions: readonly TranscriptAction[] = [];

  /** Scroll the playing turn into view as playback moves. */
  @property({ type: Boolean, attribute: 'follow-playback' }) accessor followPlayback = false;

  /** Make seek, selection and action controls inert. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Search term; matches are highlighted and the first is brought into view. */
  @property({ type: String }) accessor query = '';
  @state() private accessor matchIndex = 0;
  @state() private accessor focusIndex = 0;
  @state() private accessor range: { anchor: number; focus: number; text?: string } | undefined;

  private valid = true;
  /** The turns as validated and trimmed by the schema; render and events read these, never the raw prop. */
  private rows: readonly TranscriptTurn[] = [];
  private actionsValid = true;
  private active = -1;
  private hits: [turn: number, offset: number][] = [];
  private pendingScroll: string | undefined;

  protected override shouldUpdate(changed: PropertyValues): boolean {
    // Validate before the binary search: a malformed array must reach the error state, not throw here.
    if (changed.has('turns')) {
      const parsed = parseTurns(this.turns);
      this.valid = parsed !== null;
      this.rows = parsed ?? [];
    }
    // Host-assigned actions bypass the catalog schema; malformed ones must reach the error state, not throw in render.
    if (changed.has('actions')) this.actionsValid = Array.isArray(this.actions) && this.actions.length <= 6 && this.actions.every((action) => actionSchema.safeParse(action).success);
    const next = this.valid ? activeTurnIndex(this.rows, this.currentTime) : -1;
    const moved = next !== this.active;
    this.active = next;
    if (moved && this.followPlayback) this.pendingScroll = `[data-index="${next}"]`;
    return !(changed.size === 1 && changed.has('currentTime') && !moved);
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has('turns')) {
      this.active = this.valid ? activeTurnIndex(this.rows, this.currentTime) : -1;
      this.focusIndex = Math.min(this.focusIndex, Math.max(this.rows.length - 1, 0));
      if (this.range && Math.max(this.range.anchor, this.range.focus) >= this.rows.length) this.range = undefined;
    }
    if (changed.has('turns') || changed.has('query')) {
      const needle = this.query.trim().toLowerCase();
      this.hits = [];
      if (needle && this.valid) {
        this.rows.forEach((turn, index) => {
          const haystack = turn.text.toLowerCase();
          for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + needle.length)) this.hits.push([index, at]);
        });
      }
      this.matchIndex = Math.min(this.matchIndex, Math.max(this.hits.length - 1, 0));
    }
  }

  protected override updated(): void {
    if (!this.pendingScroll) return;
    this.renderRoot.querySelector(this.pendingScroll)?.scrollIntoView?.({ block: 'nearest' });
    this.pendingScroll = undefined;
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (!this.valid || !this.actionsValid) return 'error';
    if (supplied !== 'ready') return supplied;
    if (this.label.trim() === '') return 'error';
    return this.rows.length === 0 ? 'empty' : supplied;
  }

  private t(key: string, fallback: string, values?: Record<string, string | number>): string {
    return formatMessage(getLocaleContext(this), `transcriptViewer.${key}`, fallback, values);
  }

  private get blocked(): boolean {
    return this.disabled || this.stateKind === 'error' || this.stateKind === 'empty';
  }

  private emit(name: string, detail: object): void {
    if (!this.blocked) this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private seek(index: number): void {
    const turn = this.rows[index];
    if (turn) this.emit('aui-transcript-viewer-seek-requested', { seconds: turn.start, turnId: turn.id });
  }

  private select(anchor: number, focus: number, text?: string): void {
    if (this.blocked) return;
    this.range = { anchor, focus, ...(text ? { text } : {}) };
    this.emit('aui-transcript-viewer-selection-changed', selectionDetail(this.rows, anchor, focus, text));
  }

  private step(delta: number): void {
    if (!this.hits.length) return;
    this.matchIndex = (this.matchIndex + delta + this.hits.length) % this.hits.length;
    this.pendingScroll = 'mark[data-current]';
  }

  private moveFocus(index: number): void {
    this.focusIndex = Math.max(0, Math.min(this.rows.length - 1, index));
    this.pendingScroll = `[data-index="${this.focusIndex}"] button`;
    void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>(`[data-index="${this.focusIndex}"] button`)?.focus());
  }

  private onGridKey(event: KeyboardEvent): void {
    const from = this.focusIndex;
    const moves: Record<string, number> = { ArrowDown: from + 1, ArrowUp: from - 1, PageDown: from + 10, PageUp: from - 10, Home: 0, End: this.rows.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      const to = Math.max(0, Math.min(this.rows.length - 1, moves[event.key]!));
      if (event.shiftKey) this.select(this.range?.anchor ?? from, to);
      this.moveFocus(to);
    } else if (event.key === ' ') {
      event.preventDefault();
      this.select(from, from);
    } else if (event.key === 'Escape' && this.range) {
      event.preventDefault();
      this.range = undefined;
    }
  }

  private onPointerUp(event: PointerEvent): void {
    if ((event.target as Element).closest?.('button')) return;
    const root = this.renderRoot as ShadowRoot & { getSelection?: () => Selection | null };
    const selection = root.getSelection?.() ?? document.getSelection();
    const indexOf = (node: Node | null | undefined) => Number((node instanceof Element ? node : node?.parentElement)?.closest('[data-index]')?.getAttribute('data-index') ?? NaN);
    const anchor = indexOf(selection?.anchorNode);
    const focus = indexOf(selection?.focusNode);
    if (selection && !selection.isCollapsed && Number.isInteger(anchor) && Number.isInteger(focus)) {
      this.select(anchor, focus, selection.toString());
      return;
    }
    const row = indexOf(event.target as Node);
    if (Number.isInteger(row)) this.seek(row);
  }

  private runAction(action: TranscriptAction): void {
    if (this.range) this.emit('aui-transcript-viewer-action-requested', { actionId: action.id, ...selectionDetail(this.rows, this.range.anchor, this.range.focus, this.range.text) });
  }

  private renderText(turn: TranscriptTurn, index: number): TemplateResult | string {
    const needle = this.query.trim().length;
    const hits = needle ? this.hits.filter(([at]) => at === index) : [];
    if (!hits.length) return turn.text;
    const current = this.hits[this.matchIndex];
    let cursor = 0;
    const parts: (TemplateResult | string)[] = [];
    for (const hit of hits) {
      parts.push(turn.text.slice(cursor, hit[1]));
      parts.push(html`<mark part="match" ?data-current=${hit === current}>${turn.text.slice(hit[1], hit[1] + needle)}</mark>`);
      cursor = hit[1] + needle;
    }
    parts.push(turn.text.slice(cursor));
    return html`<span>${parts}</span>`;
  }

  private renderTurn(turn: TranscriptTurn, index: number, lo: number, hi: number): TemplateResult {
    const current = index === this.active;
    const newSpeaker = index === 0 || this.rows[index - 1]!.speaker !== turn.speaker;
    const time = formatOffset(turn.start);
    return html`<div role="row" class="turn" part="turn" data-index=${index} aria-rowindex=${index + 1}
        aria-selected=${index >= lo && index <= hi ? 'true' : 'false'} aria-current=${current ? 'true' : nothing} ?data-current=${current}>
      <div role="gridcell" class="who">${newSpeaker ? html`<aui-avatar name=${turn.speaker} image-url=${turn.speakerImageUrl ?? nothing} size="sm" state="ready"></aui-avatar>` : nothing}</div>
      <div role="gridcell" class="body">
        <div class="head">${newSpeaker ? html`<span class="speaker" part="speaker">${turn.speaker}</span>` : nothing}
          <button type="button" class="time" part="time" tabindex=${index === this.focusIndex ? 0 : -1} ?disabled=${this.disabled}
            aria-label=${this.t('seek', 'Play from {time}, {speaker}', { time, speaker: turn.speaker })}
            @focus=${() => { this.focusIndex = index; }}
            @click=${() => { this.focusIndex = index; this.seek(index); }}>${time}</button></div>
        <p class="said" part="text">${this.renderText(turn, index)}</p>
      </div>
    </div>`;
  }

  private renderTranscript(kind: SurfaceState): TemplateResult {
    const count = this.hits.length;
    const lo = this.range ? Math.min(this.range.anchor, this.range.focus) : -1;
    const hi = this.range ? Math.max(this.range.anchor, this.range.focus) : -2;
    const notice = kind === 'offline' ? STATE_COPY.offline : undefined;
    return html`<section class="root" part="root" aria-label=${this.label} aria-busy=${kind === 'loading' || kind === 'streaming' ? 'true' : nothing}>
      <div class="bar" part="search">
        <input type="search" class="search" aria-label=${this.t('search', 'Search transcript')} placeholder=${this.t('search', 'Search transcript')}
          aria-describedby="match-count" .value=${this.query} ?disabled=${this.disabled}
          @input=${(event: Event) => { this.query = (event.target as HTMLInputElement).value; this.matchIndex = 0; this.pendingScroll = 'mark[data-current]'; }}
          @keydown=${(event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); this.step(event.shiftKey ? -1 : 1); } }}>
        <span id="match-count" class="count" part="match-count">${this.query.trim() ? (count ? this.t('matchOf', '{current} of {count}', { current: this.matchIndex + 1, count }) : this.t('noMatch', 'No matches')) : ''}</span>
        <button type="button" part="match-previous" ?disabled=${!count} @click=${() => this.step(-1)}>${this.t('previous', 'Previous')}</button>
        <button type="button" part="match-next" ?disabled=${!count} @click=${() => this.step(1)}>${this.t('next', 'Next')}</button>
        ${notice ? html`<span class="state notice" part="state" data-kind=${kind}>${stateMark(kind)}<span>${this.t(`state.${kind}.title`, notice.title)}</span></span>` : nothing}
      </div>
      ${this.actions.length ? html`<div class="actions" part="actions" role="group" aria-label=${this.t('selectionActions', 'Selected passage')}>
        <span class="count">${!this.range ? this.t('noneSelected', 'Select a passage to act on it') : hi === lo ? this.t('oneSelected', '1 turn selected') : this.t('selected', '{count} turns selected', { count: hi - lo + 1 })}</span>
        ${this.actions.map((action) => html`<button type="button" part="action" ?disabled=${this.blocked || !this.range} @click=${() => this.runAction(action)}>${action.label}</button>`)}
        <button type="button" part="clear-selection" ?disabled=${!this.range} @click=${() => { this.range = undefined; this.moveFocus(this.focusIndex); }}>${this.t('clear', 'Clear selection')}</button>
      </div>` : nothing}
      <div role="grid" class="turns" part="turns" aria-label=${this.label} aria-rowcount=${this.rows.length} aria-multiselectable="true"
        @keydown=${this.onGridKey} @pointerup=${this.onPointerUp}>
        ${this.rows.map((turn, index) => this.renderTurn(turn, index, lo, hi))}
      </div>
    </section>`;
  }

  /** Speaker marks beside lines of speech. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderTranscript('ready');
  }

  /**
   * Loading and streaming keep the ready layout's box and lay the state notice
   * over it, so arriving data never reflows the page. Offline keeps content
   * with an inline stale notice.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (kind === 'loading' || kind === 'streaming') return this.renderSurface(this.renderStateView(kind));
    return this.renderSurface(this.rows.length && kind !== 'error' && kind !== 'empty' ? this.renderTranscript(kind) : this.renderStateBlock(kind));
  }
}

const SAMPLE_TURNS: TranscriptTurn[] = [
  { id: 't1', speaker: 'Avery Chen', start: 0, end: 14, text: 'Thanks for joining. The goal today is to agree the renewal terms.' },
  { id: 't2', speaker: 'Jordan Patel', start: 14, end: 31, text: 'Usage is up forty percent since the last renewal, mostly in the support team.' },
  { id: 't3', speaker: 'Jordan Patel', start: 31, end: 45, text: 'I can send the breakdown by team after this call.' },
  { id: 't4', speaker: 'Sam Rivera', start: 45, end: 62, text: 'Please do. We should confirm who holds the budget before we send pricing.' },
];

export const TranscriptViewerEntry = defineComponent({
  name: 'TranscriptViewer',
  tagName: 'aui-transcript-viewer',
  description:
    'Show a meeting transcript as speaker turns with avatars and timestamps. Highlight the turn playing at currentTime, search inside the transcript with next and previous match, and let a person select a passage and apply a host action such as Create task. ' +
    'The host owns the media: seeking, selecting and actions are requests only. Send turns ordered by start time with unique ids.',
  props: z.object({
    label: z.string().describe('Accessible name for the transcript, e.g. the meeting title.'),
    turns: z.array(turnSchema).max(20_000).describe('Turns ordered by start time. ids unique; start never decreases.'),
    currentTime: z.number().optional().describe('Host playback position in seconds. Omit or pass -1 when nothing is playing.'),
    actions: z.array(actionSchema).max(6).optional().describe('Host actions offered for a selected passage.'),
    query: limitedText().max(200).optional().describe('Search term to open the transcript with, e.g. from a search result.'),
    followPlayback: z.boolean().optional().describe('Scroll the playing turn into view as currentTime moves.'),
    disabled: z.boolean().optional().describe('Make seek, selection and action controls inert.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Loading and streaming keep the transcript box under a state notice; offline keeps known turns readable.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'turns', kind: 'json' }, { name: 'currentTime', kind: 'number' },
    { name: 'actions', kind: 'json' }, { name: 'query', kind: 'string' }, { name: 'followPlayback', kind: 'boolean' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    SeekRequested: {
      browserName: 'aui-transcript-viewer-seek-requested',
      description: 'Ask the host to move playback to the start of a turn.',
      detail: z.object({
        seconds: z.number().describe('Seconds from the start of the media.'),
        turnId: z.string().describe('The turn the person chose.'),
      }),
    },
    SelectionChanged: {
      browserName: 'aui-transcript-viewer-selection-changed',
      description: 'Report the passage a person selected.',
      detail: z.object({
        turnIds: z.array(z.string()).describe('Ids of every turn the selection touches, in order.'),
        text: z.string().describe('The selected words, at most 4096 characters.'),
        start: z.number().describe('Seconds where the first selected turn starts.'),
        end: z.number().describe('Seconds where the last selected turn ends.'),
      }),
    },
    ActionRequested: {
      browserName: 'aui-transcript-viewer-action-requested',
      description: 'Ask the host to apply one of its actions to the selected passage.',
      detail: z.object({
        actionId: z.string().describe('The host action chosen.'),
        turnIds: z.array(z.string()).describe('Ids of every selected turn, in order.'),
        text: z.string().describe('The selected words, at most 4096 characters.'),
        start: z.number().describe('Seconds where the first selected turn starts.'),
        end: z.number().describe('Seconds where the last selected turn ends.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'search', 'match-count', 'match-previous', 'match-next', 'match', 'actions', 'action', 'clear-selection', 'turns', 'turn', 'speaker', 'time', 'text', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { label: 'Northwind renewal review', turns: SAMPLE_TURNS, currentTime: 20, actions: [{ id: 'create-task', label: 'Create task' }], query: 'budget', followPlayback: false, disabled: false, state: 'ready' } },
  render: ({ props, dispatch }) => html`<aui-transcript-viewer label=${String(props.label ?? '')} .turns=${props.turns ?? []} current-time=${Number(props.currentTime ?? -1)}
    .actions=${props.actions ?? []} query=${String(props.query ?? '')} ?follow-playback=${props.followPlayback === true} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')}
    @aui-transcript-viewer-seek-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    @aui-transcript-viewer-selection-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    @aui-transcript-viewer-action-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-transcript-viewer>`,
});

registerComponent(TranscriptViewerEntry);
