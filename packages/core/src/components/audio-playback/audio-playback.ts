import { css, html, nothing, unsafeCSS } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { getLocaleContext, formatMessage } from '../../localization.js';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './audio-playback.css?inline';

const stateCopy = {
  loading: { title: 'Loading audio' },
  streaming: { title: 'Preparing audio' },
  empty: { title: 'No audio to play', action: 'Choose audio source' },
  error: { title: 'Audio is unavailable', action: 'Retry' },
  offline: { title: 'Audio unavailable offline', action: 'Reconnect' },
  ready: { title: 'Audio playback' },
} as const satisfies SurfaceStateCopy;

const seconds = z.number().min(0).max(604_800);
const cueSchema = z.object({
  startSeconds: seconds.describe('Timestamp at which this transcript cue begins.'),
  text: limitedText().trim().min(1).max(1_024).describe('Plain transcript text at this timestamp.'),
});
const cuesSchema = z.array(cueSchema).max(100).refine(cues =>
  cues.every((cue, index) => index === 0 || cue.startSeconds > cues[index - 1]!.startSeconds),
  'Transcript cues must be sorted by strictly increasing start time.',
);
export type AudioCue = Readonly<z.infer<typeof cueSchema>>;

function clock(seconds: number): string {
  const total = Math.floor(seconds);
  const remainder = String(total % 60).padStart(2, '0');
  return `${Math.floor(total / 60)}:${remainder}`;
}

@customElement('aui-audio-playback')
export class AudioPlayback extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = stateCopy;

  @property({ type: String }) accessor label = '';
  @property({ type: Number, attribute: 'duration-seconds' }) accessor durationSeconds = 0;
  @property({ type: Number, attribute: 'position-seconds' }) accessor positionSeconds = 0;
  @property({ type: Boolean }) accessor playing = false;
  @property({ type: Boolean, reflect: true }) accessor disabled = false;
  @property({ attribute: false }) accessor cues: readonly AudioCue[] = [];

  protected override get stateKind(): SurfaceState {
    const state = super.stateKind;
    if (state !== 'ready') return state;
    if (!seconds.safeParse(this.durationSeconds).success || !seconds.safeParse(this.positionSeconds).success ||
      this.positionSeconds > this.durationSeconds || !cuesSchema.safeParse(this.cues).success ||
      this.cues.some(cue => cue.startSeconds >= this.durationSeconds)) return 'error';
    if (this.durationSeconds === 0) return 'empty';
    return this.label.trim() ? 'ready' : 'error';
  }

  private toggle(): void {
    if (this.disabled || this.stateKind !== 'ready') return;
    this.dispatchEvent(new CustomEvent('aui-audio-playback-toggle-requested', {
      detail: { playing: !this.playing }, bubbles: true, composed: true,
    }));
  }

  private seek(positionSeconds: number): void {
    if (this.disabled || this.stateKind !== 'ready' || !seconds.safeParse(positionSeconds).success ||
      positionSeconds > this.durationSeconds) return;
    this.dispatchEvent(new CustomEvent('aui-audio-playback-seek-requested', {
      detail: { positionSeconds }, bubbles: true, composed: true,
    }));
  }

  private onSeek(event: Event): void {
    const target = event.currentTarget;
    if (!(target instanceof HTMLInputElement)) return;
    this.seek(target.valueAsNumber);
    target.valueAsNumber = this.positionSeconds;
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady() {
    const context = getLocaleContext(this);
    const play = formatMessage(context, 'audioPlayback.play', 'Play');
    const pause = formatMessage(context, 'audioPlayback.pause', 'Pause');
    const seek = formatMessage(context, 'audioPlayback.seek', 'Seek audio');
    const transcript = formatMessage(context, 'audioPlayback.transcript', 'Transcript');
    const elapsed = clock(this.positionSeconds);
    const total = clock(this.durationSeconds);
    const currentCue = this.cues.reduce((index, cue, next) => cue.startSeconds <= this.positionSeconds ? next : index, -1);
    return html`
      <section class="root" part="root" aria-labelledby="audio-label">
        <h2 id="audio-label" part="label">${this.label}</h2>
        <div class="controls" part="controls">
          <button type="button" part="playback" ?disabled=${this.disabled} @click=${this.toggle}>
            ${this.playing ? pause : play}
          </button>
          <input type="range" part="seek" aria-label=${seek}
            aria-valuetext=${formatMessage(context, 'audioPlayback.position', '{elapsed} of {total}', { elapsed, total })}
            min="0" max=${this.durationSeconds} step="0.1" .value=${String(this.positionSeconds)}
            ?disabled=${this.disabled} @input=${this.onSeek}>
          <span class="position" part="position">${elapsed} / ${total}</span>
        </div>
        ${this.cues.length ? html`
          <ol class="cues" part="transcript" aria-label=${transcript}>
            ${this.cues.map((cue, index) => html`
              <li>
                <button class="cue" type="button" part="cue" aria-current=${index === currentCue ? 'time' : nothing}
                  ?disabled=${this.disabled} @click=${() => this.seek(cue.startSeconds)}>
                  <span class="timestamp">${clock(cue.startSeconds)}</span> <span>${cue.text}</span>
                </button>
              </li>`)}
          </ol>` : nothing}
      </section>
    `;
  }
}

export const AudioPlaybackEntry = defineComponent({
  name: 'AudioPlayback',
  tagName: 'aui-audio-playback',
  description: 'Control a host-owned recording, play or pause audio, seek by time, and follow transcript cues when available. Forward interactions to the host media transport, then reflect the real position and playing state.',
  props: z.object({
    label: limitedText().trim().min(1).max(160).describe('Heading for the recording and its playback controls.'),
    durationSeconds: seconds.describe('Duration of the recording in seconds. A zero duration has no playable audio.'),
    positionSeconds: seconds.default(0).describe('Current acknowledged position in seconds, at most the total duration.'),
    playing: z.boolean().default(false).describe('Whether the host is actually playing audio.'),
    disabled: z.boolean().default(false).describe('Whether the host has suspended playback and seek requests.'),
    cues: cuesSchema.default([]).describe('Optional transcript cues, sorted by start time.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).default('ready').describe('Availability of the recording.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'durationSeconds', kind: 'number' },
    { name: 'positionSeconds', kind: 'number' }, { name: 'playing', kind: 'boolean' },
    { name: 'disabled', kind: 'boolean' }, { name: 'cues', kind: 'json' }, { name: 'state', kind: 'string' },
  ],
  events: {
    ToggleRequested: {
      browserName: 'aui-audio-playback-toggle-requested',
      description: 'Ask the host to play or pause the current recording.',
      detail: z.object({ playing: z.boolean().describe('Whether the host should start playback.') }),
    },
    SeekRequested: {
      browserName: 'aui-audio-playback-seek-requested',
      description: 'Ask the host to move playback to an absolute timestamp in seconds.',
      detail: z.object({ positionSeconds: seconds.describe('Requested position in seconds.') }),
    },
  },
  acceptsChildren: false,
  personalization: null,
  states: stateCopy,
  parts: ['root', 'label', 'controls', 'playback', 'seek', 'position', 'transcript', 'cue', 'state', 'state-glyph', 'state-action'],
  preview: { props: {
    label: 'West dock voice note',
    durationSeconds: 9.4,
    positionSeconds: 3.6,
    cues: [{ startSeconds: 0, text: 'The west ramp needs a check.' }, { startSeconds: 3.6, text: 'Ask Casey to post the inspection result.' }],
    state: 'ready',
  } },
  render: ({ props, dispatch }) => html`<aui-audio-playback
    .label=${String(props.label ?? '')}
    .durationSeconds=${Number(props.durationSeconds ?? 0)}
    .positionSeconds=${Number(props.positionSeconds ?? 0)}
    .playing=${props.playing === true} .disabled=${props.disabled === true}
    .cues=${props.cues ?? []} state=${String(props.state ?? 'ready')}
    @aui-audio-playback-toggle-requested=${(event: CustomEvent) => dispatch?.(event.detail)}
    @aui-audio-playback-seek-requested=${(event: CustomEvent) => dispatch?.(event.detail)}
  ></aui-audio-playback>`,
});

registerComponent(AudioPlaybackEntry);
