import { LitElement, html, svg, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { formatMessage, getLocaleContext, subscribeLocaleContext } from '../../localization.js';
import styles from './stat-tile.css?inline';
import { renderArrivingLayout, renderStateBody } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';

/**
 * The silhouette drawn while `loading`: the figure, then the line under it.
 *
 * The label is NOT in here. It is rendered outside `.body` and stays on screen
 * in every state, so a line standing in for it would sit directly under the
 * real thing. What is actually missing is the figure — the reason anyone
 * looked at the tile — so that gets the block, and the caption and delta that
 * sit under it get the line.
 */
const SILHOUETTE = html`<span class="sk-block"></span><span class="sk-line"></span>`;

const STATE_COPY = {
  loading: { title: 'Working out this figure' },
  streaming: { title: 'Figure is still settling', detail: 'It will stop moving once every source has reported.' },
  empty: {
    title: 'Nothing to measure yet',
    detail: 'No activity in this period.',
    action: 'Widen the period',
  },
  error: {
    title: 'Could not work out this figure',
    detail: 'One of the sources it depends on did not answer.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last known figure',
    detail: 'The connection dropped, so this may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Figure' },
} as const;

type StateKind = keyof typeof STATE_COPY;

/** Whether a rise is good news. Revenue up is good; churn up is not. */
export type DeltaPolarity = 'up-is-good' | 'up-is-bad' | 'neutral';

const SPARK_WIDTH = 120;
const SPARK_HEIGHT = 32;
const MAX_LABEL_LENGTH = 160;
const MAX_VALUE_LENGTH = 256;
const MAX_UNIT_LENGTH = 48;
const MAX_CAPTION_LENGTH = 200;
const MAX_TREND_POINTS = 120;

function isBoundedNonBlank(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength;
}

function boundedOptionalText(value: unknown, maxLength: number): string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength ? value : '';
}

function isValidValue(value: unknown): value is number | string {
  return typeof value === 'number'
    ? Number.isFinite(value)
    : isBoundedNonBlank(value, MAX_VALUE_LENGTH);
}

function formatValue(value: number | string, compact: boolean): string {
  if (typeof value === 'string') return value;
  if (!Number.isFinite(value)) return '';
  if (compact && Math.abs(value) >= 1000) {
    return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
  }
  return value.toLocaleString();
}

/** Sparkline path points, normalised into the fixed viewBox. */
function sparkPoints(series: readonly number[]): { x: number; y: number }[] {
  // Only the newest bounded window can affect the picture. Apart from keeping
  // updates cheap, slicing before filtering prevents a hostile array from
  // being walked in full just to draw a 120 px sparkline.
  const usable = series
    .slice(-MAX_TREND_POINTS)
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  if (usable.length < 2) return [];
  // Normalise before subtracting: MAX_VALUE - -MAX_VALUE overflows to
  // Infinity even though both inputs are finite, which would otherwise put
  // NaN coordinates into the SVG path.
  const scale = Math.max(1, ...usable.map((value) => Math.abs(value)));
  const normalised = usable.map((value) => value / scale);
  const min = Math.min(...normalised);
  const max = Math.max(...normalised);
  // A flat series has no range to divide by; draw it down the middle rather
  // than dividing by zero and producing NaN coordinates (an invisible path
  // that silently reads as "no trend data" instead of "no change").
  const span = max - min || 1;
  const step = SPARK_WIDTH / (usable.length - 1);
  return normalised.map((value, index) => ({
    x: index * step,
    y: SPARK_HEIGHT - ((value - min) / span) * SPARK_HEIGHT,
  }));
}

/**
 * One headline figure — the thing an executive reads first and, often, only.
 *
 * Carries its own trend so the number is never a naked point in time, and
 * states the direction with a glyph as well as a colour, so the reading holds
 * in greyscale, under colourblindness and in forced-colors.
 */
@customElement('aui-stat-tile')
export class StatTile extends LitElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** What this figure measures, e.g. "Unbilled backlog". */
  @property({ type: String }) accessor label = '';

  /** The figure itself. A number is formatted for reading; a string is shown as given. */
  @property() accessor value: number | string = 0;

  /** What the figure is counted in, e.g. "USD" or "days". */
  @property({ type: String }) accessor unit = '';

  /** Change against the prior period, as a percentage. */
  @property({ type: Number }) accessor delta: number | null = null;

  /** Whether a rise in this figure is good news. */
  @property({ type: String }) accessor polarity: DeltaPolarity = 'up-is-good';

  /** What the delta is measured against, e.g. "vs. last quarter". */
  @property({ type: String }) accessor caption = '';

  /** Recent values, oldest first, drawn as a sparkline. */
  @property({ type: Array }) accessor trend: readonly number[] = [];

  /** Which of the designed states to show. */
  @property({ type: String }) accessor state: StateKind = 'ready';

  /** Whether this person wants the sparkline at all. */
  @property({ type: Boolean, attribute: 'show-trend' }) accessor showTrend = true;

  /** Whether this person wants large figures abbreviated (1.2M) rather than in full. */
  @property({ type: Boolean, attribute: 'compact-value' }) accessor compactValue = false;

  private stopLocaleSubscription: (() => void) | undefined;

  override connectedCallback(): void {
    super.connectedCallback();
    this.stopLocaleSubscription = subscribeLocaleContext(this, () => this.requestUpdate());
  }

  override disconnectedCallback(): void {
    this.stopLocaleSubscription?.();
    this.stopLocaleSubscription = undefined;
    super.disconnectedCallback();
  }

  private renderDelta(): TemplateResult | typeof nothing {
    const delta = this.delta;
    if (delta === null || !Number.isFinite(delta)) return nothing;
    const rising = delta > 0;
    const flat = delta === 0;
    // Polarity, not direction, decides the tone: churn rising is bad news even
    // though the arrow points the same way as revenue rising.
    const tone = flat || this.polarity === 'neutral' ? 'neutral' : (rising ? this.polarity === 'up-is-good' : this.polarity === 'up-is-bad') ? 'success' : 'danger';
    const arrow = flat ? '=' : rising ? '↑' : '↓';
    const magnitude = `${Math.abs(delta).toFixed(1)}%`;
    const context = getLocaleContext(this);
    const spoken = flat
      ? formatMessage(context, 'statTile.delta.noChange', 'no change')
      : formatMessage(
          context,
          rising ? 'statTile.delta.up' : 'statTile.delta.down',
          rising ? 'up {magnitude}' : 'down {magnitude}',
          { magnitude },
        );
    return html`<span class="delta" part="delta" data-tone=${tone}>
      <span aria-hidden="true">${arrow}${magnitude}</span>
      <span class="sr-only">${spoken}</span>
    </span>`;
  }

  private renderSpark(): TemplateResult | typeof nothing {
    if (!this.showTrend || !Array.isArray(this.trend)) return nothing;
    const points = sparkPoints(this.trend);
    if (points.length === 0) return nothing;
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const area = `${line} L${SPARK_WIDTH} ${SPARK_HEIGHT} L0 ${SPARK_HEIGHT} Z`;
    const last = points[points.length - 1]!;
    /*
     * The endpoint marker is a ZERO-LENGTH subpath with a round cap, not a
     * <circle>.
     *
     * `preserveAspectRatio="none"` is what lets the sparkline span whatever
     * width the tile has, and it scales x and y by DIFFERENT factors — so a
     * <circle r="3"> was drawn as an ellipse, stretched by exactly the tile's
     * aspect ratio. `vector-effect="non-scaling-stroke"` moves the stroke into
     * screen space, where the cap is generated after the transform, so a round
     * cap stays round however the viewBox is stretched. The same mechanism
     * already keeps .spark-line's own width and joins honest.
     *
     * chart.ts documents the other way out — track the element's width into the
     * viewBox so one user unit is one pixel — which a chart needs because its
     * axis TYPE must not scale. A sparkline has no type in it, so the cheaper
     * fix is the right one here: no ResizeObserver, no second coordinate system.
     */
    const dot = `M${last.x.toFixed(1)} ${last.y.toFixed(1)}L${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
    return html`<svg
      class="spark"
      part="spark"
      viewBox="0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      ${svg`<path class="spark-fill" d=${area} />`}
      ${svg`<path class="spark-line" d=${line} vector-effect="non-scaling-stroke" />`}
      ${svg`<path class="spark-end-halo" d=${dot} vector-effect="non-scaling-stroke" />`}
      ${svg`<path class="spark-end" d=${dot} vector-effect="non-scaling-stroke" />`}
    </svg>`;
  }

  override render(): TemplateResult {
    const requestedKind: StateKind = Object.hasOwn(STATE_COPY, this.state) ? this.state : 'error';
    const needsFigure = requestedKind === 'ready' || requestedKind === 'streaming' || requestedKind === 'offline';
    const validLabel = isBoundedNonBlank(this.label, MAX_LABEL_LENGTH);
    const kind: StateKind = validLabel && (!needsFigure || isValidValue(this.value)) ? requestedKind : 'error';
    const copy = STATE_COPY[kind];
    const context = getLocaleContext(this);
    const stateTitle = formatMessage(context, `statTile.state.${kind}.title`, copy.title);
    const stateDetail = 'detail' in copy
      ? formatMessage(context, `statTile.state.${kind}.detail`, copy.detail)
      : undefined;
    const stateAction = 'action' in copy
      ? formatMessage(context, `statTile.state.${kind}.action`, copy.action)
      : undefined;
    const ready = kind === 'ready';
    // The two arrival states keep the tile's own box (the reserved-size
    // contract, `docs/components/states.md`): the figure stays in the tree as
    // the spacer under `loading` and on screen under `streaming`, the same
    // "keep what has arrived" reasoning `offline` already carried for a stale
    // number beating an empty tile that reads as "zero".
    const arriving = kind === 'loading' || kind === 'streaming';
    const showBody = ready || arriving || kind === 'offline';
    // The shimmer belongs to work actually in flight -- "loading" alone, the
    // same scope DataGrid gives its own skeleton row ("streaming" only, see
    // data-grid.ts). "empty" and "error" are terminal states: nothing is
    // still being worked out under either headline, so a pulsing placeholder
    // there reads as "more is coming" when nothing is. That scoping is now the
    // shared block's own rule -- `renderStateBody` draws the silhouette for
    // "loading" and a glyph for everything else -- so this component no longer
    // decides it, and its bespoke `.skeleton` bar is gone with the decision.

    const content = html`
      <span class="label" part="label" dir="auto">${validLabel ? this.label : ''}</span>
      <div class="body" ?hidden=${!showBody}>
        <div class="figure" aria-live="polite" aria-atomic="true">
          <span class="value" part="value" dir="auto">${isValidValue(this.value) ? formatValue(this.value, this.compactValue) : ''}</span>
          ${boundedOptionalText(this.unit, MAX_UNIT_LENGTH)
            ? html`<span class="unit" dir="auto">${this.unit}</span>`
            : nothing}
          ${this.renderDelta()}
        </div>
        ${boundedOptionalText(this.caption, MAX_CAPTION_LENGTH)
          ? html`<span class="caption" dir="auto">${this.caption}</span>`
          : nothing}
        ${this.renderSpark()}
      </div>
    `;

    const block = html`<div
          class="state"
          part="state"
          data-kind=${kind}
          role=${kind === 'error' ? 'alert' : 'status'}
          ?hidden=${ready}
        >
          ${renderStateBody(this, kind, stateTitle, stateDetail, stateAction, SILHOUETTE)}
        </div>`;

    // Two bindings rather than one `html\`${content}${block}\``: a template
    // that opens with a binding starts with lit-html's node marker, the one
    // position happy-dom mis-parses (see `surface-element.ts`'s `renderSurface`).
    return html`
      <div class="tile" part="root">
        ${arriving ? renderArrivingLayout(kind, content, block, true) : content}
        ${arriving ? nothing : block}
      </div>
    `;
  }
}

export const StatTileEntry = defineComponent({
  name: 'StatTile',
  tagName: 'aui-stat-tile',
  description:
    'Show one headline figure with its change against the prior period. Use it for the ' +
    'numbers a person came to the screen for — revenue, backlog, margin, days outstanding — ' +
    'and put several in a row above the detail. Always set polarity, so a rise in a bad ' +
    'measure is not coloured as good news. Do not use it for a value nobody tracks over time.',
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(MAX_LABEL_LENGTH)
      .describe('What this figure measures, e.g. "Unbilled backlog".'),
    value: z
      .union([z.number().finite(), limitedText().trim().min(1).max(MAX_VALUE_LENGTH)])
      .describe('The figure. A number is formatted for reading; pass a string only when it is already formatted.'),
    unit: limitedText().trim().max(MAX_UNIT_LENGTH).optional().describe('What the figure is counted in, e.g. "USD" or "days".'),
    delta: z.number().finite().optional().describe('Change against the prior period, as a percentage.'),
    polarity: z
      .enum(['up-is-good', 'up-is-bad', 'neutral'])
      .optional()
      .describe('Whether a rise is good news. Set "up-is-bad" for churn, cost, or days outstanding.'),
    caption: limitedText().trim().max(MAX_CAPTION_LENGTH).optional().describe('What the delta is measured against, e.g. "vs. last quarter".'),
    trend: z
      .array(z.number().finite())
      .max(MAX_TREND_POINTS)
      .optional()
      .describe('Recent values, oldest first. Drawn as a sparkline so the figure is not a naked point in time.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'value', kind: 'string-or-number' },
    { name: 'unit', kind: 'string' },
    { name: 'delta', kind: 'number' },
    { name: 'polarity', kind: 'string' },
    { name: 'caption', kind: 'string' },
    { name: 'trend', kind: 'json' },
    { name: 'state', kind: 'string' },
    { name: 'showTrend', kind: 'boolean' },
    { name: 'compactValue', kind: 'boolean' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'label', 'value', 'delta', 'spark', 'state', 'state-glyph', 'state-action'],
  personalization: z.object({
    showTrend: z.boolean().describe('Whether this person wants the sparkline shown at all.'),
    compactValue: z
      .boolean()
      .describe('Whether this person wants large figures abbreviated (1.2M) rather than written in full.'),
  }),
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Net revenue retention',
      value: 108.4,
      unit: '%',
      delta: 2.1,
      polarity: 'up-is-good',
      caption: 'vs. last quarter',
      trend: [101.2, 104.6, 108.4],
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-stat-tile
      label=${String(props.label ?? '')}
      unit=${String(props.unit ?? '')}
      caption=${String(props.caption ?? '')}
      polarity=${String(props.polarity ?? 'up-is-good')}
      state=${String(props.state ?? 'ready')}
      .value=${(props.value as number | string) ?? 0}
      .delta=${typeof props.delta === 'number' ? props.delta : null}
      .trend=${(props.trend as number[]) ?? []}
    ></aui-stat-tile>
  `,
});

registerComponent(StatTileEntry);
