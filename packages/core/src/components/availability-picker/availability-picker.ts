import { html, css, unsafeCSS, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import '@ahling_dev/agent-ui-core/components/button';
import '@ahling_dev/agent-ui-core/components/select';
import * as z from 'zod';
import { instant, limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import styles from './availability-picker.css?inline';

export const AVAILABILITY_STATUSES = ['free', 'tentative', 'busy', 'conflict'] as const;

const boundedText = (length: number, description: string) =>
  limitedText().trim().min(1).max(length).describe(description);

export const availabilitySlotSchema = z.object({
  id: boundedText(128, 'Stable host id for this proposed time.'),
  start: instant('Inclusive proposed start as an ISO 8601 instant with an offset.'),
  end: instant('Exclusive proposed end as an ISO 8601 instant with an offset.'),
  status: z.enum(AVAILABILITY_STATUSES).describe('Host-calculated free/busy result for the proposed time.'),
  statusDetail: limitedText().trim().max(240).optional().describe('Short explanation such as "Avery is tentative" or "2 conflicts".'),
}).superRefine((slot, context) => {
  if (Date.parse(slot.end) <= Date.parse(slot.start)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['end'], message: 'Slot end must be after its start.' });
  }
});

export const availabilityProposalSchema = z.object({
  title: boundedText(300, 'Meeting title kept visible while a time is chosen.'),
  attendeeSummary: limitedText().trim().max(300).optional().describe('Compact attendee summary, for example "4 people" or a bounded list of names.'),
  timeZone: boundedText(100, 'IANA time zone used to render every proposed time, for example America/Los_Angeles.'),
  durationMinutes: wholeNumber().min(5).max(480).describe('Current meeting duration in minutes.'),
  durationOptions: z.array(wholeNumber().min(5).max(480)).min(1).max(8).describe('Bounded duration choices in minutes.'),
  slots: z.array(availabilitySlotSchema).min(1).max(12).describe('At most twelve host-calculated proposed times.'),
  selectedSlotId: limitedText().max(128).optional().describe('Host-confirmed selected slot id, if one has been accepted.'),
}).superRefine((proposal, context) => {
  if (new Set(proposal.durationOptions).size !== proposal.durationOptions.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['durationOptions'], message: 'Duration choices must be unique.' });
  }
  if (!proposal.durationOptions.includes(proposal.durationMinutes)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['durationMinutes'], message: 'Current duration must be one of the duration choices.' });
  }
  const ids = new Set<string>();
  for (const [index, slot] of proposal.slots.entries()) {
    if (ids.has(slot.id)) context.addIssue({ code: z.ZodIssueCode.custom, path: ['slots', index, 'id'], message: 'Slot ids must be unique.' });
    ids.add(slot.id);
  }
  if (proposal.selectedSlotId && !ids.has(proposal.selectedSlotId)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['selectedSlotId'], message: 'Selected slot must be present in slots.' });
  }
  const selected = proposal.slots.find(slot => slot.id === proposal.selectedSlotId);
  if (selected && (selected.status === 'busy' || selected.status === 'conflict')) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['selectedSlotId'], message: 'Busy or conflicting slots cannot be selected.' });
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: proposal.timeZone }).format(0);
  } catch {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['timeZone'], message: 'Time zone must be supported by Intl.DateTimeFormat.' });
  }
});

export type AvailabilitySlot = z.infer<typeof availabilitySlotSchema>;
export type AvailabilityProposal = z.infer<typeof availabilityProposalSchema>;

export const SAMPLE_AVAILABILITY: AvailabilityProposal = {
  title: 'Quarterly planning review', attendeeSummary: '4 attendees', timeZone: 'America/Los_Angeles',
  durationMinutes: 30, durationOptions: [30, 45, 60],
  slots: [
    { id: 'tue-0900', start: '2026-09-15T16:00:00Z', end: '2026-09-15T16:30:00Z', status: 'free' },
    { id: 'tue-1100', start: '2026-09-15T18:00:00Z', end: '2026-09-15T18:30:00Z', status: 'tentative', statusDetail: 'One attendee is tentative' },
    { id: 'wed-1000', start: '2026-09-16T17:00:00Z', end: '2026-09-16T17:30:00Z', status: 'conflict', statusDetail: '2 conflicts' },
    { id: 'thu-1330', start: '2026-09-17T20:30:00Z', end: '2026-09-17T21:00:00Z', status: 'free' },
  ],
};

const STATE_COPY = {
  loading: { title: 'Checking availability' },
  streaming: { title: 'More times are arriving' },
  empty: { title: 'No times to offer', detail: 'Try another duration or ask the host for a wider date range.', action: 'Check more dates' },
  error: { title: 'Could not show these times', detail: 'The availability proposal is incomplete or inconsistent.', action: 'Retry' },
  offline: { title: 'Availability may be out of date', detail: 'Reconnect before choosing a time.', action: 'Reconnect' },
  ready: { title: 'Choose a meeting time' },
} satisfies SurfaceStateCopy;

const PAGE_SIZE = 4;

@customElement('aui-availability-picker')
export class AvailabilityPicker extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;
  protected override get reservesReadyBox() { return true; }

  @property({ attribute: false }) accessor proposal: AvailabilityProposal | undefined;
  @property({ type: Boolean, reflect: true }) accessor disabled = false;
  @state() private accessor page = 0;
  private validated: AvailabilityProposal | undefined;

  protected override willUpdate(changed: PropertyValues) {
    if (changed.has('proposal')) {
      const parsed = availabilityProposalSchema.safeParse(this.proposal);
      this.validated = parsed.success ? parsed.data : undefined;
      const pages = Math.max(1, Math.ceil((this.validated?.slots.length ?? 0) / PAGE_SIZE));
      this.page = Math.min(this.page, pages - 1);
    }
  }

  protected override get stateKind(): SurfaceState {
    if (super.stateKind !== 'ready') return super.stateKind;
    if (this.proposal === undefined) return 'empty';
    return this.validated ? 'ready' : 'error';
  }

  private get blocked() { return this.disabled || this.state !== 'ready'; }

  private format(slot: AvailabilitySlot) {
    const start = new Date(slot.start);
    const day = new Intl.DateTimeFormat(undefined, { timeZone: this.validated!.timeZone, weekday: 'short', month: 'short', day: 'numeric' }).format(start);
    const time = new Intl.DateTimeFormat(undefined, { timeZone: this.validated!.timeZone, hour: 'numeric', minute: '2-digit' }).format(start);
    return { day, time };
  }

  private selectSlot(slot: AvailabilitySlot) {
    if (this.blocked || slot.status === 'busy' || slot.status === 'conflict') return;
    this.dispatchEvent(new CustomEvent('aui-availability-selection-requested', {
      detail: { slotId: slot.id, start: slot.start, end: slot.end }, bubbles: true, composed: true,
    }));
  }

  private changeDuration(durationMinutes: number) {
    if (this.blocked || !this.validated || !this.validated.durationOptions.includes(durationMinutes)) return;
    this.dispatchEvent(new CustomEvent('aui-availability-change-requested', {
      detail: { durationMinutes }, bubbles: true, composed: true,
    }));
  }

  private pagerButton(label: string, nextPage: number, disabled: boolean) {
    return html`<aui-button label=${label} variant="outline" tone="neutral" size="sm" ?disabled=${disabled || this.blocked}
      @click=${(event: Event) => { event.stopPropagation(); if (!disabled && !this.blocked) this.page = nextPage; }}>${label}</aui-button>`;
  }

  protected override renderReady() {
    const proposal = this.validated;
    if (!proposal) return html`<div class="root placeholder" part="root"></div>`;
    const pageCount = Math.ceil(proposal.slots.length / PAGE_SIZE);
    const first = this.page * PAGE_SIZE;
    const slots = proposal.slots.slice(first, first + PAGE_SIZE);
    return html`<section class="root" part="root">
      <header part="summary">
        <div class="meeting"><strong title=${proposal.title}>${proposal.title}</strong>${proposal.attendeeSummary ? html`<span>${proposal.attendeeSummary}</span>` : nothing}</div>
        <span class="timezone" title=${proposal.timeZone}>${proposal.timeZone}</span>
      </header>
      <div class="settings">
        <label>Duration
          <aui-select label="Meeting duration" .value=${String(proposal.durationMinutes)}
            .options=${proposal.durationOptions.map(value => ({ value: String(value), label: `${value} min` }))}
            state="ready" ?disabled=${this.blocked}
            @aui-select-changed=${(event: CustomEvent<{ value: string }>) => { event.stopPropagation(); this.changeDuration(Number(event.detail.value)); }}>
          </aui-select>
        </label>
        <span class="instruction">Choose a proposed time</span>
      </div>
      <div class="slots" part="slots" role="group" aria-label="Proposed meeting times">
        ${slots.map(slot => {
          const formatted = this.format(slot);
          const unavailable = slot.status === 'busy' || slot.status === 'conflict';
          const selected = proposal.selectedSlotId === slot.id;
          return html`<button type="button" class=${`slot ${slot.status}`} part="slot" ?disabled=${this.blocked || unavailable}
            aria-pressed=${String(selected)} aria-label=${`${formatted.day} at ${formatted.time}. ${slot.status}${slot.statusDetail ? `. ${slot.statusDetail}` : ''}`}
            @click=${() => this.selectSlot(slot)}>
            <span><strong>${formatted.day}</strong><b>${formatted.time}</b></span>
            <span class="status">${slot.statusDetail || (slot.status === 'free' ? 'Free' : slot.status === 'tentative' ? 'Tentative' : slot.status === 'busy' ? 'Busy' : 'Conflict')}</span>
          </button>`;
        })}
      </div>
      <footer>
        <span>${proposal.slots.length} proposed time${proposal.slots.length === 1 ? '' : 's'}</span>
        ${pageCount > 1 ? html`<div class="pager">${this.pagerButton('Previous', this.page - 1, this.page === 0)}<span>${this.page + 1}/${pageCount}</span>${this.pagerButton('Next', this.page + 1, this.page + 1 >= pageCount)}</div>` : nothing}
      </footer>
    </section>`;
  }
}

export const AvailabilityPickerEntry = defineComponent({
  name: 'AvailabilityPicker',
  tagName: 'aui-availability-picker',
  description: 'Show a compact, host-controlled meeting summary and bounded free/busy proposals inside chat. Keep the time zone visible, let a person request a duration or selectable time, and leave provider queries, meeting creation, and confirmation to the host.',
  props: z.object({
    proposal: availabilityProposalSchema.describe('Complete host-calculated meeting context and proposed times.'),
    disabled: z.boolean().optional().describe('Make duration and time controls inert while the host handles a request or after confirmation.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('The host-provided surface state.'),
  }),
  elementProperties: [{ name: 'proposal', kind: 'json' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' }],
  events: {
    SelectionRequested: {
      browserName: 'aui-availability-selection-requested',
      description: 'Request a proposed time without creating or updating a meeting.',
      detail: z.object({
        slotId: z.string().describe('Stable id of the proposed time the person chose.'),
        start: instant('Inclusive ISO 8601 start of the chosen proposal.'),
        end: instant('Exclusive ISO 8601 end of the chosen proposal.'),
      }),
    },
    ChangeRequested: {
      browserName: 'aui-availability-change-requested',
      description: 'Request a new duration so the host can recalculate availability.',
      detail: z.object({ durationMinutes: wholeNumber().min(5).max(480).describe('Requested meeting duration in minutes.') }),
    },
  },
  acceptsChildren: false,
  personalization: null,
  states: STATE_COPY,
  parts: ['root', 'summary', 'slots', 'slot', 'state', 'state-glyph', 'state-action'],
  preview: { props: { proposal: SAMPLE_AVAILABILITY, disabled: false, state: 'ready' } },
  render: ({ props, dispatch }) => html`<aui-availability-picker .proposal=${props.proposal} ?disabled=${props.disabled === true} state=${String(props.state)}
    @aui-availability-selection-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    @aui-availability-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-availability-picker>`,
});

registerComponent(AvailabilityPickerEntry);
