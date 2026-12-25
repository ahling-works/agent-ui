import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './inspection-summary.css?inline';

const STATE_COPY = {
  loading: { title: 'Reading this file' },
  streaming: {
    title: 'This inspection is still arriving',
    detail: 'What is shown so far will not change; more may still be added.',
  },
  empty: {
    title: 'Nothing has been inspected yet',
    detail: 'No file has been read here yet, so there is nothing to summarize.',
    action: 'Inspect a file',
  },
  error: {
    title: 'Could not show this inspection',
    detail: 'It arrived in a shape this surface does not recognise, so nothing is shown.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last inspection received',
    detail: 'The connection dropped, so a re-inspection may find something different.',
    action: 'Reconnect',
  },
  ready: { title: 'Inspection' },
} as const satisfies SurfaceStateCopy;

/** The document families a bounded local inspection is shared across. */
export const INSPECTION_KINDS = ['document', 'presentation', 'tabular', 'pdf'] as const;
export type InspectionKind = (typeof INSPECTION_KINDS)[number];

const KIND_LABEL: Record<InspectionKind, string> = {
  document: 'Document',
  presentation: 'Presentation',
  tabular: 'Spreadsheet or delimited data',
  pdf: 'PDF',
};

/**
 * The three, and only three, correct answers a bounded read can give. A
 * partial read is not a failure — `bounded` is its own designed rendering,
 * distinct from both a clean `complete` read and an `unreadable` one.
 */
export const READ_OUTCOMES = ['complete', 'bounded', 'unreadable'] as const;
export type ReadOutcome = (typeof READ_OUTCOMES)[number];

/** Non-colour marks for the outcome banner: a glyph plus a word, always both. */
const OUTCOME_MARK: Record<ReadOutcome, { glyph: string; word: string }> = {
  complete: { glyph: '✓', word: 'Read completely' },
  bounded: { glyph: '◐', word: 'Read up to a bound' },
  unreadable: { glyph: '✕', word: 'Could not read' },
};

/** The closed warning vocabulary a bounded inspection can report. */
export const INSPECTION_WARNING_KINDS = [
  'activeContent',
  'formulaLikeContent',
  'cellErrors',
  'hiddenContent',
  'previewTruncated',
] as const;
export type InspectionWarningKind = (typeof INSPECTION_WARNING_KINDS)[number];

/** Glyph, word and plain-language detail for each warning. Colour is never the signal. */
const WARNING_MARK: Record<InspectionWarningKind, { glyph: string; word: string; detail: string }> = {
  activeContent: {
    glyph: '!',
    word: 'Active content',
    detail: 'This file can run macros or embedded code. None of it ran to produce this summary.',
  },
  formulaLikeContent: {
    glyph: 'ƒ',
    word: 'Formula-like text',
    detail: 'Some cells hold text that looks like a formula. It is shown as text, not evaluated.',
  },
  cellErrors: {
    glyph: '#',
    word: 'Cell errors',
    detail: 'Some cells already held an error value in the source file.',
  },
  hiddenContent: {
    glyph: '◐',
    word: 'Hidden content',
    detail: 'This file has hidden sheets, rows, or text. They are still listed below.',
  },
  previewTruncated: {
    glyph: '…',
    word: 'Preview cut off',
    detail: 'The preview stopped at a fixed length. The rest of the file was not read.',
  },
};

export const WORKSHEET_VISIBILITIES = ['visible', 'hidden', 'veryHidden'] as const;
export type WorksheetVisibility = (typeof WORKSHEET_VISIBILITIES)[number];

const VISIBILITY_MARK: Record<WorksheetVisibility, { glyph: string; word: string } | null> = {
  visible: null,
  hidden: { glyph: '◐', word: 'Hidden' },
  veryHidden: { glyph: '◐', word: 'Hidden (not shown in the file’s own UI either)' },
};

const MAX_LABEL_LENGTH = 400;
const MAX_REASON_LENGTH = 240;
const MAX_COUNT_ID_LENGTH = 64;
const MAX_COUNT_LABEL_LENGTH = 80;
const MAX_COUNT_VALUE = 10_000_000;
const MAX_COUNTS = 10;
const MAX_QUALITY_COUNTS = 5;
const MAX_PREVIEW_LINES = 20;
const MAX_PREVIEW_LINE_LENGTH = 1_000;
const MAX_WORKSHEETS = 64;
const MAX_WORKSHEET_NAME_LENGTH = 255;
const MAX_SAMPLE_COLUMNS = 64;
const MAX_SAMPLE_ROWS = 20;
const MAX_SAMPLE_CELL_LENGTH = 500;

const countItemSchema = z.object({
  id: limitedText().trim().min(1).max(MAX_COUNT_ID_LENGTH).describe('Stable identity for this count. Unique within its set.'),
  label: limitedText().trim().min(1).max(MAX_COUNT_LABEL_LENGTH).describe('What was counted, e.g. "Rows" or "Text blocks".'),
  value: wholeNumber()
    .min(0)
    .max(MAX_COUNT_VALUE)
    .nullable()
    .describe('The count. null means this format did not measure it — never render that as zero.'),
});

/** One count fact. `value: null` means "not measured for this format", never "measured as zero". */
export type CountItem = z.infer<typeof countItemSchema>;

const worksheetSchema = z.object({
  name: limitedText().trim().min(1).max(MAX_WORKSHEET_NAME_LENGTH).describe('The worksheet name, exactly as the file names it.'),
  position: wholeNumber().min(0).describe('The worksheet’s 0-based position in the workbook. Unique within this list.'),
  visibility: z.enum(WORKSHEET_VISIBILITIES).describe('Whether the file itself shows this sheet, hides it, or hides it from its own UI too.'),
  totalRows: wholeNumber()
    .min(0)
    .max(MAX_COUNT_VALUE)
    .nullable()
    .optional()
    .describe('Total rows the read counted, even if not all are sampled below. null if not measured.'),
  totalColumns: wholeNumber()
    .min(0)
    .max(MAX_COUNT_VALUE)
    .nullable()
    .optional()
    .describe('Total columns the read counted, even if not all are sampled below. null if not measured.'),
  headers: z
    .array(limitedText().max(MAX_SAMPLE_CELL_LENGTH))
    .max(MAX_SAMPLE_COLUMNS)
    .optional()
    .describe('Header cells actually sampled, in column order.'),
  sampleRows: z
    .array(z.array(limitedText().max(MAX_SAMPLE_CELL_LENGTH)).max(MAX_SAMPLE_COLUMNS))
    .max(MAX_SAMPLE_ROWS)
    .optional()
    .describe('Data rows actually sampled, bounded to a small prefix of the sheet.'),
  qualityCounts: z
    .array(countItemSchema)
    .max(MAX_QUALITY_COUNTS)
    .optional()
    .describe('Sheet-level quality counts, e.g. blank rows, duplicate rows, cells with formulas or errors.'),
});

/** A bounded worksheet sample. No workbook authority; a display-only projection. */
export type WorksheetItem = z.infer<typeof worksheetSchema>;

function isBoundedText(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength;
}

function isBoundedNonBlankText(value: unknown, maxLength: number): value is string {
  return isBoundedText(value, maxLength) && value.trim() !== '';
}

function isCountValue(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_COUNT_VALUE);
}

function isCountItem(item: unknown): item is CountItem {
  if (item === null || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return (
    isBoundedNonBlankText(candidate.id, MAX_COUNT_ID_LENGTH) &&
    isBoundedNonBlankText(candidate.label, MAX_COUNT_LABEL_LENGTH) &&
    isCountValue(candidate.value)
  );
}

function validateCountItems(items: unknown, maxItems: number): items is readonly CountItem[] {
  if (!Array.isArray(items) || items.length > maxItems) return false;
  const ids = new Set<string>();
  for (const item of items) {
    if (!isCountItem(item)) return false;
    const id = item.id.trim();
    if (ids.has(id)) return false;
    ids.add(id);
  }
  return true;
}

function isCell(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_SAMPLE_CELL_LENGTH;
}

function isWorksheet(value: unknown): value is WorksheetItem {
  if (value === null || typeof value !== 'object') return false;
  const w = value as Record<string, unknown>;
  if (!isBoundedNonBlankText(w.name, MAX_WORKSHEET_NAME_LENGTH)) return false;
  if (typeof w.position !== 'number' || !Number.isInteger(w.position) || w.position < 0) return false;
  if (!(WORKSHEET_VISIBILITIES as readonly string[]).includes(w.visibility as string)) return false;
  if (w.totalRows !== undefined && !isCountValue(w.totalRows)) return false;
  if (w.totalColumns !== undefined && !isCountValue(w.totalColumns)) return false;
  const headers = w.headers ?? [];
  if (!Array.isArray(headers) || headers.length > MAX_SAMPLE_COLUMNS || !headers.every(isCell)) return false;
  const sampleRows = w.sampleRows ?? [];
  if (!Array.isArray(sampleRows) || sampleRows.length > MAX_SAMPLE_ROWS) return false;
  for (const row of sampleRows) {
    if (!Array.isArray(row) || row.length > MAX_SAMPLE_COLUMNS || !row.every(isCell)) return false;
  }
  if (w.qualityCounts !== undefined && !validateCountItems(w.qualityCounts, MAX_QUALITY_COUNTS)) return false;
  return true;
}

function validateWorksheets(list: unknown): list is readonly WorksheetItem[] {
  if (!Array.isArray(list) || list.length > MAX_WORKSHEETS) return false;
  const names = new Set<string>();
  const positions = new Set<number>();
  for (const item of list) {
    if (!isWorksheet(item)) return false;
    const name = item.name.trim();
    if (names.has(name)) return false;
    names.add(name);
    if (positions.has(item.position)) return false;
    positions.add(item.position);
  }
  return true;
}

function validateWarnings(list: unknown): list is readonly InspectionWarningKind[] {
  if (!Array.isArray(list) || list.length > INSPECTION_WARNING_KINDS.length) return false;
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item !== 'string' || !(INSPECTION_WARNING_KINDS as readonly string[]).includes(item)) return false;
    if (seen.has(item)) return false;
    seen.add(item);
  }
  return true;
}

function validatePreviewLines(list: unknown): list is readonly string[] {
  return Array.isArray(list) && list.length <= MAX_PREVIEW_LINES && list.every((line) => isBoundedText(line, MAX_PREVIEW_LINE_LENGTH));
}

/** "Showing 20 of 4,812 rows.", or null when nothing was left out. */
function boundedCountNote(shown: number, total: number | null | undefined, singular: string, plural: string): string | null {
  if (total === null || total === undefined || total <= shown) return null;
  const unit = shown === 1 ? singular : plural;
  return `Showing ${shown} of ${total} ${unit}.`;
}

/**
 * The result of a bounded, local read of one Word, PowerPoint, CSV, workbook,
 * or PDF file: what was found, and — the load-bearing half — what was NOT
 * read and why. Renders a host-produced projection only; it never calls
 * Graph and never re-reads anything (P1).
 *
 * ### Why a grid plus a banner is not this component
 *
 * An inspection is bounded by construction: a row cap, a byte cap, an
 * unsupported-format skip, a parse warning. A table of sample rows that does
 * not also say "these 20 of 4,812 rows" renders a truncated read as if it
 * were a complete one — the single defect this component exists to prevent.
 * Truncation and per-item warnings are first-class designed content here, not
 * chrome bolted onto `aui-data-grid`.
 *
 * ### Three renderings, not one
 *
 * `readOutcome` names which of three honest things happened: `complete` (the
 * whole file was read), `bounded` (the read hit a cap and stopped), or
 * `unreadable` (nothing could be read at all, e.g. an unsupported format or a
 * protected file). A `bounded` read is NOT the component's `error` surface
 * state — it is a correct, designed rendering of a read that did its job and
 * hit a limit. `error` is reserved for a projection this component cannot
 * make sense of at all (malformed props), never for a completed-but-bounded
 * one.
 *
 * ### Where the truncation numbers come from
 *
 * `counts`/`totalRows`/`totalColumns` distinguish MEASURED-as-zero from
 * NOT-measured: a `null` value means this file format does not track that
 * figure, and is rendered as "Not measured", never as "0". Per worksheet, a
 * `totalRows` greater than the sampled `sampleRows.length` is what produces
 * "Showing 20 of 4,812 rows" — the component derives that sentence itself
 * rather than trusting a host to remember to write it.
 */
@customElement('aui-inspection-summary')
export class InspectionSummary extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /**
   * A bounded read that already found three worksheets does not disappear
   * behind a generic notice just because a fourth may still be coming, and a
   * skeleton that stands in for it must be the size of what is coming, not a
   * placeholder shorter or taller than the inspection it precedes.
   * `reservesReadyBox` lays both arrival states over the real inspection —
   * `loading`'s silhouette hidden and inert, `streaming`'s live indicator
   * readable beside the content already on screen — so the measured box is
   * `ready`'s box by construction (`geometry-stability.spec.ts`).
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /** Accessible name for this summary, e.g. the file name being inspected. */
  @property({ type: String }) accessor label = '';

  /** Which document family this bounded read covers. */
  @property({ type: String }) accessor kind: InspectionKind | '' = '';

  /** Which of the three honest outcomes this read produced. */
  @property({ type: String, attribute: 'read-outcome' }) accessor readOutcome: ReadOutcome | '' = '';

  /** What stopped the read, in plain words. Required, and shown, only when readOutcome is "unreadable". */
  @property({ type: String, attribute: 'unreadable-reason' }) accessor unreadableReason = '';

  /** Document-level counts. A null value means this format did not measure it. */
  @property({ type: Array }) accessor counts: readonly CountItem[] = [];

  /** A bounded prefix of the file's own text, in reading order. */
  @property({ type: Array, attribute: 'preview-lines' }) accessor previewLines: readonly string[] = [];

  /** Content-free warnings this read reported. */
  @property({ type: Array }) accessor warnings: readonly InspectionWarningKind[] = [];

  /** Worksheet samples, for a tabular read. Empty for every other kind. */
  @property({ type: Array }) accessor worksheets: readonly WorksheetItem[] = [];

  private get kindValue(): InspectionKind | null {
    return (INSPECTION_KINDS as readonly string[]).includes(this.kind) ? (this.kind as InspectionKind) : null;
  }

  private get outcomeValue(): ReadOutcome | null {
    return (READ_OUTCOMES as readonly string[]).includes(this.readOutcome) ? (this.readOutcome as ReadOutcome) : null;
  }

  /**
   * Whether every prop makes sense together. Checked once, here, so
   * `renderReady()` never has to re-derive whether it is safe to assume a
   * shape it is about to read.
   */
  private get propsAreValid(): boolean {
    if (!isBoundedNonBlankText(this.label, MAX_LABEL_LENGTH)) return false;
    if (this.kindValue === null) return false;
    const outcome = this.outcomeValue;
    if (outcome === null) return false;
    if (outcome === 'unreadable') {
      return isBoundedNonBlankText(this.unreadableReason, MAX_REASON_LENGTH);
    }
    return (
      validateCountItems(this.counts, MAX_COUNTS) &&
      validatePreviewLines(this.previewLines) &&
      validateWarnings(this.warnings) &&
      validateWorksheets(this.worksheets)
    );
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (!this.propsAreValid) return 'error';
    return supplied;
  }

  /** The last inspection received is still worth reading; it is only stale, not gone. */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-line"></span><span class="sk-line"></span></span
      ><span class="sk-block"></span
      ><span class="sk-row"><span class="sk-line"></span><span class="sk-line"></span><span class="sk-line"></span></span>`;
  }

  private renderCounts(counts: readonly CountItem[]): TemplateResult {
    return html`
      <dl class="counts" part="counts">
        ${counts.map(
          (count) => html`
            <div class="count" part="count">
              <dt class="count-label" part="count-label" dir="auto">${count.label}</dt>
              <dd class="count-value" part="count-value">
                ${count.value === null ? html`<span class="not-measured">Not measured</span>` : count.value}
              </dd>
            </div>
          `,
        )}
      </dl>
    `;
  }

  private renderPreview(lines: readonly string[], truncated: boolean): TemplateResult {
    return html`
      <div class="preview" part="preview">
        <ol class="preview-lines" part="preview-lines">
          ${lines.map((line) => html`<li dir="auto">${line}</li>`)}
        </ol>
        ${truncated
          ? html`<p class="note" part="note">
              Showing the first ${lines.length} line${lines.length === 1 ? '' : 's'}. The rest of the file was not read.
            </p>`
          : nothing}
      </div>
    `;
  }

  private renderWorksheet(worksheet: WorksheetItem): TemplateResult {
    const headers = worksheet.headers ?? [];
    const sampleRows = worksheet.sampleRows ?? [];
    const qualityCounts = worksheet.qualityCounts ?? [];
    const visibilityMark = VISIBILITY_MARK[worksheet.visibility];
    const rowNote = boundedCountNote(sampleRows.length, worksheet.totalRows, 'row', 'rows');
    const columnNote = boundedCountNote(headers.length, worksheet.totalColumns, 'column', 'columns');
    return html`
      <section class="worksheet" part="worksheet">
        <header class="worksheet-head" part="worksheet-head">
          <span class="worksheet-name" part="worksheet-name" dir="auto">${worksheet.name}</span>
          ${visibilityMark
            ? html`<span class="mark" part="mark">
                <span class="mark-glyph" aria-hidden="true">${visibilityMark.glyph}</span>
                <span class="mark-word">${visibilityMark.word}</span>
              </span>`
            : nothing}
        </header>
        ${headers.length === 0 && sampleRows.length === 0
          ? html`<p class="note" part="note">No rows from this sheet were sampled.</p>`
          : html`
              <table class="sample" part="sample">
                ${headers.length
                  ? html`<thead>
                      <tr>
                        ${headers.map((header) => html`<th dir="auto">${header}</th>`)}
                      </tr>
                    </thead>`
                  : nothing}
                <tbody>
                  ${sampleRows.map(
                    (row) => html`<tr>
                      ${row.map((cell) => html`<td dir="auto">${cell}</td>`)}
                    </tr>`,
                  )}
                </tbody>
              </table>
            `}
        ${rowNote || columnNote
          ? html`<p class="note" part="note">${[rowNote, columnNote].filter(Boolean).join(' ')}</p>`
          : nothing}
        ${qualityCounts.length ? this.renderCounts(qualityCounts) : nothing}
      </section>
    `;
  }

  private renderWarnings(warnings: readonly InspectionWarningKind[]): TemplateResult {
    return html`
      <ul class="warnings" part="warnings">
        ${warnings.map((warning) => {
          const mark = WARNING_MARK[warning];
          return html`
            <li class="warning" part="warning">
              <span class="mark" part="mark">
                <span class="mark-glyph" aria-hidden="true">${mark.glyph}</span>
                <span class="mark-word">${mark.word}</span>
              </span>
              <span class="warning-detail" part="warning-detail">${mark.detail}</span>
            </li>
          `;
        })}
      </ul>
    `;
  }

  protected override renderReady(): TemplateResult {
    const kind = this.kindValue!;
    const outcome = this.outcomeValue!;
    const outcomeMark = OUTCOME_MARK[outcome];
    const header = html`
      <header class="head" part="head">
        <span class="kind" part="kind">${KIND_LABEL[kind]}</span>
        <span class="outcome" part="outcome" data-outcome=${outcome} role="status">
          <span class="mark-glyph" aria-hidden="true">${outcomeMark.glyph}</span>
          <span class="mark-word">${outcomeMark.word}</span>
        </span>
      </header>
    `;

    if (outcome === 'unreadable') {
      return html`
        <section class="root" part="root" aria-label=${this.label}>
          ${header}
          <p class="reason" part="reason">${this.unreadableReason}</p>
        </section>
      `;
    }

    const previewTruncated = this.warnings.includes('previewTruncated');
    const hasContent = this.counts.length > 0 || this.previewLines.length > 0 || this.worksheets.length > 0;

    return html`
      <section class="root" part="root" aria-label=${this.label}>
        ${header}
        ${this.counts.length ? this.renderCounts(this.counts) : nothing}
        ${this.previewLines.length ? this.renderPreview(this.previewLines, previewTruncated) : nothing}
        ${this.worksheets.length
          ? html`<div class="worksheets" part="worksheets">${this.worksheets.map((worksheet) => this.renderWorksheet(worksheet))}</div>`
          : nothing}
        ${!hasContent ? html`<p class="none">This read found nothing to summarize.</p>` : nothing}
        ${this.warnings.length ? this.renderWarnings(this.warnings) : nothing}
      </section>
    `;
  }
}

export const InspectionSummaryEntry = defineComponent({
  name: 'InspectionSummary',
  tagName: 'aui-inspection-summary',
  description:
    'Show the result of a bounded, local read of one Word, PowerPoint, CSV, workbook, or PDF ' +
    'file: worksheet names, headers, sample rows, and counts. Set readOutcome to "complete" when ' +
    'the whole file was read, "bounded" when the read hit a cap (a row limit, a byte limit) and ' +
    'stopped, or "unreadable" when nothing could be read at all — e.g. an unsupported format or a ' +
    'protected file — and give unreadableReason in that case. A "bounded" read is a correct, ' +
    'designed result, never an error: always say what was NOT read (a null count means this ' +
    'format did not measure that figure, never zero; a worksheet with more totalRows than sampled ' +
    'rows renders as "Showing 20 of 4,812 rows"). This component never calls Microsoft Graph and ' +
    'never re-reads the file — it renders a result the host already produced.',
  props: z.object({
    label: limitedText().trim().min(1).max(MAX_LABEL_LENGTH).describe('Accessible name for this summary, e.g. the file name.'),
    kind: z.enum(INSPECTION_KINDS).describe('Which document family this bounded read covers.'),
    readOutcome: z.enum(READ_OUTCOMES).describe('Which of the three honest outcomes this read produced.'),
    unreadableReason: limitedText()
      .trim()
      .min(1)
      .max(MAX_REASON_LENGTH)
      .optional()
      .describe('What stopped the read, in plain words, e.g. "Password-protected file". Required when readOutcome is "unreadable".'),
    counts: z
      .array(countItemSchema)
      .max(MAX_COUNTS)
      .optional()
      .describe('Document-level counts. Omit a figure this format cannot measure rather than sending zero.'),
    previewLines: z
      .array(limitedText().max(MAX_PREVIEW_LINE_LENGTH))
      .max(MAX_PREVIEW_LINES)
      .optional()
      .describe('A bounded prefix of the file’s own text, in reading order.'),
    warnings: z
      .array(z.enum(INSPECTION_WARNING_KINDS))
      .max(INSPECTION_WARNING_KINDS.length)
      .optional()
      .describe('Content-free warnings this read reported. Include "previewTruncated" whenever previewLines was cut short.'),
    worksheets: z
      .array(worksheetSchema)
      .max(MAX_WORKSHEETS)
      .optional()
      .describe('Worksheet samples for a tabular read. Give totalRows/totalColumns even when the sample is smaller.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to show the inspection itself.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'kind', kind: 'string' },
    { name: 'readOutcome', kind: 'string' },
    { name: 'unreadableReason', kind: 'string' },
    { name: 'counts', kind: 'json' },
    { name: 'previewLines', kind: 'json' },
    { name: 'warnings', kind: 'json' },
    { name: 'worksheets', kind: 'json' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: [
    'root',
    'head',
    'kind',
    'outcome',
    'reason',
    'counts',
    'count',
    'count-label',
    'count-value',
    'preview',
    'preview-lines',
    'note',
    'worksheets',
    'worksheet',
    'worksheet-head',
    'worksheet-name',
    'sample',
    'mark',
    'warnings',
    'warning',
    'warning-detail',
    'state',
    'state-glyph',
    'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Q3-budget.xlsx',
      kind: 'tabular',
      readOutcome: 'bounded',
      unreadableReason: 'Password-protected file.',
      counts: [
        { id: 'sheets', label: 'Worksheets', value: 3 },
        { id: 'formulas', label: 'Formula cells', value: 214 },
      ],
      previewLines: ['Q3 Regional Budget', 'Prepared by Finance, draft'],
      warnings: ['previewTruncated'],
      worksheets: [
        {
          name: 'Summary',
          position: 0,
          visibility: 'visible',
          totalRows: 4812,
          totalColumns: 6,
          headers: ['Region', 'Q1', 'Q2', 'Q3', 'Q4', 'Notes'],
          sampleRows: [
            ['West', '120,400', '131,900', '118,200', '', ''],
            ['East', '98,700', '101,300', '99,900', '', ''],
          ],
          qualityCounts: [{ id: 'blankRows', label: 'Blank rows', value: 12 }],
        },
      ],
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-inspection-summary
      label=${String(props.label ?? '')}
      kind=${String(props.kind ?? '')}
      read-outcome=${String(props.readOutcome ?? '')}
      unreadable-reason=${String(props.unreadableReason ?? '')}
      .counts=${(props.counts as CountItem[]) ?? []}
      .previewLines=${(props.previewLines as string[]) ?? []}
      .warnings=${(props.warnings as InspectionWarningKind[]) ?? []}
      .worksheets=${(props.worksheets as WorksheetItem[]) ?? []}
      state=${String(props.state ?? 'ready')}
    ></aui-inspection-summary>
  `,
});

registerComponent(InspectionSummaryEntry);
