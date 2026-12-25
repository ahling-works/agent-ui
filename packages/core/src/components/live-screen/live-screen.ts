import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { approvedImageUrl } from '../../image-source.js';
import type { SurfaceState } from '../../states.js';
import styles from './live-screen.css?inline';

const STATE_COPY = {
  loading: { title: 'Waiting for the first frame' },
  streaming: { title: 'New frames are arriving', detail: 'The picture updates as each step finishes.' },
  empty: { title: 'No frames yet', detail: 'This session has not captured a step.', action: 'Start the session' },
  error: { title: 'Could not show this screen', detail: 'Check the session label and the frame address.' },
  offline: { title: 'Showing the last frame received', detail: 'Reconnect to see newer steps.', action: 'Reconnect' },
  ready: { title: 'Screen' },
} as const satisfies SurfaceStateCopy;

export const LIVE_SCREEN_STATUSES = ['live', 'paused', 'ended'] as const;
export type LiveScreenStatus = (typeof LIVE_SCREEN_STATUSES)[number];

const STATUS_COPY: Readonly<Record<LiveScreenStatus, string>> = { live: 'Live', paused: 'Paused', ended: 'Ended' };
const MAX_LABEL_LENGTH = 120;
const MAX_DETAIL_LENGTH = 200;
const MAX_FPS = 1_000;
export const LIVE_SCREEN_IMAGE_EVENT = 'aui-live-screen-image-url-requested';

function boundedText(value: unknown, maxLength: number): string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength ? value : '';
}

/**
 * One running session's screen as a wall tile: the latest frame, what the session is, whether it is
 * live, and how smoothly it is running. The frame is a still per step; the host swaps `frameUrl` as
 * steps finish. The component never fetches anything itself, and a remote frame draws only with the
 * host's approval.
 */
@customElement('aui-live-screen')
export class LiveScreen extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
  protected override get reservesReadyBox(): boolean { return true; }
  protected override get keepsContentWhenOffline(): boolean { return true; }

  /** What this screen belongs to, e.g. "Run 4 · Legion Go". */
  @property({ type: String }) accessor label = '';
  /** The latest frame. Relative URLs draw as given; https URLs need host approval. */
  @property({ type: String, attribute: 'frame-url' }) accessor frameUrl = '';
  /** What the frame shows, read to people who cannot see it. */
  @property({ type: String, attribute: 'frame-alt' }) accessor frameAlt = '';
  /** Whether the session is live, paused or ended. */
  @property({ type: String }) accessor status: LiveScreenStatus = 'live';
  /** The step the frame was taken at, e.g. "Step 12: entering the plaza". */
  @property({ type: String }) accessor step = '';
  /** Frames per second the session is running at. Leave unset when unknown. */
  @property({ type: Number }) accessor fps: number | null = null;

  @state() private accessor frameFailed = false;
  private drawableUrl: string | undefined;

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has('frameUrl')) return;
    this.frameFailed = false;
    this.drawableUrl = approvedImageUrl(this, LIVE_SCREEN_IMAGE_EVENT, this.label || 'frame', this.frameUrl);
  }

  protected override get stateKind(): SurfaceState {
    const kind = this.requireNonBlank(super.stateKind, boundedText(this.label, MAX_LABEL_LENGTH));
    if (kind !== 'ready') return kind;
    return LIVE_SCREEN_STATUSES.includes(this.status) ? 'ready' : 'error';
  }

  protected override renderLoading(): TemplateResult {
    // The frame, then the label line with the status dot beside it.
    return html`<span class="sk-block"></span><span class="sk-row"><span class="sk-line"></span><span class="sk-circle"></span></span>`;
  }

  private renderFrame(): TemplateResult {
    const alt = boundedText(this.frameAlt, MAX_DETAIL_LENGTH);
    if (!this.drawableUrl || this.frameFailed) {
      const why = this.frameUrl.trim() === '' ? 'No frame captured yet' : 'This frame could not be shown';
      return html`<div class="frame placeholder" part="frame"><span>${why}</span></div>`;
    }
    return html`<div class="frame" part="frame">
      <img src=${this.drawableUrl} alt=${alt} referrerpolicy="no-referrer" @error=${() => { this.frameFailed = true; }} />
    </div>`;
  }

  private renderFps(): TemplateResult | typeof nothing {
    const fps = this.fps;
    if (fps === null || !Number.isFinite(fps) || fps < 0 || fps > MAX_FPS) return nothing;
    return html`<span class="fps" part="fps"><span class="fps-value">${Math.round(fps)}</span> fps</span>`;
  }

  protected override renderReady(): TemplateResult {
    const step = boundedText(this.step, MAX_DETAIL_LENGTH);
    return html`<figure class="root" part="root" data-status=${this.status}>
      ${this.renderFrame()}
      <figcaption class="meta">
        <span class="title-row">
          <span class="label" part="label" dir="auto">${this.label}</span>
          <span class="status" part="status" data-status=${this.status}><span class="dot" aria-hidden="true"></span>${STATUS_COPY[this.status]}</span>
        </span>
        <span class="detail-row">
          ${step ? html`<span class="step" dir="auto">${step}</span>` : nothing}
          ${this.renderFps()}
        </span>
      </figcaption>
    </figure>`;
  }
}

export const LiveScreenEntry = defineComponent({
  name: 'LiveScreen',
  tagName: 'aui-live-screen',
  description:
    'Show one running session\'s screen as a tile: its latest frame, what it is, whether it is live, ' +
    'paused or ended, the step the frame was taken at, and its frame rate. Put several in a Grid to ' +
    'watch a wall of runs. Give each frame an alt text that says what is on screen. Do not use it ' +
    'for a static picture or a chart; it is for a session that keeps producing frames.',
  props: z.object({
    label: limitedText().trim().min(1).max(MAX_LABEL_LENGTH).describe('What this screen belongs to, e.g. "Run 4 · Legion Go".'),
    frameUrl: limitedText().max(2_048).optional().describe('The latest frame. A relative URL, or an https URL the host approves.'),
    frameAlt: limitedText().max(MAX_DETAIL_LENGTH).optional().describe('What the frame shows, for people who cannot see it.'),
    status: z.enum(LIVE_SCREEN_STATUSES).describe('Whether the session is live, paused or ended.'),
    step: limitedText().max(MAX_DETAIL_LENGTH).optional().describe('The step the frame was taken at, e.g. "Step 12: entering the plaza".'),
    fps: z.number().finite().min(0).max(MAX_FPS).optional().describe('Frames per second the session is running at. Omit when unknown.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'frameUrl', kind: 'string' },
    { name: 'frameAlt', kind: 'string' },
    { name: 'status', kind: 'string' },
    { name: 'step', kind: 'string' },
    { name: 'fps', kind: 'number' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'frame', 'label', 'status', 'fps', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  // No frame here: a full-width picture against the page edge does not screenshot identically twice.
  // The `ended-run` presentation shows one.
  preview: {
    props: { label: 'Run 4 · Legion Go', status: 'live', step: 'Step 12: entering the plaza', fps: 58, state: 'ready' },
  },
  render: ({ props }) => html`<aui-live-screen
    label=${String(props.label ?? '')}
    frame-url=${String(props.frameUrl ?? '')}
    frame-alt=${String(props.frameAlt ?? '')}
    status=${String(props.status ?? 'live')}
    step=${String(props.step ?? '')}
    .fps=${typeof props.fps === 'number' ? props.fps : null}
    state=${String(props.state ?? 'ready')}
  ></aui-live-screen>`,
});

registerComponent(LiveScreenEntry);
