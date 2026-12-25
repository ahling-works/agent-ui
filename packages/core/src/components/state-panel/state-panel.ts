import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, stateMark, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { StateCopy, SurfaceState } from '../../states.js';
import { RovingTabindexController } from '../../controllers/roving-tabindex-controller.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './state-panel.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the shared state' },
  streaming: {
    title: 'The shared state is still changing',
    detail: 'Fields update as each change arrives.',
  },
  empty: {
    title: 'The shared state holds nothing yet',
    detail: 'Nothing has been written to it on this run.',
    action: 'Send the first update',
  },
  error: {
    title: 'Could not show the shared state',
    detail: 'The fields arrived incomplete or inconsistent.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last known shared state',
    detail: 'The connection dropped, so these values may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Shared state' },
} as const satisfies SurfaceStateCopy;

export const STATE_FIELD_CHANGES = ['added', 'changed', 'removed', 'unchanged'] as const;
export type StateFieldChange = (typeof STATE_FIELD_CHANGES)[number];

/**
 * The glyph beside each change word.
 *
 * It is decoration and is `aria-hidden`: the WORD is the reading, and the
 * colour is the third signal, never the only one. A row whose change is
 * carried by a tint alone disappears in greyscale, under a colour vision
 * deficiency and in forced-colors mode — the same rule `aui-unread-dot` and
 * `aui-stat-tile` already hold, applied to a table that is mostly tints.
 */
const CHANGE_MARK: Record<StateFieldChange, string> = {
  added: '+',
  changed: '±',
  removed: '−',
  unchanged: '',
};

const CHANGE_WORD: Record<StateFieldChange, string> = {
  added: 'Added',
  changed: 'Changed',
  removed: 'Removed',
  unchanged: '',
};

export const STATE_PANEL_LIMITS = Object.freeze({
  label: 160,
  fields: 200,
  changes: 50,
  path: 256,
  value: 512,
  summary: 240,
  conflict: 240,
  at: 64,
});

/** How many freshly changed paths one streaming announcement names. */
const ANNOUNCEMENT_LIMIT = 3;

/** One row of the record view, in the shape passed through `fields`. */
export type StateField = {
  readonly id: string;
  readonly path: string;
  readonly value: string;
  readonly change?: StateFieldChange;
  /** A delta targeting this path was rejected against a stale base. */
  readonly conflict?: boolean;
};

/** One entry of the change history, in the shape passed through `changes`. */
export type StateChange = {
  readonly id: string;
  readonly path: string;
  readonly change: StateFieldChange;
  /** A human-visible time. Never a raw epoch, and never invented here. */
  readonly at: string;
  readonly summary?: string;
};

function stateMessage(target: Node, kind: SurfaceState): StateCopy {
  const context = getLocaleContext(target);
  const copy = STATE_COPY[kind];
  return {
    title: formatMessage(context, `statePanel.state.${kind}.title`, copy.title),
    ...('detail' in copy
      ? { detail: formatMessage(context, `statePanel.state.${kind}.detail`, copy.detail) }
      : {}),
    ...('action' in copy
      ? { action: formatMessage(context, `statePanel.state.${kind}.action`, copy.action) }
      : {}),
  };
}

function bounded(value: unknown, limit: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text !== '' && text.length <= limit ? text : null;
}

function changeOf(field: StateField | StateChange): StateFieldChange {
  const change = (field as StateField).change;
  return change !== undefined && STATE_FIELD_CHANGES.includes(change) ? change : 'unchanged';
}

function isField(value: unknown): value is StateField {
  if (typeof value !== 'object' || value === null) return false;
  const field = value as StateField;
  return (
    bounded(field.id, STATE_PANEL_LIMITS.path) !== null &&
    bounded(field.path, STATE_PANEL_LIMITS.path) !== null &&
    typeof field.value === 'string' &&
    field.value.length <= STATE_PANEL_LIMITS.value &&
    (field.change === undefined || STATE_FIELD_CHANGES.includes(field.change)) &&
    (field.conflict === undefined || typeof field.conflict === 'boolean')
  );
}

function isChange(value: unknown): value is StateChange {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as StateChange;
  return (
    bounded(entry.id, STATE_PANEL_LIMITS.path) !== null &&
    bounded(entry.path, STATE_PANEL_LIMITS.path) !== null &&
    STATE_FIELD_CHANGES.includes(entry.change) &&
    bounded(entry.at, STATE_PANEL_LIMITS.at) !== null &&
    (entry.summary === undefined ||
      bounded(entry.summary, STATE_PANEL_LIMITS.summary) !== null)
  );
}

/**
 * The shared state an agent and a person are both looking at, as a record.
 *
 * ### Why this is a surface and not a JSON dump
 *
 * A host's adapter package already folds a run down to one patched state
 * object (`packages/ag-ui/src/reducer.ts`), and every consumer that has needed
 * to show it so far has rendered it as pretty-printed JSON. That loses the
 * only three things a person actually needs from shared state while a run is
 * live: WHICH field just moved, whether a change was REFUSED, and what the
 * value was BEFORE. This surface carries all three as words. It names no wire
 * vocabulary of its own (P1): what arrives here is rows and words, and the
 * adapter that speaks the protocol is the one that made them.
 *
 * ### Change is never carried by colour
 *
 * Each row states its change with a glyph, a word, and a tint, in that order
 * of authority. The glyph is `aria-hidden` decoration and the tint is the
 * third signal; the word is what a screen reader reads and what survives a
 * greyscale print — WCAG 1.4.1 in the one place a "what changed" view
 * reliably breaks it.
 *
 * ### One announcement channel, plus one different fact
 *
 * State transitions are announced by `SurfaceElement`'s two persistent
 * channels and by nothing else (#96). The single extra live region here
 * carries a DIFFERENT fact — which paths changed while the panel is
 * streaming — which `tools/guards/announcements.test.ts` names as permitted
 * and leaves alone ("a live region for a DIFFERENT fact … is fine"), and it
 * is deliberately worded so it can never repeat a state title.
 *
 * ### Rows are one tab stop, not two hundred
 *
 * The table is a `role="grid"` whose rows share a single roving tab stop, so
 * Tab reaches the record once and Up/Down/Home/End walk it. Two hundred rows
 * each taking their own Tab press is the defect this pattern exists to avoid.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-state-panel')
export class StatePanel extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name for this record, e.g. "Shared state". */
  @property({ type: String }) accessor label = '';

  /** The record rows, in the exact order a person should read them. */
  @property({ attribute: false }) accessor fields: readonly StateField[] = [];

  /** The recent changes, newest first. Empty hides the history affordance. */
  @property({ attribute: false }) accessor changes: readonly StateChange[] = [];

  /**
   * Why a change was refused, in words, e.g. "A change arrived against
   * revision 1 while this state is at revision 2." Empty means no conflict.
   */
  @property({ type: String }) accessor conflict = '';

  @state() private accessor historyOpen = false;

  @state() private accessor activeRow = 0;

  @state() private accessor announcement = '';

  private readonly roving = new RovingTabindexController(this, { orientation: 'vertical' });

  private seenChanges = new Set<string>();

  private hasRenderedOnce = false;

  /** Rows that survived validation, bounded so a runaway state cannot hang a render. */
  private get validFields(): readonly StateField[] {
    return this.fields.slice(0, STATE_PANEL_LIMITS.fields);
  }

  private get validChanges(): readonly StateChange[] {
    return this.changes.slice(0, STATE_PANEL_LIMITS.changes);
  }

  /**
   * A record with a broken row is an error, not a partial record.
   *
   * Dropping the bad row and drawing the rest would state, in a surface whose
   * entire job is "these are the current values", a set of values that is not
   * the state. An empty ready record is the `empty` state instead: it has a
   * true message and an action, which a blank table does not.
   */
  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (bounded(this.label, STATE_PANEL_LIMITS.label) === null) return 'error';
    if (!Array.isArray(this.fields) || !Array.isArray(this.changes)) return 'error';
    if (this.fields.length > STATE_PANEL_LIMITS.fields) return 'error';
    if (this.changes.length > STATE_PANEL_LIMITS.changes) return 'error';
    if (typeof this.conflict !== 'string' || this.conflict.length > STATE_PANEL_LIMITS.conflict) {
      return 'error';
    }

    const ids = new Set<string>();
    for (const field of this.fields) {
      if (!isField(field) || ids.has(field.id)) return 'error';
      ids.add(field.id);
    }
    const changeIds = new Set<string>();
    for (const entry of this.changes) {
      if (!isChange(entry) || changeIds.has(entry.id)) return 'error';
      changeIds.add(entry.id);
    }

    if (supplied === 'ready' && this.fields.length === 0) return 'empty';
    return supplied;
  }

  /** Exactly one row carries `tabindex="0"`, whatever the host swapped underneath. */
  private get tabStopIndex(): number {
    return this.roving.clamp(this.activeRow, this.validFields.length);
  }

  protected override firstUpdated(): void {
    // The record a panel mounts with is context, not news. Announcing every
    // field on mount makes a screen reader user sit through the whole state
    // before reaching the thing they came for.
    this.syncSeenChanges(false);
    this.hasRenderedOnce = true;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!this.hasRenderedOnce || !changed.has('changes')) return;
    this.syncSeenChanges(this.stateKind === 'streaming');
  }

  /**
   * Narrates only what arrived since the last render, and only while streaming.
   *
   * `streaming` is the host's explicit opt-in to live narration. A ready-state
   * refresh must not interrupt someone reading a different part of the page,
   * which is the whole reason this is keyed on the state rather than on the
   * array changing.
   */
  private syncSeenChanges(announce: boolean): void {
    const tracked = this.validChanges.filter((entry) => isChange(entry));
    const additions = announce
      ? tracked.filter((entry) => !this.seenChanges.has(entry.id)).slice(0, ANNOUNCEMENT_LIMIT)
      : [];
    this.seenChanges = new Set(tracked.map((entry) => entry.id));

    if (additions.length === 0) return;
    const context = getLocaleContext(this);
    // Worded so it can never contain a state title: the guard's duplicate test
    // is a substring match on the announced copy, and "Field updated" shares
    // no phrase with any of the six titles above — including `ready`'s bare
    // "Shared state", which a lead-in naming the surface would have contained.
    this.announcement = additions
      .map((entry) =>
        formatMessage(
          context,
          'statePanel.announcement.change',
          'Field updated: {path} {change}, {at}.',
          {
            path: entry.path,
            change: (CHANGE_WORD[changeOf(entry)] || 'Updated').toLowerCase(),
            at: entry.at,
          },
        ),
      )
      .join(' ');
  }

  private onRowKeydown(event: KeyboardEvent): void {
    const next = this.roving.targetFor(event, this.tabStopIndex, this.validFields.length);
    if (next === null) return;
    this.activeRow = next;
    // Focus follows the roving index, which is what makes the grid usable at
    // all: moving the tab stop without moving focus leaves the person on a row
    // the widget no longer considers current.
    const rows = this.renderRoot.querySelectorAll<HTMLElement>('.field');
    rows[next]?.focus();
  }

  private renderChangeCell(field: StateField): TemplateResult {
    const change = changeOf(field);
    const word = CHANGE_WORD[change];
    const conflict = field.conflict === true;
    return html`
      <td class="change-cell" part="change">
        <span class="change">
          ${word === ''
            ? nothing
            : html`<span class="mark" aria-hidden="true">${CHANGE_MARK[change]}</span
                ><span class="change-word">${word}</span>`}
          ${conflict
            ? html`<span class="row-conflict"
                ><span class="mark" aria-hidden="true">!</span
                ><span class="row-conflict-word">Refused</span></span
              >`
            : nothing}
        </span>
      </td>
    `;
  }

  private renderField(field: StateField, index: number): TemplateResult {
    return html`
      <tr
        class="field"
        part="field"
        data-change=${changeOf(field)}
        ?data-conflict=${field.conflict === true}
        tabindex=${index === this.tabStopIndex ? '0' : '-1'}
        @keydown=${this.onRowKeydown}
        @focus=${() => {
          this.activeRow = index;
        }}
      >
        <th class="path" part="path" scope="row">${field.path}</th>
        <td class="value" part="value">${field.value}</td>
        ${this.renderChangeCell(field)}
      </tr>
    `;
  }

  private renderHistory(): TemplateResult {
    const entries = this.validChanges;
    const open = this.historyOpen;
    return html`
      <div class="history" part="history">
        <button
          type="button"
          class="history-trigger"
          part="history-trigger"
          aria-expanded=${open ? 'true' : 'false'}
          aria-controls="state-panel-history"
          @click=${() => {
            this.historyOpen = !this.historyOpen;
          }}
        >
          <span class="mark" aria-hidden="true">${open ? '▾' : '▸'}</span>
          <span
            >${entries.length === 1
              ? 'Last 1 change'
              : `Last ${entries.length} changes`}</span
          >
        </button>
        <ol id="state-panel-history" class="history-list" part="history-list" ?hidden=${!open}>
          ${repeat(
            entries,
            (entry) => entry.id,
            (entry) => html`
              <li class="change-entry" part="change-entry" data-change=${changeOf(entry)}>
                <span class="change"
                  ><span class="mark" aria-hidden="true">${CHANGE_MARK[changeOf(entry)]}</span
                  ><span class="change-word">${CHANGE_WORD[changeOf(entry)] || 'Updated'}</span></span
                >
                <span class="change-path">${entry.path}</span>
                <time class="change-time" part="time">${entry.at}</time>
                ${entry.summary
                  ? html`<span class="change-summary">${entry.summary}</span>`
                  : nothing}
              </li>
            `,
          )}
        </ol>
      </div>
    `;
  }

  private renderPanel(kind: SurfaceState = 'ready'): TemplateResult {
    const copy = stateMessage(this, kind);
    const notice = kind === 'loading' || kind === 'streaming' || kind === 'offline';
    const conflict = bounded(this.conflict, STATE_PANEL_LIMITS.conflict);
    return html`
      <section class="root" part="root" aria-label=${this.label}>
        <div class="label" part="label">
          <span class="label-text">${this.label}</span>
          ${notice
            ? html`<span
                class="state state-notice"
                part="state"
                data-kind=${kind}
                aria-label=${`${copy.title}${copy.detail ? `. ${copy.detail}` : ''}`}
                >${stateMark(kind)}<span class="notice-title">${copy.title}</span></span
              >`
            : nothing}
        </div>
        ${conflict === null
          ? nothing
          : html`<p class="conflict" part="conflict" id="state-panel-conflict">
              <span class="mark" aria-hidden="true">!</span>
              <span class="conflict-word">Change refused.</span>
              <span class="conflict-detail">${conflict}</span>
            </p>`}
        <table
          class="fields"
          part="fields"
          role="grid"
          aria-label=${this.label}
          aria-describedby=${conflict === null ? nothing : 'state-panel-conflict'}
        >
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Value</th>
              <th scope="col">Change</th>
            </tr>
          </thead>
          <tbody>
            ${repeat(
              this.validFields,
              (field) => field.id,
              (field, index) => this.renderField(field, index),
            )}
          </tbody>
        </table>
        ${this.validChanges.length > 0 ? this.renderHistory() : nothing}
        <span class="announcement" role="status" aria-live="polite" aria-atomic="true"
          >${this.announcement}</span
        >
      </section>
    `;
  }

  /**
   * The column heads, then three field rows.
   *
   * Two bars per row because a row IS a pair — the field's path beside its
   * value — and the change column is empty on a record nothing has written to
   * yet, so a third bar would promise a column that arrives blank.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderPanel();
  }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const copy = stateMessage(this, kind);
    return html`
      <div class="state" part="state" data-kind=${kind}>
        ${this.renderStateBody(kind, copy.title, copy.detail, copy.action)}
      </div>
    `;
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    // Loading, streaming and offline RETAIN the record. Replacing the last
    // known values with a state block is how a short disconnection comes to
    // look like "the agent forgot everything", which is both wrong and the
    // most alarming thing this surface could say.
    if (
      this.validFields.length > 0 &&
      (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')
    ) {
      return this.renderSurface(this.renderPanel(kind));
    }
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

const fieldSchema = z.object({
  id: limitedText()
    .trim()
    .min(1)
    .max(STATE_PANEL_LIMITS.path)
    .describe('Stable row identity, normally the JSON pointer. Must be unique within fields.'),
  path: limitedText()
    .trim()
    .min(1)
    .max(STATE_PANEL_LIMITS.path)
    .describe('Where this value lives in the shared state, e.g. "/approvals/call-1/status".'),
  value: limitedText()
    .max(STATE_PANEL_LIMITS.value)
    .describe('The current value, already rendered as text. Empty string means an empty value.'),
  change: z
    .enum(STATE_FIELD_CHANGES)
    .optional()
    .describe(
      'How this row moved since the previous snapshot: added, changed, removed, or unchanged. ' +
        'Defaults to unchanged, which draws no marker at all.',
    ),
  conflict: z
    .boolean()
    .optional()
    .describe('True when a change to this path was refused against a stale base.'),
});

const changeSchema = z.object({
  id: limitedText()
    .trim()
    .min(1)
    .max(STATE_PANEL_LIMITS.path)
    .describe('Stable identity for this history entry. Must be unique within changes.'),
  path: limitedText()
    .trim()
    .min(1)
    .max(STATE_PANEL_LIMITS.path)
    .describe('Which path this change touched.'),
  change: z
    .enum(STATE_FIELD_CHANGES)
    .describe('What happened to that path: added, changed, removed, or unchanged.'),
  at: limitedText()
    .trim()
    .min(1)
    .max(STATE_PANEL_LIMITS.at)
    .describe(
      'A human-visible time for the change. Pass the placeholder the host uses when the ' +
        'event carried no timestamp; never a raw epoch and never a value invented here.',
    ),
  summary: limitedText()
    .trim()
    .min(1)
    .max(STATE_PANEL_LIMITS.summary)
    .optional()
    .describe('One short line saying what the change was, shown beside the time.'),
});

export const StatePanelEntry = defineComponent({
  name: 'StatePanel',
  tagName: 'aui-state-panel',
  description:
    'Show the shared state an agent and a person are both looking at, as a record of ' +
    'path/value rows with what changed. Send fields in the order a person should read them, ' +
    'each with a stable id and the value already rendered as text. Set change per row so the ' +
    'row states its own movement in words — the tint alone is never the message. Set conflict ' +
    'on a row, and pass the panel-level conflict copy, when a change was refused against a ' +
    'stale base. Send changes for the recent history, newest first, each with a human-visible ' +
    'time; it renders behind a disclosure. Use state "streaming" while deltas are arriving: ' +
    'the record is retained and only fresh paths are announced politely. This component is ' +
    'read-only and never writes to the state it shows.',
  whenToUse:
    'Use when a run keeps shared state a person must be able to inspect while it changes — ' +
    'an approvals map, a working document, a form the agent is filling in.',
  doNotUse:
    'Do not use for a run\'s chronological record, or for a list of steps with progress.',
  alternatives: ['Timeline', 'TaskList', 'FactGrid'],
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(STATE_PANEL_LIMITS.label)
      .describe('Accessible name for this record, e.g. "Shared state".'),
    fields: z
      .array(fieldSchema)
      .max(STATE_PANEL_LIMITS.fields)
      .describe('The current rows, in reading order. ids must be unique.'),
    changes: z
      .array(changeSchema)
      .max(STATE_PANEL_LIMITS.changes)
      .describe('Recent changes, newest first. Empty hides the history disclosure entirely.'),
    conflict: limitedText()
      .max(STATE_PANEL_LIMITS.conflict)
      .describe(
        'Why a change was refused, in words. Empty string means nothing was refused. Name the ' +
          'revision that was expected and the one the state holds.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe(
        'Which designed state to render. Loading, streaming and offline retain the record.',
      ),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'fields', kind: 'json' },
    { name: 'changes', kind: 'json' },
    { name: 'conflict', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: [
    'root',
    'label',
    'conflict',
    'fields',
    'field',
    'path',
    'value',
    'change',
    'history',
    'history-trigger',
    'history-list',
    'change-entry',
    'time',
    'state',
    'state-glyph',
    'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Shared state',
      conflict: 'A change arrived for revision 1 while this state is at revision 2.',
      state: 'ready',
      fields: [
        { id: '/revision', path: '/revision', value: '2', change: 'changed' },
        {
          id: '/approvals/call-1/status',
          path: '/approvals/call-1/status',
          value: 'pending',
          change: 'unchanged',
          conflict: true,
        },
        { id: '/draft/title', path: '/draft/title', value: 'Refund policy', change: 'added' },
        { id: '/draft/owner', path: '/draft/owner', value: '', change: 'removed' },
      ],
      changes: [
        {
          id: 'c3',
          path: '/draft/title',
          change: 'added',
          at: '14:02',
          summary: 'Set to "Refund policy"',
        },
        { id: 'c2', path: '/revision', change: 'changed', at: '14:01', summary: '1 to 2' },
        { id: 'c1', path: '/draft/owner', change: 'removed', at: '14:00' },
      ],
    },
  },
  render: ({ props }) => html`
    <aui-state-panel
      label=${String(props.label ?? '')}
      conflict=${String(props.conflict ?? '')}
      state=${String(props.state ?? 'ready')}
      .fields=${(props.fields as StateField[]) ?? []}
      .changes=${(props.changes as StateChange[]) ?? []}
    ></aui-state-panel>
  `,
});

registerComponent(StatePanelEntry);
