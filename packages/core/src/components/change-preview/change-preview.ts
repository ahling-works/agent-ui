import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { PropertyValues } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import '@ahling_dev/agent-ui-core/components/diff-view';
import '@ahling_dev/agent-ui-core/components/data-grid';
import '@ahling_dev/agent-ui-core/components/select';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import type { GridColumn, GridRow } from '@ahling_dev/agent-ui-core/components/data-grid';
import styles from './change-preview.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing the proposed change' },
  streaming: { title: 'The proposed change is still arriving', detail: 'Review what is shown; apply waits until it is complete.' },
  empty: { title: 'No changes to review', detail: 'The proposal leaves everything as it is.', action: 'Discard' },
  error: { title: 'Could not show this change', detail: 'Keys repeat or the mode has no data. Retry to ask for a new proposal.', action: 'Retry' },
  offline: { title: 'Showing the proposal received so far', detail: 'Reconnect before applying it.', action: 'Reconnect' },
  ready: { title: 'Proposed change' },
} as const satisfies SurfaceStateCopy;

export const CHANGE_PREVIEW_MODES = ['text', 'columns', 'sheet'] as const;
export type ChangePreviewMode = (typeof CHANGE_PREVIEW_MODES)[number];
export type HunkDecision = 'pending' | 'accepted' | 'skipped';

const key = limitedText().min(1).max(200);
const cellValue = z.union([limitedText().max(2_000), z.number(), z.null()]);

const hunkSchema = z.object({
  key: key.describe('Opaque host key for this hunk.'),
  label: limitedText().max(200).optional().describe('Where the hunk sits, such as a line range.'),
  before: limitedText().max(20_000).describe('Text being replaced.'),
  after: limitedText().max(20_000).describe('Replacement text.'),
  decision: z.enum(['pending', 'accepted', 'skipped']).optional().describe('Host-accepted decision. Defaults to pending.'),
});
const sourceColumnSchema = z.object({
  key: key.describe('Opaque source column key.'),
  label: limitedText().min(1).max(200).describe('Source column header.'),
  samples: z.array(limitedText().max(200)).max(5).optional().describe('A few sample values.'),
  targetKey: limitedText().max(200).describe('Mapped target column key, or blank when unmapped.'),
  ambiguous: z.boolean().optional().describe('The host could not choose one target with confidence.'),
});
const targetColumnSchema = z.object({
  key: key.describe('Opaque target column key.'),
  label: limitedText().min(1).max(200).describe('Target column name.'),
  required: z.boolean().optional().describe('The change cannot apply until a source maps here.'),
});
const sheetColumnSchema = z.object({
  key: key.describe('Opaque sheet column key.'),
  label: limitedText().min(1).max(200).describe('Sheet column header.'),
});
const sheetRowSchema = z.object({
  key: key.describe('Opaque row key.'),
  label: limitedText().min(1).max(200).describe('Row header, such as a row number.'),
  before: z.record(z.string(), cellValue).describe('Cell values before, keyed by column key.'),
  after: z.record(z.string(), cellValue).describe('Cell values after, keyed by column key.'),
});

export type ChangeHunk = z.infer<typeof hunkSchema>;
export type SourceColumn = z.infer<typeof sourceColumnSchema>;
export type TargetColumn = z.infer<typeof targetColumnSchema>;
export type SheetColumn = z.infer<typeof sheetColumnSchema>;
export type SheetRow = z.infer<typeof sheetRowSchema>;

type Summary = { readonly counts: readonly [string, string, number][]; readonly canApply: boolean; readonly total: number };

const unique = (items: readonly { key: string }[]) => new Set(items.map((item) => item.key)).size === items.length;
/** Direct property assignment bypasses the catalog schema, so each list is parsed before any entry is read. */
const LIST_SCHEMAS = {
  hunks: z.array(hunkSchema),
  sourceColumns: z.array(sourceColumnSchema),
  targetColumns: z.array(targetColumnSchema),
  sheetColumns: z.array(sheetColumnSchema),
  sheetRows: z.array(sheetRowSchema),
} as const;
type ListName = keyof typeof LIST_SCHEMAS;
const text = (value: string | number | null | undefined) => (value === null || value === undefined ? '' : String(value));

/**
 * Review a proposed data change before it is applied: replacement hunks with
 * per-hunk accept or skip, a source-to-target column mapping, or a
 * before-and-after cell grid. It holds no data of its own and applies nothing —
 * every decision is a request event and the host re-renders what it accepted.
 */
@customElement('aui-change-preview')
export class ChangePreview extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name for the change under review. */
  @property({ type: String }) accessor label = '';

  /** Which kind of change is shown: text hunks, column mapping, or a cell grid. */
  @property({ type: String, reflect: true }) accessor mode: ChangePreviewMode = 'text';

  /** Text mode: replacement hunks. */
  @property({ type: Array }) accessor hunks: readonly ChangeHunk[] = [];

  /** Columns mode: incoming columns and where each maps. */
  @property({ type: Array, attribute: 'source-columns' }) accessor sourceColumns: readonly SourceColumn[] = [];

  /** Columns mode: the columns a source can map to. */
  @property({ type: Array, attribute: 'target-columns' }) accessor targetColumns: readonly TargetColumn[] = [];

  /** Sheet mode: column headers. */
  @property({ type: Array, attribute: 'sheet-columns' }) accessor sheetColumns: readonly SheetColumn[] = [];

  /** Sheet mode: rows with before and after cell values. */
  @property({ type: Array, attribute: 'sheet-rows' }) accessor sheetRows: readonly SheetRow[] = [];

  /** Words on the apply button. */
  @property({ type: String, attribute: 'apply-label' }) accessor applyLabel = 'Apply changes';

  /** Words on the discard button. */
  @property({ type: String, attribute: 'discard-label' }) accessor discardLabel = 'Discard';

  /** Keep the proposal readable while refusing every request. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Whether every list prop parsed against its schema with unique keys; recomputed only when a list changes. */
  private listsValid = true;

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate?.(changed);
    const names = Object.keys(LIST_SCHEMAS) as ListName[];
    if (names.some((name) => changed.has(name))) {
      this.listsValid = names.every((name) => {
        const parsed = LIST_SCHEMAS[name].safeParse(this[name]);
        return parsed.success && unique(parsed.data);
      });
    }
  }

  protected override get keepsContentWhenOffline(): boolean { return true; }
  protected override get reservesReadyBox(): boolean { return true; }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (this.label.trim() === '' || !CHANGE_PREVIEW_MODES.includes(this.mode) || !this.listsValid) return 'error';
    if (this.mode === 'columns' && this.sourceColumns.length > 0 && this.targetColumns.length === 0) return 'error';
    if (supplied === 'ready' && this.summary().total === 0) return 'empty';
    return supplied;
  }

  private get interactive(): boolean { return !this.disabled && this.stateKind === 'ready'; }

  private changed(row: SheetRow, column: SheetColumn): boolean {
    // Typed comparison: 1 -> "1" and null -> "" are real changes. A missing key reads as null.
    return !Object.is(row.before?.[column.key] ?? null, row.after?.[column.key] ?? null);
  }

  private columnIssues(): Map<string, 'unmapped' | 'ambiguous'> {
    const targets = new Map<string, number>();
    for (const source of this.sourceColumns) if (source.targetKey) targets.set(source.targetKey, (targets.get(source.targetKey) ?? 0) + 1);
    const known = new Set(this.targetColumns.map((target) => target.key));
    const issues = new Map<string, 'unmapped' | 'ambiguous'>();
    for (const source of this.sourceColumns) {
      if (!source.targetKey || !known.has(source.targetKey)) issues.set(source.key, 'unmapped');
      else if (source.ambiguous || (targets.get(source.targetKey) ?? 0) > 1) issues.set(source.key, 'ambiguous');
    }
    return issues;
  }

  private missingRequired(): TargetColumn[] {
    const mapped = new Set(this.sourceColumns.map((source) => source.targetKey));
    return this.targetColumns.filter((target) => target.required && !mapped.has(target.key));
  }

  private summary(): Summary {
    if (this.mode === 'columns') {
      const issues = [...this.columnIssues().values()];
      const unmapped = issues.filter((issue) => issue === 'unmapped').length;
      const ambiguous = issues.length - unmapped;
      const mapped = this.sourceColumns.length - issues.length;
      const missing = this.missingRequired().length;
      return {
        counts: [['mapped', 'Mapped', mapped], ['unmapped', 'Unmapped', unmapped], ['ambiguous', 'Ambiguous', ambiguous], ['missing', 'Required missing', missing]],
        canApply: mapped + ambiguous > 0 && ambiguous === 0 && missing === 0,
        total: this.sourceColumns.length,
      };
    }
    if (this.mode === 'sheet') {
      let cells = 0;
      let rows = 0;
      for (const row of this.sheetRows) {
        const count = this.sheetColumns.filter((column) => this.changed(row, column)).length;
        cells += count;
        if (count > 0) rows += 1;
      }
      return { counts: [['cells', 'Changed cells', cells], ['rows', 'Changed rows', rows]], canApply: cells > 0, total: cells };
    }
    const decisions = this.hunks.map((hunk) => hunk.decision ?? 'pending');
    const accepted = decisions.filter((decision) => decision === 'accepted').length;
    const skipped = decisions.filter((decision) => decision === 'skipped').length;
    const pending = decisions.length - accepted - skipped;
    return {
      counts: [['accepted', 'Accepted', accepted], ['skipped', 'Skipped', skipped], ['pending', 'Pending', pending]],
      canApply: pending === 0 && accepted > 0,
      total: this.hunks.length,
    };
  }

  private request(name: string, detail: object): void {
    if (!this.interactive) return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private msg(id: string, fallback: string): string {
    return formatMessage(getLocaleContext(this), `changePreview.${id}`, fallback);
  }

  private apply(): void {
    if (!this.summary().canApply) return;
    const known = new Set(this.targetColumns.map((target) => target.key));
    this.request('aui-change-preview-apply-requested', {
      mode: this.mode,
      acceptedHunkKeys: this.mode === 'text' ? this.hunks.filter((hunk) => hunk.decision === 'accepted').map((hunk) => hunk.key) : [],
      mappings: this.mode === 'columns' ? this.sourceColumns.filter((source) => known.has(source.targetKey)).map((source) => ({ sourceKey: source.key, targetKey: source.targetKey })) : [],
      changedCellCount: this.mode === 'sheet' ? this.summary().total : 0,
    });
  }

  private renderHunks(): TemplateResult {
    const blocked = !this.interactive;
    return html`<ol class="hunks" part="hunks">${repeat(this.hunks, (hunk) => hunk.key, (hunk, index) => {
      const decision = hunk.decision ?? 'pending';
      const name = hunk.label?.trim() || `${this.msg('hunk', 'Change')} ${index + 1}`;
      const toggle = (next: 'accepted' | 'skipped') => this.request('aui-change-preview-hunk-toggle-requested', { hunkKey: hunk.key, decision: decision === next ? 'pending' : next });
      return html`<li class="hunk" part="hunk" data-decision=${decision}>
        <div class="hunk-head"><span class="hunk-label">${name}</span><span class="decision" part="decision">${this.msg(`decision.${decision}`, decision === 'pending' ? 'Pending' : decision === 'accepted' ? 'Accepted' : 'Skipped')}</span></div>
        <aui-diff before=${hunk.before} after=${hunk.after} before-label=${this.msg('before', 'Before')} after-label=${this.msg('after', 'After')} state="ready"></aui-diff>
        <div class="hunk-actions" role="group" aria-label=${name}>
          <button type="button" part="accept-button" aria-pressed=${String(decision === 'accepted')} ?disabled=${blocked} @click=${() => toggle('accepted')}>${this.msg('accept', 'Accept')}</button>
          <button type="button" part="skip-button" aria-pressed=${String(decision === 'skipped')} ?disabled=${blocked} @click=${() => toggle('skipped')}>${this.msg('skip', 'Skip')}</button>
        </div>
      </li>`;
    })}</ol>`;
  }

  private renderColumns(): TemplateResult {
    const blocked = !this.interactive;
    const issues = this.columnIssues();
    const options = [{ value: '', label: this.msg('doNotImport', 'Do not import') }, ...this.targetColumns.map((target) => ({ value: target.key, label: target.label }))];
    const missing = this.missingRequired();
    return html`<div class="columns" part="mappings">
      ${missing.length > 0 ? html`<p class="warning" part="warning" role="note">${this.msg('missingRequired', 'Map a column to each required target')}: ${missing.map((target) => target.label).join(', ')}</p>` : nothing}
      <ul class="mapping-list">${repeat(this.sourceColumns, (source) => source.key, (source) => {
        const issue = issues.get(source.key);
        return html`<li class="mapping" part="mapping" data-issue=${issue ?? 'mapped'}>
          <div class="source"><strong>${source.label}</strong>${source.samples?.length ? html`<span class="samples">${source.samples.join(' · ')}</span>` : nothing}</div>
          <span class="arrow" aria-hidden="true">→</span>
          <aui-select label=${`${this.msg('targetFor', 'Target for')} ${source.label}`} .options=${options} .value=${source.targetKey} ?disabled=${blocked} ?invalid=${issue === 'ambiguous'} state="ready"
            @aui-select-changed=${(event: Event) => { event.stopPropagation(); const value = (event as CustomEvent<{ value?: unknown }>).detail?.value; if (typeof value === 'string') this.request('aui-change-preview-mapping-change-requested', { sourceKey: source.key, targetKey: value }); }}></aui-select>
          ${issue ? html`<span class="issue" part="issue">${issue === 'unmapped' ? this.msg('unmapped', 'Not imported') : this.msg('ambiguous', 'Ambiguous: choose one target')}</span>` : nothing}
        </li>`;
      })}</ul>
    </div>`;
  }

  private renderSheet(): TemplateResult {
    const columns: GridColumn[] = [
      { key: '__row', label: this.msg('row', 'Row'), sortable: false },
      ...this.sheetColumns.map((column) => ({ key: column.key, label: column.label, kind: 'badge' as const, sortable: false })),
    ];
    const was = this.msg('was', 'was');
    const blank = this.msg('blank', 'blank');
    const rows: GridRow[] = this.sheetRows.map((row) => {
      const out: Record<string, GridRow[string]> = { __row: row.label };
      for (const column of this.sheetColumns) {
        const after = text(row.after?.[column.key]);
        out[column.key] = this.changed(row, column)
          ? { value: `${after || blank} (${was} ${text(row.before?.[column.key]) || blank})`, tone: 'warning' }
          : after;
      }
      return out;
    });
    return html`<aui-data-grid part="sheet" label=${this.label} .columns=${columns} .rows=${rows} state="ready"></aui-data-grid>`;
  }

  private renderPreview(): TemplateResult {
    const summary = this.summary();
    const body = this.mode === 'columns' ? this.renderColumns() : this.mode === 'sheet' ? this.renderSheet() : this.renderHunks();
    return html`<section class="root" part="root" aria-label=${this.label} data-mode=${this.mode}>
      <header class="summary" part="summary"><strong class="title">${this.label}</strong>
        <dl class="counts">${summary.counts.map(([id, fallback, count]) => html`<div data-count=${id}><dt>${this.msg(`count.${id}`, fallback)}</dt><dd>${count}</dd></div>`)}</dl>
      </header>
      <div class="body">${body}</div>
      <footer class="actions" part="actions">
        <button type="button" part="discard-button" ?disabled=${!this.interactive} @click=${() => this.request('aui-change-preview-discard-requested', { mode: this.mode })}>${this.discardLabel}</button>
        <button type="button" class="primary" part="apply-button" ?disabled=${!this.interactive || !summary.canApply} @click=${() => this.apply()}>${this.applyLabel}</button>
      </footer>
    </section>`;
  }

  /** The summary line, then the body block. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult { return this.renderPreview(); }
}

export const ChangePreviewEntry = defineComponent({
  name: 'ChangePreview',
  tagName: 'aui-change-preview',
  description: 'Review a proposed data change before applying it. text: replacement hunks with before and after and per-hunk accept or skip. columns: map incoming columns to target columns with sample values and unmapped, ambiguous, and required-missing warnings. sheet: a cell grid with changed cells marked. A summary header counts the change. Apply and discard are requests; the host applies nothing until it receives aui-change-preview-apply-requested.',
  props: z.object({
    label: limitedText().min(1).max(200).describe('Name of the change under review.'),
    mode: z.enum(CHANGE_PREVIEW_MODES).describe('text, columns, or sheet.'),
    hunks: z.array(hunkSchema).max(100).optional().describe('Text mode hunks.'),
    sourceColumns: z.array(sourceColumnSchema).max(100).optional().describe('Columns mode incoming columns.'),
    targetColumns: z.array(targetColumnSchema).max(100).optional().describe('Columns mode target columns.'),
    sheetColumns: z.array(sheetColumnSchema).max(50).optional().describe('Sheet mode columns.'),
    sheetRows: z.array(sheetRowSchema).max(200).optional().describe('Sheet mode rows.'),
    applyLabel: limitedText().max(60).optional().describe('Apply button words.'),
    discardLabel: limitedText().max(60).optional().describe('Discard button words.'),
    disabled: z.boolean().optional().describe('Keep the change readable while refusing requests.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'mode', kind: 'string' }, { name: 'hunks', kind: 'json' },
    { name: 'sourceColumns', kind: 'json' }, { name: 'targetColumns', kind: 'json' }, { name: 'sheetColumns', kind: 'json' },
    { name: 'sheetRows', kind: 'json' }, { name: 'applyLabel', kind: 'string' }, { name: 'discardLabel', kind: 'string' },
    { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    HunkToggle: {
      browserName: 'aui-change-preview-hunk-toggle-requested',
      description: 'Request a decision for one hunk. Pressing the current decision again requests pending.',
      detail: z.object({ hunkKey: z.string().describe('Hunk key.'), decision: z.enum(['pending', 'accepted', 'skipped']).describe('Requested decision.') }),
    },
    MappingChange: {
      browserName: 'aui-change-preview-mapping-change-requested',
      description: 'Request a different target for one source column; blank means do not import.',
      detail: z.object({ sourceKey: z.string().describe('Source column key.'), targetKey: z.string().describe('Requested target key, or blank.') }),
    },
    Apply: {
      browserName: 'aui-change-preview-apply-requested',
      description: 'Request that the host apply the change exactly as reviewed.',
      detail: z.object({
        mode: z.enum(CHANGE_PREVIEW_MODES).describe('Mode that was reviewed.'),
        acceptedHunkKeys: z.array(z.string()).describe('Text mode: accepted hunk keys.'),
        mappings: z.array(z.object({ sourceKey: z.string().describe('Source key.'), targetKey: z.string().describe('Target key.') })).describe('Columns mode: mapped pairs.'),
        changedCellCount: wholeNumber().describe('Sheet mode: changed cells shown.'),
      }),
    },
    Discard: {
      browserName: 'aui-change-preview-discard-requested',
      description: 'Request that the host discard the proposal.',
      detail: z.object({ mode: z.enum(CHANGE_PREVIEW_MODES).describe('Mode that was reviewed.') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'summary', 'hunks', 'hunk', 'decision', 'accept-button', 'skip-button', 'mappings', 'mapping', 'issue', 'warning', 'sheet', 'actions', 'apply-button', 'discard-button', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Contact import',
      mode: 'columns',
      sourceColumns: [
        { key: 'email', label: 'E-mail', samples: ['ana@example.com', 'li@example.com'], targetKey: 'email' },
        { key: 'name', label: 'Full name', samples: ['Ana Ruiz', 'Li Wei'], targetKey: 'name', ambiguous: true },
        { key: 'notes', label: 'Notes', samples: ['Met at expo'], targetKey: '' },
      ],
      targetColumns: [{ key: 'email', label: 'Email', required: true }, { key: 'name', label: 'Display name' }, { key: 'company', label: 'Company', required: true }],
      hunks: [{ key: 'h1', label: 'Paragraph 2', before: 'Renewal on 1 September.', after: 'Renewal on 1 October.', decision: 'pending' }],
      sheetColumns: [{ key: 'qty', label: 'Quantity' }, { key: 'price', label: 'Price' }],
      sheetRows: [{ key: 'r2', label: '2', before: { qty: 4, price: 10 }, after: { qty: 5, price: 10 } }],
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`<aui-change-preview label=${String(props.label ?? '')} mode=${String(props.mode ?? 'text')} .hunks=${(props.hunks as ChangeHunk[]) ?? []} .sourceColumns=${(props.sourceColumns as SourceColumn[]) ?? []} .targetColumns=${(props.targetColumns as TargetColumn[]) ?? []} .sheetColumns=${(props.sheetColumns as SheetColumn[]) ?? []} .sheetRows=${(props.sheetRows as SheetRow[]) ?? []} apply-label=${String(props.applyLabel ?? 'Apply changes')} discard-label=${String(props.discardLabel ?? 'Discard')} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')} @aui-change-preview-hunk-toggle-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-change-preview-mapping-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-change-preview-apply-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-change-preview-discard-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-change-preview>`,
});

registerComponent(ChangePreviewEntry);
