import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { StateCopy, SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './timeline.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this activity' },
  streaming: {
    title: 'New activity is still arriving',
    detail: 'The newest event appears at the top as it is received.',
  },
  empty: {
    title: 'Nothing has happened here yet',
    detail: 'There are no recorded events to show.',
    action: 'Start the work',
  },
  error: {
    title: 'Could not show this activity',
    detail: 'An event was missing its identity, time, or description.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last activity received',
    detail: 'The connection dropped, so newer events may not be here yet.',
    action: 'Reconnect',
  },
  ready: { title: 'Activity' },
} as const satisfies SurfaceStateCopy;

function stateMessage(target: Node, kind: SurfaceState): StateCopy {
  const context = getLocaleContext(target);
  const copy = STATE_COPY[kind];
  return {
    title: formatMessage(context, `timeline.state.${kind}.title`, copy.title),
    ...('detail' in copy
      ? { detail: formatMessage(context, `timeline.state.${kind}.detail`, copy.detail) }
      : {}),
    ...('action' in copy
      ? { action: formatMessage(context, `timeline.state.${kind}.action`, copy.action) }
      : {}),
  };
}

/** Meaningful roles for one recorded event. They are never colour names. */
export const TIMELINE_TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const;
export const TIMELINE_ORDERS = ['newest-first', 'oldest-first'] as const;

export type TimelineTone = (typeof TIMELINE_TONES)[number];
export type TimelineOrder = (typeof TIMELINE_ORDERS)[number];

const DEFAULT_WINDOW_SIZE = 50;
const MAX_WINDOW_SIZE = 200;
const ANNOUNCEMENT_IDENTITY_LIMIT = MAX_WINDOW_SIZE;

const entrySchema = z.object({
  id: z.string().describe('Stable event identity. It distinguishes one streamed event from a repaint.'),
  title: z.string().describe('What happened, in a person\'s words. This is the primary signal.'),
  at: z.string().describe('A person-visible time or duration, e.g. "2 minutes ago" or "09:42".'),
  actor: z.string().optional().describe('Who or what caused it, when that adds useful context.'),
  detail: z.string().optional().describe('Supporting explanation, not a raw trace or opaque identifier.'),
  tone: z
    .enum(TIMELINE_TONES)
    .optional()
    .describe('A secondary visual role: neutral, info, success, warning, or danger. Defaults to neutral.'),
});

/** One event in the order the host wants people to read it. */
export type TimelineEntry = z.infer<typeof entrySchema>;

const TONE_MARK: Record<TimelineTone, string> = {
  neutral: '•',
  info: 'i',
  success: '✓',
  warning: '!',
  danger: '✕',
};

function toneOf(entry: TimelineEntry): TimelineTone {
  return entry.tone && TIMELINE_TONES.includes(entry.tone) ? entry.tone : 'neutral';
}

function isEntry(entry: TimelineEntry): boolean {
  return (
    typeof entry.id === 'string' &&
    entry.id.trim() !== '' &&
    typeof entry.title === 'string' &&
    entry.title.trim() !== '' &&
    typeof entry.at === 'string' &&
    entry.at.trim() !== ''
  );
}

function isTimelineOrder(value: string): value is TimelineOrder {
  return TIMELINE_ORDERS.includes(value as TimelineOrder);
}

function newestWindow(
  entries: readonly TimelineEntry[],
  order: TimelineOrder,
  size: number,
): readonly TimelineEntry[] {
  return order === 'newest-first'
    ? entries.slice(0, size)
    : entries.slice(Math.max(entries.length - size, 0));
}

/**
 * A chronological record of what happened, when it happened, and who or what
 * caused it. Entries are display-only: a history may explain a decision, but
 * it never makes one. Hosts own filtering, navigation, retention, and every
 * action connected to an event.
 *
 * The host supplies entries in reading order. For live agent work that is
 * normally newest-first, so a streaming event lands at the head without
 * moving a reader away from the event they were inspecting. While `state` is
 * `streaming`, one new event is announced politely by its words, not merely by
 * the coloured marker; historical entries present on first render are never
 * announced as a page-sized status update.
 *
 * Takes data and tokens only — no transport, host handle, or protocol
 * vocabulary (P1).
 */
@customElement('aui-timeline')
export class Timeline extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What this chronological record is about, e.g. "Briefing activity". */
  @property({ type: String }) accessor label = '';

  /** Events in the exact order they should be read, normally newest-first. */
  @property({ type: Array }) accessor entries: readonly TimelineEntry[] = [];

  /** Whether the host supplies newest or oldest activity first. */
  @property({ type: String }) accessor order: TimelineOrder = 'newest-first';

  /** Maximum recent events rendered at once. The complete array remains host-owned. */
  @property({ type: Number, attribute: 'window-size' }) accessor windowSize = DEFAULT_WINDOW_SIZE;

  @state() private accessor announcement = '';

  private hasRenderedOnce = false;
  private readonly seenIds = new Set<string>();
  private get visibleEntries(): readonly TimelineEntry[] {
    return newestWindow(this.entries, this.order, this.windowSize);
  }

  private get omittedCount(): number {
    return Math.max(this.entries.length - this.visibleEntries.length, 0);
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (
      this.label.trim() === '' ||
      !isTimelineOrder(this.order) ||
      !Number.isInteger(this.windowSize) ||
      this.windowSize < 1 ||
      this.windowSize > MAX_WINDOW_SIZE
    ) {
      return 'error';
    }

    const ids = new Set<string>();
    for (const entry of this.entries) {
      if (!isEntry(entry) || ids.has(entry.id)) return 'error';
      ids.add(entry.id);
    }

    // A ready, empty timeline is a useful state with a specific recovery
    // message. Streaming and offline are different: they may legitimately
    // have no history yet, or no recovered history at all.
    if (supplied === 'ready' && this.entries.length === 0) return 'empty';
    return supplied;
  }

  protected override firstUpdated(): void {
    // Initial history is context, not a live update. Announcing a full activity
    // log on mount makes a screen reader user wait through old news before the
    // task they came to do.
    this.syncSeenIds(false);
    this.hasRenderedOnce = true;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!this.hasRenderedOnce || (!changed.has('entries') && !changed.has('order'))) return;

    this.syncSeenIds(changed.has('entries') && this.stateKind === 'streaming');
  }

  private syncSeenIds(announce: boolean): void {
    // Retain identities only around the live edge. This bounds long-running
    // streams without retaining event content or taking ownership of history.
    const tracked = newestWindow(this.entries, this.order, ANNOUNCEMENT_IDENTITY_LIMIT).filter(
      (entry) => isEntry(entry),
    );
    const additions = announce ? tracked.filter((entry) => !this.seenIds.has(entry.id)) : [];
    this.seenIds.clear();
    for (const entry of tracked) this.seenIds.add(entry.id);

    // Streaming is the explicit opt-in to live narration. A normal ready-state
    // history refresh must not interrupt someone who is reading a different
    // part of the page, even when it inserts an entry at the head.
    if (announce && additions.length > 0) {
      const context = getLocaleContext(this);
      this.announcement = additions
        .map((entry) => entry.actor
          ? formatMessage(
              context,
              'timeline.announcement.newWithActor',
              'New activity: {title} by {actor}, {at}.',
              { title: entry.title, actor: entry.actor, at: entry.at },
            )
          : formatMessage(
              context,
              'timeline.announcement.new',
              'New activity: {title}, {at}.',
              { title: entry.title, at: entry.at },
            ))
        .join(' ');
    }
  }

  private renderOmission(): TemplateResult {
    const noun = this.omittedCount === 1 ? 'activity is' : 'activities are';
    return html`
      <p
        class="omission"
        id="timeline-omission"
        part="omission"
        ?hidden=${this.omittedCount === 0}
      >
        ${this.omittedCount > 0
          ? `${this.omittedCount} earlier ${noun} outside this view.`
          : nothing}
      </p>
    `;
  }

  private renderEntry(entry: TimelineEntry): TemplateResult {
    const tone = toneOf(entry);
    return html`
      <li class="entry" part="entry" data-tone=${tone}>
        <span class="rail" aria-hidden="true">
          <span class="marker" part="marker">${TONE_MARK[tone]}</span>
        </span>
        <div class="content" part="content">
          <div class="head">
            <span class="title" part="title">${entry.title}</span>
            <time class="time" part="time">${entry.at}</time>
          </div>
          ${entry.actor ? html`<span class="actor" part="actor">${entry.actor}</span>` : nothing}
          ${entry.detail ? html`<span class="detail" part="detail">${entry.detail}</span>` : nothing}
        </div>
      </li>
    `;
  }

  private renderTimeline(kind: SurfaceState = 'ready'): TemplateResult {
    const copy = stateMessage(this, kind);
    const hasTimelineNotice = kind === 'loading' || kind === 'streaming' || kind === 'offline';
    const omission = this.renderOmission();
    return html`
      <section class="root" part="root" aria-label=${this.label}>
        <div class="label" part="label">
          <span class="label-text">${this.label}</span>
          ${hasTimelineNotice
            ? html`
                <span
                  class="state state-notice"
                  part="state"
                  data-kind=${kind}
                  aria-label=${`${copy.title}${copy.detail ? `. ${copy.detail}` : ''}`}
                >${stateMark(kind)}
                  <span class="notice-title">${copy.title}</span>
                  ${copy.detail ? html`<span class="notice-detail">${copy.detail}</span>` : nothing}
                </span>
              `
            : nothing}
        </div>
        ${this.order === 'oldest-first' ? omission : nothing}
        <ol
          class="entries"
          part="entries"
          data-order=${this.order}
          aria-describedby=${this.omittedCount > 0 ? 'timeline-omission' : nothing}
        >
          ${this.visibleEntries.map((entry) => this.renderEntry(entry))}
        </ol>
        ${this.order === 'newest-first' ? omission : nothing}
        <span class="announcement" role="status" aria-atomic="true">${this.announcement}</span>
      </section>
    `;
  }

  /**
   * Three entries, each a marker beside its content.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderTimeline();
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
    // A stream and an offline history retain the events a person can still
    // inspect. Hiding the last known activity turns an honest warning into a
    // blank record and makes a short disconnection look like "nothing happened".
    if (
      this.entries.length > 0 &&
      (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')
    ) {
      return this.renderSurface(this.renderTimeline(kind));
    }
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

export const TimelineEntryDefinition = defineComponent({
  name: 'Timeline',
  tagName: 'aui-timeline',
  description:
    'Show a read-only chronological record of what happened, when, and who or what caused it. ' +
    'Send entries in the exact order a person should read them — normally newest-first for live ' +
    'agent work, so the newest event appears at the top. Every entry needs stable id, title, and ' +
    'at values. Make title say the event in words; tone is only a secondary visual signal. Use ' +
    'state "streaming" while events are arriving: new entries are announced politely one at a ' +
    'time, while initial history is not. Rendering stays at the newest bounded window and names ' +
    'how much earlier history remains outside the view. It is display-only and emits no actions.',
  props: z.object({
    label: z.string().describe('What this activity record is about, e.g. "Briefing activity".'),
    entries: z
      .array(entrySchema)
      .describe('Events in exact reading order, normally newest-first. ids must be unique and non-empty.'),
    order: z
      .enum(TIMELINE_ORDERS)
      .optional()
      .describe('Host order: newest-first prepends live events; oldest-first appends them.'),
    windowSize: wholeNumber()
      .min(1)
      .max(MAX_WINDOW_SIZE)
      .optional()
      .describe('Maximum recent events rendered at once. Omitted earlier history remains in entries.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Streaming retains prior events and announces each new one politely.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'entries', kind: 'json' },
    { name: 'order', kind: 'string' },
    { name: 'windowSize', kind: 'number' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'label', 'entries', 'entry', 'marker', 'content', 'title', 'time', 'actor', 'detail', 'omission', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Briefing activity',
      entries: [
        {
          id: 'briefing-ready',
          title: 'Briefing draft is ready to review',
          at: '2 minutes ago',
          actor: 'Research assistant',
          detail: 'Three source conflicts are called out before the recommendation.',
          tone: 'success',
        },
        {
          id: 'source-added',
          title: 'Quarterly board pack was added',
          at: '8 minutes ago',
          actor: 'Northwind workspace',
          tone: 'info',
        },
        {
          id: 'scope-note',
          title: 'Two archived records were excluded',
          at: '11 minutes ago',
          detail: 'They are outside the requested quarter.',
          tone: 'warning',
        },
      ],
      order: 'newest-first',
      windowSize: DEFAULT_WINDOW_SIZE,
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-timeline
      label=${String(props.label ?? '')}
      .entries=${(props.entries as TimelineEntry[]) ?? []}
      order=${String(props.order ?? 'newest-first')}
      window-size=${Number(props.windowSize ?? DEFAULT_WINDOW_SIZE)}
      state=${String(props.state ?? 'ready')}
    ></aui-timeline>
  `,
});

registerComponent(TimelineEntryDefinition);
