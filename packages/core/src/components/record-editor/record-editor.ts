import { css, html, nothing, unsafeCSS, type PropertyValues } from 'lit';
import { live } from 'lit/directives/live.js';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { editableRecordSchema, SAMPLE_EDITABLE_RECORD, validEditableRecord, type EditableRecord, type RecordField } from './record-model.js';
import styles from './record-editor.css?inline';
export { editableRecordSchema } from './record-model.js';
export type { EditableRecord, RecordField } from './record-model.js';

const STATE_COPY = {
  loading: { title: 'Preparing this record' },
  streaming: { title: 'Receiving this record', detail: 'Fields may change as more information arrives.' },
  empty: { title: 'No record to edit', action: 'Choose a record' },
  error: { title: 'Could not read this record', detail: 'Check its fields and try again.' },
  offline: { title: 'Record editing is paused', detail: 'Reconnect to continue.' },
  ready: { title: 'Record editor' },
} satisfies SurfaceStateCopy;

@customElement('aui-record-editor')
export class RecordEditor extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;
  protected override get reservesReadyBox() { return true; }

  @property({ attribute: false }) accessor record: EditableRecord | undefined;
  @property({ type: Boolean }) accessor disabled = false;
  @state() private accessor selectedFieldId = '';
  @state() private accessor draft: EditableRecord | undefined;
  @state() private accessor awaitingHost = false;
  private confirmed: EditableRecord | undefined;

  private get blocked() { return this.disabled || this.state !== 'ready' || this.awaitingHost; }

  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has('record')) return;
    this.confirmed = validEditableRecord(this.record);
    this.draft = this.confirmed ? structuredClone(this.confirmed) : undefined;
    this.awaitingHost = false;
    if (this.confirmed && !this.confirmed.fields.some((field) => field.id === this.selectedFieldId)) {
      this.selectedFieldId = this.confirmed.fields[0]!.id;
    }
  }

  protected override get stateKind(): SurfaceState {
    return super.stateKind === 'ready' && !this.confirmed
      ? this.record === undefined ? 'empty' : 'error'
      : super.stateKind;
  }

  private selected(record: EditableRecord): RecordField {
    return record.fields.find((field) => field.id === this.selectedFieldId) ?? record.fields[0]!;
  }

  private updateValue(value: string): void {
    if (this.blocked || !this.draft) return;
    const field = this.selected(this.draft);
    field.value = value;
    this.draft = structuredClone(this.draft);
  }

  private revertField(): void {
    if (this.blocked || !this.draft || !this.confirmed) return;
    const field = this.selected(this.draft);
    field.value = this.selected(this.confirmed).value;
    this.draft = structuredClone(this.draft);
  }

  private requestChange(): void {
    if (this.blocked || !this.draft) return;
    const proposal = validEditableRecord(this.draft);
    if (!proposal) return;
    const field = this.selected(proposal);
    const confirmedField = this.confirmed && this.selected(this.confirmed);
    if (confirmedField?.value === field.value) return;
    this.awaitingHost = true;
    this.dispatchEvent(new CustomEvent('aui-record-editor-change-requested', {
      detail: { record: proposal, fieldId: field.id },
      bubbles: true,
      composed: true,
    }));
  }

  private input(field: RecordField) {
    const common = {
      disabled: this.blocked,
      required: field.required === true,
    };
    if (field.kind === 'choice') {
      return html`<select aria-label=${field.label} .value=${field.value} ?disabled=${common.disabled} ?required=${common.required}
        @change=${(event: Event) => { this.updateValue((event.target as HTMLSelectElement).value); this.requestChange(); }}>
        ${!field.required ? html`<option value="">None</option>` : nothing}
        ${field.options.map((option) => html`<option value=${option.value}>${option.label}</option>`)}
      </select>`;
    }
    if (field.kind === 'multiline') {
      return html`<textarea aria-label=${field.label} maxlength="2048" .value=${live(field.value)} ?disabled=${common.disabled} ?required=${common.required}
        @input=${(event: Event) => this.updateValue((event.target as HTMLTextAreaElement).value)}
        @change=${() => this.requestChange()}></textarea>`;
    }
    return html`<input aria-label=${field.label} type=${field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
      maxlength=${field.kind === 'text' ? '512' : nothing} .value=${live(field.value)} ?disabled=${common.disabled} ?required=${common.required}
      min=${field.kind === 'number' && field.minimum !== undefined ? String(field.minimum) : nothing}
      max=${field.kind === 'number' && field.maximum !== undefined ? String(field.maximum) : nothing}
      @input=${(event: Event) => this.updateValue((event.target as HTMLInputElement).value)}
      @change=${() => this.requestChange()}/>`;
  }

  protected override renderReady() {
    const record = this.draft;
    if (!record) return html`<div class="root placeholder" part="root"></div>`;
    const field = this.selected(record);
    const changed = record.fields.filter((candidate) => candidate.value !== candidate.originalValue);
    const selectedChanged = field.value !== field.originalValue;
    return html`<section class="root" part="root">
      <header part="heading"><div><strong>${record.title}</strong><span>${record.type}${record.subtitle ? ` · ${record.subtitle}` : ''}</span></div>
        <output aria-live="polite">${changed.length ? `${changed.length} changed` : 'No changes'}</output></header>
      <div class="workspace" part="canvas">
        <section class="preview" aria-label="Live record preview" part="preview">
          <span class="eyebrow">${field.label}${selectedChanged ? ' · Changed' : ''}</span>
          <strong class="value">${field.value || 'Not set'}</strong>
          <div class="changed" aria-label="Changed fields">
            ${changed.length ? changed.map((candidate) => html`<span title=${candidate.label}>${candidate.label}</span>`) : html`<span>No changed fields yet</span>`}
          </div>
        </section>
        <section class="editor" aria-label="Edit one field" part="editor">
          <label>Field<select aria-label="Field" .value=${field.id} ?disabled=${this.blocked}
            @change=${(event: Event) => { this.selectedFieldId = (event.target as HTMLSelectElement).value; }}>
            ${record.fields.map((candidate) => html`<option value=${candidate.id}>${candidate.label}${candidate.value !== candidate.originalValue ? ' · Changed' : ''}</option>`)}
          </select></label>
          <label>${field.label}${this.input(field)}</label>
          ${field.hint ? html`<p class="hint">${field.hint}</p>` : html`<span></span>`}
          <div class="actions">
            <button type="button" ?disabled=${this.blocked || !selectedChanged} @click=${() => this.revertField()}>Revert</button>
            <button type="button" class="primary" ?disabled=${this.blocked || !this.confirmed || this.selected(this.confirmed).value === field.value || !validEditableRecord(record)} @click=${() => this.requestChange()}>Apply field</button>
          </div>
        </section>
      </div>
    </section>`;
  }
}

export const RecordEditorEntry = defineComponent({
  name: 'RecordEditor',
  tagName: 'aui-record-editor',
  description: 'Preview a bounded business record while editing one field at a time. Show changed fields and propose the complete record for host validation. The component never calls a provider API, saves a record, or treats a proposal as accepted.',
  props: z.object({
    record: editableRecordSchema.describe('Complete bounded record with current and original field values. The host retains identity and persistence.'),
    disabled: z.boolean().optional().describe('Disable field selection and editing while the host is processing or after confirmation.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('The host-provided surface state.'),
  }),
  elementProperties: [{ name: 'record', kind: 'json' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' }],
  events: {
    ChangeRequested: {
      browserName: 'aui-record-editor-change-requested',
      description: 'Propose the complete edited record and identify the field that triggered validation; this request performs no provider write.',
      detail: z.object({
        record: editableRecordSchema.describe('Complete proposed record for host validation.'),
        fieldId: limitedText().max(128).describe('Stable identifier of the field that triggered the request.'),
      }),
    },
  },
  acceptsChildren: false,
  personalization: null,
  states: STATE_COPY,
  parts: ['root', 'heading', 'canvas', 'preview', 'editor', 'state', 'state-glyph', 'state-action'],
  preview: { props: { record: SAMPLE_EDITABLE_RECORD, disabled: false, state: 'ready' } },
  render: ({ props, dispatch }) => html`<aui-record-editor .record=${props.record} ?disabled=${props.disabled === true} state=${String(props.state)}
    @aui-record-editor-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-record-editor>`,
});

registerComponent(RecordEditorEntry);
