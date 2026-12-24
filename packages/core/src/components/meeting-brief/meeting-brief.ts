import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { instant, limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, stateMark, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
// Bare specifiers, never relative paths: each sibling loads as its own module
// and registers its element once (see user-card.ts for the double-define trap).
import '@ahling_dev/agent-ui-core/components/avatar';
import '@ahling_dev/agent-ui-core/components/fact-grid';
import '@ahling_dev/agent-ui-core/components/source-chips';
import '@ahling_dev/agent-ui-core/components/status-pill';
import styles from './meeting-brief.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing the meeting brief' },
  streaming: { title: 'The brief is still arriving', detail: 'Agenda, attendees and follow-ups may still change.' },
  empty: { title: 'No meeting to brief', detail: 'Choose a meeting to see its agenda, attendees and open follow-ups.', action: 'Choose a meeting' },
  error: { title: 'Could not show this brief', detail: 'The meeting details are incomplete or inconsistent.', action: 'Retry' },
  offline: { title: 'Showing the last brief received', detail: 'Reconnect before updating follow-ups.', action: 'Reconnect' },
  ready: { title: 'Meeting brief' },
} as const satisfies SurfaceStateCopy;

export const ATTENDEE_RESPONSES = ['accepted', 'tentative', 'declined', 'none'] as const;
export type AttendeeResponse = (typeof ATTENDEE_RESPONSES)[number];

const RESPONSE_TONE = { accepted: 'success', tentative: 'warning', declined: 'danger', none: 'neutral' } as const;
const RESPONSE_COPY = { accepted: 'Accepted', tentative: 'Tentative', declined: 'Declined', none: 'No response' } as const;

const text = (max: number, description: string) => limitedText().trim().min(1).max(max).describe(description);
const id = () => text(128, 'Stable host id, handed back in events.');

const agendaItemSchema = z.object({
  id: id(),
  title: text(300, 'What this agenda item covers.'),
  owner: limitedText().trim().max(160).optional().describe('Who leads this item.'),
  minutes: wholeNumber().min(1).max(600).optional().describe('Time set aside for this item, in minutes.'),
  openable: z.boolean().optional().describe('Whether activating the item asks the host to open it.'),
});

const attendeeSchema = z.object({
  id: id(),
  name: text(160, 'Display name. Also the avatar initials and accessible name.'),
  imageUrl: limitedText().max(2048).optional().describe('Optional picture; remote pictures follow aui-avatar host approval.'),
  response: z.enum(ATTENDEE_RESPONSES).describe('Invitation response: accepted, tentative, declined, or none.'),
  organizer: z.boolean().optional().describe('Whether this attendee organises the meeting.'),
  optional: z.boolean().optional().describe('Whether attendance is optional.'),
});

const relatedSchema = z.object({
  id: id(),
  label: text(300, 'What a person reads on the chip, e.g. a file name or mail subject.'),
  kind: text(60, 'What sort of item this is, in a person\'s words: mail, file, link.'),
  note: limitedText().trim().max(160).optional().describe('Short qualifier after the label.'),
});

const followUpSchema = z.object({
  id: id(),
  text: text(500, 'The follow-up, as a person would say it.'),
  owner: limitedText().trim().max(160).optional().describe('Who owns the follow-up.'),
  due: limitedText().trim().max(80).optional().describe('Host-formatted due date, e.g. "Fri 19 Sep".'),
  done: z.boolean().describe('Whether the host records the follow-up as done.'),
  openable: z.boolean().optional().describe('Whether activating the text asks the host to open it.'),
});

const unique = (items: readonly { id: string }[]) => new Set(items.map((item) => item.id)).size === items.length;

export const meetingBriefSchema = z.object({
  title: text(300, 'Meeting title.'),
  start: instant('Meeting start as an ISO 8601 instant with an offset.'),
  end: instant('Meeting end as an ISO 8601 instant with an offset.'),
  timeZone: text(100, 'IANA time zone the times are shown in, e.g. Europe/London.'),
  location: limitedText().trim().max(300).optional().describe('Room, address, or "Online meeting".'),
  agenda: z.array(agendaItemSchema).max(50).describe('Agenda items in running order.'),
  attendees: z.array(attendeeSchema).max(200).describe('Invited people with their response.'),
  related: z.array(relatedSchema).max(50).describe('Mail, files and links related to the meeting.'),
  followUps: z.array(followUpSchema).max(100).describe('Open and completed follow-ups with owners and due dates.'),
}).superRefine((brief, context) => {
  if (Date.parse(brief.end) <= Date.parse(brief.start)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['end'], message: 'Meeting end must be after its start.' });
  }
  for (const key of ['agenda', 'attendees', 'related', 'followUps'] as const) {
    if (!unique(brief[key])) context.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: 'ids must be unique.' });
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: brief.timeZone }).format(0);
  } catch {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['timeZone'], message: 'Time zone must be supported by Intl.DateTimeFormat.' });
  }
});

export type MeetingBriefData = z.infer<typeof meetingBriefSchema>;
export type MeetingBriefSection = 'agenda' | 'related' | 'follow-up';

export const SAMPLE_MEETING_BRIEF: MeetingBriefData = {
  title: 'Northwind renewal review',
  start: '2026-09-18T16:00:00Z',
  end: '2026-09-18T16:45:00Z',
  timeZone: 'America/Los_Angeles',
  location: 'Online meeting',
  agenda: [
    { id: 'a1', title: 'Usage since last renewal', owner: 'Avery Chen', minutes: 10 },
    { id: 'a2', title: 'Pricing options', owner: 'Jordan Patel', minutes: 20, openable: true },
    { id: 'a3', title: 'Decision and next steps', minutes: 15 },
  ],
  attendees: [
    { id: 'p1', name: 'Avery Chen', response: 'accepted', organizer: true },
    { id: 'p2', name: 'Jordan Patel', response: 'tentative' },
    { id: 'p3', name: 'Sam Rivera', response: 'none', optional: true },
  ],
  related: [
    { id: 'r1', label: 'Renewal terms.docx', kind: 'file' },
    { id: 'r2', label: 'Re: pricing questions', kind: 'mail', note: 'Northwind' },
  ],
  followUps: [
    { id: 'f1', text: 'Send the usage summary', owner: 'Avery Chen', due: 'Thu 17 Sep', done: true },
    { id: 'f2', text: 'Check who holds the budget', owner: 'Jordan Patel', due: 'Fri 18 Sep', done: false },
  ],
};

/**
 * A pre-meeting brief: when and where, what is on the agenda, who is coming,
 * what to read first, and what is still owed from last time.
 *
 * ### Composition, not re-implementation
 *
 * The header facts are a `aui-fact-grid`, every attendee is a `aui-avatar`
 * beside a `aui-status-pill` naming their response in words, and related
 * mail, files and links are `aui-source-chips`. This element owns only the
 * layout between them and the two intents a brief adds.
 *
 * ### What this component never does
 *
 * It fetches nothing, opens nothing, and never marks a follow-up done. Opening
 * an item and toggling a follow-up are requests; the follow-up checkbox stays
 * at the host's `done` value until the host sends a new brief.
 */
@customElement('aui-meeting-brief')
export class MeetingBrief extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The complete host-assembled brief. */
  @property({ attribute: false }) accessor brief: MeetingBriefData | undefined;

  /** Make every request control inert while the host handles a request. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  private validated: MeetingBriefData | undefined;

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('brief')) {
      const parsed = meetingBriefSchema.safeParse(this.brief);
      this.validated = parsed.success ? parsed.data : undefined;
    }
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (this.brief === undefined) return supplied === 'ready' ? 'empty' : supplied;
    return this.validated ? supplied : 'error';
  }

  private t(key: string, fallback: string, values?: Record<string, string | number>): string {
    return formatMessage(getLocaleContext(this), `meetingBrief.${key}`, fallback, values);
  }

  private get blocked(): boolean {
    return this.disabled || this.stateKind !== 'ready';
  }

  private emit(name: string, detail: object): void {
    if (this.blocked) return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private open(section: MeetingBriefSection, itemId: string): void {
    this.emit('aui-meeting-brief-item-open-requested', { section, id: itemId });
  }

  private toggle(event: Event, followUp: MeetingBriefData['followUps'][number]): void {
    const input = event.target as HTMLInputElement;
    this.emit('aui-meeting-brief-follow-up-toggle-requested', { id: followUp.id, done: input.checked });
    // The host owns `done`. Until it sends a new brief the box shows its value.
    input.checked = followUp.done;
  }

  private when(brief: MeetingBriefData): string {
    // formatRange repeats the date only when the meeting crosses one in the brief's time zone.
    return new Intl.DateTimeFormat(getLocaleContext(this).locale, { timeZone: brief.timeZone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
      .formatRange(new Date(brief.start), new Date(brief.end));
  }

  private openable(section: MeetingBriefSection, itemId: string, label: string, enabled: boolean | undefined): TemplateResult {
    return enabled
      ? html`<button type="button" class="link" part="item-button" ?disabled=${this.blocked} @click=${() => this.open(section, itemId)}>${label}</button>`
      : html`<span>${label}</span>`;
  }

  private section(name: string, label: string, body: TemplateResult): TemplateResult {
    return html`<section class="section" part=${name} aria-labelledby=${`${name}-heading`}>
      <span class="heading" id=${`${name}-heading`}>${label}</span>${body}
    </section>`;
  }

  private renderBrief(brief: MeetingBriefData, kind: SurfaceState): TemplateResult {
    const counts = ATTENDEE_RESPONSES.map((response) => [response, brief.attendees.filter((a) => a.response === response).length] as const)
      .filter(([, count]) => count > 0)
      .map(([response, count]) => `${count} ${this.t(`response.${response}`, RESPONSE_COPY[response]).toLowerCase()}`)
      .join(', ');
    const facts = [
      { id: 'when', term: this.t('when', 'When'), value: `${this.when(brief)}`, note: brief.timeZone },
      ...(brief.location ? [{ id: 'where', term: this.t('where', 'Where'), value: brief.location }] : []),
      ...(counts ? [{ id: 'who', term: this.t('attendees', 'Attendees'), value: counts }] : []),
    ];
    const open = brief.followUps.filter((followUp) => !followUp.done).length;
    const notice = kind === 'offline' ? STATE_COPY.offline : undefined;
    return html`<article class="root" part="root" aria-labelledby="brief-title" aria-busy=${kind === 'loading' || kind === 'streaming' ? 'true' : nothing}>
      <header class="header" part="header">
        <span class="title" id="brief-title" part="title">${brief.title}</span>
        ${notice ? html`<span class="state notice" part="state" data-kind=${kind}>${stateMark(kind)}<span>${this.t(`state.${kind}.title`, notice.title)}</span></span>` : nothing}
      </header>
      <aui-fact-grid part="facts" label=${this.t('details', 'Meeting details')} .facts=${facts} state="ready"></aui-fact-grid>
      ${brief.agenda.length ? this.section('agenda', this.t('agenda', 'Agenda'), html`<ol class="list agenda">
        ${brief.agenda.map((item) => html`<li class="row" part="agenda-item">
          <span class="main">${this.openable('agenda', item.id, item.title, item.openable)}${item.owner ? html`<span class="meta">${item.owner}</span>` : nothing}</span>
          ${item.minutes ? html`<span class="meta">${this.t('minutes', '{minutes} min', { minutes: item.minutes })}</span>` : nothing}
        </li>`)}
      </ol>`) : nothing}
      ${brief.attendees.length ? this.section('attendees', this.t('attendees', 'Attendees'), html`<ul class="list">
        ${brief.attendees.map((person) => html`<li class="row" part="attendee">
          <aui-avatar name=${person.name} image-url=${person.imageUrl ?? nothing} size="sm" state="ready"></aui-avatar>
          <span class="main"><span>${person.name}</span>${person.organizer || person.optional
            ? html`<span class="meta">${person.organizer ? this.t('organizer', 'Organizer') : this.t('optional', 'Optional')}</span>` : nothing}</span>
          <aui-status-pill part="response" label=${this.t(`response.${person.response}`, RESPONSE_COPY[person.response])} tone=${RESPONSE_TONE[person.response]} state="ready"></aui-status-pill>
        </li>`)}
      </ul>`) : nothing}
      ${brief.related.length ? html`<aui-source-chips part="related" label=${this.t('related', 'Related')} .sources=${brief.related} state="ready"
        @aui-source-activated=${(event: CustomEvent<{ id: string }>) => { event.stopPropagation(); this.open('related', event.detail.id); }}></aui-source-chips>` : nothing}
      ${this.section('follow-ups', this.t('followUps', 'Follow-ups ({open} open)', { open }), brief.followUps.length ? html`<ul class="list">
        ${brief.followUps.map((followUp) => html`<li class="row" part="follow-up" data-done=${followUp.done ? 'true' : 'false'}>
          <input type="checkbox" id=${`fu-${followUp.id}`} .checked=${followUp.done} ?disabled=${this.blocked} aria-label=${followUp.text} @change=${(event: Event) => this.toggle(event, followUp)}>
          <span class="main">${this.openable('follow-up', followUp.id, followUp.text, followUp.openable)}
            ${followUp.owner || followUp.due ? html`<span class="meta">${[followUp.owner, followUp.due ? this.t('due', 'Due {due}', { due: followUp.due }) : ''].filter(Boolean).join(' · ')}</span>` : nothing}</span>
        </li>`)}
      </ul>` : html`<span class="meta">${this.t('noFollowUps', 'Nothing is owed from earlier meetings.')}</span>`)}
    </article>`;
  }

  /** The title line, the facts block, then two list rows. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span><span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.validated ? this.renderBrief(this.validated, 'ready') : html`<div class="root" part="root"></div>`;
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
    return this.renderSurface(this.validated && kind !== 'empty' && kind !== 'error'
      ? this.renderBrief(this.validated, kind)
      : this.renderStateBlock(kind));
  }
}

export const MeetingBriefEntry = defineComponent({
  name: 'MeetingBrief',
  tagName: 'aui-meeting-brief',
  description:
    'Show a pre-meeting brief: title, time and location, agenda items, attendees with their response, related mail, files and links as chips, and follow-ups with owners and due dates. ' +
    'Send the whole brief at once with stable ids. Opening an item and toggling a follow-up are requests only; the host opens, records, and sends the updated brief.',
  props: z.object({
    brief: meetingBriefSchema.optional().describe('The complete host-assembled meeting brief. Omit while loading or when no meeting is chosen.'),
    disabled: z.boolean().optional().describe('Make open and follow-up controls inert while the host handles a request.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Loading and streaming keep the brief box under a state notice; offline keeps a known brief visible but inert.'),
  }),
  elementProperties: [{ name: 'brief', kind: 'json' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' }],
  events: {
    ItemOpenRequested: {
      browserName: 'aui-meeting-brief-item-open-requested',
      description: 'Ask the host to open an agenda item, related item, or follow-up. The brief never navigates.',
      detail: z.object({
        section: z.enum(['agenda', 'related', 'follow-up']).describe('Which part of the brief the item belongs to.'),
        id: z.string().describe('The host id of the item to open.'),
      }),
    },
    FollowUpToggleRequested: {
      browserName: 'aui-meeting-brief-follow-up-toggle-requested',
      description: 'Ask the host to mark a follow-up done or not done. The checkbox keeps the host value until a new brief arrives.',
      detail: z.object({
        id: z.string().describe('The host id of the follow-up.'),
        done: z.boolean().describe('The value the person asked for.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'header', 'title', 'facts', 'agenda', 'agenda-item', 'attendees', 'attendee', 'response', 'related', 'follow-ups', 'follow-up', 'item-button', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { brief: SAMPLE_MEETING_BRIEF, disabled: false, state: 'ready' } },
  render: ({ props, dispatch }) => html`<aui-meeting-brief .brief=${props.brief} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')}
    @aui-meeting-brief-item-open-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    @aui-meeting-brief-follow-up-toggle-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-meeting-brief>`,
});

registerComponent(MeetingBriefEntry);
