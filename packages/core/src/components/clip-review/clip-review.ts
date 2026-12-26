import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { approvedImageUrl } from '../../image-source.js';
import type { SurfaceState } from '../../states.js';
import styles from './clip-review.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing the comparison' },
  streaming: { title: 'The comparison is still arriving', detail: 'One of the frames may change.' },
  empty: { title: 'Nothing to compare yet', detail: 'Both a before and an after frame are needed.', action: 'Choose two frames' },
  error: { title: 'Could not show this comparison', detail: 'Check the title, both frames and the marked point.' },
  offline: { title: 'Showing the last comparison received', detail: 'Reconnect to see a newer one.', action: 'Reconnect' },
  ready: { title: 'Comparison' },
} as const satisfies SurfaceStateCopy;

const MAX_LABEL_LENGTH = 120;
const MAX_TEXT_LENGTH = 200;
const MAX_NOTE_LENGTH = 400;
const FRAME_RATIO = 16 / 9;
export const CLIP_REVIEW_IMAGE_EVENT = 'aui-clip-review-image-url-requested';

/** A point on the after frame, in percent of its width and height from the top left. */
export type ClipReviewMarker = Readonly<{ x: number; y: number; label: string }>;
type Side = 'before' | 'after';

const markerSchema = z.object({
  x: z.number().finite().min(0).max(100).describe('Distance from the left edge, in percent of the frame width.'),
  y: z.number().finite().min(0).max(100).describe('Distance from the top edge, in percent of the frame height.'),
  label: limitedText().trim().min(1).max(MAX_TEXT_LENGTH).describe('What happens at this point, e.g. "Player falls below the deck".'),
});

function boundedText(value: unknown, maxLength: number): string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength ? value : '';
}

/**
 * Two frames of the same moment, before and after a change, with the point that matters marked on the
 * after frame. The host supplies the frames and decides what was compared; the component draws them and
 * never fetches anything itself. A remote frame draws only with the host's approval.
 */
@customElement('aui-clip-review')
export class ClipReview extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
  protected override get reservesReadyBox(): boolean { return true; }
  protected override get keepsContentWhenOffline(): boolean { return true; }

  /** What is being compared, e.g. "Main Street plaza, run 3 and run 4". */
  @property({ type: String }) accessor label = '';
  /** The before frame. Relative URLs draw as given; https URLs need host approval. */
  @property({ type: String, attribute: 'before-url' }) accessor beforeUrl = '';
  /** Names the before frame, e.g. "Run 3". */
  @property({ type: String, attribute: 'before-label' }) accessor beforeLabel = 'Before';
  /** What the before frame shows, for people who cannot see it. */
  @property({ type: String, attribute: 'before-alt' }) accessor beforeAlt = '';
  /** The after frame. Relative URLs draw as given; https URLs need host approval. */
  @property({ type: String, attribute: 'after-url' }) accessor afterUrl = '';
  /** Names the after frame, e.g. "Run 4". */
  @property({ type: String, attribute: 'after-label' }) accessor afterLabel = 'After';
  /** What the after frame shows, for people who cannot see it. */
  @property({ type: String, attribute: 'after-alt' }) accessor afterAlt = '';
  /** The point that matters on the after frame. */
  @property({ attribute: false }) accessor marker: ClipReviewMarker | null = null;
  /** What to look for, in one or two sentences. */
  @property({ type: String }) accessor note = '';

  @state() private accessor failed: ReadonlySet<Side> = new Set();
  @state() private accessor ratios: Partial<Record<Side, number>> = {};
  private drawable: Partial<Record<Side, string>> = {};

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('beforeUrl')) this.refreshFrame('before', this.beforeUrl);
    if (changed.has('afterUrl')) this.refreshFrame('after', this.afterUrl);
  }

  private refreshFrame(side: Side, raw: string): void {
    this.drawable = { ...this.drawable, [side]: approvedImageUrl(this, CLIP_REVIEW_IMAGE_EVENT, side, raw) };
    if (this.failed.has(side)) this.failed = new Set([...this.failed].filter((s) => s !== side));
  }

  /** The picture box takes the image's own shape, so a marker's percentages are of the image and nothing is cropped. */
  private measure(side: Side, image: HTMLImageElement): void {
    const ratio = image.naturalWidth / image.naturalHeight;
    if (Number.isFinite(ratio) && ratio > 0) this.ratios = { ...this.ratios, [side]: ratio };
  }

  private get validMarker(): ClipReviewMarker | null | undefined {
    if (this.marker === null || this.marker === undefined) return null;
    const parsed = markerSchema.safeParse(this.marker);
    return parsed.success ? parsed.data : undefined;
  }

  protected override get stateKind(): SurfaceState {
    const kind = this.requireNonBlank(super.stateKind, boundedText(this.label, MAX_LABEL_LENGTH));
    if (kind !== 'ready') return kind;
    if (this.beforeUrl.trim() === '' || this.afterUrl.trim() === '') return 'empty';
    return this.validMarker === undefined ? 'error' : 'ready';
  }

  protected override renderLoading(): TemplateResult {
    // The moment line, which starts with its round key, then two frames side by side.
    return html`<span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span><span class="sk-row"><span class="sk-block"></span><span class="sk-block"></span></span>`;
  }

  private renderMarker(): TemplateResult | typeof nothing {
    const marker = this.validMarker;
    if (!marker) return nothing;
    return html`<span class="point" part="point" style=${`left: ${marker.x}%; top: ${marker.y}%`} aria-hidden="true"></span>`;
  }

  private renderSide(side: Side, label: string, alt: string): TemplateResult {
    const url = this.drawable[side];
    const name = boundedText(label, MAX_TEXT_LENGTH) || (side === 'before' ? 'Before' : 'After');
    const ratio = this.ratios[side] ?? FRAME_RATIO;
    const width = Math.min(1, ratio / FRAME_RATIO) * 100;
    const height = Math.min(1, FRAME_RATIO / ratio) * 100;
    const picture = url && !this.failed.has(side)
      ? html`<div class="picture" style=${`width: ${width}%; height: ${height}%`}>
          <img src=${url} alt=${boundedText(alt, MAX_TEXT_LENGTH)} referrerpolicy="no-referrer"
            @load=${(event: Event) => this.measure(side, event.currentTarget as HTMLImageElement)}
            @error=${() => { this.failed = new Set([...this.failed, side]); }} />
          ${side === 'after' ? this.renderMarker() : nothing}
        </div>`
      : html`<span class="placeholder">This frame could not be shown</span>`;
    return html`<figure class="side" part=${side} data-side=${side}>
      <div class="frame">${picture}</div>
      <figcaption class="side-label" dir="auto">${name}</figcaption>
    </figure>`;
  }

  protected override renderReady(): TemplateResult {
    const marker = this.validMarker;
    const note = boundedText(this.note, MAX_NOTE_LENGTH);
    return html`<section class="root" part="root" aria-label=${this.label}>
      <h3 class="label" part="label" dir="auto">${this.label}</h3>
      ${marker ? html`<p class="moment" part="moment" dir="auto"><span class="point-key" aria-hidden="true"></span>${marker.label}</p>` : nothing}
      <div class="pair">
        ${this.renderSide('before', this.beforeLabel, this.beforeAlt)}
        ${this.renderSide('after', this.afterLabel, this.afterAlt)}
      </div>
      ${note ? html`<p class="note" part="note" dir="auto">${note}</p>` : nothing}
    </section>`;
  }
}

export const ClipReviewEntry = defineComponent({
  name: 'ClipReview',
  tagName: 'aui-clip-review',
  description:
    'Compare two frames of the same moment, before and after a change, and mark the point that matters ' +
    'on the after frame. Use it to show a person what a finding looks like so they can decide on it, ' +
    'e.g. a visual regression between two test runs. Name both frames and give each an alt text. ' +
    'Do not use it for a single picture or for more than two frames.',
  props: z.object({
    label: limitedText().trim().min(1).max(MAX_LABEL_LENGTH).describe('What is being compared, e.g. "Main Street plaza, run 3 and run 4".'),
    beforeUrl: limitedText().max(2_048).describe('The before frame. A relative URL, or an https URL the host approves.'),
    beforeLabel: limitedText().max(MAX_TEXT_LENGTH).optional().describe('Names the before frame, e.g. "Run 3".'),
    beforeAlt: limitedText().max(MAX_TEXT_LENGTH).optional().describe('What the before frame shows, for people who cannot see it.'),
    afterUrl: limitedText().max(2_048).describe('The after frame. A relative URL, or an https URL the host approves.'),
    afterLabel: limitedText().max(MAX_TEXT_LENGTH).optional().describe('Names the after frame, e.g. "Run 4".'),
    afterAlt: limitedText().max(MAX_TEXT_LENGTH).optional().describe('What the after frame shows, for people who cannot see it.'),
    marker: markerSchema.optional().describe('The point that matters on the after frame, with what happens there.'),
    note: limitedText().max(MAX_NOTE_LENGTH).optional().describe('What to look for, in one or two sentences.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'beforeUrl', kind: 'string' },
    { name: 'beforeLabel', kind: 'string' },
    { name: 'beforeAlt', kind: 'string' },
    { name: 'afterUrl', kind: 'string' },
    { name: 'afterLabel', kind: 'string' },
    { name: 'afterAlt', kind: 'string' },
    { name: 'marker', kind: 'json' },
    { name: 'note', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'label', 'before', 'after', 'point', 'moment', 'note', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Main Street plaza, run 3 and run 4',
      beforeUrl: './run-before.png',
      beforeAlt: 'Player standing on the plaza deck',
      beforeLabel: 'Run 3',
      afterUrl: './run-after.png',
      afterAlt: 'Player falling through a gap where the deck was',
      afterLabel: 'Run 4',
      marker: { x: 60, y: 74, label: 'Player falls below the deck' },
      note: 'The deck collision is missing in run 4 after the plaza streaming change.',
      state: 'ready',
    },
  },
  render: ({ props }) => html`<aui-clip-review
    label=${String(props.label ?? '')}
    before-url=${String(props.beforeUrl ?? '')}
    before-label=${String(props.beforeLabel ?? 'Before')}
    before-alt=${String(props.beforeAlt ?? '')}
    after-url=${String(props.afterUrl ?? '')}
    after-label=${String(props.afterLabel ?? 'After')}
    after-alt=${String(props.afterAlt ?? '')}
    .marker=${(props.marker as ClipReviewMarker | undefined) ?? null}
    note=${String(props.note ?? '')}
    state=${String(props.state ?? 'ready')}
  ></aui-clip-review>`,
});

registerComponent(ClipReviewEntry);
