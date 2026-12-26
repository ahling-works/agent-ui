import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from 'lit/directives/style-map.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, formatNumber, getLocaleContext, type LocaleContext } from '../../localization.js';
import { FocusReturnController } from '../../controllers/focus-return-controller.js';
import { horizontalArrowStep, ignoreHeldPress } from '../../keyboard-navigation.js';
// Bare specifier: each component bundles on its own, and a relative path would define it twice.
import '@ahling_dev/agent-ui-core/components/breadcrumb';
import { neighbour, squarify, type Rect } from './squarify.js';
import styles from './treemap.css?inline';

const STATE_COPY = {
  loading: { title: 'Measuring the parts' },
  streaming: { title: 'Still measuring', detail: 'Sizes may change. Parts open once it is finished.' },
  empty: { title: 'Nothing to measure here', detail: 'This part has no parts with a size.', action: 'Measure again' },
  error: { title: 'Could not draw this breakdown', detail: 'A part has no name or size, an id is used twice, or the parts add up to more than the total.', action: 'Retry' },
  offline: { title: 'Showing the last sizes received', action: 'Reconnect' },
  ready: { title: 'Breakdown' },
} as const satisfies SurfaceStateCopy;

export const TREEMAP_LIMITS = Object.freeze({ label: 120, id: 256, detail: 200, unit: 24, value: Number.MAX_SAFE_INTEGER, items: 200, path: 12, tiles: 40 });
export const TREEMAP_FORMATS = ['number', 'bytes'] as const;
export type TreemapFormat = (typeof TREEMAP_FORMATS)[number];

/** Tile key of the remainder. Item keys start with "tile:", so no id can be mistaken for it. */
const OTHER = 'other';
/** Width over height until the box is measured. */
const DEFAULT_ASPECT = 16 / 9;
const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte', 'petabyte'] as const;

const idSchema = limitedText().trim().min(1).max(TREEMAP_LIMITS.id);
const labelSchema = limitedText().trim().min(1).max(TREEMAP_LIMITS.label);
const valueSchema = z.number().min(0).max(TREEMAP_LIMITS.value);

const itemSchema = z.object({
  id: idSchema.describe('Stable identity, unique in the list.'),
  label: labelSchema.describe('Name of the part.'),
  value: valueSchema.describe('Its size, in the same measure as every other part. Zero is listed in the table and not drawn.'),
  detail: limitedText().max(TREEMAP_LIMITS.detail).optional().describe('One short line about it, shown under the map while the part is pointed at or focused.'),
  hasParts: z.boolean().optional().describe('Whether it can be opened to show its own parts. Defaults to false.'),
});
const crumbSchema = z.object({
  id: idSchema.describe('Identity of the level, the id the part had one level up.'),
  label: labelSchema.describe('Name of the level.'),
});
const itemsSchema = z.array(itemSchema).max(TREEMAP_LIMITS.items);
const pathSchema = z.array(crumbSchema).max(TREEMAP_LIMITS.path);
const dataSchema = z.object({
  label: labelSchema, items: itemsSchema, total: valueSchema.optional(), path: pathSchema,
  format: z.enum(TREEMAP_FORMATS), unit: limitedText().max(TREEMAP_LIMITS.unit),
});

/** One part of the whole. */
export type TreemapItem = z.infer<typeof itemSchema>;
/** One level above, or the one shown. */
export type TreemapCrumb = z.infer<typeof crumbSchema>;
export type TreemapNavigateDetail = { readonly id: string };

type Tile = {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly detail: string | undefined;
  /** The part to open, when it has parts. */
  readonly opens: string | undefined;
};
type Model = {
  /** Every part, largest first. */
  readonly items: readonly TreemapItem[];
  readonly tiles: readonly Tile[];
  readonly whole: number;
  /** What the total holds beyond the parts given. */
  readonly remainder: number;
  /** How many of the smallest parts the map gathers into "Other". */
  readonly gathered: number;
};

/** The properties a new model is read for. */
const MODEL_PROPS = ['label', 'items', 'total', 'path', 'format', 'unit'] as const;

const unique = (rows: readonly { readonly id: string }[]) => new Set(rows.map(({ id }) => id)).size === rows.length;

/**
 * Parts of a whole by area, one level at a time.
 *
 * CONTROLLED. Opening a part or going up reports an id, and the picture stays
 * until the host sends the new `items` and `path`. The way up is drawn in
 * every state, so a level that is slow, empty or broken is never a dead end.
 *
 * The map is a toolbar of buttons with one tab stop: arrows go to the tile
 * that lies that way, Home and End to the largest and smallest. A part that
 * cannot be opened is still reachable, because reading it is the point.
 *
 * Area is hard to judge finely and tiny tiles carry no words, so the same
 * numbers are always one press away as a table, and the line under the map
 * reads out whichever tile is pointed at.
 */
@customElement('aui-treemap')
export class Treemap extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What is broken down, such as "Disk use". */
  @property({ type: String }) accessor label = '';

  /** The parts of the level shown, in any order. */
  @property({ type: Array }) accessor items: readonly TreemapItem[] = [];

  /** The size of the whole level, when it is more than the parts given. */
  @property({ type: Number }) accessor total: number | undefined;

  /** The levels from the top to the one shown, which is last. */
  @property({ type: Array }) accessor path: readonly TreemapCrumb[] = [];

  /** How sizes are written. */
  @property({ type: String }) accessor format: TreemapFormat = 'number';

  /** Word after each number, such as "hours". */
  @property({ type: String }) accessor unit = '';

  /** Whether the person would rather start with the table. */
  @property({ type: Boolean, attribute: 'prefer-table' }) accessor preferTable = false;

  /** The person's own choice of view, until the host changes its preference. */
  @state() private accessor tableChosen: boolean | undefined;
  @state() private accessor activeKey: string | undefined;
  @state() private accessor hoverKey: string | undefined;
  @state() private accessor aspect = DEFAULT_ASPECT;

  private model: Model | undefined;
  private rects: readonly Rect[] = [];
  /** The levels of the last picture drawn, to find the way back after going up. */
  private drawnPath: readonly string[] = [];
  private observer: ResizeObserver | undefined;
  private observed: Element | null = null;

  private readonly focusReturn = new FocusReturnController(this, {
    // The way up stays drawn under these, but the parts to land on are still to come.
    available: () => this.stateKind !== 'loading' && this.stateKind !== 'error',
    fallback: () => this.arrivalKeys(),
  });

  override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.observer?.disconnect();
    this.observed = null;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('preferTable')) this.tableChosen = undefined;
    if (!this.model || MODEL_PROPS.some((name) => changed.has(name))) {
      this.model = this.readModel();
    }
    const tiles = this.model?.tiles ?? [];
    this.rects = squarify(tiles.map(({ value }) => value), this.aspect, 1);
    if (!tiles.some(({ key }) => key === this.activeKey)) this.activeKey = tiles[0]?.key;
    // A level that changes under a still pointer sends no leave event.
    if (this.hoverKey && !tiles.some(({ key }) => key === this.hoverKey)) this.hoverKey = undefined;
  }

  protected override updated(): void {
    this.watchSize();
    const drawn = this.stateKind === 'ready' || this.stateKind === 'empty';
    const path = this.crumbs.map(({ id }) => id);
    // The breadcrumb redraws after this and drops the control under the person's keyboard, so act before it does.
    if (path.at(-1) !== this.drawnPath.at(-1) && this.shadowRoot?.activeElement?.localName === 'aui-breadcrumb') {
      if (drawn) this.focusFirst(this.arrivalKeys());
      // No control has this key: once the level is drawn, the fallback picks where to arrive.
      else this.focusReturn.focus('arrival');
    }
    if (drawn) this.drawnPath = path;
  }

  private watchSize(): void {
    const map = this.shadowRoot?.querySelector('.map') ?? null;
    if (map === this.observed || typeof ResizeObserver === 'undefined') return;
    this.observer ??= new ResizeObserver((entries) => {
      const box = entries.at(-1)?.contentRect;
      if (box && box.width > 0 && box.height > 0) this.aspect = Math.round((box.width / box.height) * 50) / 50 || DEFAULT_ASPECT;
    });
    this.observer.disconnect();
    if (map) this.observer.observe(map);
    this.observed = map;
  }

  private readModel(): Model | undefined {
    const parsed = dataSchema.safeParse({
      label: this.label, items: this.items, total: this.total ?? undefined, path: this.path ?? [],
      format: this.format, unit: this.unit ?? '',
    });
    if (!parsed.success || !unique(parsed.data.items) || !unique(parsed.data.path)) return undefined;
    const items = [...parsed.data.items].sort((a, b) => b.value - a.value);
    const sum = items.reduce((total, { value }) => total + value, 0);
    const whole = parsed.data.total ?? sum;
    // Decimals rarely add up exactly.
    if (sum - whole > sum * 1e-9) return undefined;
    const remainder = whole - sum > whole * 1e-9 ? whole - sum : 0;
    const drawn = items.filter(({ value }) => value > 0);
    const gathered = drawn.length > TREEMAP_LIMITS.tiles ? drawn.splice(TREEMAP_LIMITS.tiles - 1) : [];
    const tiles: Tile[] = drawn.map((item) => ({
      key: `tile:${item.id}`, label: item.label, value: item.value, detail: item.detail?.trim() || undefined,
      opens: item.hasParts ? item.id : undefined,
    }));
    const other = gathered.reduce((total, { value }) => total + value, remainder);
    if (other > 0) {
      const at = tiles.findIndex(({ value }) => value < other);
      tiles.splice(at < 0 ? tiles.length : at, 0, { key: OTHER, label: '', value: other, detail: undefined, opens: undefined });
    }
    return { items, tiles, whole, remainder, gathered: gathered.length };
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready' && supplied !== 'offline') return supplied;
    if (!this.model) return 'error';
    return this.model.items.some(({ value }) => value > 0) ? supplied : 'empty';
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  private get crumbs(): readonly TreemapCrumb[] {
    const parsed = pathSchema.safeParse(this.path ?? []);
    return parsed.success && unique(parsed.data) ? parsed.data : [];
  }

  private get asTable(): boolean {
    return this.tableChosen ?? this.preferTable;
  }

  /** Where focus belongs on a new level: the part just left when going up, else the largest, else the way up. */
  private arrivalKeys(): readonly string[] {
    const left = [...this.drawnPath].reverse().flatMap((id) => [`tile:${id}`, `row:${id}`]);
    const first = this.activeKey === undefined ? [] : [this.activeKey];
    return [...left, ...first, 'view', 'up'];
  }

  private focusFirst(keys: readonly string[]): void {
    const all = [...this.shadowRoot!.querySelectorAll<HTMLElement>('[data-focus-key]')];
    for (const key of keys) {
      const target = all.find(({ dataset }) => dataset.focusKey === key);
      if (target) return target.focus();
    }
  }

  override focus(): void {
    this.focusReturn.focus(this.asTable ? 'view' : this.activeKey ?? 'view');
  }

  private report(name: 'open-requested' | 'level-requested', id: string): void {
    this.dispatchEvent(new CustomEvent<TreemapNavigateDetail>(`aui-treemap-${name}`, {
      detail: { id }, bubbles: true, composed: true,
    }));
  }

  private openPart(id: string | undefined): void {
    if (id === undefined || this.stateKind !== 'ready') return;
    this.report('open-requested', id);
  }

  private onCrumb(event: Event): void {
    event.stopPropagation();
    const { id } = (event as CustomEvent<{ id: string }>).detail;
    this.report('level-requested', id);
  }

  private onMapKey(event: KeyboardEvent): void {
    ignoreHeldPress(event);
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const tiles = this.model?.tiles ?? [];
    const from = tiles.findIndex(({ key }) => key === this.activeKey);
    const across = horizontalArrowStep(this, event.key);
    let to: number | undefined;
    if (across !== null) to = neighbour(this.rects, from, across, 0);
    else if (event.key === 'ArrowUp') to = neighbour(this.rects, from, 0, -1);
    else if (event.key === 'ArrowDown') to = neighbour(this.rects, from, 0, 1);
    else if (event.key === 'Home') to = 0;
    else if (event.key === 'End') to = tiles.length - 1;
    else return;
    event.preventDefault();
    const key = to === undefined ? undefined : tiles[to]?.key;
    if (key !== undefined) this.focusFirst([key]);
  }

  private size(value: number, context: LocaleContext): string {
    if (this.format === 'bytes') {
      let step = 0;
      let size = value;
      // Judged as it will be written: 999,960 is "1 MB", not "1,000 kB".
      while (step < BYTE_UNITS.length - 1 && Number(size.toFixed(step === 0 ? 0 : 1)) >= 1000) {
        size /= 1000;
        step += 1;
      }
      return formatNumber(size, context, {
        style: 'unit', unit: BYTE_UNITS[step], unitDisplay: 'short', maximumFractionDigits: step === 0 ? 0 : 1,
      });
    }
    const number = formatNumber(value, context, { maximumFractionDigits: 2 });
    const unit = this.unit?.trim();
    return unit ? formatMessage(context, 'treemap.amount', '{number} {unit}', { number, unit }) : number;
  }

  private share(value: number, context: LocaleContext): string {
    const part = value / (this.model?.whole || 1);
    const percent = (share: number) => formatNumber(share, context, { style: 'percent', maximumFractionDigits: 1 });
    return part > 0 && part < 0.001
      ? formatMessage(context, 'treemap.lessThan', 'Under {share}', { share: percent(0.001) })
      : percent(part);
  }

  private tileLabel(tile: Tile, context: LocaleContext): string {
    if (tile.key !== OTHER) return tile.label;
    const count = this.model?.gathered ?? 0;
    return count > 0
      ? formatMessage(context, 'treemap.otherWith', 'Other, with {count} smaller parts', { count: formatNumber(count, context) })
      : formatMessage(context, 'treemap.other', 'Other');
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block silhouette"></span>`;
  }

  protected override renderStreaming(): TemplateResult {
    return html`<div class="arriving">${this.model && this.model.tiles.length > 0 ? this.renderReady() : nothing}${this.renderStateBlock('streaming')}</div>`;
  }

  /** The way up belongs to every state; see the class comment. */
  protected override renderStateView(kind: SurfaceState): TemplateResult {
    return html`<div class="root" part="root">${this.renderWayUp()}${super.renderStateView(kind)}</div>`;
  }

  private renderWayUp(): TemplateResult | typeof nothing {
    const { crumbs } = this;
    const parent = crumbs.at(-2);
    if (!parent) return nothing;
    const context = getLocaleContext(this);
    return html`<div class="way" part="way">
      <button class="control up" part="up" type="button" data-focus-key="up"
        aria-label=${formatMessage(context, 'treemap.upTo', 'Up to {label}', { label: parent.label })}
        @keydown=${ignoreHeldPress} @click=${() => this.report('level-requested', parent.id)}
      ><span class="chevron" aria-hidden="true"></span>${formatMessage(context, 'treemap.up', 'Up')}</button>
      <aui-breadcrumb live-region-mode="delegated" data-focus-key="crumbs" .items=${crumbs.map(({ id, label }) => ({ id, label }))}
        @aui-breadcrumb-item-activated=${(event: Event) => this.onCrumb(event)}></aui-breadcrumb>
    </div>`;
  }

  private renderTile(tile: Tile, rect: Rect, largest: number, context: LocaleContext): TemplateResult {
    const label = this.tileLabel(tile, context);
    const size = this.size(tile.value, context);
    const share = this.share(tile.value, context);
    const off = tile.opens === undefined || this.stateKind !== 'ready';
    const percent = (part: number) => `${(part * 100).toFixed(3)}%`;
    const name = tile.opens === undefined
      ? formatMessage(context, 'treemap.tile', '{label}, {size}, {share}', { label, size, share })
      : formatMessage(context, 'treemap.tileOpens', 'Open {label}, {size}, {share}', { label, size, share });
    return html`<button class="tile" part="tile" type="button" data-focus-key=${tile.key}
      data-depth=${Math.max(1, Math.ceil((tile.value / largest) * 4))}
      ?data-other=${tile.key === OTHER} ?data-opens=${tile.opens !== undefined}
      tabindex=${tile.key === this.activeKey ? '0' : '-1'}
      aria-label=${name} aria-describedby=${tile.detail && tile.key === this.pointedKey ? 'readout' : nothing} aria-disabled=${off ? 'true' : nothing}
      style=${styleMap({
        'inset-inline-start': percent(rect.x / this.aspect), 'inset-block-start': percent(rect.y),
        'inline-size': percent(rect.width / this.aspect), 'block-size': percent(rect.height),
      })}
      @focus=${() => { this.activeKey = tile.key; }}
      @pointerenter=${() => { this.hoverKey = tile.key; }}
      @click=${() => this.openPart(tile.opens)}
    ><span class="face"><span class="tile-name"><span class="tile-label" part="tile-label" dir="auto">${label}</span></span
      ><span class="tile-size" part="tile-size" dir="auto">${size}</span></span></button>`;
  }

  /** The tile the line under the map describes: pointed at, else focused. */
  private get pointedKey(): string | undefined {
    if (this.hoverKey) return this.hoverKey;
    const active = this.shadowRoot?.activeElement;
    return active instanceof HTMLElement && active.classList.contains('tile') ? this.activeKey : undefined;
  }

  private renderReadout(model: Model, context: LocaleContext): TemplateResult {
    const tile = model.tiles.find(({ key }) => key === this.pointedKey);
    if (!tile) {
      return html`<p class="readout" part="readout" id="readout"><bdi>${formatMessage(context, 'treemap.total', '{size} in total', { size: this.size(model.whole, context) })}</bdi></p>`;
    }
    return html`<p class="readout" part="readout" id="readout"><strong dir="auto">${this.tileLabel(tile, context)}</strong>
      <bdi>${this.size(tile.value, context)}</bdi> <bdi>${this.share(tile.value, context)}</bdi>
      ${tile.detail ? html`<span dir="auto">${tile.detail}</span>` : nothing}</p>`;
  }

  private renderMap(model: Model, context: LocaleContext): TemplateResult {
    const largest = model.tiles[0]?.value ?? 1;
    return html`<div class="map-view">
      <div class="map" part="map" role="toolbar" aria-label=${this.label} aria-describedby="how"
        @keydown=${(event: KeyboardEvent) => this.onMapKey(event)} @pointerleave=${() => { this.hoverKey = undefined; }}
        @focusin=${() => { this.hoverKey = undefined; this.requestUpdate(); }} @focusout=${() => this.requestUpdate()}>
        ${repeat(model.tiles, ({ key }) => key, (tile, index) => this.renderTile(tile, this.rects[index]!, largest, context))}
      </div>
      <p class="visually-hidden" id="how">${formatMessage(context, 'treemap.how', 'Use the arrow keys to move between parts, Home for the largest and End for the smallest.')}</p>
      ${this.renderReadout(model, context)}
    </div>`;
  }

  private renderTable(model: Model, context: LocaleContext): TemplateResult {
    const row = (key: string, name: TemplateResult, value: number) => html`<tr data-key=${key}>
      <th scope="row">${name}</th><td><bdi>${this.size(value, context)}</bdi></td><td><bdi>${this.share(value, context)}</bdi></td></tr>`;
    return html`<div class="table-view">
      <table>
        <caption class="visually-hidden">${this.label}</caption>
        <thead><tr>
          <th scope="col">${formatMessage(context, 'treemap.column.part', 'Part')}</th>
          <th scope="col">${formatMessage(context, 'treemap.column.size', 'Size')}</th>
          <th scope="col">${formatMessage(context, 'treemap.column.share', 'Share')}</th>
        </tr></thead>
        <tbody>
          ${repeat(model.items, ({ id }) => id, (item) => row(item.id, item.hasParts
            ? html`<button class="part-link" type="button" data-focus-key=${`row:${item.id}`} dir="auto"
                aria-disabled=${this.stateKind === 'ready' ? nothing : 'true'}
                @keydown=${ignoreHeldPress} @click=${() => this.openPart(item.id)}>${item.label}</button>`
            : html`<span dir="auto">${item.label}</span>`, item.value))}
          ${model.remainder > 0 ? row(OTHER, html`<span>${formatMessage(context, 'treemap.other', 'Other')}</span>`, model.remainder) : nothing}
        </tbody>
        <tfoot>${row('total', html`<span>${formatMessage(context, 'treemap.totalRow', 'Total')}</span>`, model.whole)}</tfoot>
      </table>
    </div>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const { model, asTable } = this;
    if (!model) return html`<div class="figure"></div>`;
    return html`<div class="figure">
      <div class="head">
        <span class="label" part="label" dir="auto">${this.label}</span>
        <button class="control" part="view-toggle" type="button" data-focus-key="view" @keydown=${ignoreHeldPress}
          @click=${() => { this.tableChosen = !asTable; }}
        >${asTable ? formatMessage(context, 'treemap.showMap', 'Show map') : formatMessage(context, 'treemap.showTable', 'Show table')}</button>
      </div>
      ${asTable ? this.renderTable(model, context) : this.renderMap(model, context)}
    </div>`;
  }
}

export const TreemapEntry = defineComponent({
  name: 'Treemap',
  tagName: 'aui-treemap',
  description:
    'Show what a whole is made of by area, one level at a time, such as disk use by folder or spending by team. Bigger ' +
    'means more. Mark a part hasParts when it can be opened: pressing it reports OpenRequested, and you answer with that ' +
    'level\'s items and path. path runs from the top level to the one shown, and going up reports LevelRequested. Set total ' +
    'when the parts given do not cover everything; the rest is drawn as "Other". Past 40 parts the smallest join "Other" on the ' +
    'map and stay in the table, which is always one press away. Prefer Chart unless the parts are many, differ a lot in ' +
    'size or can be opened.',
  whenToUse:
    'Use it when a person looks for what takes the most of something with many parts, or parts inside parts.',
  doNotUse:
    'Use Chart instead for up to about seven parts at one level, for exact comparison, for change over time, or when any ' +
    'value is negative. Use Meter for one amount against its limit, and TreeView when structure matters and size does not.',
  alternatives: ['Chart', 'Meter', 'TreeView', 'DataGrid'],
  props: z.object({
    label: labelSchema.describe('What is broken down, such as "Disk use".'),
    items: itemsSchema.describe('The parts of the level shown, in any order. Ids must be unique.'),
    total: valueSchema.optional().describe('Size of the whole level when the parts do not cover it. Never less than their sum. Omit it when they do.'),
    path: pathSchema.optional().describe('The levels from the top to the one shown, which is last. Omit it when there is only one level.'),
    format: z.enum(TREEMAP_FORMATS).optional().describe('How sizes are written. "bytes" turns a number of bytes into KB, MB and so on. Defaults to "number".'),
    unit: limitedText().max(TREEMAP_LIMITS.unit).optional().describe('Word after each number, such as "hours". Used only with format "number".'),
    preferTable: z.boolean().optional().describe('Whether this person would rather start with the table. Defaults to false.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Keep path while loading so the person can go back.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'items', kind: 'json' },
    { name: 'total', kind: 'number' },
    { name: 'path', kind: 'json' },
    { name: 'format', kind: 'string' },
    { name: 'unit', kind: 'string' },
    { name: 'preferTable', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    OpenRequested: {
      browserName: 'aui-treemap-open-requested',
      description: 'Report that a person wants to see what a part is made of. Answer with its items, and with it added to path.',
      detail: z.object({ id: z.string().describe('The id of the part.') }),
    },
    LevelRequested: {
      browserName: 'aui-treemap-level-requested',
      description: 'Report that a person wants to go back up. Answer with that level\'s items, and with path ending there.',
      detail: z.object({ id: z.string().describe('The id of the level, from path.') }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'way', 'up', 'label', 'view-toggle', 'map', 'tile', 'tile-label', 'tile-size', 'readout',
    'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      state: 'ready', label: 'Disk use', format: 'bytes', total: 912_000_000_000,
      path: [{ id: 'disk', label: 'Main disk' }, { id: 'home', label: 'Home' }],
      items: [
        { id: 'video', label: 'Video projects', value: 318_000_000_000, detail: 'Last opened in March', hasParts: true },
        { id: 'photos', label: 'Photos', value: 204_000_000_000, hasParts: true },
        { id: 'machines', label: 'Virtual machines', value: 121_000_000_000, hasParts: true },
        { id: 'music', label: 'Music', value: 64_000_000_000 },
        { id: 'downloads', label: 'Downloads', value: 47_000_000_000, detail: 'Mostly installers', hasParts: true },
        { id: 'code', label: 'Code', value: 38_000_000_000, hasParts: true },
        { id: 'documents', label: 'Documents', value: 21_000_000_000 },
        { id: 'mail', label: 'Mail archive', value: 12_000_000_000 },
        { id: 'fonts', label: 'Fonts', value: 2_400_000_000 },
        { id: 'notes', label: 'Notes', value: 600_000_000 },
      ],
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-treemap
      label=${String(props.label ?? '')}
      .items=${(props.items as TreemapItem[]) ?? []}
      .total=${props.total as number | undefined}
      .path=${(props.path as TreemapCrumb[] | undefined) ?? []}
      format=${String(props.format ?? 'number')}
      unit=${String(props.unit ?? '')}
      ?prefer-table=${props.preferTable === true}
      state=${String(props.state ?? 'ready')}
      @aui-treemap-open-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-treemap-level-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-treemap>
  `,
});

registerComponent(TreemapEntry);
