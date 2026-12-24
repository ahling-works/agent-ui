import { html, css, unsafeCSS, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { instant, limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import '@ahling_dev/agent-ui-core/components/button';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { LocaleController } from '../../locale-controller.js';
import { formatDate } from '../../localization.js';
import styles from './meeting-list.css?inline';

/** Bounds host-owned text retained by the DOM. */
export const MEETING_LIST_TEXT_LIMITS = Object.freeze({
  key: 200,
  subject: 512,
  organizerName: 256,
});

/** At most this many meetings render in one range. A wider range is the host's paging job, not this component's. */
export const MAX_RENDERED_MEETINGS = 200;

const meetingKeySchema = limitedText()
  .trim()
  .min(1)
  .max(MEETING_LIST_TEXT_LIMITS.key)
  .describe('Opaque host-owned key for this meeting. Never use a displayed row index as authority.');

export const MEETING_OUTCOMES = ['cancelled', 'declined'] as const;
export type MeetingOutcome = (typeof MEETING_OUTCOMES)[number];

const meetingSchema = z
  .object({
    key: meetingKeySchema,
    subject: limitedText()
      .trim()
      .min(1)
      .max(MEETING_LIST_TEXT_LIMITS.subject)
      .describe('The meeting subject, as the calendar holds it.'),
    start: instant('Inclusive start as an ISO 8601 instant with an offset.'),
    end: instant('Exclusive end as an ISO 8601 instant with an offset.'),
    isOrganizer: z
      .boolean()
      .describe(
        'Whether the person organises this meeting. Decides the offered verb: an organised meeting offers Cancel, an invited meeting offers Decline.',
      ),
    organizerName: limitedText()
      .trim()
      .max(MEETING_LIST_TEXT_LIMITS.organizerName)
      .optional()
      .describe('The organiser’s display name. Shown when the person is not the organiser.'),
    peopleToNotify: wholeNumber()
      .min(0)
      .max(100_000)
      .optional()
      .describe('How many people a cancellation or decline would notify.'),
    isRecurringOccurrence: z
      .boolean()
      .optional()
      .describe('Whether this is one occurrence of a repeating meeting, not the whole series.'),
    outcome: z
      .enum(MEETING_OUTCOMES)
      .optional()
      .describe(
        'Set once the host has completed the action the person requested for this meeting. Absent while the meeting is still actionable.',
      ),
  })
  .superRefine((meeting, context) => {
    if (Date.parse(meeting.end) <= Date.parse(meeting.start)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['end'], message: 'Meeting end must be after its start.' });
    }
  });

export type RequestedMeeting = z.infer<typeof meetingSchema>;

const rangeSchema = z
  .object({
    start: instant('Inclusive start of the requested range, as an ISO 8601 instant with an offset.'),
    end: instant('Exclusive end of the requested range, as an ISO 8601 instant with an offset.'),
  })
  .superRefine((range, context) => {
    if (Date.parse(range.end) <= Date.parse(range.start)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['end'], message: 'Range end must be after its start.' });
    }
  });

export type MeetingRange = z.infer<typeof rangeSchema>;

export const meetingListProposalSchema = z
  .object({
    label: z.string().trim().min(1).describe('Accessible name for this set of meetings.'),
    range: rangeSchema.describe('The range that was searched. Always shown, including when no meetings were found.'),
    meetings: z
      .array(meetingSchema)
      .max(MAX_RENDERED_MEETINGS)
      .describe('Meetings found in the requested range, in the order to display them. keys must be unique.'),
  })
  .superRefine((proposal, context) => {
    const keys = new Set<string>();
    for (const [index, meeting] of proposal.meetings.entries()) {
      if (keys.has(meeting.key)) {
        context.addIssue({ code: z.ZodIssueCode.custom, path: ['meetings', index, 'key'], message: 'Meeting keys must be unique.' });
      }
      keys.add(meeting.key);
    }
  });

export type MeetingListProposal = z.infer<typeof meetingListProposalSchema>;

export const SAMPLE_MEETING_LIST: MeetingListProposal = {
  label: 'Meetings Tuesday to Friday',
  // UTC instants throughout, matching the default locale context (en-US/UTC)
  // this preview renders under: the hour written IS the hour shown.
  range: { start: '2026-09-15T07:00:00Z', end: '2026-09-19T00:00:00Z' },
  meetings: [
    {
      key: 'evt-1',
      subject: 'Quarterly planning review',
      start: '2026-09-15T09:00:00Z',
      end: '2026-09-15T09:30:00Z',
      isOrganizer: true,
      peopleToNotify: 4,
    },
    {
      key: 'evt-2',
      subject: '1:1 with Priya',
      start: '2026-09-16T10:00:00Z',
      end: '2026-09-16T10:30:00Z',
      isOrganizer: false,
      organizerName: 'Priya Raman',
      peopleToNotify: 1,
    },
    {
      key: 'evt-3',
      subject: 'Weekly delivery standup',
      start: '2026-09-17T09:00:00Z',
      end: '2026-09-17T09:15:00Z',
      isOrganizer: true,
      peopleToNotify: 8,
      isRecurringOccurrence: true,
      outcome: 'cancelled',
    },
  ],
};

const STATE_COPY = {
  loading: { title: 'Looking for meetings' },
  streaming: { title: 'More meetings are arriving' },
  empty: { title: 'No meetings in this range', action: 'Search another range' },
  error: { title: 'Could not show these meetings', detail: 'The meeting list is incomplete or inconsistent.', action: 'Retry' },
  offline: { title: 'Showing the last known meetings', detail: 'Reconnect before cancelling or declining.', action: 'Reconnect' },
  ready: { title: 'Meetings' },
} satisfies SurfaceStateCopy;

const DAY_FORMAT: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };
const TIME_FORMAT: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };

/**
 * The meetings in a requested range, shown BEFORE any of them are acted on —
 * `IHomeMeetingCanceller.ListAsync` lists a span before a card offers to
 * clear it, and this is that list.
 *
 * ### Why this is a distinct entry rather than `aui-record-list`
 *
 * The verb differs per row, and the two verbs have different consequences for
 * other people: the person organises some of these meetings and was invited
 * to others, and the app **cancels** the first and **declines** the second.
 * `record-list` opens a record; it has no notion of "this record decides
 * which of two irreversible actions is offered", so the organiser/attendee
 * split — and the verb it decides — is drawn here, in the row body and the
 * button label, never in a tooltip or a colour alone.
 *
 * ### The range is part of the answer
 *
 * "3 meetings between Tuesday and Friday" is the claim this component makes,
 * not "3 meetings". The searched range renders in the ready summary AND in
 * the empty state — an empty result names the range it searched rather than
 * saying nothing was found, because a silent empty list reads as "there was
 * nothing to look for" when the true claim is "nothing matched this range".
 *
 * ### What this component never does
 *
 * It never calls Graph or any network, and it never cancels or declines
 * anything. Activating a row's button dispatches a request against the
 * meeting's opaque host-owned `key` — never a displayed row index — and the
 * host resolves, confirms, and acts. `outcome` is host-fed back once the host
 * has completed the action, so the row can say "Cancelled" or "Declined"
 * rather than silently losing the button.
 */
@customElement('aui-meeting-list')
export class MeetingList extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name for this set of meetings. */
  @property({ type: String }) accessor label = '';

  /** The range that was searched. Always shown, including when nothing was found. */
  @property({ attribute: false }) accessor range: MeetingRange | undefined;

  /** Meetings found in the requested range, in the order to display them. keys must be unique. */
  @property({ attribute: false }) accessor meetings: readonly RequestedMeeting[] = [];

  /** Make every row's action inert while the host resolves or confirms a request. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  private readonly locale = new LocaleController(this);
  private validated: MeetingListProposal | undefined;

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has('label') || changed.has('range') || changed.has('meetings')) {
      const parsed = meetingListProposalSchema.safeParse({
        label: this.label,
        range: this.range,
        meetings: this.meetings,
      });
      this.validated = parsed.success ? parsed.data : undefined;
    }
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    if (!this.validated) return 'error';
    if (this.validated.meetings.length === 0) return 'empty';
    return supplied;
  }

  /**
   * A read surface a person acts on from, not one they edit: a blank list
   * while offline would claim "nothing found" when the true state is "cannot
   * confirm this is current", so the last known meetings stay visible with
   * their actions disabled by the offline state instead.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  private get blocked(): boolean {
    return this.disabled || this.state !== 'ready';
  }

  /**
   * `range.end` is EXCLUSIVE, so formatting it directly can name the day
   * after the one the search actually covered (a midnight boundary shifts a
   * whole day forward). The last INCLUDED instant — one millisecond earlier
   * — is what a person means by the range's last day.
   */
  private formatRange(range: MeetingRange): string {
    const context = this.locale.context;
    const start = formatDate(range.start, context, DAY_FORMAT);
    const lastIncludedInstant = Date.parse(range.end) - 1;
    const end = formatDate(lastIncludedInstant, context, DAY_FORMAT);
    return `${start} and ${end}`;
  }

  private formatMeetingTime(meeting: RequestedMeeting): string {
    const context = this.locale.context;
    const day = formatDate(meeting.start, context, DAY_FORMAT);
    const start = formatDate(meeting.start, context, TIME_FORMAT);
    const end = formatDate(meeting.end, context, TIME_FORMAT);
    return `${day}, ${start}–${end}`;
  }

  /**
   * `renderStateBlock` is the escape hatch the base class offers a component
   * that needs one designed state to say something the host provided —
   * `record-list`'s optional `emptyNote` uses the same hook. Here the range is
   * not optional: an empty result must always name what it searched.
   */
  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    if (kind !== 'empty' || !this.validated) return super.renderStateBlock(kind);
    const copy = MeetingList.stateCopy.empty;
    const detail = `No meetings were found between ${this.formatRange(this.validated.range)}.`;
    return html`
      <div class="state" part="state" data-kind="empty">
        ${this.renderStateBody('empty', copy.title, detail, copy.action)}
      </div>
    `;
  }

  private requestAction(meeting: RequestedMeeting): void {
    if (this.blocked || meeting.outcome) return;
    const eventName = meeting.isOrganizer
      ? 'aui-meeting-list-cancel-requested'
      : 'aui-meeting-list-decline-requested';
    this.dispatchEvent(
      new CustomEvent(eventName, {
        detail: { key: meeting.key },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderMeeting(meeting: RequestedMeeting): TemplateResult {
    const verb = meeting.isOrganizer ? 'Cancel meeting' : 'Decline';
    const outcomeText = meeting.outcome === 'cancelled' ? 'Cancelled' : meeting.outcome === 'declined' ? 'Declined' : undefined;
    const roleText = meeting.isOrganizer
      ? 'You organise this meeting'
      : meeting.organizerName
        ? `${meeting.organizerName} organises this meeting`
        : 'You were invited to this meeting';
    const occurrenceText = meeting.isRecurringOccurrence ? ' · One occurrence of a repeating meeting' : '';
    const notifyText = typeof meeting.peopleToNotify === 'number'
      ? ` Notifies ${meeting.peopleToNotify} ${meeting.peopleToNotify === 1 ? 'person' : 'people'}.`
      : '';
    return html`
      <li class="meeting" part="meeting" data-role=${meeting.isOrganizer ? 'organizer' : 'attendee'}>
        <div class="body">
          <span class="subject" part="subject" title=${meeting.subject}>${meeting.subject}</span>
          <span class="time" part="time">${this.formatMeetingTime(meeting)}</span>
          <span class="role" part="role">${roleText}${occurrenceText}</span>
        </div>
        ${outcomeText
          ? html`<span class="outcome" part="outcome" role="status">${outcomeText}</span>`
          : html`
              <aui-button
                label=${verb}
                variant="outline"
                tone=${meeting.isOrganizer ? 'danger' : 'neutral'}
                size="sm"
                ?disabled=${this.blocked}
                aria-label=${`${verb} “${meeting.subject}”.${notifyText}`}
                @click=${() => this.requestAction(meeting)}
              >${verb}</aui-button>
            `}
      </li>
    `;
  }

  /**
   * Three rows, each one line — the same list shape this component draws
   * once it has meetings to draw.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-line"></span></span><span
      class="sk-row"><span class="sk-line"></span></span><span
      class="sk-row"><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    const proposal = this.validated;
    if (!proposal) return html`<div class="root placeholder" part="root"></div>`;
    const count = proposal.meetings.length;
    return html`
      <section class="root" part="root" aria-label=${proposal.label}>
        <header part="summary">
          <span class="summary" part="summary-text">
            ${count} meeting${count === 1 ? '' : 's'} between ${this.formatRange(proposal.range)}
          </span>
        </header>
        <ul class="meetings" part="meetings" role="list">
          ${proposal.meetings.map((meeting) => this.renderMeeting(meeting))}
        </ul>
      </section>
    `;
  }
}

export const MeetingListEntry = defineComponent({
  name: 'MeetingList',
  tagName: 'aui-meeting-list',
  description:
    'Show the meetings found in a requested date range BEFORE any of them are acted on. Give every ' +
    'meeting an opaque key, a subject, a start and end as ISO 8601 instants with an offset, and ' +
    'isOrganizer so the row can offer the right verb: an organised meeting offers Cancel, an invited ' +
    'meeting offers Decline. Never calls Graph or any network, and never cancels or declines anything ' +
    'itself — activating a row requests against its key, and the host resolves, confirms, and acts. ' +
    'Set a meeting’s outcome once the host has completed the request. Always states the searched ' +
    'range, including when no meetings matched it.',
  props: z.object({
    label: z.string().trim().min(1).describe('Accessible name for this set of meetings.'),
    range: rangeSchema.describe('The range that was searched. Rendered in both the ready summary and the empty state.'),
    meetings: z
      .array(meetingSchema)
      .max(MAX_RENDERED_MEETINGS)
      .describe('Meetings in the requested range, in the order to display them. keys must be unique.'),
    disabled: z.boolean().optional().describe('Make every row’s action inert while the host resolves or confirms a request.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('The host-provided surface state.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'range', kind: 'json' },
    { name: 'meetings', kind: 'json' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    CancelRequested: {
      browserName: 'aui-meeting-list-cancel-requested',
      description: 'Request cancellation of one organised meeting, by its opaque key. The host resolves, confirms, and cancels.',
      detail: z.object({ key: meetingKeySchema.describe('Opaque host-owned key of the meeting to cancel.') }),
    },
    DeclineRequested: {
      browserName: 'aui-meeting-list-decline-requested',
      description: 'Request declining one invited meeting, by its opaque key. The host resolves, confirms, and declines.',
      detail: z.object({ key: meetingKeySchema.describe('Opaque host-owned key of the meeting to decline.') }),
    },
  },
  acceptsChildren: false,
  personalization: null,
  states: STATE_COPY,
  parts: ['root', 'summary', 'summary-text', 'meetings', 'meeting', 'subject', 'time', 'role', 'outcome', 'state', 'state-glyph', 'state-action'],
  preview: { props: { label: SAMPLE_MEETING_LIST.label, range: SAMPLE_MEETING_LIST.range, meetings: SAMPLE_MEETING_LIST.meetings, disabled: false, state: 'ready' } },
  render: ({ props, dispatch }) => html`
    <aui-meeting-list
      label=${String(props.label ?? '')}
      .range=${props.range as MeetingRange}
      .meetings=${(props.meetings as RequestedMeeting[]) ?? []}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-meeting-list-cancel-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-meeting-list-decline-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-meeting-list>
  `,
});

registerComponent(MeetingListEntry);
