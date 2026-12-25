import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { StateCopy, SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import styles from './transcript.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this conversation' },
  streaming: {
    title: 'Response in progress',
    detail: 'The current message may still change.',
  },
  empty: {
    title: 'No messages yet',
    detail: 'This conversation has not started.',
    action: 'Start a conversation',
  },
  error: {
    title: 'Could not show this conversation',
    detail: 'A message was missing its identity, speaker, time, or text.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing messages received so far',
    detail: 'The connection dropped, so the conversation may be incomplete.',
    action: 'Reconnect',
  },
  ready: { title: 'Conversation' },
} as const satisfies SurfaceStateCopy;

export const TRANSCRIPT_SPEAKERS = ['user', 'agent', 'system'] as const;
export const TRANSCRIPT_STATUSES = ['sending', 'streaming', 'complete', 'error'] as const;

export type TranscriptSpeaker = (typeof TRANSCRIPT_SPEAKERS)[number];
export type TranscriptStatus = (typeof TRANSCRIPT_STATUSES)[number];

export const TRANSCRIPT_RENDER_LIMIT = 100;
export const TRANSCRIPT_ENTRY_LIMIT = 1_000;
export const TRANSCRIPT_CONTENT_LIMIT = 65_536;
export const TRANSCRIPT_ANNOUNCEMENT_LIMIT = 120;

const entrySchema = z.object({
  id: z.string().describe('Stable identity for this turn; ids must be unique and non-empty.'),
  speaker: z.enum(TRANSCRIPT_SPEAKERS).describe('Semantic speaker role: user, agent, or system.'),
  content: limitedText()
    .min(1)
    .max(TRANSCRIPT_CONTENT_LIMIT)
    .describe(`Human-readable message rendered as inert plain text, never HTML or Markdown. Maximum ${TRANSCRIPT_CONTENT_LIMIT} characters.`),
  at: z.string().describe('Person-visible time or duration, e.g. "09:42" or "just now".'),
  speakerLabel: z.string().optional().describe('Optional display name without changing the semantic speaker role.'),
  status: z.enum(TRANSCRIPT_STATUSES).optional().describe('Delivery state: sending, streaming, complete, or error. Defaults to complete.'),
});

/** One human-readable turn. Content is inert plain text, never rich markup. */
export type TranscriptEntry = z.infer<typeof entrySchema>;

const SPEAKER_LABEL: Record<TranscriptSpeaker, string> = {
  user: 'You',
  agent: 'Agent',
  system: 'System',
};

const STATUS_LABEL: Record<TranscriptStatus, string> = {
  sending: 'Sending',
  streaming: 'Responding',
  complete: 'Complete',
  error: 'Not delivered',
};

function stateMessage(target: Node, kind: SurfaceState): StateCopy {
  const context = getLocaleContext(target);
  const copy = STATE_COPY[kind];
  return {
    title: formatMessage(context, `transcript.state.${kind}.title`, copy.title),
    ...('detail' in copy
      ? { detail: formatMessage(context, `transcript.state.${kind}.detail`, copy.detail) }
      : {}),
    ...('action' in copy
      ? { action: formatMessage(context, `transcript.state.${kind}.action`, copy.action) }
      : {}),
  };
}

function speakerMessage(context: LocaleContext, speaker: TranscriptSpeaker): string {
  return formatMessage(context, `transcript.speaker.${speaker}`, SPEAKER_LABEL[speaker]);
}

function statusMessage(context: LocaleContext, status: TranscriptStatus): string {
  return formatMessage(context, `transcript.status.${status}`, STATUS_LABEL[status]);
}

function statusOf(entry: TranscriptEntry): TranscriptStatus {
  return entry.status && TRANSCRIPT_STATUSES.includes(entry.status) ? entry.status : 'complete';
}

function isEntry(value: unknown): value is TranscriptEntry {
  if (value === null || typeof value !== 'object') return false;
  const entry = value as Partial<TranscriptEntry>;
  return (
    typeof entry.id === 'string' &&
    entry.id.trim() !== '' &&
    typeof entry.speaker === 'string' &&
    TRANSCRIPT_SPEAKERS.includes(entry.speaker as TranscriptSpeaker) &&
    typeof entry.content === 'string' &&
    entry.content.trim() !== '' &&
    entry.content.length <= TRANSCRIPT_CONTENT_LIMIT &&
    typeof entry.at === 'string' &&
    entry.at.trim() !== '' &&
    (entry.speakerLabel === undefined || typeof entry.speakerLabel === 'string') &&
    (!entry.status || TRANSCRIPT_STATUSES.includes(entry.status as TranscriptStatus))
  );
}

function currentStreamingEntry(entries: unknown): TranscriptEntry | undefined {
  if (!Array.isArray(entries) || entries.length > TRANSCRIPT_ENTRY_LIMIT) return undefined;
  return entries.find((entry: unknown): entry is TranscriptEntry =>
    isEntry(entry) && statusOf(entry) === 'streaming');
}

function visibleEntryWindow(entries: readonly TranscriptEntry[]): readonly TranscriptEntry[] {
  return entries.length > TRANSCRIPT_RENDER_LIMIT
    ? entries.slice(entries.length - TRANSCRIPT_RENDER_LIMIT)
    : entries;
}

function boundedAnnouncement(full: string): string {
  if (full.length <= TRANSCRIPT_ANNOUNCEMENT_LIMIT) return full;

  return `${full.slice(0, TRANSCRIPT_ANNOUNCEMENT_LIMIT - 1).trimEnd()}…`;
}

/**
 * A durable, read-only conversation record for user, agent, and system turns.
 * Hosts own transport, persistence, retry, and composition. The surface takes
 * plain strings only: it never accepts HTML, Markdown ASTs, protocol events,
 * tool payloads, or private model reasoning.
 */
@customElement('aui-transcript')
export class Transcript extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name for the conversation record. */
  @property({ type: String }) accessor label = '';

  /** Turns in the exact reading order supplied by the host, normally oldest-first. */
  @property({ type: Array }) accessor entries: readonly TranscriptEntry[] = [];

  @state() private accessor announcement = '';

  private hasRenderedOnce = false;
  private announcedStreamingId = '';
  private announcedStreamingText = '';
  private get visibleEntries(): readonly TranscriptEntry[] {
    return visibleEntryWindow(this.entries);
  }

  private get omittedCount(): number {
    return Math.max(this.entries.length - this.visibleEntries.length, 0);
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.label !== 'string' || this.label.trim() === '') return 'error';
    if (!Array.isArray(this.entries)) return 'error';
    if (this.entries.length > TRANSCRIPT_ENTRY_LIMIT) return 'error';

    const ids = new Set<string>();
    let streamingCount = 0;
    for (const entry of this.entries) {
      if (!isEntry(entry) || ids.has(entry.id)) return 'error';
      ids.add(entry.id);
      if (statusOf(entry) === 'streaming') streamingCount += 1;
    }
    if (streamingCount > 1) return 'error';
    if (supplied === 'ready' && this.entries.length === 0) return 'empty';
    return supplied;
  }

  protected override firstUpdated(): void {
    const current = currentStreamingEntry(this.entries);
    this.announcedStreamingId = current?.id ?? '';
    this.announcedStreamingText = current?.content ?? '';
    this.hasRenderedOnce = true;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!this.hasRenderedOnce || (!changed.has('entries') && !changed.has('state'))) return;
    const current = currentStreamingEntry(this.entries);
    const previousId = this.announcedStreamingId;
    const previousText = this.announcedStreamingText;
    this.announcedStreamingId = current?.id ?? '';
    this.announcedStreamingText = current?.content ?? '';

    if (this.stateKind !== 'streaming' || !changed.has('entries')) {
      this.announcement = '';
      return;
    }
    if (!current) {
      this.announcement = '';
      return;
    }
    if (current.id === previousId && current.content === previousText) {
      this.announcement = '';
      return;
    }

    const appended = current.id === previousId && current.content.startsWith(previousText)
      ? current.content.slice(previousText.length).trimStart()
      : current.content;
    const context = getLocaleContext(this);
    const speaker = current.speakerLabel?.trim() || speakerMessage(context, current.speaker);
    this.announcement = appended
      ? boundedAnnouncement(formatMessage(
          context,
          'transcript.announcement.streamingTurn',
          '{speaker}: {content}',
          { speaker, content: appended },
        ))
      : '';
  }

  private renderOmission(): TemplateResult {
    const noun = this.omittedCount === 1 ? 'message is' : 'messages are';
    return html`
      <p
        class="omission"
        id="transcript-omission"
        part="omission"
        ?hidden=${this.omittedCount === 0}
      >
        ${this.omittedCount > 0
          ? `${this.omittedCount} earlier ${noun} outside this view.`
          : nothing}
      </p>
    `;
  }

  private renderEntry(entry: TranscriptEntry, kind: SurfaceState): TemplateResult {
    const status = statusOf(entry);
    const context = getLocaleContext(this);
    const speaker = entry.speakerLabel?.trim() || speakerMessage(context, entry.speaker);
    // The caret sits at the END of the turn that is still being written, not
    // beside the label: what a reader is watching is the last character, and a
    // live mark anywhere else leaves the growing edge of the text unmarked.
    // Always emitted and hidden otherwise, for the reason the trailing
    // `.state-stale` in `stateBody` is: a template that ENDS in a binding is
    // the position happy-dom mis-parses.
    const growing = kind === 'streaming' && status === 'streaming';
    return html`
      <li class="entry" part="entry" data-speaker=${entry.speaker} data-status=${status}>
        <div class="meta" part="meta">
          <span class="speaker" part="speaker">${speaker}</span>
          <time class="time" part="time">${entry.at}</time>
          <span class="status" part="status" data-status=${status}>${statusMessage(context, status)}</span>
        </div>
        <p class="content" part="content">${entry.content}<span
            class="caret"
            aria-hidden="true"
            ?hidden=${!growing}
          ></span></p>
      </li>
    `;
  }

  private renderNotice(kind: SurfaceState): TemplateResult | typeof nothing {
    if (kind !== 'loading' && kind !== 'streaming' && kind !== 'offline') return nothing;
    const copy = stateMessage(this, kind);
    return html`
      <span
        class="state state-notice"
        part="state"
        data-kind=${kind}
        aria-label=${`${copy.title}${copy.detail ? `. ${copy.detail}` : ''}`}
      >${stateMark(kind)}
        <span class="notice-title">${copy.title}</span>
        ${copy.detail ? html`<span class="notice-detail">${copy.detail}</span>` : nothing}
      </span>
    `;
  }

  private renderTranscript(kind: SurfaceState = 'ready'): TemplateResult {
    return html`
      <section class="root" part="root" aria-labelledby="transcript-label" aria-busy=${kind === 'streaming' ? 'true' : nothing}>
        <div class="heading" part="heading">
          <h2 id="transcript-label" class="label" part="label">${this.label}</h2>
          ${this.renderNotice(kind)}
        </div>
        ${this.renderOmission()}
        <div class="log" role="log" aria-labelledby="transcript-label" aria-live="off">
          <ol
            class="entries"
            part="entries"
            aria-describedby=${this.omittedCount > 0 ? 'transcript-omission' : nothing}
          >
            ${repeat(this.visibleEntries, (entry) => entry.id, (entry) => this.renderEntry(entry, kind))}
          </ol>
        </div>
        <span class="announcement" role="status" aria-live="polite" aria-atomic="true">${this.announcement}</span>
      </section>
    `;
  }

  /**
   * Three entries, each a speaker beside what they said.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderTranscript();
  }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const copy = stateMessage(this, kind);
    return html`
      <div class="state" part="state" data-kind=${kind}>
        ${this.renderStateBody(
          kind,
          copy.title,
          copy.detail !== undefined ? copy.detail : undefined,
          copy.action !== undefined ? copy.action : undefined,
        )}
      </div>
    `;
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (Array.isArray(this.entries) && this.entries.length > 0 && (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')) {
      return this.renderSurface(this.renderTranscript(kind));
    }
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

export const TranscriptEntryDefinition = defineComponent({
  name: 'Transcript',
  tagName: 'aui-transcript',
  description:
    'Show a read-only conversation transcript in host-supplied reading order, normally oldest-first. ' +
    'Each turn needs a stable id, semantic user/agent/system speaker, human-visible time, and plain-text content. ' +
    'Use status for sending, streaming, complete, or failed delivery. At most one turn may be streaming; while ' +
    'the surface state is streaming, bounded excerpts of only newly appended text are announced politely. Rendering retains the ' +
    'newest bounded window and names how much earlier history is omitted without changing the host array. Never pass HTML, Markdown ' +
    'syntax trees, protocol events, tool payloads, secrets, or private reasoning.',
  whenToUse:
    'Show a conversation back as a read-only record in host reading order: stable ids, ' +
    'user/agent/system speakers, human-visible times, plain text, and at most one streaming turn.',
  doNotUse:
    'Do not compose into it — it takes no input. Do not pass HTML, Markdown syntax trees, protocol ' +
    'events, tool payloads, secrets or private reasoning through it.',
  alternatives: ['PromptComposer', 'StreamingText', 'ActivityLine'],
  props: z.object({
    label: z.string().describe('Accessible name for the conversation record, e.g. "Planning conversation".'),
    entries: z
      .array(entrySchema)
      .max(TRANSCRIPT_ENTRY_LIMIT)
      .describe(`Conversation turns in exact reading order, normally oldest-first. At most one may be streaming; maximum ${TRANSCRIPT_ENTRY_LIMIT} turns.`),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Loading, streaming, and offline retain all known turns.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'entries', kind: 'json' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'heading', 'label', 'entries', 'entry', 'meta', 'speaker', 'time', 'status', 'content', 'omission', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Renewal planning conversation',
      entries: [
        { id: 'request', speaker: 'user', content: 'Summarize the renewal risks for Northwind.', at: '9:41 AM', status: 'complete' },
        { id: 'scope', speaker: 'system', content: 'Analysis is limited to approved account records.', at: '9:41 AM', status: 'complete' },
        { id: 'answer', speaker: 'agent', speakerLabel: 'Renewal assistant', content: 'Adoption is healthy, but two onboarding milestones are more than 30 days late.', at: '9:42 AM', status: 'complete' },
      ],
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-transcript
      label=${String(props.label ?? '')}
      .entries=${(props.entries as TranscriptEntry[]) ?? []}
      state=${String(props.state ?? 'ready')}
    ></aui-transcript>
  `,
});

registerComponent(TranscriptEntryDefinition);
