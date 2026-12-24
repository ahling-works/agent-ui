import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { instant, limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, stateMark, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import '@ahling_dev/agent-ui-core/components/status-pill';
import styles from './decision-log.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading decisions' },
  streaming: { title: 'Decisions are still arriving', detail: 'New decisions appear in their group as they are found.' },
  empty: { title: 'No decisions recorded', detail: 'Nothing was proposed or agreed in these meetings.', action: 'Choose other meetings' },
  error: { title: 'Could not show these decisions', detail: 'The log has no label, an unknown grouping or time zone, a decision missing its words, time, status or meeting, or repeated ids.', action: 'Retry' },
  offline: { title: 'Showing the last decisions received', detail: 'Reconnect to see anything decided since.', action: 'Reconnect' },
  ready: { title: 'Decisions' },
} as const satisfies SurfaceStateCopy;

export const DECISION_STATUSES = ['proposed', 'agreed', 'superseded'] as const;
export const DECISION_GROUPINGS = ['date', 'meeting'] as const;
export type DecisionStatus = (typeof DECISION_STATUSES)[number];
export type DecisionGrouping = (typeof DECISION_GROUPINGS)[number];

const STATUS_TONE = { proposed: 'info', agreed: 'success', superseded: 'neutral' } as const;
const STATUS_COPY = { proposed: 'Proposed', agreed: 'Agreed', superseded: 'Superseded' } as const;

const decisionSchema = z.object({
  id: limitedText().trim().min(1).max(128).describe('Stable decision id, handed back in events.'),
  text: limitedText().trim().min(1).max(1_000).describe('What was decided, in a person\'s words.'),
  status: z.enum(DECISION_STATUSES).describe('proposed, agreed, or superseded.'),
  at: instant('When it was decided, as an ISO 8601 instant with an offset.'),
  decidedBy: limitedText().trim().max(300).optional().describe('Who decided, e.g. "Avery Chen and Jordan Patel".'),
  meetingId: limitedText().trim().max(128).optional().describe('The meeting it came from. Required to group by meeting.'),
  meetingTitle: limitedText().trim().max(300).optional().describe('Title of that meeting, shown as the group heading.'),
  source: z.object({
    id: limitedText().trim().min(1).max(128).describe('Host id of the source, e.g. a transcript turn.'),
    label: limitedText().trim().min(1).max(120).describe('What the link says, e.g. "Transcript 12:04".'),
  }).optional().describe('Where the decision can be checked. The host opens it.'),
  supersededBy: limitedText().trim().max(128).optional().describe('Id of the decision that replaced this one.'),
});

export type DecisionEntry = z.infer<typeof decisionSchema>;

export const SAMPLE_DECISIONS: DecisionEntry[] = [
  { id: 'd1', text: 'Offer a two-year renewal at the current rate', status: 'superseded', at: '2026-09-08T17:10:00Z', decidedBy: 'Avery Chen', meetingId: 'm1', meetingTitle: 'Renewal kickoff', source: { id: 'turn-88', label: 'Transcript 10:10' }, supersededBy: 'd3' },
  { id: 'd2', text: 'Send the usage breakdown by team', status: 'agreed', at: '2026-09-08T17:24:00Z', decidedBy: 'Jordan Patel', meetingId: 'm1', meetingTitle: 'Renewal kickoff' },
  { id: 'd3', text: 'Offer a one-year renewal with a 5% uplift', status: 'proposed', at: '2026-09-15T16:40:00Z', decidedBy: 'Avery Chen and Sam Rivera', meetingId: 'm2', meetingTitle: 'Pricing review', source: { id: 'turn-212', label: 'Transcript 40:12' } },
];

/**
 * Decisions over time, grouped by day or by meeting, each with what was
 * decided, who decided it, where it stands, and where to check it.
 *
 * ### Why not `aui-timeline`
 *
 * The timeline is display-only by contract (`events: {}`), has no grouping,
 * and draws no per-entry control; a source link inside its shadow root is not
 * reachable from here. This entry reuses its reading order and rail, and
 * `aui-status-pill` for the status word.
 *
 * Status is a word, never a hue alone: a superseded decision is struck
 * through AND says "Superseded", and names what replaced it when the host
 * supplies `supersededBy`. Opening a source is a request; nothing navigates.
 */
@customElement('aui-decision-log')
export class DecisionLog extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What these decisions are about, e.g. "Northwind renewal decisions". */
  @property({ type: String }) accessor label = '';

  /** Decisions in any order; they render sorted by time. */
  @property({ attribute: false }) accessor decisions: readonly DecisionEntry[] = [];

  /** Group by calendar day or by meeting. */
  @property({ type: String, attribute: 'group-by' }) accessor groupBy: DecisionGrouping = 'date';

  /** Show the newest group and decision first. */
  @property({ type: Boolean, attribute: 'newest-first' }) accessor newestFirst = false;

  /** IANA time zone for days and times. Omit for the viewer's own. */
  @property({ type: String, attribute: 'time-zone' }) accessor timeZone = '';

  private valid = true;
  private formats: { readonly day: Intl.DateTimeFormat; readonly time: Intl.DateTimeFormat } | undefined;
  /** The trimmed, schema-parsed decisions; every render and event reads these, never the raw prop. */
  private parsed: DecisionEntry[] = [];

  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has('decisions') && !changed.has('groupBy') && !changed.has('timeZone')) return;
    const results = this.decisions.map((decision) => decisionSchema.safeParse(decision));
    this.parsed = results.flatMap((result) => (result.success ? [result.data] : []));
    const ids = new Set(this.parsed.map((decision) => decision.id));
    this.valid = DECISION_GROUPINGS.includes(this.groupBy)
      && this.parsed.length === this.decisions.length
      && ids.size === this.parsed.length
      && this.parsed.every((decision) => this.groupBy !== 'meeting' || !!decision.meetingId);
    const context = getLocaleContext(this);
    try {
      // One formatter per shape, not one per rendered decision; the log can hold 500 of them.
      const timeZone = this.timeZone || context.timeZone;
      this.formats = {
        day: new Intl.DateTimeFormat(context.locale, { timeZone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
        time: new Intl.DateTimeFormat(context.locale, { timeZone, hour: 'numeric', minute: '2-digit' }),
      };
    } catch {
      this.valid = false;
      this.formats = undefined;
    }
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (!this.valid) return 'error';
    if (supplied !== 'ready') return supplied;
    if (this.label.trim() === '') return 'error';
    return this.decisions.length === 0 ? 'empty' : supplied;
  }

  private t(key: string, fallback: string, values?: Record<string, string>): string {
    return formatMessage(getLocaleContext(this), `decisionLog.${key}`, fallback, values);
  }

  private format(at: string, shape: 'day' | 'time'): string {
    return this.formats?.[shape].format(new Date(at)) ?? '';
  }

  private groups(): [key: string, heading: string, entries: DecisionEntry[]][] {
    const sorted = [...this.parsed].sort((a, b) => (Date.parse(a.at) - Date.parse(b.at)) * (this.newestFirst ? -1 : 1));
    const groups = new Map<string, [string, string, DecisionEntry[]]>();
    for (const decision of sorted) {
      const day = this.format(decision.at, 'day');
      const key = this.groupBy === 'meeting' ? decision.meetingId! : day;
      const heading = this.groupBy === 'meeting' ? `${decision.meetingTitle || this.t('untitled', 'Untitled meeting')} · ${day}` : day;
      if (!groups.has(key)) groups.set(key, [key, heading, []]);
      groups.get(key)![2].push(decision);
    }
    return [...groups.values()];
  }

  private openSource(decision: DecisionEntry): void {
    if (this.stateKind !== 'ready' || !decision.source) return;
    this.dispatchEvent(new CustomEvent('aui-decision-log-source-open-requested', {
      detail: { decisionId: decision.id, sourceId: decision.source.id }, bubbles: true, composed: true,
    }));
  }

  private renderDecision(decision: DecisionEntry): TemplateResult {
    const replacement = decision.supersededBy ? this.parsed.find((other) => other.id === decision.supersededBy) : undefined;
    const time = this.format(decision.at, 'time');
    return html`<li class="decision" part="decision" data-status=${decision.status}>
      <span class="rail" aria-hidden="true"><span class="marker" part="marker"></span></span>
      <div class="content">
        <div class="head">
          <span class="text" part="text">${decision.text}</span>
          <aui-status-pill part="status" label=${this.t(`status.${decision.status}`, STATUS_COPY[decision.status])} tone=${STATUS_TONE[decision.status]} state="ready"></aui-status-pill>
        </div>
        <span class="meta" part="meta">${decision.decidedBy ? this.t('decidedBy', '{who} · {time}', { who: decision.decidedBy, time }) : time}</span>
        ${replacement ? html`<span class="meta" part="replaced-by">${this.t('replacedBy', 'Replaced by: {text}', { text: replacement.text })}</span>` : nothing}
        ${decision.source ? html`<button type="button" class="source" part="source" ?disabled=${this.stateKind !== 'ready'}
          aria-label=${this.t('openSource', 'Open {source} for: {text}', { source: decision.source.label, text: decision.text })}
          @click=${() => this.openSource(decision)}>${decision.source.label}</button>` : nothing}
      </div>
    </li>`;
  }

  private renderLog(kind: SurfaceState): TemplateResult {
    const notice = kind === 'offline' ? STATE_COPY.offline : undefined;
    return html`<section class="root" part="root" aria-label=${this.label} aria-busy=${kind === 'loading' || kind === 'streaming' ? 'true' : nothing}>
      <div class="label" part="label"><span>${this.label}</span>
        ${notice ? html`<span class="state notice" part="state" data-kind=${kind}>${stateMark(kind)}<span>${this.t(`state.${kind}.title`, notice.title)}</span></span>` : nothing}
      </div>
      ${this.groups().map(([key, heading, entries], index) => html`<section class="group" part="group" aria-labelledby=${`group-${index}`} data-group=${key}>
        <span class="group-heading" part="group-heading" id=${`group-${index}`}>${heading}</span>
        <ol class="decisions">${entries.map((decision) => this.renderDecision(decision))}</ol>
      </section>`)}
    </section>`;
  }

  /** A group heading over rail-marked decisions. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderLog('ready');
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
    return this.renderSurface(this.decisions.length && kind !== 'error' && kind !== 'empty' ? this.renderLog(kind) : this.renderStateBlock(kind));
  }
}

export const DecisionLogEntry = defineComponent({
  name: 'DecisionLog',
  tagName: 'aui-decision-log',
  description:
    'Show decisions in time order, grouped by day or by meeting. Each decision shows what was decided, who decided it, its status (proposed, agreed, superseded) in words, what replaced it, and a source link such as a transcript timestamp. ' +
    'Opening a source is a request only; the host navigates. To group by meeting, every decision needs a meetingId.',
  props: z.object({
    label: z.string().describe('What these decisions are about, e.g. "Northwind renewal decisions".'),
    decisions: z.array(decisionSchema).max(500).describe('Decisions in any order; ids unique. They render sorted by time.'),
    groupBy: z.enum(DECISION_GROUPINGS).optional().describe('Group by calendar day (default) or by meeting.'),
    newestFirst: z.boolean().optional().describe('Show the newest group and decision first. Default is oldest first.'),
    timeZone: z.string().optional().describe('IANA time zone for days and times. Omit for the viewer\'s own.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Loading and streaming keep the log box under a state notice; offline keeps known decisions visible but inert.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'decisions', kind: 'json' }, { name: 'groupBy', kind: 'string' },
    { name: 'newestFirst', kind: 'boolean' }, { name: 'timeZone', kind: 'string' }, { name: 'state', kind: 'string' },
  ],
  events: {
    SourceOpenRequested: {
      browserName: 'aui-decision-log-source-open-requested',
      description: 'Ask the host to open where a decision was made, e.g. seek a transcript to its timestamp.',
      detail: z.object({
        decisionId: z.string().describe('The decision whose source was chosen.'),
        sourceId: z.string().describe('The host id of the source.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'group', 'group-heading', 'decision', 'marker', 'text', 'status', 'meta', 'replaced-by', 'source', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { label: 'Northwind renewal decisions', decisions: SAMPLE_DECISIONS, groupBy: 'meeting', newestFirst: false, timeZone: 'America/Los_Angeles', state: 'ready' } },
  render: ({ props, dispatch }) => html`<aui-decision-log label=${String(props.label ?? '')} .decisions=${props.decisions ?? []} group-by=${String(props.groupBy ?? 'date')}
    ?newest-first=${props.newestFirst === true} time-zone=${String(props.timeZone ?? '')} state=${String(props.state ?? 'ready')}
    @aui-decision-log-source-open-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-decision-log>`,
});

registerComponent(DecisionLogEntry);
