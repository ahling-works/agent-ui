import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { instant, limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatDate, formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import { FocusReturnController } from '../../controllers/focus-return-controller.js';
import { ignoreHeldPress } from '../../keyboard-navigation.js';
import styles from './control-tile.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this control' },
  streaming: { title: 'Details are still arriving', detail: 'The switch works once they settle.' },
  empty: { title: 'Nothing to control here', detail: 'No device or service is linked to this tile.', action: 'Choose one' },
  error: { title: 'Could not show this control', detail: 'Its name, its reason or its end time is missing or unreadable.', action: 'Retry' },
  offline: { title: 'Showing the last known state', detail: 'The connection dropped, so the switch is paused.', action: 'Reconnect' },
  ready: { title: 'Control' },
} as const satisfies SurfaceStateCopy;

export const CONTROL_TILE_CONDITIONS = ['steady', 'pending', 'settled', 'unavailable', 'attention'] as const;
export type ControlTileCondition = (typeof CONTROL_TILE_CONDITIONS)[number];

export const CONTROL_TILE_LIMITS = Object.freeze({ label: 120, detail: 240, reason: 300 });

export type ControlTileChangeDetail = { readonly checked: boolean };
export type ControlTileTimerCancelDetail = { readonly until: string };

/** The longest delay a browser timer holds; a later end is looked at again when it runs out. */
const MAX_TIMEOUT = 2_147_483_647;

const optionalInstant = instant('An instant.').optional();
const dataSchema = z.object({
  label: limitedText().trim().min(1).max(CONTROL_TILE_LIMITS.label),
  detail: limitedText().max(CONTROL_TILE_LIMITS.detail),
  condition: z.enum(CONTROL_TILE_CONDITIONS),
  reason: limitedText().max(CONTROL_TILE_LIMITS.reason),
  until: optionalInstant,
  now: optionalInstant,
});

/**
 * One switchable thing and its honest state.
 *
 * CONTROLLED. A press reports the position the person wants and the tile stays
 * exactly as it was: the host shows `pending` while the thing is asked, and the
 * new `checked` once the thing has answered. The event names the wanted position rather
 * than "toggle", so a second press before the host has rendered repeats the
 * same request instead of undoing it.
 *
 * The switch is `aria-disabled` rather than `disabled` while it cannot act.
 * A disabled button drops focus, and `pending` starts on the very press the
 * person just made.
 */
@customElement('aui-control-tile')
export class ControlTile extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What is being switched, such as "Porch light". */
  @property({ type: String }) accessor label = '';

  /** Where or what it is, on one line. */
  @property({ type: String }) accessor detail = '';

  /** The last position the thing itself reported, never the one asked for. */
  @property({ type: Boolean }) accessor checked = false;

  /** How the thing is doing. */
  @property({ type: String }) accessor condition: ControlTileCondition = 'steady';

  /** Why it needs attention or cannot be reached. */
  @property({ type: String }) accessor reason = '';

  /** When it is due to turn itself off. Drawn only while it is on. */
  @property({ type: String }) accessor until: string | undefined;

  /** The instant `until` is compared with. Omit to use this device's clock. */
  @property({ type: String }) accessor now: string | undefined;

  @state() private accessor announcement = '';

  /** Whether the person asked for something here and has not heard how it went. */
  private asked = false;
  private spoken = '';
  private expiry: ReturnType<typeof setTimeout> | undefined;
  private readonly focusReturn = new FocusReturnController(this, {
    available: () => this.stateKind === 'ready',
    fallback: () => ['switch'],
  });

  override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    clearTimeout(this.expiry);
    super.disconnectedCallback();
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready' && supplied !== 'offline') return supplied;
    return this.dataIsValid ? supplied : 'error';
  }

  private get dataIsValid(): boolean {
    const parsed = dataSchema.safeParse({
      label: this.label, detail: this.detail ?? '', condition: this.condition, reason: this.reason ?? '',
      until: this.until || undefined, now: this.now || undefined,
    });
    return parsed.success && (parsed.data.condition !== 'attention' || parsed.data.reason.trim() !== '');
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  private get operable(): boolean {
    return this.stateKind === 'ready' && this.condition !== 'pending' && this.condition !== 'unavailable';
  }

  /** The end time in milliseconds, while there is one worth showing. */
  private get endsAt(): number | undefined {
    if (!this.until || !this.checked || this.condition === 'unavailable') return undefined;
    const time = Date.parse(this.until);
    return Number.isFinite(time) ? time : undefined;
  }

  private get nowTime(): number {
    const supplied = this.now ? Date.parse(this.now) : Number.NaN;
    return Number.isFinite(supplied) ? supplied : Date.now();
  }

  protected override willUpdate(): void {
    if (!this.asked || this.stateKind !== 'ready') return;
    const words = this.spokenStatus();
    if (words === this.spoken) return;
    this.spoken = words;
    this.announcement = words;
    // The answer has been read out. What the thing does next by itself is not news here.
    if (this.condition !== 'pending') this.asked = false;
  }

  protected override updated(): void {
    clearTimeout(this.expiry);
    const { endsAt } = this;
    if (endsAt === undefined || this.now || !this.isConnected) return;
    const left = endsAt - Date.now();
    if (left > 0) this.expiry = setTimeout(() => this.requestUpdate(), Math.min(left, MAX_TIMEOUT));
  }

  override focus(): void {
    this.focusReturn.focus('switch');
  }

  private expectAnswer(): void {
    this.asked = true;
    this.announcement = '';
    this.spoken = this.spokenStatus();
  }

  private requestChange(): void {
    if (!this.operable) return;
    this.expectAnswer();
    this.dispatchEvent(new CustomEvent<ControlTileChangeDetail>('aui-control-tile-change-requested', {
      detail: { checked: !this.checked }, bubbles: true, composed: true,
    }));
  }

  private requestTimerCancel(): void {
    if (!this.operable || !this.until) return;
    this.expectAnswer();
    this.dispatchEvent(new CustomEvent<ControlTileTimerCancelDetail>('aui-control-tile-timer-cancel-requested', {
      detail: { until: this.until }, bubbles: true, composed: true,
    }));
  }

  /** The status as one sentence with the name, and the timer when there is one. */
  private spokenStatus(): string {
    const context = getLocaleContext(this);
    const { endsAt } = this;
    const parts = [this.statusWords(context), ...(endsAt === undefined ? [] : [this.timerWords(context, endsAt)])];
    return `${this.label}: ${parts.join('. ')}`;
  }

  private statusWords(context: LocaleContext): string {
    const say = (id: string, on: string, off: string) =>
      formatMessage(context, `controlTile.${id}.${this.checked ? 'on' : 'off'}`, this.checked ? on : off);
    switch (this.condition) {
      case 'pending': return say('pending', 'Still on, waiting for an answer', 'Still off, waiting for an answer');
      case 'settled': return say('settled', 'On, done', 'Off, done');
      case 'unavailable': return say('unavailable', 'Not responding, last known on', 'Not responding, last known off');
      case 'attention': return say('attention', 'On, needs attention', 'Off, needs attention');
      default: return say('steady', 'On', 'Off');
    }
  }

  private timerWords(context: LocaleContext, endsAt: number): string {
    const now = this.nowTime;
    const day = (time: number) => formatDate(time, context, { calendar: 'gregory', year: 'numeric', month: 'numeric', day: 'numeric' });
    const time = formatDate(endsAt, context, {
      calendar: 'gregory', hour: 'numeric', minute: '2-digit',
      ...(day(now) === day(endsAt) ? {} : { month: 'short', day: 'numeric' }),
    });
    return endsAt > now
      ? formatMessage(context, 'controlTile.until', 'On until {time}', { time })
      : formatMessage(context, 'controlTile.overdue', 'Was due to turn off at {time}', { time });
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span>`;
  }

  private renderTimer(context: LocaleContext): TemplateResult | typeof nothing {
    const { endsAt } = this;
    if (endsAt === undefined) return nothing;
    return html`<div class="timer" part="timer">
      <span id="timer">${this.timerWords(context, endsAt)}</span>
      <button class="cancel" part="timer-cancel" type="button" data-focus-key="cancel"
        aria-describedby="timer" aria-disabled=${this.operable ? nothing : 'true'}
        aria-label=${formatMessage(context, 'controlTile.cancelTimerFor', 'Cancel timer for {label}', { label: this.label })}
        @keydown=${ignoreHeldPress} @click=${() => this.requestTimerCancel()}
      >${formatMessage(context, 'controlTile.cancelTimer', 'Cancel timer')}</button>
    </div>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const condition = CONTROL_TILE_CONDITIONS.includes(this.condition) ? this.condition : 'steady';
    const reason = condition === 'attention' || condition === 'unavailable' ? this.reason?.trim() : '';
    const detail = this.detail?.trim();
    const label = typeof this.label === 'string' ? this.label : '';
    return html`<div class="root" part="root" role="group" aria-labelledby="label"
      data-condition=${condition} ?data-on=${this.checked}>
      <div class="main">
        <div class="text">
          <span class="label" part="label" id="label" dir="auto">${label}</span>
          ${detail ? html`<span class="detail" part="detail" id="detail" dir="auto">${detail}</span>` : nothing}
          <span class="status" part="status" id="status"
            ><span class="mark" aria-hidden="true"></span><span>${this.statusWords(context)}</span></span>
        </div>
        <button class="switch" part="switch" type="button" role="switch" data-focus-key="switch"
          aria-checked=${this.checked ? 'true' : 'false'} aria-labelledby="label"
          aria-describedby=${reason ? 'status reason' : 'status'}
          aria-disabled=${this.operable ? nothing : 'true'}
          @keydown=${ignoreHeldPress} @click=${() => this.requestChange()}
        ><span class="track" aria-hidden="true"><span class="thumb"></span></span></button>
      </div>
      ${reason ? html`<p class="reason" part="reason" id="reason" dir="auto">${reason}</p>` : nothing}
      ${this.renderTimer(context)}
      <p class="visually-hidden" part="announcer" aria-live="polite" aria-atomic="true">${this.announcement}</p>
    </div>`;
  }
}

export const ControlTileEntry = defineComponent({
  name: 'ControlTile',
  tagName: 'aui-control-tile',
  description:
    'Show one real thing that can be switched on or off, such as a device, a service or a background worker, with its ' +
    'true state in words. It is controlled: a press reports ChangeRequested with the position the person wants, and the ' +
    'switch does not move. Answer by setting condition to pending, then set checked to what the thing itself reports. ' +
    'Never set checked to the requested value before the thing has answered. Use settled for the moment after an answer, ' +
    'then steady. Use unavailable when it does not respond, and attention with a reason when a person should look at it. ' +
    'Set until when it is due to turn itself off; cancelling the timer is reported as TimerCancelRequested and leaves it on.',
  whenToUse:
    'Use it when switching reaches something outside the page that can be slow, fail or be out of reach.',
  doNotUse:
    'Do not use it for a yes or no answer or a preference saved with a form; use Toggle. Do not use it to show a figure; ' +
    'use StatTile. Do not use it for a step that needs a person to agree first; use ActionCard.',
  alternatives: ['Toggle', 'StatTile', 'ActionCard', 'StatusPill'],
  props: z.object({
    label: limitedText().trim().min(1).max(CONTROL_TILE_LIMITS.label).describe('What is being switched, such as "Porch light" or "Nightly import".'),
    detail: limitedText().max(CONTROL_TILE_LIMITS.detail).optional().describe('One short line saying where or what it is.'),
    checked: z.boolean().optional().describe('The last position the thing itself reported. Keep the old value while a change is pending. Defaults to false.'),
    condition: z.enum(CONTROL_TILE_CONDITIONS).optional().describe('steady: nothing to add. pending: a change was asked for and not answered. settled: the thing just answered. unavailable: it does not respond. attention: a person should look, and reason says why. Defaults to steady.'),
    reason: limitedText().max(CONTROL_TILE_LIMITS.reason).optional().describe('Why it needs attention or does not respond, in one sentence. Required when condition is attention.'),
    until: instant('When it is due to turn itself off.').optional().describe('When it is due to turn itself off, as an ISO 8601 instant with an offset. Shown only while it is on.'),
    now: instant('The current instant, compared with until.').optional().describe('The instant until is compared with. Omit it to use the clock of the device showing the tile.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. The switch works only while ready.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'detail', kind: 'string' },
    { name: 'checked', kind: 'boolean' },
    { name: 'condition', kind: 'string' },
    { name: 'reason', kind: 'string' },
    { name: 'until', kind: 'string' },
    { name: 'now', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ChangeRequested: {
      browserName: 'aui-control-tile-change-requested',
      description: 'Report that a person pressed the switch. Nothing has changed yet; ask the thing, then update the props.',
      detail: z.object({ checked: z.boolean().describe('The position the person wants.') }),
    },
    TimerCancelRequested: {
      browserName: 'aui-control-tile-timer-cancel-requested',
      description: 'Report that a person wants it to stay on past the end time. Remove until once the timer is gone.',
      detail: z.object({ until: z.string().describe('The end time that was showing.') }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'label', 'detail', 'status', 'switch', 'reason', 'timer', 'timer-cancel', 'announcer',
    'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      state: 'ready', label: 'Meeting room heating', detail: 'Second floor, east side', checked: true, condition: 'attention',
      reason: 'The room has not warmed up in the last hour. Check that the window is closed.',
      until: '2026-03-04T17:30:00Z', now: '2026-03-04T15:10:00Z',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-control-tile
      label=${String(props.label ?? '')}
      detail=${String(props.detail ?? '')}
      ?checked=${props.checked === true}
      condition=${String(props.condition ?? 'steady')}
      reason=${String(props.reason ?? '')}
      .until=${props.until as string | undefined}
      .now=${props.now as string | undefined}
      state=${String(props.state ?? 'ready')}
      @aui-control-tile-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-control-tile-timer-cancel-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-control-tile>
  `,
});

registerComponent(ControlTileEntry);
