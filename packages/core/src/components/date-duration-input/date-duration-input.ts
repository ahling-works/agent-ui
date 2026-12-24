import { css, html, nothing, unsafeCSS, type PropertyValues } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { defineComponent, formatDate, formatMessage, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { LocaleController } from '../../locale-controller.js';
import { stateStyles } from '../../state-styles.js';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import {
  dateDurationValueSchema, MAX_DURATION_MINUTES, resolveDateDuration, timeZoneSchema,
  type DateDurationResolution, type DateDurationValue,
} from './date-duration-range.js';
import styles from './date-duration-input.css?inline';

export { dateDurationValueSchema, resolveDateDuration } from './date-duration-range.js';
export type { DateDurationResolution, DateDurationValue } from './date-duration-range.js';

const STATE_COPY = {
  loading: { title: 'Loading date and duration' },
  streaming: { title: 'Updating date and duration' },
  empty: { title: 'No schedule selected', detail: 'Choose a schedule to set its start and duration.', action: 'Choose schedule' },
  error: { title: 'Could not read the schedule', detail: 'Check the date, time zone and duration.', action: 'Retry' },
  offline: { title: 'Schedule editing paused', detail: 'Reconnect before changing the schedule.', action: 'Reconnect' },
  ready: { title: 'Date and duration' },
} as const satisfies SurfaceStateCopy;

const zoneOptions = z.array(timeZoneSchema).max(50);
const dateFormat: Intl.DateTimeFormatOptions = {
  weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  timeZoneName: 'short',
};
const occurrenceFormat: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', timeZoneName: 'shortOffset' };

@customElement('aui-date-duration-input')
export class DateDurationInput extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor label = '';
  @property({ attribute: false }) accessor value: DateDurationValue | undefined;
  @property({ type: Array }) accessor timeZones: readonly string[] = [];
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  private readonly locale = new LocaleController(this);
  private confirmed: { value: DateDurationValue; resolution: DateDurationResolution } | undefined;
  private zones: readonly string[] | undefined = [];

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('value')) {
      const result = dateDurationValueSchema.safeParse(this.value);
      this.confirmed = result.success ? { value: result.data, resolution: resolveDateDuration(result.data) } : undefined;
    }
    if (changed.has('timeZones')) {
      const result = zoneOptions.safeParse(this.timeZones);
      this.zones = result.success ? result.data : undefined;
    }
  }

  protected override get stateKind() {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    if (this.value === undefined) return 'empty';
    return this.confirmed && this.zones && this.label.trim() ? 'ready' : 'error';
  }

  protected override get reservesReadyBox(): boolean { return true; }

  private t(id: string, fallback: string): string {
    return formatMessage(this.locale.context, 'dateDuration.' + id, fallback);
  }

  private request(value: DateDurationValue): void {
    if (this.disabled || this.stateKind !== 'ready') return;
    const parsed = dateDurationValueSchema.safeParse(value);
    if (!parsed.success) return;
    this.requestUpdate();
    this.dispatchEvent(new CustomEvent('aui-date-duration-change-requested', {
      detail: { value: parsed.data }, bubbles: true, composed: true,
    }));
  }

  private changeStart(event: Event, value: DateDurationValue): void {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;
    const { timeZone, durationMinutes } = value;
    this.request({ startLocal: event.currentTarget.value, timeZone, durationMinutes });
  }

  private changeZone(event: Event, value: DateDurationValue): void {
    if (!(event.currentTarget instanceof HTMLSelectElement)) return;
    const { startLocal, durationMinutes } = value;
    this.request({ startLocal, timeZone: event.currentTarget.value, durationMinutes });
  }

  private changeDuration(event: Event, value: DateDurationValue): void {
    if (!(event.currentTarget instanceof HTMLInputElement) || !event.currentTarget.reportValidity()) return;
    this.request({ ...value, durationMinutes: event.currentTarget.valueAsNumber });
  }

  private foldChoices(value: DateDurationValue, occurrences: { earlier: string; later: string }) {
    const context = { ...this.locale.context, timeZone: value.timeZone };
    return html`<div role="group" aria-label=${this.t('chooseOccurrence', 'Choose which time to use')}>
      <p>${this.t('repeated', 'The clock repeats this time. Choose which occurrence to use.')}</p>
      <div class="options">
        <button type="button" aria-pressed=${String(value.occurrence === 'earlier')} @click=${() => this.request({ ...value, occurrence: 'earlier' })}>
          ${this.t('first', 'First')} · ${formatDate(occurrences.earlier, context, occurrenceFormat)}
        </button>
        <button type="button" aria-pressed=${String(value.occurrence === 'later')} @click=${() => this.request({ ...value, occurrence: 'later' })}>
          ${this.t('second', 'Second')} · ${formatDate(occurrences.later, context, occurrenceFormat)}
        </button>
      </div>
    </div>`;
  }

  private renderResolution(value: DateDurationValue, resolution: DateDurationResolution) {
    const context = { ...this.locale.context, timeZone: value.timeZone };
    switch (resolution.kind) {
      case 'missing':
        return html`<p id="range-note">${this.t('missing', 'Choose a start to calculate the end time.')}</p>`;
      case 'gap':
        return html`<p id="range-note">${this.t('gap', 'This time is skipped when the clock changes. Choose a different start.')}</p>`;
      case 'fold':
        return html`<p>${this.t('pendingOccurrence', 'Choose an occurrence to calculate the end time.')}</p>`;
      case 'ready':
        return html`<dl class="resolved" part="resolved">
          <div><dt>${this.t('starts', 'Starts')}</dt><dd><time datetime=${resolution.start}>${formatDate(resolution.start, context, dateFormat)}</time></dd></div>
          <div><dt>${this.t('ends', 'Ends')}</dt><dd><time datetime=${resolution.end}>${formatDate(resolution.end, context, dateFormat)}</time></dd></div>
        </dl>`;
    }
  }

  protected override renderLoading() {
    return html`<span class="sk-row"><span class="sk-block"></span><span class="sk-block"></span></span><span class="sk-line"></span>`;
  }

  protected override renderReady() {
    if (!this.confirmed || !this.zones) return html``;
    const { value, resolution } = this.confirmed;
    const zones = [...new Set([value.timeZone, ...this.zones])];
    const editable = !this.disabled && this.stateKind === 'ready';
    const occurrences = 'occurrences' in resolution ? resolution.occurrences : undefined;
    return html`<fieldset class="root" part="root" ?disabled=${!editable}>
      <legend>${this.label}</legend>
      <div class="inputs">
        <label>${this.t('start', 'Local start')}
          <input type="datetime-local" part="start" .value=${live(value.startLocal)}
            aria-invalid=${resolution.kind === 'gap' ? 'true' : nothing}
            aria-describedby=${resolution.kind === 'gap' ? 'range-note' : nothing}
            @change=${(event: Event) => this.changeStart(event, value)}>
        </label>
        <label>${this.t('zone', 'Time zone')}
          <select part="timezone" @change=${(event: Event) => this.changeZone(event, value)}>
            ${zones.map(zone => html`<option value=${zone} .selected=${live(zone === value.timeZone)}>${zone.replaceAll('_', ' ')}</option>`)}
          </select>
        </label>
        <label>${this.t('duration', 'Duration in minutes')}
          <input part="duration" type="number" min="1" max=${MAX_DURATION_MINUTES} step="1" required
            .value=${live(String(value.durationMinutes))} @change=${(event: Event) => this.changeDuration(event, value)}>
        </label>
      </div>
      <div class="fold" part="occurrences" ?hidden=${!occurrences}>
        ${occurrences ? this.foldChoices(value, occurrences) : nothing}
      </div>
      <div class="result" role="status" aria-atomic="true">${this.renderResolution(value, resolution)}</div>
    </fieldset>`;
  }
}

const sample: DateDurationValue = { startLocal: '2026-12-09T16:45', timeZone: 'America/Los_Angeles', durationMinutes: 45 };
const state = z.enum(['loading', 'streaming', 'empty', 'ready', 'error', 'offline']);
const propsSchema = z.object({
  label: limitedText().min(1).max(160).describe('Visible name of the schedule or draft.'),
  value: dateDurationValueSchema.optional().describe('Host-owned local start, time zone, duration, and optional occurrence.'),
  timeZones: zoneOptions.optional().describe('Additional supported zones to offer. The current zone is included.'),
  disabled: z.boolean().optional().describe('Keep the schedule visible but pause editing.'),
  state: state.describe('Host-owned surface state.'),
});

export const DateDurationInputEntry = defineComponent({
  name: 'DateDurationInput',
  tagName: 'aui-date-duration-input',
  description: 'Edit a local start, IANA time zone and elapsed duration. Show the resolved start and end, a skipped time, or two occurrences of a repeated time. Report a proposal so the host can validate and commit the schedule.',
  props: propsSchema,
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'value', kind: 'json' },
    { name: 'timeZones', kind: 'json' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    ChangeRequested: {
      browserName: 'aui-date-duration-change-requested',
      description: 'Request a new wall-clock value, duration, or occurrence. The host owns acceptance and persistence.',
      detail: z.object({ value: dateDurationValueSchema.describe('The proposed schedule value with no committed operation.') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'start', 'timezone', 'duration', 'resolved', 'occurrences', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { label: 'West Dock shift handoff', value: sample, timeZones: ['UTC', 'America/Los_Angeles', 'Europe/London'], state: 'ready' } },
  render: ({ props, dispatch }) => html`<aui-date-duration-input label=${String(props.label ?? '')}
    .value=${props.value} .timeZones=${props.timeZones ?? []} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')}
    @aui-date-duration-change-requested=${(event: Event) => { if (event instanceof CustomEvent) dispatch?.(event.detail); }}
  ></aui-date-duration-input>`,
});
registerComponent(DateDurationInputEntry);
