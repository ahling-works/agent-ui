import { LitElement, html, svg, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import {
  formatDate,
  formatMessage,
  formatNumber,
  getLocaleContext,
  subscribeLocaleContext,
  type LocaleContext,
} from '../../localization.js';
import {
  displayModeProp,
  expandableProp,
  expandRequestedEvent,
  renderExpandControl,
  type DisplayMode,
} from '@ahling_dev/agent-ui-core/expandable';
import { expandControlStyles } from '../../expandable-styles.js';
import styles from './chart.css?inline';
import { RovingTabindexController } from '../../controllers/roving-tabindex-controller.js';
import { stateStyles } from '../../state-styles.js';
import { renderArrivingLayout, renderStateBody } from '../../surface-element.js';
import '@ahling_dev/agent-ui-core/components/button';

/**
 * The silhouette drawn while `loading`: the header line, the plot area as
 * bars, then the axis under them.
 *
 * The header now DOES get a line: the arrival states reserve the whole
 * frame's box (`reservesArrivingBox` below, `docs/components/states.md`,
 * "Reserved size"), so the title is behind this silhouette rather than
 * beside it the way it was before that contract existed.
 *
 * Four bars rather than one panel because what a person is waiting for is a
 * shape made of parts — `.sk-row` shrinks the blocks to share the width, so
 * the placeholder is plot-shaped from the first frame and the real plot
 * displaces something the same size.
 */
const SILHOUETTE = html`<span class="sk-line"></span
  ><span class="sk-row"
    ><span class="sk-block"></span><span class="sk-block"></span
    ><span class="sk-block"></span><span class="sk-block"></span></span
  ><span class="sk-line"></span>`;

const STATE_COPY = {
  loading: { title: 'Drawing this chart' },
  streaming: { title: 'Still receiving points', detail: 'The shape will settle as the rest arrive.' },
  empty: {
    title: 'Nothing to plot',
    detail: 'No values fall inside this period.',
    action: 'Widen the period',
  },
  error: {
    title: 'Could not draw this chart',
    detail: 'The series and the categories do not line up.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last points received',
    detail: 'The connection dropped, so this may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Chart' },
} as const;

type StateKind = keyof typeof STATE_COPY;

export const CHART_KINDS = ['line', 'area', 'bar', 'stacked-bar', 'pie'] as const;
export type ChartKind = (typeof CHART_KINDS)[number];

const seriesSchema = z.object({
  name: z.string().describe('What this series is, as a person would name it.'),
  values: z.array(z.number().finite()).describe('Finite signed values in category order. Shorter arrays mean trailing observations are missing, not zero. Pie requires all observations and nonnegative values.'),
});

const referenceLineSchema = z.object({
  label: z.string().describe('The business threshold, target, or benchmark this line represents.'),
  value: z.number().finite().describe('The value where the reference line is drawn.'),
});

export type ChartSeries = Readonly<Omit<z.infer<typeof seriesSchema>, 'values'>> & {
  readonly values: readonly number[];
};

export type ChartReferenceLine = Readonly<z.infer<typeof referenceLineSchema>>;

export type ChartSelection =
  | Readonly<{
      kind: 'point';
      categoryIndex: number;
      category: string;
      seriesIndex: number;
      series: string;
      value: number;
    }>
  | Readonly<{
      kind: 'series';
      seriesIndex: number;
      series: string;
    }>;

/**
 * The categorical ramp, in fixed order and never cycled.
 *
 * Colour follows the entity, not its rank: filtering one series out must not
 * repaint the survivors, which is why the slot is chosen by the series' index
 * in the given array rather than by its position after any filtering. Past six
 * series a chart is unreadable regardless of palette, so the seventh is
 * refused rather than assigned a generated hue.
 */
const SERIES_TOKENS = [
  'var(--aui-series-1, #3987e5)',
  'var(--aui-series-2, #d95926)',
  'var(--aui-series-3, #199e70)',
  'var(--aui-series-4, #c98500)',
  'var(--aui-series-5, #d55181)',
  'var(--aui-series-6, #9085e9)',
] as const;

export const MAX_SERIES = SERIES_TOKENS.length;

/** Keeps reference labels readable and the renderer bounded. */
export const MAX_REFERENCE_LINES = 4;

/** Keeps one chart from eagerly materialising an unbounded SVG or table. */
export const MAX_RENDERED_CATEGORIES = 200;

const DEFAULT_W = 640;
const H = 240;
const PAD_LEFT = 52;
const PAD_RIGHT = 12;
const PAD_TOP = 12;
const PAD_BOTTOM = 28;
const PLOT_H = H - PAD_TOP - PAD_BOTTOM;
/** Surface gap between adjacent bars, so two fills never touch. */
const BAR_GAP = 2;
const TICKS = 5;

/**
 * An axis ceiling that divides into round gridline values.
 *
 * Rounding the ceiling alone is not enough: a ceiling of 5000 over 4 ticks
 * labels the axis 1.3K / 2.5K / 3.8K / 5K, which reads as noise. Rounding the
 * STEP and multiplying back up is what produces 1K / 2K / 3K / 4K / 5K.
 */
function niceCeiling(value: number, ticks: number): number {
  if (value <= 0) return ticks;
  const raw = value / ticks;
  if (raw === 0) return value;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  if (magnitude === 0) return value;
  const normalised = raw / magnitude;
  const step = normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 2.5 ? 2.5 : normalised <= 5 ? 5 : 10;
  const ceiling = step * magnitude * ticks;
  return Number.isFinite(ceiling) ? ceiling : Number.MAX_VALUE;
}

function compact(value: number, context: LocaleContext): string {
  if (!Number.isFinite(value)) return '';
  return formatNumber(
    value,
    context,
    Math.abs(value) >= 1000
      ? { notation: 'compact', maximumFractionDigits: 1 }
      : { maximumFractionDigits: 2 },
  );
}

/**
 * A chart for the shapes an executive reads: a trend over time, a ranked
 * comparison, or a composition.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). Ships a hover layer and a table view by default: three of
 * the six series steps sit under 3:1 contrast on the light surface, so the
 * chart never relies on colour alone to be readable.
 */
@customElement('aui-chart')
export class Chart extends LitElement {
  static override styles = [stateStyles, expandControlStyles, css`${unsafeCSS(styles)}`];

  /** Which shape to draw. */
  @property({ type: String }) accessor kind: ChartKind = 'line';

  /** What this chart is of. Names the single series when there is only one. */
  @property({ type: String }) accessor label = '';

  /** A line under the title, e.g. the period or the unit. */
  @property({ type: String }) accessor note = '';

  /** The x-axis categories, in order. */
  @property({ type: Array }) accessor categories: readonly string[] = [];

  /** Whether categories are literal labels or date/date-time values to localize. */
  @property({ type: String, attribute: 'category-kind' }) accessor categoryKind: 'text' | 'date' = 'text';

  /** One entry per series. Each carries one value per category. */
  @property({ type: Array }) accessor series: readonly ChartSeries[] = [];

  /** Constant targets, thresholds, or benchmarks drawn across the plot. */
  @property({ type: Array, attribute: 'reference-lines' }) accessor referenceLines: readonly ChartReferenceLine[] = [];

  /** Which of the designed states to show. */
  @property({ type: String }) accessor state: StateKind = 'ready';

  /** Whether this person wants the recessive gridlines. */
  @property({ type: Boolean, attribute: 'show-grid' }) accessor showGrid = true;

  /** Whether this person prefers the numbers to the picture. */
  @property({ type: Boolean, attribute: 'prefer-table' }) accessor preferTable = false;

  /** Whether this chart offers a control that asks the host for a full canvas. */
  @property({ type: Boolean }) accessor expandable = false;

  /**
   * How much room the host has given this chart. Reflected, because the whole
   * reflow is CSS: on a canvas the plot takes the height it was never going to
   * get inline, which is the entire reason a chart asks for one.
   */
  @property({ type: String, attribute: 'display-mode', reflect: true })
  accessor displayMode: DisplayMode = 'inline';

  @state() private accessor tableOpen = false;
  @state() private accessor hover: number | null = null;

  /**
   * The viewBox width, tracked to the element's real width.
   *
   * A fixed viewBox scaled to fit means one user unit stops being one pixel:
   * put the same chart in a half-width column and every axis label shrinks
   * with it, so a chart that is legible in one slot is unreadable in the next.
   * Following the element's width keeps 1 unit = 1 px, so type stays the size
   * it was specified at whatever the container does. Height stays fixed —
   * only the horizontal axis has a variable amount to say.
   */
  @state() private accessor viewWidth = DEFAULT_W;

  private observer: ResizeObserver | null = null;
  private stopLocaleSubscription: (() => void) | undefined;

  override connectedCallback(): void {
    super.connectedCallback();
    this.stopLocaleSubscription = subscribeLocaleContext(this, () => this.requestUpdate());
    if (typeof ResizeObserver === 'undefined') return;
    this.observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? 0;
      // Floor at a width that still fits the y-axis gutter plus a usable plot,
      // so an element measured mid-layout (or briefly at zero) cannot produce
      // a negative plot width and NaN geometry.
      if (width > 0) this.viewWidth = Math.max(240, Math.round(width));
    });
    this.observer.observe(this);
  }

  override disconnectedCallback(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.stopLocaleSubscription?.();
    this.stopLocaleSubscription = undefined;
    super.disconnectedCallback();
  }

  private get plotWidth(): number {
    return this.viewWidth - PAD_LEFT - PAD_RIGHT;
  }

  /**
   * Direct property assignment bypasses the catalog's Zod boundary. Validate
   * only the slice this component can render so malformed host data reaches
   * the designed error state without defeating the render-window bound.
   */
  private get hasValidRenderedData(): boolean {
    if (!Array.isArray(this.categories) || !Array.isArray(this.series) || !Array.isArray(this.referenceLines)) return false;

    // A pie's denominator must include every category. Never truncate or
    // reinterpret negative/missing values as a different composition.
    if (this.kind === 'pie') {
      if (this.categories.length > MAX_RENDERED_CATEGORIES || this.series.length > MAX_SERIES || this.referenceLines.length) return false;
      for (const entry of this.series) {
        if (!entry || !Array.isArray(entry.values) || entry.values.length !== this.categories.length
          || entry.values.some((value: unknown) => typeof value !== 'number' || !Number.isFinite(value) || value < 0)) return false;
        const total = entry.values.reduce((sum: number, value: number) => sum + value, 0);
        if (!Number.isFinite(total) || total <= 0) return false;
      }
    }

    const categoryCount = Math.min(this.categories.length, MAX_RENDERED_CATEGORIES);
    for (let index = 0; index < categoryCount; index += 1) {
      if (typeof this.categories[index] !== 'string') return false;
    }

    const referenceCount = Math.min(this.referenceLines.length, MAX_REFERENCE_LINES);
    for (let index = 0; index < referenceCount; index += 1) {
      const entry: unknown = this.referenceLines[index];
      if (entry === null || typeof entry !== 'object') return false;
      const candidate = entry as { label?: unknown; value?: unknown };
      if (
        typeof candidate.label !== 'string' ||
        typeof candidate.value !== 'number' ||
        !Number.isFinite(candidate.value)
      ) return false;
    }

    const seriesCount = Math.min(this.series.length, MAX_SERIES);
    for (let seriesIndex = 0; seriesIndex < seriesCount; seriesIndex += 1) {
      const entry: unknown = this.series[seriesIndex];
      if (entry === null || typeof entry !== 'object') return false;

      const candidate = entry as { name?: unknown; values?: unknown };
      if (typeof candidate.name !== 'string' || !Array.isArray(candidate.values)) return false;

      const valueCount = Math.min(candidate.values.length, categoryCount);
      for (let valueIndex = 0; valueIndex < valueCount; valueIndex += 1) {
        if (typeof candidate.values[valueIndex] !== 'number' || !Number.isFinite(candidate.values[valueIndex])) return false;
      }
    }

    if (this.kind === 'stacked-bar') {
      for (let index = 0; index < categoryCount; index += 1) {
        let positive = 0;
        let negative = 0;
        for (const entry of this.series.slice(0, MAX_SERIES)) {
          const value = entry.values[index] ?? 0;
          if (value >= 0) positive += value;
          else negative += value;
        }
        if (!Number.isFinite(positive) || !Number.isFinite(negative)) return false;
      }
    }
    return true;
  }

  /** Series that actually line up with the categories, capped at the ramp. */
  private get plotted(): readonly ChartSeries[] {
    return this.hasValidRenderedData ? this.series.slice(0, MAX_SERIES) : [];
  }

  private get renderedCategories(): readonly string[] {
    if (!this.hasValidRenderedData) return [];
    return this.categories.length <= MAX_RENDERED_CATEGORIES
      ? this.categories
      : this.categories.slice(0, MAX_RENDERED_CATEGORIES);
  }

  private get renderedReferenceLines(): readonly ChartReferenceLine[] {
    return this.hasValidRenderedData ? this.referenceLines.slice(0, MAX_REFERENCE_LINES) : [];
  }

  private domainFor(categories: readonly string[]): { min: number; max: number } {
    let min = 0;
    let max = 0;
    for (let index = 0; index < categories.length; index += 1) {
      let positive = 0;
      let negative = 0;
      for (const entry of this.plotted) {
        const value = entry.values[index];
        if (value === undefined) continue;
        if (this.kind === 'stacked-bar') {
          if (value >= 0) positive += value;
          else negative += value;
        } else {
          positive = Math.max(positive, value);
          negative = Math.min(negative, value);
        }
      }
      max = Math.max(max, positive);
      min = Math.min(min, negative);
    }
    for (const reference of this.renderedReferenceLines) {
      max = Math.max(max, reference.value);
      min = Math.min(min, reference.value);
    }
    return { min: min < 0 ? -niceCeiling(-min, TICKS) : 0, max: max > 0 ? niceCeiling(max, TICKS) : min < 0 ? 0 : TICKS };
  }

  private plotDomain = { min: 0, max: TICKS };
  private get minValue(): number { return this.plotDomain.min; }
  private get maxValue(): number { return this.plotDomain.max; }

  private x(index: number, categoryCount: number): number {
    if (this.kind === 'bar' || this.kind === 'stacked-bar') {
      return PAD_LEFT + ((index + 0.5) / Math.max(1, categoryCount)) * this.plotWidth;
    }
    const count = Math.max(1, categoryCount - 1);
    return PAD_LEFT + (index / count) * this.plotWidth;
  }

  private y(value: number, maxValue: number): number {
    const min = this.minValue;
    const scale = Math.max(Math.abs(min), Math.abs(maxValue));
    return PAD_TOP + PLOT_H - ((value / scale - min / scale) / (maxValue / scale - min / scale)) * PLOT_H;
  }

  private renderGrid(maxValue: number): unknown {
    if (!this.showGrid) return nothing;
    const extent = Math.max(Math.abs(this.minValue), maxValue);
    const step = niceCeiling(extent, TICKS) / TICKS || extent;
    const first = Math.ceil(this.minValue / step);
    const last = Math.floor(maxValue / step);
    return Array.from({ length: last - first + 1 }, (_, i) => {
      const value = (first + i) * step;
      const y = this.y(value, maxValue);
      return svg`
        <line class="grid-line" x1=${PAD_LEFT} y1=${y} x2=${this.viewWidth - PAD_RIGHT} y2=${y} />
        <text class="axis-label" x=${PAD_LEFT - 8} y=${y + 4} text-anchor="end">${compact(value, getLocaleContext(this))}</text>
      `;
    });
  }

  private renderCategories(categories: readonly string[]): unknown {
    // Thin out labels rather than let them collide — the anti-pattern this
    // guards against is a legible chart with an unreadable axis.
    const every = Math.ceil(categories.length / 8);
    const context = getLocaleContext(this);
    return categories.map((name, index) =>
      index % every === 0
        ? svg`<text class="axis-label" x=${this.x(index, categories.length)} y=${H - 8} text-anchor="middle">${this.formatCategory(name, context)}</text>`
        : nothing,
    );
  }

  private formatCategory(value: string, context: LocaleContext): string {
    return this.categoryKind === 'date' ? formatDate(value, context) || value : value;
  }

  private renderLines(categories: readonly string[], maxValue: number): unknown {
    return this.plotted.map((entry, seriesIndex) => {
      const colour = SERIES_TOKENS[seriesIndex]!;
      const points = entry.values
        .slice(0, categories.length)
        .map((value, index) => ({
          x: this.x(index, categories.length),
          y: this.y(value, maxValue),
        }));
      if (points.length === 0) return nothing;
      const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
      const base = this.y(0, maxValue);
      const area = `${line} L${points[points.length - 1]!.x.toFixed(1)} ${base} L${points[0]!.x.toFixed(1)} ${base} Z`;
      const last = points[points.length - 1]!;
      return svg`
        ${this.kind === 'area' ? svg`<path class="series-area" d=${area} fill=${colour} />` : nothing}
        <path class="series-line" d=${line} stroke=${colour} vector-effect="non-scaling-stroke" />
        <circle class="series-dot" cx=${last.x} cy=${last.y} r="4" fill=${colour} />
        ${points.map((point, categoryIndex) => svg`<circle
          class="point-hit" data-category=${categoryIndex} data-series=${seriesIndex}
          cx=${point.x}
          cy=${point.y}
          r="9"
          fill=${colour}
          fill-opacity="0"
          role="button"
          tabindex=${this.state === 'ready' ? '0' : '-1'}
          aria-disabled=${this.state === 'ready' ? nothing : 'true'}
          aria-label=${this.pointLabel(categoryIndex, seriesIndex)}
          @click=${() => this.requestPoint(categoryIndex, seriesIndex)}
          @keydown=${(event: KeyboardEvent) => this.onSelectionKey(event, () => this.requestPoint(categoryIndex, seriesIndex))}
        />`)}
      `;
    });
  }

  private renderBars(categories: readonly string[], maxValue: number): unknown {
    const stacked = this.kind === 'stacked-bar';
    const groups = categories.length;
    const slot = this.plotWidth / Math.max(1, groups);
    const lanes = stacked ? 1 : Math.max(1, this.plotted.length);
    const barWidth = Math.max(2, slot / lanes - BAR_GAP);

    return categories.map((_, index) => {
      let positive = 0;
      let negative = 0;
      return this.plotted.map((entry, seriesIndex) => {
        const raw = entry.values[index];
        if (raw === undefined) return nothing;
        const value = raw;
        const start = stacked ? (value < 0 ? negative : positive) : 0;
        const end = start + value;
        const startY = this.y(start, maxValue);
        const endY = this.y(end, maxValue);
        const height = Math.abs(startY - endY);
        const left = PAD_LEFT + index * slot + (slot - barWidth * lanes - BAR_GAP * (lanes - 1)) / 2;
        const x = stacked ? left : left + seriesIndex * (barWidth + BAR_GAP);
        const y = Math.min(startY, endY);
        if (stacked) { if (value < 0) negative = end; else positive = end; }
        return svg`<rect
              class="bar-mark" data-category=${index} data-series=${seriesIndex}
              x=${x}
              y=${value === 0 ? y - 9 : y}
              width=${barWidth}
              height=${value === 0 ? 18 : height}
              fill-opacity=${value === 0 ? 0 : 1}
              rx="4"
              fill=${SERIES_TOKENS[seriesIndex]!}
              role="button"
              tabindex=${this.state === 'ready' ? '0' : '-1'}
              aria-disabled=${this.state === 'ready' ? nothing : 'true'}
              aria-label=${this.pointLabel(index, seriesIndex)}
              @click=${() => this.requestPoint(index, seriesIndex)}
              @keydown=${(event: KeyboardEvent) => this.onSelectionKey(event, () => this.requestPoint(index, seriesIndex))}
            />`;
      });
    });
  }

  private renderReferenceLines(maxValue: number): unknown {
    return this.renderedReferenceLines.map((reference) => {
      const y = this.y(reference.value, maxValue);
      return svg`
        <line class="reference-line" x1=${PAD_LEFT} y1=${y} x2=${this.viewWidth - PAD_RIGHT} y2=${y} />
        <text class="reference-label" x=${this.viewWidth - PAD_RIGHT - 4} y=${Math.max(PAD_TOP + 11, y - 5)} text-anchor="end">
          ${reference.label}: ${compact(reference.value, getLocaleContext(this))}
        </text>
      `;
    });
  }

  private pointLabel(categoryIndex: number, seriesIndex: number): string {
    const context = getLocaleContext(this);
    const category = this.formatCategory(this.renderedCategories[categoryIndex] ?? '', context);
    const entry = this.plotted[seriesIndex];
    return `${entry?.name ?? ''}, ${category}: ${compact(entry?.values[categoryIndex] ?? 0, context)}`;
  }

  private requestPoint(categoryIndex: number, seriesIndex: number): void {
    if (this.state !== 'ready') return;
    const category = this.renderedCategories[categoryIndex];
    const entry = this.plotted[seriesIndex];
    const value = entry?.values[categoryIndex];
    if (category === undefined || entry === undefined || value === undefined || !Number.isFinite(value)) return;
    this.requestSelection({ kind: 'point', categoryIndex, category, seriesIndex, series: entry.name, value });
  }

  private requestSeries(seriesIndex: number): void {
    if (this.state !== 'ready') return;
    const entry = this.plotted[seriesIndex];
    if (!entry) return;
    this.requestSelection({ kind: 'series', seriesIndex, series: entry.name });
  }

  private requestSelection(detail: ChartSelection): void {
    this.dispatchEvent(new CustomEvent('aui-chart-selection-requested', { detail, bubbles: true, composed: true }));
  }

  private readonly navigation = new RovingTabindexController(this, { orientation: 'horizontal' });
  private readonly seriesNavigation = new RovingTabindexController(this, { orientation: 'vertical' });
  private readonly activePoints = new Map<string, number>();

  private explorationItems(container: Element): (HTMLElement | SVGElement)[] {
    return Array.from(container.querySelectorAll<HTMLElement | SVGElement>('[role="button"]:not([aria-disabled="true"]), button:not(:disabled)'));
  }

  protected override updated(): void {
    for (const container of this.renderRoot.querySelectorAll('.plot-wrap, .table-view')) {
      const items = this.explorationItems(container);
      const active = this.navigation.clamp(this.activePoints.get(container.className) ?? 0, items.length);
      items.forEach((item, index) => item.setAttribute('tabindex', index === active ? '0' : '-1'));
    }
  }

  private onExploreFocus(event: FocusEvent): void {
    const container = event.currentTarget as Element;
    const items = this.explorationItems(container);
    const index = items.indexOf(event.target as HTMLElement);
    if (index < 0) return;
    this.activePoints.set(container.className, index);
    items.forEach((item, itemIndex) => item.setAttribute('tabindex', itemIndex === index ? '0' : '-1'));
  }

  private onExploreKey(event: KeyboardEvent): void {
    const container = event.currentTarget as Element;
    const items = this.explorationItems(container);
    const current = event.target as HTMLElement;
    if (!items.includes(current)) return;
    const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    const table = container.classList.contains('table-view');
    const axis = table
      ? (vertical ? 'data-series' : 'data-category')
      : (vertical ? 'data-category' : 'data-series');
    const peers = items.filter(item => item.getAttribute(axis) === current.getAttribute(axis));
    const controller = vertical ? this.seriesNavigation : this.navigation;
    const target = controller.targetFor(event, peers.indexOf(current), peers.length);
    if (target === null) return;
    peers[target]?.focus();
  }

  private onSelectionKey(event: KeyboardEvent, select: () => void): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    select();
  }

  private renderHover(categoryCount: number): unknown {
    const index = this.hover;
    if (index === null || this.kind === 'bar' || this.kind === 'stacked-bar') return nothing;
    return svg`<line class="crosshair" x1=${this.x(index, categoryCount)} y1=${PAD_TOP} x2=${this.x(index, categoryCount)} y2=${PAD_TOP + PLOT_H} />`;
  }

  private onPointerMove(event: PointerEvent): void {
    const target = event.currentTarget as SVGSVGElement;
    const box = target.getBoundingClientRect();
    const categoryCount = this.renderedCategories.length;
    if (box.width === 0 || categoryCount === 0) return;
    // Map from screen pixels back into viewBox units before snapping, so the
    // nearest category is correct at any rendered width.
    const inView = ((event.clientX - box.left) / box.width) * this.viewWidth;
    const ratio = (inView - PAD_LEFT) / this.plotWidth;
    const index = Math.round(ratio * Math.max(1, categoryCount - 1));
    this.hover = Math.min(categoryCount - 1, Math.max(0, index));
  }

  private renderTooltip(categories: readonly string[]): TemplateResult | typeof nothing {
    const index = this.hover;
    if (index === null) return nothing;
    const left = (this.x(index, categories.length) / this.viewWidth) * 100;
    const context = getLocaleContext(this);
    return html`<div class="tooltip" style="left:${left}%; top:${PAD_TOP}px">
      <div class="tooltip-head">${this.formatCategory(categories[index] ?? '', context)}</div>
      ${this.plotted.map(
        (entry, seriesIndex) => html`<div class="tooltip-row">
          <span class="swatch" style="background:${SERIES_TOKENS[seriesIndex]}"></span>
          <span>${entry.name}</span>
          <span class="amount">${entry.values[index] === undefined ? formatMessage(context, 'chart.missing', 'No observation') : compact(entry.values[index]!, context)}</span>
        </div>`,
      )}
    </div>`;
  }

  /**
   * The whole plot as ONE svg-namespace template, root element included.
   *
   * Not an `<svg>` in the html template with svg parts interpolated into it:
   * that arrangement depends on the DOM parser preserving Lit's markers
   * inside a foreign-content element, and at least one parser relocates them
   * — every mark landed as a sibling AFTER `</svg>`, so the chart rendered
   * blank while every element still existed and every unit test that only
   * counted nodes passed. Keeping the subtree in a single namespaced template
   * removes the boundary the markers were being lost across.
   */
  private renderPlot(
    bars: boolean,
    categories: readonly string[],
    maxValue: number,
    omittedCount: number,
  ): TemplateResult {
    if (this.kind === 'pie') return this.renderPies(categories);
    const context = getLocaleContext(this);
    const categoryCount = Array.isArray(this.categories) ? this.categories.length : 0;
    const omissionClause = omittedCount > 0
      ? ` Showing periods 1 through ${categories.length}; ${omittedCount} later periods are not rendered.`
      : '';
    const referenceClause = this.renderedReferenceLines.length > 0
      ? ` References: ${this.renderedReferenceLines.map((reference) => `${reference.label} ${compact(reference.value, context)}`).join(', ')}.`
      : '';
    const description = `${formatMessage(
      context,
      'chart.description',
      '{label}. {seriesCount} series over {periodCount} periods. Use Left and Right arrows for periods, Up and Down for series, Home and End for the first and last value, Enter to select, and Tab to leave. Use "Show numbers" for the table.',
      {
        label: this.label,
        seriesCount: this.plotted.length,
        periodCount: categoryCount,
      },
    )}${referenceClause}${omissionClause}`;
    return svg`
      <svg
        class="plot"
        part="plot"
        viewBox="0 0 ${this.viewWidth} ${H}"
        role="group"
        aria-label=${description}
        aria-describedby=${omittedCount > 0 ? 'chart-window-note' : nothing}
        @pointermove=${this.onPointerMove}
        @pointerleave=${() => {
          this.hover = null;
        }}
      >
        ${this.renderGrid(maxValue)}
        <line class="zero-line" x1=${PAD_LEFT} y1=${this.y(0, maxValue)} x2=${this.viewWidth - PAD_RIGHT} y2=${this.y(0, maxValue)} />
        ${this.renderCategories(categories)}
        ${this.renderReferenceLines(maxValue)}
        ${bars ? this.renderBars(categories, maxValue) : this.renderLines(categories, maxValue)}
        ${this.renderHover(categories.length)}
      </svg>
    `;
  }

  /** Separate pies preserve every series; each slice keeps the existing point-event contract. */
  private renderPies(categories: readonly string[]): TemplateResult {
    return html`<div class="pies" part="plot">${this.plotted.map((entry, seriesIndex) => {
      const total = entry.values.reduce((sum, value) => sum + value, 0);
      let angle = -Math.PI / 2;
      return html`<figure class="pie-series"><figcaption>${entry.name}</figcaption>
        ${svg`<svg class="plot pie-plot" viewBox="0 0 240 240" role="group" aria-label=${`${this.label}: ${entry.name}`}>
          ${categories.map((category, index) => {
            const value = entry.values[index]!;
            if (value === 0) return nothing;
            const start = angle;
            const sweep = value / total * Math.PI * 2;
            angle += sweep;
            const x = (a: number) => 120 + 100 * Math.cos(a);
            const y = (a: number) => 120 + 100 * Math.sin(a);
            // Two arcs also render a full-circle, single-value pie correctly.
            const mid = start + sweep / 2;
            const path = `M 120 120 L ${x(start)} ${y(start)} A 100 100 0 0 1 ${x(mid)} ${y(mid)} A 100 100 0 0 1 ${x(angle)} ${y(angle)} Z`;
            return svg`<path class="pie-slice" data-category=${index} data-series=${seriesIndex} d=${path} fill=${SERIES_TOKENS[index % SERIES_TOKENS.length]!}
              role="button" tabindex=${this.state === 'ready' ? '0' : '-1'}
              aria-disabled=${this.state === 'ready' ? nothing : 'true'}
              aria-label=${this.pointLabel(index, seriesIndex)}
              @click=${() => this.requestPoint(index, seriesIndex)}
              @keydown=${(event: KeyboardEvent) => this.onSelectionKey(event, () => this.requestPoint(index, seriesIndex))}>
              <title>${category}: ${compact(value, getLocaleContext(this))}</title>
            </path>`;
          })}
        </svg>`}
        <ul class="pie-key">${categories.map((category, index) => html`<li>
          <span class="swatch" style="background:${SERIES_TOKENS[index % SERIES_TOKENS.length]}"></span>
          ${category}: ${compact(entry.values[index]!, getLocaleContext(this))}
        </li>`)}</ul>
      </figure>`;
    })}</div>`;
  }

  private renderTable(categories: readonly string[], omittedCount: number): TemplateResult {
    const context = getLocaleContext(this);
    return html`<table aria-describedby=${omittedCount > 0 ? 'chart-window-note' : nothing}>
      <caption class="note">${formatMessage(context, 'chart.tableCaption', '{label} as a table', { label: this.label })}</caption>
      <thead>
        <tr>
          <th scope="col">${formatMessage(context, 'chart.period', 'Period')}</th>
          ${this.plotted.map((entry, seriesIndex) => html`<th scope="col"><button class="table-selection" data-category="-1" data-series=${seriesIndex} type="button" ?disabled=${this.state !== 'ready'} @click=${() => this.requestSeries(seriesIndex)}>${entry.name}</button></th>`)}
        </tr>
      </thead>
      <tbody>
        ${categories.map(
          (name, index) => html`<tr>
            <th scope="row">${this.formatCategory(name, context)}</th>
            ${this.plotted.map((entry, seriesIndex) => html`<td>${entry.values[index] === undefined
              ? formatMessage(context, 'chart.missing', 'No observation')
              : html`<button class="table-selection" data-category=${index} data-series=${seriesIndex} type="button" ?disabled=${this.state !== 'ready'} @click=${() => this.requestPoint(index, seriesIndex)}>${formatNumber(entry.values[index]!, context)}</button>`}</td>`)}
          </tr>`,
        )}
      </tbody>
    </table>`;
  }

  override render(): TemplateResult {
    const validData = CHART_KINDS.includes(this.kind) && this.hasValidRenderedData;
    const kind: StateKind = validData && Object.hasOwn(STATE_COPY, this.state) ? this.state : 'error';
    const copy = STATE_COPY[kind];
    const drawable = validData && this.categories.length > 0 && this.plotted.length > 0;
    const showPlot = (kind === 'ready' || kind === 'streaming' || kind === 'offline') && drawable;
    // The two arrival states reserve the frame's whole box
    // (`docs/components/states.md`, "Reserved size"): the spacer under them
    // renders exactly what `ready` would from the SAME props, `kind` itself
    // set aside — so it shows the plot whenever the data is `drawable`,
    // independent of the actual `kind`. `empty` and `error` are
    // destinations rather than placeholders and stay on `showPlot`, which
    // hides the plot even when stray data happens to be drawable.
    const arriving = kind === 'loading' || kind === 'streaming';
    const bodyShowsPlot = arriving ? drawable : showPlot;
    const asTable = this.preferTable || this.tableOpen;
    const bars = this.kind === 'bar' || this.kind === 'stacked-bar';
    const seriesCount = Array.isArray(this.series) ? this.series.length : 0;
    const categoryCount = Array.isArray(this.categories) ? this.categories.length : 0;
    const dropped = validData ? seriesCount - this.plotted.length : 0;
    const categories = this.renderedCategories;
    const omittedCount = validData ? categoryCount - categories.length : 0;
    this.plotDomain = this.domainFor(categories);
    const maxValue = this.maxValue;
    const localeContext = getLocaleContext(this);

    // One root element, not a run of siblings: `body` is bound as a template
    // value (below, and inside `renderArrivingLayout` while arriving), and
    // happy-dom drops lit-html's comment markers that sit BETWEEN top-level
    // siblings of a bound template, shifting every later binding by one
    // (the legend's slot swallowed the plot's `?hidden`). `.body` is
    // `display: contents`, so `.frame` still lays its children out directly.
    const body = html`<div class="body">
      <header>
        <div>
          <div class="title" part="title">${this.label}</div>
          ${this.note ? html`<div class="note">${this.note}</div>` : nothing}
        </div>
        <div class="controls">
        ${bodyShowsPlot
          ? html`<aui-button
              class="view-toggle"
              label=${asTable
                ? formatMessage(localeContext, 'chart.showChart', 'Show chart')
                : formatMessage(localeContext, 'chart.showNumbers', 'Show numbers')}
              variant="outline"
              tone="neutral"
              size="sm"
              .pressed=${asTable}
              @click=${() => {
                this.tableOpen = !asTable;
              }}
            >
              ${asTable
                ? formatMessage(localeContext, 'chart.showChart', 'Show chart')
                : formatMessage(localeContext, 'chart.showNumbers', 'Show numbers')}
            </aui-button>`
          : nothing}
        ${renderExpandControl(this, {
          expandable: this.expandable,
          displayMode: this.displayMode,
          surface: this.label,
          localeKey: 'chart',
          tagBase: 'chart',
        })}
        </div>
      </header>

      ${this.plotted.length > 1
        ? html`<div class="legend" part="legend" ?hidden=${!bodyShowsPlot}>
            ${this.plotted.map(
              (entry, index) => html`<button class="legend-item" type="button" ?disabled=${this.state !== 'ready'} @click=${() => this.requestSeries(index)}>
                <span class="swatch" style="background:${SERIES_TOKENS[index]}"></span>${entry.name}
              </button>`,
            )}
            ${dropped > 0
              ? html`<span class="legend-item overflow">${formatMessage(
                  localeContext,
                  dropped === 1 ? 'chart.overflow.one' : 'chart.overflow.other',
                  '{count} more not shown',
                  { count: dropped },
                )}</span>`
              : nothing}
          </div>`
        : nothing}

      <div class="plot-wrap" @keydown=${this.onExploreKey} @focusin=${this.onExploreFocus} ?hidden=${!bodyShowsPlot || asTable}>
        ${this.renderPlot(bars, categories, maxValue, omittedCount)}
        ${bars ? nothing : this.renderTooltip(categories)}
      </div>

      <div class="table-view" @keydown=${this.onExploreKey} @focusin=${this.onExploreFocus} ?hidden=${!bodyShowsPlot || !asTable}>${this.renderTable(categories, omittedCount)}</div>

      ${omittedCount > 0
        ? html`<p
            id="chart-window-note"
            class="window-note"
            role="status"
            ?hidden=${!bodyShowsPlot}
          >
            Showing periods 1–${categories.length} of ${this.categories.length}, from ${categories[0]} through
            ${categories[categories.length - 1]}. ${omittedCount} later
            ${omittedCount === 1 ? 'period is' : 'periods are'} not rendered.
          </p>`
        : nothing}
    </div>`;

    const renderState = (hidden: boolean): TemplateResult => html`
      <div
        class="state"
        part="state"
        data-kind=${kind}
        role=${kind === 'error' ? 'alert' : 'status'}
        ?hidden=${hidden}
      >
        ${renderStateBody(
          this,
          kind,
          formatMessage(localeContext, `chart.state.${kind}.title`, copy.title),
          'detail' in copy ? formatMessage(localeContext, `chart.state.${kind}.detail`, copy.detail) : undefined,
          'action' in copy ? formatMessage(localeContext, `chart.state.${kind}.action`, copy.action) : undefined,
          SILHOUETTE,
        )}
      </div>
    `;

    // Two bindings, not one nested template opening with `${body}`: a
    // template that OPENS with a binding starts with lit-html's own node
    // marker, the one position happy-dom mis-parses — see `renderSurface` in
    // `surface-element.ts` for the fuller account of this parser hazard.
    return html`
      <div class="frame" part="root">
        ${arriving ? renderArrivingLayout(kind, body, renderState(false), true) : body}
        ${arriving ? nothing : renderState(kind === 'ready' && drawable)}
      </div>
    `;
  }
}

export const ChartEntry = defineComponent({
  name: 'Chart',
  tagName: 'aui-chart',
  description:
    'Plot values over categories. Use "line" or "area" for change over time, "bar" to rank ' +
    'or compare, "stacked-bar" for composition, or "pie" for nonnegative parts of a whole. Pie renders each series separately and refuses missing values, nonpositive totals, reference lines or overflowing bounds. Give every series a name — the legend and ' +
    'the table view both read it. Never plot two measures of different scale on one chart: use ' +
    'two charts instead. Signed axis charts extend around zero; missing trailing observations are not zero. Use Left/Right for periods, Up/Down for series and Home/End for endpoints with a single Tab stop per view. Six series is the maximum; fold the rest into "Other".',
  props: z.object({
    kind: z
      .enum(CHART_KINDS)
      .describe('The shape: line or area for change over time, bar to compare, stacked-bar or pie for composition.'),
    label: z.string().describe('What the chart is of, e.g. "Recognised revenue". Names the series when there is one.'),
    note: z.string().optional().describe('A line under the title, e.g. the period or the unit.'),
    categories: z.array(z.string()).describe('Ordered categories: x-axis labels or pie slices.'),
    categoryKind: z
      .enum(['text', 'date'])
      .optional()
      .describe('Interpret categories as literal text or localize ISO date/date-time values.'),
    series: z
      .array(seriesSchema)
      .describe('One entry per series. Six at most; colour is assigned by position and never reused.'),
    referenceLines: z
      .array(referenceLineSchema)
      .max(MAX_REFERENCE_LINES)
      .optional()
      .describe('Up to four constant targets, thresholds, or benchmarks drawn across an axis plot. Not supported for pie.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render.'),
    expandable: expandableProp,
    displayMode: displayModeProp,
  }),
  elementProperties: [
    { name: 'kind', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'note', kind: 'string' },
    { name: 'categories', kind: 'json' },
    { name: 'categoryKind', kind: 'string' },
    { name: 'series', kind: 'json' },
    { name: 'referenceLines', kind: 'json' },
    { name: 'state', kind: 'string' },
    { name: 'showGrid', kind: 'boolean' },
    { name: 'preferTable', kind: 'boolean' },
    { name: 'expandable', kind: 'boolean' },
    { name: 'displayMode', kind: 'string' },
  ],
  events: {
    SelectionRequested: {
      browserName: 'aui-chart-selection-requested',
      description: 'Request host-controlled drilldown for a selected series or data point.',
      detail: z.object({
        kind: z.enum(['point', 'series']).describe('Whether the person selected one data point or its whole series.'),
        categoryIndex: wholeNumber().nonnegative().optional().describe('The selected category index; present for point selections.'),
        category: z.string().optional().describe('The selected category value; present for point selections.'),
        seriesIndex: wholeNumber().nonnegative().describe('The selected series index.'),
        series: z.string().describe('The selected series name.'),
        value: z.number().finite().optional().describe('The selected numeric value; present for point selections.'),
      }),
    },
    Expanded: expandRequestedEvent('chart'),
  },
  acceptsChildren: false,
  parts: ['root', 'title', 'plot', 'legend', 'expand', 'state', 'state-glyph', 'state-action'],
  personalization: z.object({
    showGrid: z.boolean().describe('Whether this person wants the recessive gridlines drawn.'),
    preferTable: z.boolean().describe('Whether this person would rather read the numbers than the picture.'),
  }),
  states: STATE_COPY,
  preview: {
    props: {
      kind: 'line',
      label: 'Recognised revenue',
      note: 'Last three months, USD thousands',
      categories: ['May', 'June', 'July'],
      series: [
        { name: 'Actual', values: [182, 196, 214] },
        { name: 'Forecast', values: [178, 201, 220] },
      ],
      state: 'ready',
      expandable: true,
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-chart
      kind=${String(props.kind ?? 'line')}
      label=${String(props.label ?? '')}
      note=${String(props.note ?? '')}
      state=${String(props.state ?? 'ready')}
      category-kind=${String(props.categoryKind ?? 'text')}
      .categories=${(props.categories as string[]) ?? []}
      .series=${(props.series as ChartSeries[]) ?? []}
      .referenceLines=${(props.referenceLines as ChartReferenceLine[]) ?? []}
      ?expandable=${props.expandable === true}
      display-mode=${String(props.displayMode ?? 'inline')}
      @aui-chart-selection-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-chart-expand-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-chart>
  `,
});

registerComponent(ChartEntry);
