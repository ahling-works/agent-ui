import { LitElement, html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import '@ahling_dev/agent-ui-core/components/button';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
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
import { KeyboardScrollRegionController, scrollRegionStyles } from '../../controllers/scroll-region-controller.js';
import styles from './data-grid.css?inline';
import { stateStyles } from '../../state-styles.js';
import { renderArrivingLayout, renderStateBody } from '@ahling_dev/agent-ui-core/surface-element';

/**
 * The silhouette drawn while `loading`: the header rule, then three rows of
 * cells at the width this grid's own columns imply.
 *
 * A table is the one shape a generic block cannot stand in for — what a person
 * is waiting to see is how many columns there are and how wide each one runs,
 * and a single 64px panel says neither. The cells are `.sk-line`s inside a
 * `.sk-row`, which the shared sheet flexes to equal widths, so the placeholder
 * has the grid's actual column count in it.
 *
 * The table's ink is hidden while loading — it stays in the tree as the
 * reserved-box spacer (`docs/components/states.md`, "Reserved size") rather
 * than being removed from the DOM — so the header line here stands in for
 * the real header rather than doubling it.
 *
 * Capped at `MAX_SILHOUETTE_COLUMNS`: past about half a dozen the cells are
 * hairlines that read as noise, and a fifty-column grid would pay for fifty
 * nodes three times over to say something six already say.
 */
const MAX_SILHOUETTE_COLUMNS = 6;

function gridSilhouette(columnCount: number): TemplateResult {
  const cells = Array.from(
    { length: Math.min(Math.max(columnCount, 1), MAX_SILHOUETTE_COLUMNS) },
    () => html`<span class="sk-line"></span>`,
  );
  // Every row is written out, and every binding sits INSIDE an element. A
  // composed `${row}${row}${row}` is the obvious shape and does not survive
  // happy-dom: adjacent sibling bindings at the top level of a template come
  // through as a node marker escaped into text (`<?>`) or as rows nested
  // inside one another, so the silhouette this file's tests measure would not
  // be the one that rendered. Literal structure, bound leaves only.
  return html`<span class="sk-line"></span><span class="sk-row">${cells}</span
    ><span class="sk-row">${cells}</span><span class="sk-row">${cells}</span>`;
}

const STATE_COPY = {
  loading: { title: 'Loading rows' },
  streaming: {
    title: 'Rows are still arriving',
    detail: 'The rows already shown are complete; more are on the way.',
  },
  empty: {
    title: 'No rows match',
    detail: 'Nothing in this data set fits the current filter.',
    action: 'Widen the filter',
  },
  error: {
    title: 'Could not load these rows',
    detail: 'The data source returned nothing usable.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last rows received',
    detail: 'The connection dropped, so this may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Rows' },
} as const;

type StateKind = keyof typeof STATE_COPY;

/** How a column's values are rendered and compared. */
export type ColumnKind = 'text' | 'number' | 'date' | 'badge';

export type GridColumn = {
  readonly key: string;
  readonly label: string;
  readonly kind?: ColumnKind;
  /** Suppresses the sort control for a column whose order carries no meaning. */
  readonly sortable?: boolean;
};

/** A badge cell carries its own tone; a plain cell is just its value. */
export type CellValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | { readonly value: string | number; readonly tone?: 'success' | 'danger' | 'warning' | 'info' };

export type GridRow = Record<string, CellValue>;

/** Comparisons a formatting rule may declare. Nothing here evaluates host code. */
export const FORMAT_OPERATORS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'empty', 'not-empty'] as const;
export type FormatOperator = (typeof FORMAT_OPERATORS)[number];

/** Tones a rule may paint. Each maps to a role token, never to a colour. */
export const FORMAT_TONES = ['success', 'danger', 'warning', 'info', 'neutral'] as const;
export type FormatTone = (typeof FORMAT_TONES)[number];

/** How a pointer activates a row. `none` leaves rows inert, exactly as before. */
export const ROW_ACTIVATIONS = ['none', 'click', 'double-click'] as const;
export type RowActivation = (typeof ROW_ACTIVATIONS)[number];

/**
 * One declared conditional-formatting rule. Rules are data, evaluated in
 * authored order; the first rule that matches a row (or a cell) wins.
 */
export type FormattingRule = {
  /** The column key whose value is tested. */
  readonly key: string;
  readonly op: FormatOperator;
  /** The value compared against. Unused by `empty` and `not-empty`. */
  readonly value?: string | number | boolean;
  readonly tone: FormatTone;
  /** `cell` tones one cell; `row` tones the whole row. Defaults to `cell`. */
  readonly scope?: 'cell' | 'row';
  /** For a `cell` rule, the column to tone when it is not the tested one. */
  readonly column?: string;
  /** Words that carry the tone for a reader who cannot see colour. */
  readonly label?: string;
};

/** Keeps a rule list from turning every render into unbounded work. */
export const MAX_FORMATTING_RULES = 50;

const continuationSchema = z.object({
  offset: wholeNumber().nonnegative().describe('Zero-based offset of the accepted host page.'),
  hasNext: z.boolean().describe('Whether the host can supply another page.'),
  total: wholeNumber().nonnegative().optional().describe('Known full result count; omit when unknown.'),
  pending: z.boolean().optional().describe('A page request is awaiting host acknowledgement.'),
});

/** Host-owned page metadata. Rows remain owned by the host; no transport is held here. */
export type GridContinuation = z.infer<typeof continuationSchema>;

type SortDirection = 'ascending' | 'descending';

type IndexedGridRow = {
  readonly row: GridRow;
  readonly sourceIndex: number;
};

/** Keeps one grid from materialising an unbounded number of table cells. */
export const MAX_RENDERED_ROWS = 200;

function cellText(cell: CellValue): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'object') return String(cell.value);
  return String(cell);
}

/**
 * Numeric columns are grouped for reading — 213900 is a figure you have to
 * count digits on; 213,900 is one you take in at a glance, which is the whole
 * reason the column is right-aligned in the first place. Grouping is applied
 * only to values that really are numbers, so an identifier or a code that
 * happens to live in a numeric column is left exactly as sent.
 */
function numericText(cell: CellValue, context: LocaleContext): string {
  const raw = cell !== null && cell !== undefined && typeof cell === 'object' ? cell.value : cell;
  if (typeof raw === 'number' && Number.isFinite(raw)) return formatNumber(raw, context);
  return cellText(cell);
}

function dateText(cell: CellValue, context: LocaleContext): string {
  const raw = cell !== null && cell !== undefined && typeof cell === 'object' ? cell.value : cell;
  if (typeof raw !== 'string' && typeof raw !== 'number') return cellText(cell);
  return formatDate(raw, context) || cellText(cell);
}

function cellSortKey(cell: CellValue): string | number {
  const raw = cell !== null && typeof cell === 'object' ? cell.value : cell;
  if (typeof raw === 'number') return raw;
  if (raw === null || raw === undefined || typeof raw === 'boolean') return String(raw ?? '');
  // A numeric-looking string sorts numerically. Without this, "9" lands after
  // "10" in a column the model happened to send as strings — the single most
  // common way a grid looks broken to a business user.
  const asNumber = Number(raw);
  return raw.trim() !== '' && Number.isFinite(asNumber) ? asNumber : raw;
}

function compare(a: CellValue, b: CellValue, context: LocaleContext): number {
  const left = cellSortKey(a);
  const right = cellSortKey(b);
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  return new Intl.Collator(context.locale, { numeric: true }).compare(String(left), String(right));
}

function isGridColumn(value: unknown): value is GridColumn {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const column = value as Record<string, unknown>;
  return (
    typeof column.key === 'string' &&
    typeof column.label === 'string' &&
    (column.kind === undefined || column.kind === 'text' || column.kind === 'number' || column.kind === 'date' || column.kind === 'badge') &&
    (column.sortable === undefined || typeof column.sortable === 'boolean')
  );
}

function isGridRow(value: unknown): value is GridRow {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every((cell) => {
      if (
        cell === null ||
        cell === undefined ||
        typeof cell === 'string' ||
        typeof cell === 'number' ||
        typeof cell === 'boolean'
      ) {
        return true;
      }
      if (typeof cell !== 'object' || Array.isArray(cell)) return false;
      const badge = cell as { value?: unknown; tone?: unknown };
      return (
        (typeof badge.value === 'string' || typeof badge.value === 'number') &&
        (badge.tone === undefined ||
          badge.tone === 'success' ||
          badge.tone === 'danger' ||
          badge.tone === 'warning' ||
          badge.tone === 'info')
      );
    })
  );
}

function isFormattingRule(value: unknown): value is FormattingRule {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const rule = value as Record<string, unknown>;
  return (
    typeof rule.key === 'string' &&
    (FORMAT_OPERATORS as readonly unknown[]).includes(rule.op) &&
    (FORMAT_TONES as readonly unknown[]).includes(rule.tone) &&
    (rule.value === undefined || ['string', 'number', 'boolean'].includes(typeof rule.value)) &&
    (rule.scope === undefined || rule.scope === 'cell' || rule.scope === 'row') &&
    (rule.column === undefined || typeof rule.column === 'string') &&
    (rule.label === undefined || typeof rule.label === 'string')
  );
}

/**
 * Whether one rule holds for one row. Ordering comparisons are numeric when
 * both sides read as numbers, and collated text otherwise, so a rule written
 * against a numeric-looking string column agrees with the way the column sorts.
 * A blank cell never satisfies an ordering comparison.
 */
function ruleMatches(rule: FormattingRule, row: GridRow): boolean {
  const text = cellText(row[rule.key]).trim();
  if (rule.op === 'empty') return text === '';
  if (rule.op === 'not-empty') return text !== '';
  if (rule.value === undefined) return false;
  const expected = String(rule.value);
  if (rule.op === 'contains') return text.toLocaleLowerCase().includes(expected.toLocaleLowerCase());
  const left = cellSortKey(row[rule.key]);
  const right = cellSortKey(typeof rule.value === 'number' ? rule.value : expected);
  const numeric = typeof left === 'number' && typeof right === 'number';
  if (rule.op === 'eq') return numeric ? left === right : text === expected;
  if (rule.op === 'neq') return numeric ? left !== right : text !== expected;
  if (text === '') return false;
  const difference = numeric ? left - right : String(left).localeCompare(String(right));
  if (rule.op === 'gt') return difference > 0;
  if (rule.op === 'gte') return difference >= 0;
  if (rule.op === 'lt') return difference < 0;
  return difference <= 0;
}

type RowFormat = {
  readonly row: FormattingRule | undefined;
  readonly cells: ReadonlyMap<string, FormattingRule>;
};

function formatRow(rules: readonly FormattingRule[], row: GridRow): RowFormat {
  let rowRule: FormattingRule | undefined;
  const cells = new Map<string, FormattingRule>();
  for (const rule of rules) {
    if (!ruleMatches(rule, row)) continue;
    const target = rule.column ?? rule.key;
    if (rule.scope === 'row') rowRule ??= rule;
    else if (!cells.has(target)) cells.set(target, rule);
  }
  return { row: rowRule, cells };
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

/**
 * A table for the rows an agent returns.
 *
 * Takes data and tokens only — it holds no transport, no host handle and no
 * protocol vocabulary (P1). Sorting and selection are local; both also fire a
 * composed event so a controlled consumer can own the state instead.
 */
@customElement('aui-data-grid')
export class DataGrid extends LitElement {
  static override styles = [stateStyles, scrollRegionStyles, expandControlStyles, css`${unsafeCSS(styles)}`];

  private readonly scrollRegion = new KeyboardScrollRegionController(this, '.scroll', () =>
    (typeof this.label === 'string' && this.label.trim()) || formatMessage(getLocaleContext(this), 'dataGrid.table', 'Table'),
  );

  /** Column definitions, in the order they should appear before personalization. */
  @property({ type: Array }) accessor columns: readonly GridColumn[] = [];

  /** The rows to show. Keys that no column names are ignored, not rendered. */
  @property({ type: Array }) accessor rows: readonly GridRow[] = [];

  /** Which of the designed states to show. `ready` renders the table. */
  @property({ type: String }) accessor state: StateKind = 'ready';

  /** Accessible name for the table. Rendered as its caption. */
  @property({ type: String }) accessor label = '';

  /** Lets a reader select rows. Selection is reported, never acted on here. */
  @property({ type: Boolean }) accessor selectable = false;

  /** Column keys this person has hidden. */
  @property({ type: Array, attribute: 'hidden-columns' }) accessor hiddenColumns: readonly string[] = [];

  /** Column keys in this person's preferred order. Unlisted columns keep their given order, after these. */
  @property({ type: Array, attribute: 'column-order' }) accessor columnOrder: readonly string[] = [];

  /** This person's row density. */
  @property({ type: String }) accessor density: 'comfortable' | 'compact' = 'comfortable';

  /** Whether this table offers a control that asks the host for a full canvas. */
  @property({ type: Boolean }) accessor expandable = false;

  /** Declared conditional-formatting rules, first match wins. Tones are role tokens, never colours. */
  @property({ type: Array }) accessor formatting: readonly FormattingRule[] = [];

  /** How a pointer activates a row. Once this is not `none`, Enter also activates the focused row. */
  @property({ type: String, attribute: 'row-activation' }) accessor rowActivation: RowActivation = 'none';

  /** The column whose value identifies a row in `aui-data-grid-row-activated`. Falls back to the row's index. */
  @property({ type: String, attribute: 'row-key' }) accessor rowKey = '';

  /**
   * How much room the host has given this table. Reflected: the reflow is one
   * CSS rule, because what a cramped grid is short of is height, and the inline
   * render caps its own scroller at 60vb.
   */
  @property({ type: String, attribute: 'display-mode', reflect: true })
  accessor displayMode: DisplayMode = 'inline';

  @state() private accessor sortKey: string | null = null;
  @state() private accessor sortDirection: SortDirection = 'ascending';
  /** Accepted host page metadata; omit to page the supplied rows locally. */
  @property({ type: Object }) accessor continuation: GridContinuation | undefined;

  /** Host-controlled stable selection; omit to retain selection inside this element. */
  @property({ type: Array, attribute: 'selected-keys' }) accessor selectedKeys: readonly string[] | undefined;

  @state() private accessor selected = new Set<string>();
  @state() private accessor localPage = 0;
  /** The rendered position holding the single row tab stop while rows are activatable. */
  @state() private accessor activeRow = 0;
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

  override willUpdate(): void {
    this.setAttribute('data-density', this.density);
  }

  /** Columns after this person's hide-and-reorder preferences are applied. */
  private get visibleColumns(): readonly GridColumn[] {
    const hidden = new Set(this.hiddenColumns);
    const shown = this.columns.filter((column) => !hidden.has(column.key));
    if (this.columnOrder.length === 0) return shown;
    const rank = new Map(this.columnOrder.map((key, index) => [key, index]));
    // Unranked columns keep their authored order and sit after the ranked ones,
    // so a partial preference (the common case — one column dragged) never
    // scrambles the rest.
    return [...shown].sort(
      (a, b) => (rank.get(a.key) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.key) ?? Number.MAX_SAFE_INTEGER),
    );
  }

  private get sortedRows(): readonly IndexedGridRow[] {
    const key = this.sortKey;
    const indexedRows = this.rows.map((row, sourceIndex) => ({ row, sourceIndex }));
    if (!key || this.continuation) return indexedRows;
    const direction = this.sortDirection === 'ascending' ? 1 : -1;
    const context = getLocaleContext(this);
    return indexedRows.sort((a, b) => compare(a.row[key], b.row[key], context) * direction);
  }

  private toggleSort(column: GridColumn): void {
    if (this.continuation?.pending || this.state !== 'ready') return;
    this.localPage = 0;
    if (this.sortKey === column.key) {
      this.sortDirection = this.sortDirection === 'ascending' ? 'descending' : 'ascending';
    } else {
      this.sortKey = column.key;
      this.sortDirection = 'ascending';
    }
    this.dispatchEvent(
      new CustomEvent('aui-sort', {
        detail: { key: this.sortKey, direction: this.sortDirection },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private identity(row: GridRow, index: number): string {
    return this.rowKey ? cellText(row[this.rowKey]).trim() : String(index);
  }

  private isSelected(row: GridRow, index: number): boolean {
    const key = this.identity(row, index);
    return this.selectedKeys ? this.selectedKeys.includes(key) : this.selected.has(key);
  }

  private toggleRow(index: number): void {
    const row = this.rows[index];
    if (!row) return;
    const next = new Set(this.selectedKeys ?? this.selected);
    const key = this.identity(row, index);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    if (this.selectedKeys === undefined) this.selected = next;
    else this.requestUpdate();
    this.dispatchEvent(new CustomEvent('aui-selection-change', {
      detail: {
        indexes: this.rows.flatMap((entry, position) => next.has(this.identity(entry, position)) ? [position] : []),
        ...(this.rowKey ? { keys: [...next] } : {}),
      },
      bubbles: true,
      composed: true,
    }));
  }

  private requestPage(direction: 'previous' | 'next'): void {
    if (this.state !== 'ready' || this.continuation?.pending) return;
    if (this.continuation) {
      if (direction === 'next' ? !this.continuation.hasNext : this.continuation.offset === 0) return;
      this.dispatchEvent(new CustomEvent('aui-data-grid-page-requested', {
        detail: { direction, offset: this.continuation.offset },
        bubbles: true,
        composed: true,
      }));
      return;
    }
    const page = Math.min(this.localPage, Math.max(0, Math.ceil(this.rows.length / MAX_RENDERED_ROWS) - 1));
    this.localPage = Math.max(0, Math.min(page + (direction === 'next' ? 1 : -1), Math.ceil(this.rows.length / MAX_RENDERED_ROWS) - 1));
    this.activeRow = 0;
  }

  private get activatable(): boolean {
    return this.rowActivation === 'click' || this.rowActivation === 'double-click';
  }

  private activateRow(row: GridRow, sourceIndex: number, trigger: 'keyboard' | 'pointer'): void {
    const keyText = this.rowKey ? cellText(row[this.rowKey]).trim() : '';
    this.dispatchEvent(
      new CustomEvent('aui-data-grid-row-activated', {
        detail: { key: keyText === '' ? String(sourceIndex) : keyText, index: sourceIndex, trigger },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** A press on a control inside the row (the pick checkbox, a sort button) is that control's, not the row's. */
  private fromControl(event: Event, rowElement: Element): boolean {
    for (const node of event.composedPath()) {
      if (node === rowElement) return false;
      if (node instanceof Element && node.matches('input, button, a, select, textarea, label')) return true;
    }
    return false;
  }

  /**
   * `click` and `double-click` are exclusive rather than both honoured: a
   * double-click is always preceded by two clicks, so a grid answering both
   * would activate the same row three times for one gesture.
   */
  private onRowPointer(event: MouseEvent, row: GridRow, sourceIndex: number, position: number): void {
    const wanted = event.type === 'dblclick' ? 'double-click' : 'click';
    if (this.rowActivation !== wanted || event.button !== 0) return;
    if (this.fromControl(event, event.currentTarget as Element)) return;
    this.activeRow = position;
    this.activateRow(row, sourceIndex, 'pointer');
  }

  /** One tab stop for the whole body; the arrows move it, Enter activates, Space picks. */
  private onRowKey(event: KeyboardEvent, row: GridRow, sourceIndex: number, position: number, count: number): void {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      this.activateRow(row, sourceIndex, 'keyboard');
      return;
    }
    if (event.key === ' ' && this.selectable) {
      event.preventDefault();
      this.toggleRow(sourceIndex);
      return;
    }
    const next =
      event.key === 'ArrowDown' ? Math.min(position + 1, count - 1)
      : event.key === 'ArrowUp' ? Math.max(position - 1, 0)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? count - 1
      : undefined;
    if (next === undefined) return;
    event.preventDefault();
    this.activeRow = next;
    this.shadowRoot?.querySelectorAll<HTMLElement>('tbody tr')[next]?.focus();
  }

  private renderCell(column: GridColumn, row: GridRow, context: LocaleContext): TemplateResult {
    const cell = row[column.key];
    if (column.kind === 'badge') {
      const tone = cell !== null && typeof cell === 'object' ? cell.tone : undefined;
      return html`<span class="badge" part="badge" data-tone=${tone ?? nothing}>${cellText(cell)}</span>`;
    }
    if (column.kind === 'number') {
      return html`<span>${numericText(cell, context)}</span>`;
    }
    if (column.kind === 'date') {
      return html`<span>${dateText(cell, context)}</span>`;
    }
    return html`<span>${cellText(cell)}</span>`;
  }

  private renderHeader(column: GridColumn): TemplateResult {
    const numeric = column.kind === 'number';
    const sortable = column.sortable !== false;
    const sorted = this.sortKey === column.key;
    const mark = sorted && this.sortDirection === 'descending' ? '▼' : '▲';
    // aria-sort is only meaningful on a sortable column; on a fixed column the
    // correct answer is no attribute at all, not "none".
    const ariaSort = sortable && !this.continuation ? (sorted ? this.sortDirection : 'none') : undefined;
    return html`
      <th
        scope="col"
        class=${numeric ? 'num' : ''}
        aria-sort=${ariaSort ?? nothing}
      >
        ${sortable
          ? html`<button
              type="button"
              class="head"
              part="head"
              ?disabled=${this.continuation?.pending === true || this.state !== 'ready'}
              @click=${() => this.toggleSort(column)}
            >
              <span>${column.label}</span><span class="sort-mark" aria-hidden="true">${mark}</span>
            </button>`
          : html`<span class="head" part="head">${column.label}</span>`}
      </th>
    `;
  }

  override render(): TemplateResult {
    // `state` arrives from model-generated props, so an unrecognised value is
    // coerced to `error` rather than indexed blindly — same reasoning as
    // Surface/Shell: be honest that something is wrong instead of showing a
    // blank frame with no diagnostic.
    const hasValidData =
      Array.isArray(this.columns) &&
      this.columns.every(isGridColumn) &&
      Array.isArray(this.rows) &&
      this.rows.every(isGridRow) &&
      isStringArray(this.hiddenColumns) &&
      isStringArray(this.columnOrder) &&
      Array.isArray(this.formatting) &&
      this.formatting.length <= MAX_FORMATTING_RULES &&
      this.formatting.every(isFormattingRule) &&
      (ROW_ACTIVATIONS as readonly string[]).includes(this.rowActivation) &&
      (this.selectedKeys === undefined || isStringArray(this.selectedKeys)) &&
      (this.rowKey === '' || (
        typeof this.rowKey === 'string' &&
        this.rows.every((row) => cellText(row[this.rowKey]).trim() !== '') &&
        new Set(this.rows.map((row) => cellText(row[this.rowKey]).trim())).size === this.rows.length
      )) &&
      (this.continuation === undefined || (
        continuationSchema.safeParse(this.continuation).success &&
        this.rows.length <= MAX_RENDERED_ROWS &&
        typeof this.rowKey === 'string' && this.rowKey.trim() !== '' &&
        this.rows.every((row) => cellText(row[this.rowKey]).trim() !== '') &&
        new Set(this.rows.map((row) => cellText(row[this.rowKey]).trim())).size === this.rows.length &&
        (this.continuation.total === undefined || (
          this.continuation.total >= this.continuation.offset + this.rows.length &&
          this.continuation.hasNext === (this.continuation.total > this.continuation.offset + this.rows.length)
        ))
      ));
    const kind: StateKind = hasValidData && Object.hasOwn(STATE_COPY, this.state) ? this.state : 'error';
    const copy = STATE_COPY[kind];
    // `streaming` shows both: the rows that have landed AND the notice that
    // more are coming. Every other non-ready state replaces the table.
    const showTable = kind === 'ready' || kind === 'streaming' || kind === 'offline';
    // The two arrival states reserve the table's own box
    // (`docs/components/states.md`, "Reserved size"): the spacer under them
    // renders exactly what `ready` would from the SAME props, `kind` itself
    // set aside, so it shows the table whenever the data is structurally
    // valid. `empty`/`error` are destinations rather than placeholders and
    // stay on `showTable`, which hides the table for them regardless.
    const arriving = kind === 'loading' || kind === 'streaming';
    const bodyShowsTable = arriving ? hasValidData : showTable;
    const columns = hasValidData ? this.visibleColumns : [];
    const rows = hasValidData ? this.sortedRows : [];
    const localOffset = Math.min(this.localPage, Math.max(0, Math.ceil(rows.length / MAX_RENDERED_ROWS) - 1)) * MAX_RENDERED_ROWS;
    const offset = this.continuation?.offset ?? localOffset;
    const renderedRows = rows.slice(this.continuation ? 0 : localOffset, (this.continuation ? 0 : localOffset) + MAX_RENDERED_ROWS);
    const paged = hasValidData && (this.continuation !== undefined || rows.length > MAX_RENDERED_ROWS);
    const total = this.continuation ? this.continuation.total : rows.length;
    const canNext = this.continuation?.hasNext ?? localOffset + renderedRows.length < rows.length;
    const pageDisabled = kind !== 'ready' || this.continuation?.pending === true;
    const localeContext = getLocaleContext(this);
    const activatable = hasValidData && this.activatable;
    const rules = hasValidData ? this.formatting : [];
    const activeRow = Math.min(this.activeRow, Math.max(renderedRows.length - 1, 0));
    // A host may replace page props before Lit replaces the old DOM. Never
    // interpret an input from that DOM against the next page's indexes.
    const sourceRows = this.rows;
    const sourceRowKey = this.rowKey;
    const currentPage = () => this.rows === sourceRows && this.rowKey === sourceRowKey;

    const body = html`
      <div>
      <div class="scroll" ?hidden=${!bodyShowsTable}>
        <table aria-describedby=${paged ? 'row-limit-note' : nothing} aria-busy=${this.continuation?.pending ? 'true' : nothing}>
          ${this.label
            ? html`<caption>
                ${this.label}
                <span class="caption-note">${paged ? formatMessage(localeContext, 'dataGrid.loadedRows', '{count} rows on this page', { count: renderedRows.length }) : formatMessage(
                  localeContext,
                  rows.length === 1 ? 'dataGrid.rowCount.one' : 'dataGrid.rowCount.other',
                  rows.length === 1 ? '{count} row' : '{count} rows',
                  { count: rows.length },
                )}</span>
                ${renderExpandControl(this, {
                  expandable: this.expandable,
                  displayMode: this.displayMode,
                  surface: this.label,
                  localeKey: 'dataGrid',
                  tagBase: 'data-grid',
                })}
              </caption>`
            : nothing}
          <thead>
            <tr>
              ${this.selectable
                ? html`<th scope="col" class="select"><span class="head" part="head">${formatMessage(
                    localeContext,
                    'dataGrid.pick',
                    'Pick',
                  )}</span></th>`
                : nothing}
              ${columns.map((column) => this.renderHeader(column))}
            </tr>
          </thead>
          <tbody>
            ${renderedRows.map(({ row, sourceIndex }, index) => {
              const format = rules.length > 0 ? formatRow(rules, row) : undefined;
              return html`
                <tr
                  part="row"
                  aria-selected=${this.selectable ? String(this.isSelected(row, sourceIndex)) : nothing}
                  data-tone=${format?.row?.tone ?? nothing}
                  data-activation=${activatable ? this.rowActivation : nothing}
                  tabindex=${activatable ? (index === activeRow ? '0' : '-1') : nothing}
                  @click=${(event: MouseEvent) => { if (activatable && currentPage()) this.onRowPointer(event, row, sourceIndex, index); }}
                  @dblclick=${(event: MouseEvent) => { if (activatable && currentPage()) this.onRowPointer(event, row, sourceIndex, index); }}
                  @keydown=${(event: KeyboardEvent) => {
                    if (activatable && currentPage()) this.onRowKey(event, row, sourceIndex, index, renderedRows.length);
                  }}
                >
                  ${this.selectable
                    ? html`<td class="select">
                        <input
                          type="checkbox"
                          .checked=${live(this.isSelected(row, sourceIndex))}
                          aria-label=${formatMessage(
                            localeContext,
                            'dataGrid.selectRow',
                            'Select row {row}',
                            { row: offset + index + 1 },
                          )}
                          @change=${() => { if (currentPage()) this.toggleRow(sourceIndex); }}
                        />
                      </td>`
                    : nothing}
                  ${columns.map((column, columnIndex) => {
                    const cellRule = format?.cells.get(column.key);
                    const note = [columnIndex === 0 ? format?.row?.label : undefined, cellRule?.label]
                      .filter((text): text is string => typeof text === 'string' && text.trim() !== '')
                      .join(', ');
                    return html`<td
                      part="cell"
                      class=${column.kind === 'number' ? 'num' : ''}
                      data-tone=${cellRule?.tone ?? nothing}
                    >
                      ${this.renderCell(column, row, localeContext)}${note
                        ? html`<span class="visually-hidden">${note}</span>`
                        : nothing}
                    </td>`;
                  })}
                </tr>
              `;
            })}
          </tbody>
        </table>
      </div>
      ${paged && bodyShowsTable ? html`
        <nav class="continuation" aria-label=${formatMessage(localeContext, 'dataGrid.navigation', 'Table pages')}>
          <p id="row-limit-note" class="row-limit-note" role="status" aria-live="polite">${formatMessage(
            localeContext,
            renderedRows.length === 0 ? 'dataGrid.emptyPage' : total === undefined ? 'dataGrid.rangeUnknown' : 'dataGrid.rangeKnown',
            renderedRows.length === 0 ? 'No rows on this page' : total === undefined ? 'Rows {start} to {end}; total unknown' : 'Rows {start} to {end} of {total}',
            { start: renderedRows.length ? offset + 1 : 0, end: offset + renderedRows.length, total: total ?? '' },
          )}${this.continuation?.pending ? html`<span> - ${formatMessage(localeContext, 'dataGrid.pagePending', 'Loading page')}</span>` : nothing}</p>
          <div class="page-actions">
            <aui-button variant="outline" label=${formatMessage(localeContext, 'dataGrid.previous', 'Previous')} .disabled=${pageDisabled || offset === 0} @aui-button-activated=${() => this.requestPage('previous')}></aui-button>
            <aui-button variant="outline" label=${formatMessage(localeContext, 'dataGrid.next', 'Next')} .disabled=${pageDisabled || !canNext} @aui-button-activated=${() => this.requestPage('next')}></aui-button>
          </div>
        </nav>` : nothing}
      </div>
    `;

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
          formatMessage(localeContext, `dataGrid.state.${kind}.title`, copy.title),
          'detail' in copy ? formatMessage(localeContext, `dataGrid.state.${kind}.detail`, copy.detail) : undefined,
          'action' in copy ? formatMessage(localeContext, `dataGrid.state.${kind}.action`, copy.action) : undefined,
          gridSilhouette(columns.length),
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
        ${arriving ? nothing : renderState(kind === 'ready')}
      </div>
    `;
  }
}

const cellSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.object({
    value: z.union([z.string(), z.number()]),
    tone: z.enum(['success', 'danger', 'warning', 'info']).optional(),
  }),
]);

const columnSchema = z.object({
  key: z.string().describe('The row property this column reads.'),
  label: z.string().describe('The column heading a person reads.'),
  kind: z
    .enum(['text', 'number', 'date', 'badge'])
    .optional()
    .describe('How to render and sort the values: text, right-aligned number, localized date, or a status badge.'),
  sortable: z
    .boolean()
    .optional()
    .describe('Set false for a column whose order carries no meaning. Defaults to true.'),
});

const rowSchema = z.record(z.string(), cellSchema);

const formattingRuleSchema = z.object({
  key: z.string().describe('The column key whose value the rule tests.'),
  op: z
    .enum(FORMAT_OPERATORS)
    .describe('The comparison: eq, neq, gt, gte, lt, lte, contains, empty, or not-empty.'),
  value: z
    .union([z.string(), z.number(), z.boolean()])
    .optional()
    .describe('The value compared against. Not used by empty or not-empty.'),
  tone: z.enum(FORMAT_TONES).describe('The role the match is painted with.'),
  scope: z.enum(['cell', 'row']).optional().describe('Tone one cell or the whole row. Defaults to cell.'),
  column: z
    .string()
    .optional()
    .describe('For a cell rule, the column to tone when it differs from the tested key.'),
  label: limitedText()
    .max(128)
    .optional()
    .describe('Words that say what the tone means, such as "Overdue", read with the row by assistive technology.'),
});

/** One entry of the `formatting` prop. */
export type DataGridFormattingRule = z.infer<typeof formattingRuleSchema>;

/** One entry of the `columns` prop. */
export type DataGridColumn = z.infer<typeof columnSchema>;

/** One entry of the `rows` prop, keyed by column key. */
export type DataGridRow = z.infer<typeof rowSchema>;

export const DataGridEntry = defineComponent({
  name: 'DataGrid',
  tagName: 'aui-data-grid',
  description:
    'Show a set of records as a sortable table. Use it whenever a tool returns more than ' +
    'about three rows of the same shape. Give every column a kind so numbers align and ' +
    'status values render as badges. Do not use it for a single record — use a Tile.',
  whenToUse:
    'Show a set of records of the same shape — more than about three — that a person will scan, ' +
    'compare and sort. Give every column a kind so numbers align right and status values render ' +
    'as badges.',
  doNotUse:
    'Do not use it for one record, for a handful of items with no columns worth comparing, or for ' +
    'a headline figure that is the whole answer.',
  alternatives: ['RecordList', 'ListRow', 'FactGrid', 'StatTile'],
  props: z.object({
    label: z.string().describe('What this table is of, e.g. "Open invoices". Shown as the caption.'),
    columns: z
      .array(columnSchema)
      .describe('The columns to show, in order. Rows are matched to them by key.'),
    rows: z
      .array(rowSchema)
      .describe('One object per row, keyed by column key. Badge cells take { value, tone }.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "streaming" while rows are still arriving.'),
    selectable: z
      .boolean()
      .optional()
      .describe('Let the reader select rows. Selection is reported to the host, never acted on here.'),
    formatting: z
      .array(formattingRuleSchema)
      .max(MAX_FORMATTING_RULES)
      .optional()
      .describe(
        'Declared conditional formatting, evaluated in order; the first rule matching a row or cell wins. ' +
          'Tones are roles (success, danger, warning, info, neutral), never colours. Give a label so the tone is not colour alone.',
      ),
    rowActivation: z
      .enum(ROW_ACTIVATIONS)
      .optional()
      .describe('How a pointer opens a row: none, click, or double-click. Once not none, Enter on a focused row also activates it.'),
    rowKey: z
      .string()
      .optional()
      .describe('The column whose value identifies a row when it is activated. Omit it to report the row index.'),
    continuation: continuationSchema.optional().describe('Host-controlled page metadata. Requires unique nonempty rowKey values and at most 200 rows. Host owns fetching and sorting; omit total if unknown.'),
    selectedKeys: z.array(z.string()).optional().describe('Host-controlled stable selected row keys, including keys outside the current page.'),
    expandable: expandableProp,
    displayMode: displayModeProp,
  }),
  elementProperties: [
    { name: 'columns', kind: 'json' },
    { name: 'rows', kind: 'json' },
    { name: 'state', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'selectable', kind: 'boolean' },
    { name: 'hiddenColumns', kind: 'json' },
    { name: 'columnOrder', kind: 'json' },
    { name: 'density', kind: 'string' },
    { name: 'expandable', kind: 'boolean' },
    { name: 'displayMode', kind: 'string' },
    { name: 'formatting', kind: 'json' },
    { name: 'rowActivation', kind: 'string' },
    { name: 'rowKey', kind: 'string' },
    { name: 'continuation', kind: 'json' },
    { name: 'selectedKeys', kind: 'json' },
  ],
  events: {
    PageRequested: {
      browserName: 'aui-data-grid-page-requested',
      description: 'Request the previous or next host page without changing accepted rows or fetching data.',
      detail: z.object({
        direction: z.enum(['previous', 'next']).describe('Requested traversal direction.'),
        offset: wholeNumber().nonnegative().describe('Offset of the current accepted page, not the requested destination.'),
      }),
    },
    Sort: {
      browserName: 'aui-sort',
      description: 'Report the column and direction selected for local sorting.',
      detail: z.object({
        key: z.string().describe('The column key selected for sorting.'),
        direction: z
          .enum(['ascending', 'descending'])
          .describe('The resulting sort direction.'),
      }),
    },
    SelectionChange: {
      browserName: 'aui-selection-change',
      description: 'Report the selected row indexes after a selection change.',
      detail: z.object({
        indexes: z.array(wholeNumber()).describe('Selected zero-based indexes in the current rows prop.'),
        keys: z.array(z.string()).optional().describe('Stable selected identities, including selections outside the current page.'),
      }),
    },
    RowActivate: {
      browserName: 'aui-data-grid-row-activated',
      description: 'Report that a person opened a row by Enter, click, or double-click. Nothing is navigated here.',
      detail: z.object({
        key: z.string().describe('The row identity: the rowKey column value, or the zero-based source index as text.'),
        index: wholeNumber().describe('The zero-based index of the row in the rows prop.'),
        trigger: z.enum(['keyboard', 'pointer']).describe('Whether a key or a pointer opened the row.'),
      }),
    },
    Expanded: expandRequestedEvent('data-grid'),
  },
  acceptsChildren: false,
  parts: ['root', 'head', 'row', 'cell', 'badge', 'expand', 'state', 'state-glyph', 'state-action'],
  personalization: z.object({
    hiddenColumns: z
      .array(z.string())
      .default([])
      .describe('Column keys this person has chosen to hide.'),
    columnOrder: z
      .array(z.string())
      .default([])
      .describe('Column keys in this person"s preferred order. Unlisted columns follow, in their authored order.'),
    density: z
      .enum(['comfortable', 'compact'])
      .default('comfortable')
      .describe('How tightly this person likes rows packed.'),
  }),
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Open invoices',
      columns: [
        { key: 'customer', label: 'Customer', kind: 'text' },
        { key: 'amount', label: 'Amount', kind: 'number' },
        { key: 'status', label: 'Status', kind: 'badge', sortable: false },
      ],
      rows: [
        {
          customer: 'Northwind Traders',
          amount: 12840,
          status: { value: 'Overdue', tone: 'danger' },
        },
        {
          customer: 'Contoso',
          amount: 7520,
          status: { value: 'Review', tone: 'warning' },
        },
        {
          customer: 'Fabrikam',
          amount: 15300,
          status: { value: 'Current', tone: 'success' },
        },
      ],
      state: 'ready',
      selectable: true,
      expandable: true,
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-data-grid
      .columns=${(props.columns as GridColumn[]) ?? []}
      .rows=${(props.rows as GridRow[]) ?? []}
      .selectable=${props.selectable === true}
      .continuation=${props.continuation as GridContinuation | undefined}
      .selectedKeys=${props.selectedKeys as string[] | undefined}
      .hiddenColumns=${(props.hiddenColumns as string[]) ?? []}
      .columnOrder=${(props.columnOrder as string[]) ?? []}
      density=${String(props.density ?? 'comfortable')}
      label=${String(props.label ?? '')}
      state=${String(props.state ?? 'ready')}
      ?expandable=${props.expandable === true}
      display-mode=${String(props.displayMode ?? 'inline')}
      .formatting=${(props.formatting as FormattingRule[]) ?? []}
      row-activation=${String(props.rowActivation ?? 'none')}
      row-key=${String(props.rowKey ?? '')}
      @aui-data-grid-page-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-selection-change=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-sort=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-data-grid-row-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-data-grid-expand-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-data-grid>
  `,
});

registerComponent(DataGridEntry);
