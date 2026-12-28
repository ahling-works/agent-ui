import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './record-list.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading results' },
  streaming: { title: 'Results are still arriving', detail: 'The list may grow as more come in.' },
  empty: { title: 'Nothing to show', detail: 'There is nothing here yet.', action: 'Try again' },
  error: { title: 'Could not show these results', detail: 'The result data is incomplete or inconsistent.', action: 'Retry' },
  offline: { title: 'Showing the last known results', detail: 'The connection dropped, so this list may be out of date.', action: 'Reconnect' },
  ready: { title: 'Results' },
} as const satisfies SurfaceStateCopy;

/**
 * The colourways a record can carry — roles, never hues. Kept as its own
 * constant rather than imported from ListRow: importing that module would
 * pull its whole registration (and bundle weight) into this one for a
 * five-string array, the same reasoning `ListRowMenuItem` documents.
 */
export const RECORD_TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const;
export type RecordTone = (typeof RECORD_TONES)[number];

/** Keeps one result surface from materialising an unbounded number of rows. */
export const MAX_RENDERED_RECORDS = 100;

/** Bounds host-owned text retained by the DOM and copied into activation events. */
export const RECORD_LIST_TEXT_LIMITS = Object.freeze({
  id: 200,
  title: 512,
  kind: 128,
  note: 4_096,
  meta: 512,
  fieldLabel: 128,
  fieldValue: 2_000,
  emptyNote: 2_000,
});

/** Bounds the named fields one record can show. */
export const MAX_RECORD_FIELDS = 24;

const recordFieldSchema = z.object({
  label: limitedText().trim().min(1).max(RECORD_LIST_TEXT_LIMITS.fieldLabel).describe('What the value is, e.g. "Dose".'),
  value: limitedText().trim().min(1).max(RECORD_LIST_TEXT_LIMITS.fieldValue).describe('The value with its unit, shown exactly as sent, e.g. "500 mg".'),
});

/** One named fact about a record. */
export type RecordListField = z.infer<typeof recordFieldSchema>;

const recordSchema = z.object({
  id: limitedText().trim().min(1).max(RECORD_LIST_TEXT_LIMITS.id).describe('Stable record identity. ids must be unique within the list.'),
  title: limitedText().trim().min(1).max(RECORD_LIST_TEXT_LIMITS.title).describe('What this record is, in a person’s words. Opens on activation.'),
  meta: limitedText().max(RECORD_LIST_TEXT_LIMITS.meta).optional().describe('A short qualifier: who it is from, where it came from, when.'),
  note: limitedText().max(RECORD_LIST_TEXT_LIMITS.note).optional().describe('A line of what the record holds — the opening words, a summary.'),
  kind: limitedText()
    .max(RECORD_LIST_TEXT_LIMITS.kind)
    .optional()
    .describe('A short, visible label for the kind of thing this is, e.g. "Email" or "Event". Always shown as words, never colour alone.'),
  tone: z
    .enum(RECORD_TONES)
    .optional()
    .describe('Which colourway this record speaks in: neutral, info, success, warning, or danger. Defaults to neutral.'),
  fields: z
    .array(recordFieldSchema)
    .max(MAX_RECORD_FIELDS)
    .optional()
    .describe('Named facts about this record, in reading order, e.g. dose, route and schedule. Leave out a fact that is not known. Text of a record with fields wraps and is never cut short.'),
});

/** One row of host-supplied data: a calendar hit, an intake row, a message. */
export type RecordListItem = z.infer<typeof recordSchema>;

function boundedText(value: string, limit: number): string {
  if (value.length <= limit) return value;
  let end = limit - 1;
  const previous = value.charCodeAt(end - 1);
  const current = value.charCodeAt(end);
  if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff) end -= 1;
  return `${value.slice(0, end)}…`;
}

type RecordWindow = {
  readonly records: readonly RecordListItem[];
  readonly before: number;
  readonly after: number;
};

function visibleRecordWindow(
  records: readonly RecordListItem[],
  selectedId: string,
): RecordWindow {
  if (records.length <= MAX_RENDERED_RECORDS) return { records, before: 0, after: 0 };

  const selectedIndex = selectedId
    ? records.findIndex((record) => record.id === selectedId)
    : -1;
  const centeredStart = selectedIndex < 0
    ? 0
    : selectedIndex - Math.floor(MAX_RENDERED_RECORDS / 2);
  const before = Math.min(
    Math.max(centeredStart, 0),
    records.length - MAX_RENDERED_RECORDS,
  );
  const after = records.length - before - MAX_RENDERED_RECORDS;
  return {
    records: records.slice(before, before + MAX_RENDERED_RECORDS),
    before,
    after,
  };
}

function isFieldText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= limit;
}

function isField(field: unknown): field is RecordListField {
  return (
    field !== null &&
    typeof field === 'object' &&
    'label' in field &&
    isFieldText(field.label, RECORD_LIST_TEXT_LIMITS.fieldLabel) &&
    'value' in field &&
    isFieldText(field.value, RECORD_LIST_TEXT_LIMITS.fieldValue)
  );
}

/** A field that cannot be shown makes the record invalid: leaving it out would hide a fact. */
function hasReadableFields(record: object): boolean {
  const fields = 'fields' in record ? record.fields : undefined;
  return fields === undefined || (Array.isArray(fields) && fields.length <= MAX_RECORD_FIELDS && fields.every(isField));
}

function isRecord(record: unknown): record is RecordListItem {
  return (
    record !== null &&
    typeof record === 'object' &&
    'id' in record &&
    typeof record.id === 'string' &&
    record.id.trim() !== '' &&
    record.id.length <= RECORD_LIST_TEXT_LIMITS.id &&
    'title' in record &&
    typeof record.title === 'string' &&
    record.title.trim() !== '' &&
    (!('meta' in record) || record.meta === undefined || typeof record.meta === 'string') &&
    (!('note' in record) || record.note === undefined || typeof record.note === 'string') &&
    (!('kind' in record) || record.kind === undefined || typeof record.kind === 'string') &&
    (!('tone' in record) || record.tone === undefined ||
      (typeof record.tone === 'string' && RECORD_TONES.includes(record.tone as RecordTone))) &&
    hasReadableFields(record)
  );
}

/**
 * The render target for every READ: "what's on my calendar Thursday", an
 * intake queue, a search, a message list. One component serves all of them
 * so an answer can be rows a person acts on instead of a paragraph.
 *
 * ### Why this exists
 *
 * `aui-list-row` (#18) is the per-record primitive — a title, a status, a
 * quick action, a menu — but it deliberately owns none of the collection:
 * "the row does not own its list, and it does not own its menu". Nothing
 * before this component owned the array, the empty state, or single-select
 * highlighting for that shape (#20).
 *
 * Deliberately **not** built by instantiating `aui-list-row` for each
 * record: importing that component would pull its full registration into
 * this one's bundle for a shape it does not need here (no per-row quick
 * actions, no ⋯ menu) — the exact cost `aui-list-row` itself avoids by not
 * importing `aui-menu`. This component reproduces only the parts of that
 * contract every consumer above actually needs: an accessible name inside
 * one activating control, a title, and an optional secondary line.
 *
 * Deliberately **not** `aui-data-grid` — a grid is a spreadsheet of
 * comparable cells; this is a list of things you open, exactly as
 * `aui-list-row`'s own doc argues.
 *
 * ### Selection is uncontrolled and driven by activation
 *
 * There is no `selected`/`current` prop — the issue this ships for
 * (`agent-ui-kit#20`) lists exactly `selectable`, and nothing
 * controls which record that is from outside. When `selectable` is true,
 * clicking a record both opens it (`record-activated`, always sent) and
 * marks it the one currently highlighted (`selection-changed`, sent only
 * when the selection actually moved) — the master-detail reading a search
 * result or an inbox row already has: the click that opens a thing is the
 * click that selects it, not two different gestures.
 */
@customElement('aui-record-list')
export class RecordList extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name for this set of results. */
  @property({ type: String }) accessor label = '';

  /** Records in the host's intended reading order. ids must be unique. */
  @property({ type: Array }) accessor records: readonly RecordListItem[] = [];

  /** Whether activating a record also highlights it as the one selected. */
  @property({ type: Boolean }) accessor selectable = false;

  /**
   * Host-supplied words for the empty state, e.g. "No results for
   * “budget report”." Overrides only the empty state's detail line —
   * the generic "there is nothing here yet" is a poor answer to a specific
   * query, but the title and the surrounding chrome stay this component's own.
   */
  @property({ type: String, attribute: 'empty-note' }) accessor emptyNote = '';

  @state() private accessor selectedId = '';

  protected override willUpdate(): void {
    if (
      this.selectedId &&
      (!this.selectable ||
        !Array.isArray(this.records) ||
        !this.records.some((record) => isRecord(record) && record.id === this.selectedId))
    ) {
      this.selectedId = '';
    }
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.label !== 'string' || this.label.trim() === '' || !Array.isArray(this.records)) {
      return 'error';
    }
    const ids = new Set<string>();
    for (const record of this.records) {
      if (!isRecord(record) || ids.has(record.id)) return 'error';
      ids.add(record.id);
    }
    if (supplied === 'ready' && this.records.length === 0) return 'empty';
    return supplied;
  }

  private activate(record: RecordListItem): void {
    if (this.selectable && this.selectedId !== record.id) {
      this.selectedId = record.id;
      this.dispatchEvent(
        new CustomEvent('aui-record-list-selection-changed', {
          detail: { id: record.id },
          bubbles: true,
          composed: true,
        }),
      );
    }
    this.dispatchEvent(
      new CustomEvent('aui-record-list-activated', {
        detail: {
          id: record.id,
          title: boundedText(record.title, RECORD_LIST_TEXT_LIMITS.title),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** Text spans, because a button may hold no list. The colon keeps a name apart from its value when read aloud. */
  private renderFields(fields: readonly RecordListField[]): TemplateResult | typeof nothing {
    if (fields.length === 0) return nothing;
    return html`<span class="fields" part="fields">${fields.map(
      ({ label, value }) => html`<span class="field"><span class="field-label" dir="auto">${label}:</span> <span dir="auto">${value}</span></span> `,
    )}</span>`;
  }

  private renderRecord(record: RecordListItem, position: number, setSize: number): TemplateResult {
    const selected = this.selectable && this.selectedId === record.id;
    const hasSecondLine = Boolean(record.note || record.meta);
    const fields = record.fields ?? [];
    const title = boundedText(record.title, RECORD_LIST_TEXT_LIMITS.title);
    const kind = boundedText(record.kind ?? '', RECORD_LIST_TEXT_LIMITS.kind);
    const note = boundedText(record.note ?? '', RECORD_LIST_TEXT_LIMITS.note);
    const meta = boundedText(record.meta ?? '', RECORD_LIST_TEXT_LIMITS.meta);
    return html`
      <li
        class="record"
        part="record"
        data-tone=${record.tone ?? 'neutral'}
        aria-posinset=${String(position)}
        aria-setsize=${String(setSize)}
      >
        <button
          type="button"
          class="select"
          part="select"
          aria-current=${selected ? 'true' : nothing}
          @click=${() => this.activate(record)}
        >
          ${kind
            ? html`<span class="kind" part="kind">${kind}</span>`
            : nothing}
          <span class=${fields.length > 0 ? 'body body-detailed' : 'body'}>
            <span class="line">
              <span class="title" part="title">${title}</span>
            </span>
            ${hasSecondLine
              ? html`
                  <span class="line line-secondary">
                    ${note ? html`<span class="note" part="note">${note}</span>` : nothing}
                    ${meta ? html`<span class="meta" part="meta">${meta}</span>` : nothing}
                  </span>
                `
              : nothing}
            ${this.renderFields(fields)}
          </span>
        </button>
      </li>
    `;
  }

  private renderOmission(position: 'before' | 'after', count: number): TemplateResult {
    const noun = count === 1 ? 'record' : 'records';
    const verb = count === 1 ? 'is' : 'are';
    return html`
      <p
        class=${`omission omission-${position}`}
        id=${`record-list-omission-${position}`}
        part="omission"
        ?hidden=${count === 0}
      >
        ${count > 0 ? `${count} ${noun} ${position} this view ${verb} not shown.` : nothing}
      </p>
    `;
  }

  /**
   * `emptyNote` only replaces the empty state's detail line; the title and
   * action (there is none for `empty`) stay this component's own designed
   * words, the same split `renderStateBlock` documents as the escape hatch
   * for a component that needs one state block with host-supplied wording.
   */
  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    if (kind !== 'empty' || this.emptyNote.trim() === '') return super.renderStateBlock(kind);
    const copy = RecordList.stateCopy.empty;
    const emptyNote = boundedText(this.emptyNote, RECORD_LIST_TEXT_LIMITS.emptyNote);
    return html`
      <div class="state" part="state" data-kind="empty">
        ${this.renderStateBody(
          'empty',
          copy.title,
          emptyNote,
          copy.action !== undefined ? copy.action : undefined,
        )}
      </div>
    `;
  }

  /**
   * Three records, each a select control beside its title.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span>`;
  }

  /**
   * The records already returned stay on screen while the rest arrive.
   *
   * A result list is the one surface where hiding what has landed is most
   * expensive: the first three hits are usually the answer, and replacing them
   * with "still arriving" makes a person wait for rows they have already been
   * given. The live indicator is pinned to the list's own box rather than
   * added beneath it (`docs/components/states.md`, "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * Records are read, then opened — nothing here is a value a person edits —
   * so the last set received plus the stale marker is honest, and a blank list
   * would say "no results", which is a different and false answer.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const window = visibleRecordWindow(this.records, this.selectedId);
    const describedBy = [
      window.before > 0 ? 'record-list-omission-before' : '',
      window.after > 0 ? 'record-list-omission-after' : '',
    ].filter(Boolean).join(' ');
    return html`
      <section class="root" part="root" aria-label=${this.label}>
        ${this.renderOmission('before', window.before)}
        <ul
          class="records"
          part="records"
          role="list"
          aria-describedby=${describedBy || nothing}
        >
          ${repeat(
            window.records,
            (record) => record.id,
            (record, index) => this.renderRecord(record, window.before + index + 1, this.records.length),
          )}
        </ul>
        ${this.renderOmission('after', window.after)}
      </section>
    `;
  }
}

export const RecordListEntry = defineComponent({
  name: 'RecordList',
  tagName: 'aui-record-list',
  description:
    'Render an array of read results as rows a person opens — calendar hits, an intake queue, ' +
    'search results, a message list. Give every record an id and a title; add meta and note to ' +
    'make the list scannable, and kind/tone to mark what it is. Add fields for named facts such as ' +
    'dose, owner or status. Set selectable so opening a record ' +
    'also highlights it as the one selected. Not a data grid: reach for one of those instead when ' +
    'the point is comparing values down a column rather than opening one thing.',
  props: z.object({
    label: z.string().trim().min(1).describe('Accessible name for this set of results.'),
    records: z.array(recordSchema).describe('Records in the exact order the host wants them read. ids must be unique.'),
    selectable: z
      .boolean()
      .optional()
      .describe('Whether opening a record also highlights it as the one currently selected. Defaults to false.'),
    emptyNote: limitedText()
      .max(RECORD_LIST_TEXT_LIMITS.emptyNote)
      .optional()
      .describe('Host-supplied words for the empty state, e.g. a specific "no results for …" line. Optional.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the list can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'records', kind: 'json' },
    { name: 'selectable', kind: 'boolean' },
    { name: 'emptyNote', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Activated: {
      browserName: 'aui-record-list-activated',
      description: 'Report that a person opened one record. Sent whether or not the list is selectable.',
      detail: z.object({
        id: limitedText().max(RECORD_LIST_TEXT_LIMITS.id).describe('The id of the record that was opened.'),
        title: limitedText().max(RECORD_LIST_TEXT_LIMITS.title).describe('The title of the record that was opened.'),
      }),
    },
    SelectionChanged: {
      browserName: 'aui-record-list-selection-changed',
      description: 'Report that the selected record changed. Sent only when selectable is true.',
      detail: z.object({
        id: limitedText().max(RECORD_LIST_TEXT_LIMITS.id).describe('The id of the record that is now selected.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'records', 'record', 'select', 'kind', 'title', 'note', 'meta', 'fields', 'omission', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Search results',
      selectable: true,
      records: [
        { id: 'agreement', title: 'Northwind service agreement', meta: 'Modified Tuesday', note: 'Renewal terms attached, signature still outstanding.', kind: 'Document', tone: 'warning' },
        { id: 'standup', title: 'Weekly delivery standup', meta: '9:00 AM – 9:30 AM', kind: 'Event' },
        { id: 'intro', title: 'Intro call with Priya Raman', meta: 'From your calendar', note: 'Rescheduled from Monday.', kind: 'Event', tone: 'info' },
      ],
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-record-list
      label=${String(props.label ?? '')}
      .records=${(props.records as RecordListItem[]) ?? []}
      ?selectable=${props.selectable === true}
      empty-note=${String(props.emptyNote ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-record-list-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-record-list-selection-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-record-list>
  `,
});

registerComponent(RecordListEntry);
