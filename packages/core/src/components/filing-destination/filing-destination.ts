import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import '@ahling_dev/agent-ui-core/components/tree-view';
import '@ahling_dev/agent-ui-core/components/field';
import '@ahling_dev/agent-ui-core/components/text-input';
import '@ahling_dev/agent-ui-core/components/select';
import '@ahling_dev/agent-ui-core/components/checkbox';
import '@ahling_dev/agent-ui-core/components/radio-group';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { treeNodePath, treeNodeSchema, validTreeNodes, type TreeNode } from '@ahling_dev/agent-ui-core/components/tree-view';
import styles from './filing-destination.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading places to file this' },
  streaming: { title: 'More places are arriving', detail: 'Choose from what is shown; confirm waits until it is complete.' },
  empty: { title: 'No places to file this', detail: 'There is no location you can save to.', action: 'Choose another source' },
  error: { title: 'Could not prepare filing', detail: 'Location or field keys repeat, or the form has no name.', action: 'Retry' },
  offline: { title: 'Showing the last filing details', detail: 'Reconnect before confirming.', action: 'Reconnect' },
  ready: { title: 'File this document' },
} as const satisfies SurfaceStateCopy;

export const FILING_NAME_STATUSES = ['unchecked', 'checking', 'available', 'exists'] as const;
export type FilingNameStatus = (typeof FILING_NAME_STATUSES)[number];
export type FilingConflictResolution = '' | 'rename' | 'overwrite';
export type FilingFieldValue = string | number | boolean | null;

const fieldSchema = z.object({
  key: limitedText().min(1).max(200).describe('Opaque host key for this field.'),
  label: limitedText().min(1).max(200).describe('Field name shown to the person.'),
  kind: z.enum(['text', 'number', 'date', 'choice', 'boolean']).describe('Which form control renders it.'),
  required: z.boolean().optional().describe('Confirm waits until this has a value.'),
  hint: limitedText().max(200).optional().describe('Short help under the control.'),
  options: z.array(z.object({ value: z.string().describe('Reported value.'), label: z.string().describe('Words shown.') })).max(100).optional().describe('Choices for a choice field.'),
});
export type FilingField = z.infer<typeof fieldSchema>;

const filled = (value: FilingFieldValue | undefined) => value !== undefined && value !== null && value !== '' && value !== false;

/** Whether a host-supplied value is the shape its field asks for; a filled value that does not fit blocks confirm. */
const fits = (field: FilingField, value: FilingFieldValue | undefined): boolean => {
  if (!filled(value)) return true;
  switch (field.kind) {
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'boolean': return typeof value === 'boolean';
    case 'choice': return typeof value === 'string' && (field.options ?? []).some((option) => option.value === value);
    default: return typeof value === 'string';
  }
};

/**
 * Choose where an approved document is filed: a location from a host-supplied
 * tree, the name it is saved under (with a host-run conflict check), and the
 * metadata the destination asks for — then a summary and one confirm. It
 * saves nothing; every change is a request and the host re-renders what it
 * accepted.
 */
@customElement('aui-filing-destination')
export class FilingDestination extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name for the filing form. */
  @property({ type: String }) accessor label = '';

  /** Location tree, such as site › library › folder. */
  @property({ type: Array }) accessor locations: readonly TreeNode[] = [];

  /** Open branches in the location tree. */
  @property({ type: Array, attribute: 'expanded-keys' }) accessor expandedKeys: readonly string[] = [];

  /** Host-accepted location key, or blank. */
  @property({ type: String, attribute: 'location-key' }) accessor locationKey = '';

  /** Host-accepted file name. */
  @property({ type: String }) accessor name = '';

  /** Result of the host's name check at the chosen location. */
  @property({ type: String, attribute: 'name-status' }) accessor nameStatus: FilingNameStatus = 'unchecked';

  /** Name the host would use to keep both files. */
  @property({ type: String, attribute: 'suggested-name' }) accessor suggestedName = '';

  /** Whether replacing an existing file is offered. */
  @property({ type: Boolean, attribute: 'allow-overwrite' }) accessor allowOverwrite = false;

  /** Host-accepted choice when the name exists. */
  @property({ type: String, attribute: 'conflict-resolution' }) accessor conflictResolution: FilingConflictResolution = '';

  /** Metadata fields the destination asks for. */
  @property({ type: Array }) accessor fields: readonly FilingField[] = [];

  /** Host-accepted metadata values keyed by field key. */
  @property({ type: Object }) accessor values: Readonly<Record<string, FilingFieldValue>> = {};

  /** Words on the confirm button. */
  @property({ type: String, attribute: 'confirm-label' }) accessor confirmLabel = 'File document';

  /** Keep everything readable while refusing every request. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  protected override get keepsContentWhenOffline(): boolean { return true; }
  protected override get reservesReadyBox(): boolean { return true; }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    const fields = Array.isArray(this.fields) ? this.fields : [];
    if (this.label.trim() === '' || !Array.isArray(this.locations) || !validTreeNodes(this.locations) || new Set(fields.map((field) => field.key)).size !== fields.length) return 'error';
    if (this.locationKey !== '' && treeNodePath(this.locations, this.locationKey).length === 0) return 'error';
    if (supplied === 'ready' && this.locations.length === 0) return 'empty';
    return supplied;
  }

  private get interactive(): boolean { return !this.disabled && this.stateKind === 'ready'; }

  private msg(id: string, fallback: string): string {
    return formatMessage(getLocaleContext(this), `filingDestination.${id}`, fallback);
  }

  private request(name: string, detail: object): void {
    if (!this.interactive) return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  /** Only declared fields, only values that fit them: what confirm reports as accepted. */
  private acceptedValues(fields: readonly FilingField[]): Record<string, FilingFieldValue> {
    const accepted: Record<string, FilingFieldValue> = {};
    for (const field of fields) {
      const value = this.values?.[field.key];
      if (filled(value) && fits(field, value)) accepted[field.key] = value as FilingFieldValue;
    }
    return accepted;
  }

  private finalName(): string {
    return this.nameStatus === 'exists' && this.conflictResolution === 'rename' ? this.suggestedName : this.name;
  }

  /** The first thing still missing, in words, or blank when confirm can run. */
  private blocker(): string {
    const status: FilingNameStatus = FILING_NAME_STATUSES.includes(this.nameStatus) ? this.nameStatus : 'unchecked';
    const fields = Array.isArray(this.fields) ? this.fields : [];
    const location = this.locationKey ? treeNodePath(this.locations, this.locationKey).at(-1) : undefined;
    if (!location || location.disabled) return this.msg('needLocation', 'Choose a location.');
    if (this.name.trim() === '') return this.msg('needName', 'Enter a name.');
    if (status !== 'available' && status !== 'exists') return this.msg('needCheck', 'Wait for the name check.');
    if (status === 'exists') {
      if (this.conflictResolution === '') return this.msg('needConflict', 'Choose what to do with the existing file.');
      if (this.conflictResolution === 'rename' && this.suggestedName.trim() === '') return this.msg('needConflict', 'Choose what to do with the existing file.');
      if (this.conflictResolution === 'overwrite' && !this.allowOverwrite) return this.msg('needConflict', 'Choose what to do with the existing file.');
    }
    const missing = fields.find((field) => field.required && !filled(this.values?.[field.key]));
    if (missing) return `${this.msg('needField', 'Fill in')} ${missing.label}.`;
    const wrong = fields.find((field) => !fits(field, this.values?.[field.key]));
    if (wrong) return `${this.msg('fixField', 'Check')} ${wrong.label}.`;
    return '';
  }

  private onLocation(event: Event): void {
    event.stopPropagation();
    const key = (event as CustomEvent<{ key?: string }>).detail?.key;
    if (typeof key === 'string') this.request('aui-filing-destination-location-select-requested', { locationKey: key });
  }

  private onExpand(event: Event): void {
    event.stopPropagation();
    const detail = (event as CustomEvent<{ key?: string; expanded?: boolean; loadChildren?: boolean }>).detail;
    if (typeof detail?.key === 'string') this.request('aui-filing-destination-location-expand-requested', { key: detail.key, expanded: detail.expanded === true, loadChildren: detail.loadChildren === true });
  }

  private onField(field: FilingField, event: Event): void {
    event.stopPropagation();
    const detail = (event as CustomEvent<{ value?: unknown; checked?: unknown }>).detail;
    let value: unknown = field.kind === 'boolean' ? detail?.checked : detail?.value;
    // A number field is a text box: blank asks the host to unset the value, a
    // parseable number asks for that number, and anything else is not requested.
    if (field.kind === 'number') {
      if (typeof value !== 'string') return;
      if (value.trim() === '') value = null;
      else {
        const number = Number(value);
        if (!Number.isFinite(number)) return;
        value = number;
      }
    }
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
      this.request('aui-filing-destination-field-change-requested', { key: field.key, value });
    }
  }

  private renderField(field: FilingField): TemplateResult {
    const value = this.values?.[field.key];
    const disabled = !this.interactive;
    const handler = (event: Event) => this.onField(field, event);
    const { label } = field;
    let control: TemplateResult;
    if (field.kind === 'choice') {
      // A leading blank choice keeps "not chosen" reachable again after a pick.
      const options = [{ value: '', label: this.msg('notChosen', 'Not chosen') }, ...(field.options ?? [])];
      control = html`<aui-select label=${label} .options=${options} .value=${typeof value === 'string' ? value : ''} ?disabled=${disabled} state="ready" @aui-select-changed=${handler}></aui-select>`;
    } else if (field.kind === 'boolean') {
      control = html`<aui-checkbox label=${label} .checked=${value === true} ?disabled=${disabled} state="ready" @aui-checked-changed=${handler}></aui-checkbox>`;
    } else {
      control = html`<aui-text-input label=${label} .value=${typeof value === 'string' || typeof value === 'number' ? String(value) : ''} placeholder=${field.kind === 'date' ? 'YYYY-MM-DD' : ''} ?disabled=${disabled} state="ready" @aui-input-changed=${handler} @aui-input-commit-requested=${(event: Event) => event.stopPropagation()} @aui-input-cancel-requested=${(event: Event) => event.stopPropagation()}></aui-text-input>`;
    }
    return html`<li class="field" part="field" data-kind=${field.kind}>${field.kind === 'boolean'
      ? html`<div class="check">${control}${field.hint ? html`<span class="hint">${field.hint}</span>` : nothing}</div>`
      : html`<aui-field label=${label} hint=${field.hint ?? ''} ?required=${field.required === true} state="ready">${control}</aui-field>`}</li>`;
  }

  private renderConflict(): TemplateResult {
    const statusText = {
      unchecked: '',
      checking: this.msg('checking', 'Checking the name…'),
      available: this.msg('available', 'No file with this name exists here.'),
      exists: this.msg('exists', 'A file with this name already exists here.'),
    }[FILING_NAME_STATUSES.includes(this.nameStatus) ? this.nameStatus : 'unchecked'];
    const options = [
      { value: 'rename', label: this.msg('rename', 'Keep both'), description: this.suggestedName ? `${this.msg('saveAs', 'Save as')} ${this.suggestedName}` : this.msg('noSuggestion', 'No other name is available'), disabled: this.suggestedName.trim() === '' },
      { value: 'overwrite', label: this.msg('overwrite', 'Replace the existing file'), ...(this.allowOverwrite ? {} : { description: this.msg('overwriteBlocked', 'Replacing is not allowed here'), disabled: true }) },
    ];
    return html`<div class="conflict">
      <p class="name-status" part="name-status" data-status=${this.nameStatus} aria-live="polite">${statusText}</p>
      ${this.nameStatus === 'exists' ? html`<aui-radio-group name="filing-conflict" label=${this.msg('conflictLabel', 'If the name is taken')} .options=${options} .value=${this.conflictResolution} ?disabled=${!this.interactive} state="ready"
        @aui-radio-changed=${(event: Event) => { event.stopPropagation(); const value = (event as CustomEvent<{ value?: string }>).detail?.value; if (value === 'rename' || value === 'overwrite') this.request('aui-filing-destination-conflict-choice-requested', { resolution: value }); }}></aui-radio-group>` : nothing}
    </div>`;
  }

  private renderForm(): TemplateResult {
    const trail = this.locationKey ? treeNodePath(this.locations, this.locationKey) : [];
    const blocker = this.blocker();
    const fields = Array.isArray(this.fields) ? this.fields : [];
    const filledCount = fields.filter((field) => filled(this.values?.[field.key])).length;
    const resolution = this.nameStatus === 'exists' && this.conflictResolution ? this.msg(this.conflictResolution, this.conflictResolution === 'rename' ? 'Keep both' : 'Replace the existing file') : '';
    return html`<section class="root" part="root" aria-label=${this.label}>
      <div class="location" part="location">
        <h3 class="heading">${this.msg('location', 'Location')}</h3>
        <aui-tree-view label=${this.msg('location', 'Location')} .nodes=${this.locations} .expandedKeys=${this.expandedKeys} .selectedKeys=${this.locationKey ? [this.locationKey] : []} selection-mode="single" ?disabled=${!this.interactive} state="ready" @aui-tree-view-selection-changed=${this.onLocation} @aui-tree-view-expand-changed=${this.onExpand}></aui-tree-view>
      </div>
      <div class="details" part="details">
                <aui-field label=${this.msg('fileName', 'File name')} required state="ready"><aui-text-input label=${this.msg('fileName', 'File name')} .value=${this.name} ?disabled=${!this.interactive} state="ready"
          @aui-input-changed=${(event: Event) => { event.stopPropagation(); const value = (event as CustomEvent<{ value?: string }>).detail?.value; if (typeof value === 'string') this.request('aui-filing-destination-name-change-requested', { name: value }); }}
          @aui-input-commit-requested=${(event: Event) => event.stopPropagation()} @aui-input-cancel-requested=${(event: Event) => event.stopPropagation()}></aui-text-input></aui-field>
        ${this.renderConflict()}
        ${fields.length > 0 ? html`<h3 class="heading">${this.msg('metadata', 'Details')}</h3><ul class="fields" part="fields">${repeat(fields, (field) => field.key, (field) => this.renderField(field))}</ul>` : nothing}
        <div class="summary" part="summary">
          <dl>
            <div><dt>${this.msg('location', 'Location')}</dt><dd>${trail.length ? trail.map((node) => node.label).join(' › ') : this.msg('notChosen', 'Not chosen')}</dd></div>
            <div><dt>${this.msg('fileName', 'File name')}</dt><dd>${this.finalName() || this.msg('notChosen', 'Not chosen')}</dd></div>
            ${resolution ? html`<div><dt>${this.msg('conflictLabel', 'If the name is taken')}</dt><dd>${resolution}</dd></div>` : nothing}
            ${fields.length ? html`<div><dt>${this.msg('metadata', 'Details')}</dt><dd>${filledCount} / ${fields.length}</dd></div>` : nothing}
          </dl>
          <div class="confirm">
            ${blocker ? html`<span class="blocker" part="blocker" id="blocker">${blocker}</span>` : nothing}
            <button type="button" part="confirm-button" aria-describedby=${blocker ? 'blocker' : nothing} ?disabled=${!this.interactive || blocker !== ''}
              @click=${() => this.request('aui-filing-destination-confirm-requested', { locationKey: this.locationKey, name: this.finalName(), conflictResolution: this.nameStatus === 'exists' ? this.conflictResolution : '', values: this.acceptedValues(fields) })}>${this.confirmLabel}</button>
          </div>
        </div>
      </div>
    </section>`;
  }

  /** The tree column beside the details column. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-block"></span><span class="sk-block"></span></span>`;
  }

  protected override renderReady(): TemplateResult { return this.renderForm(); }
}

export const FilingDestinationEntry = defineComponent({
  name: 'FilingDestination',
  tagName: 'aui-filing-destination',
  description: 'Choose where an approved document is filed: a location from a host-supplied tree (such as site › library › folder, children loaded on request), the file name with a host-run conflict check and a keep-both or replace choice, host-described metadata fields rendered with the catalog form controls, then a summary and confirm. Confirm stays disabled and names what is missing. Every change is a request; nothing is saved here.',
  props: z.object({
    label: limitedText().min(1).max(200).describe('Name of the filing form.'),
    locations: z.array(treeNodeSchema).max(2000).describe('Every known location, flat; a child names its parentKey.'),
    expandedKeys: z.array(z.string()).max(500).optional().describe('Open location branches.'),
    locationKey: limitedText().max(200).optional().describe('Accepted location key, or blank.'),
    name: limitedText().max(400).optional().describe('Accepted file name.'),
    nameStatus: z.enum(FILING_NAME_STATUSES).optional().describe('Host name check: unchecked, checking, available, or exists.'),
    suggestedName: limitedText().max(400).optional().describe('Name used to keep both files.'),
    allowOverwrite: z.boolean().optional().describe('Offer replacing the existing file.'),
    conflictResolution: z.enum(['', 'rename', 'overwrite']).optional().describe('Accepted choice when the name exists.'),
    fields: z.array(fieldSchema).max(24).optional().describe('Metadata fields to fill.'),
    values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional().describe('Accepted metadata values by field key.'),
    confirmLabel: limitedText().max(60).optional().describe('Confirm button words.'),
    disabled: z.boolean().optional().describe('Readable but refuses requests.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'locations', kind: 'json' }, { name: 'expandedKeys', kind: 'json' },
    { name: 'locationKey', kind: 'string' }, { name: 'name', kind: 'string' }, { name: 'nameStatus', kind: 'string' },
    { name: 'suggestedName', kind: 'string' }, { name: 'allowOverwrite', kind: 'boolean' }, { name: 'conflictResolution', kind: 'string' },
    { name: 'fields', kind: 'json' }, { name: 'values', kind: 'json' }, { name: 'confirmLabel', kind: 'string' },
    { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    LocationSelect: { browserName: 'aui-filing-destination-location-select-requested', description: 'Request a different location.', detail: z.object({ locationKey: z.string().describe('Requested location key.') }) },
    LocationExpand: { browserName: 'aui-filing-destination-location-expand-requested', description: 'A location branch opened or closed; loadChildren asks for its children.', detail: z.object({ key: z.string().describe('Branch key.'), expanded: z.boolean().describe('Now open.'), loadChildren: z.boolean().describe('Children are needed.') }) },
    NameChange: { browserName: 'aui-filing-destination-name-change-requested', description: 'Request a different name; the host re-checks it.', detail: z.object({ name: z.string().describe('Typed name.') }) },
    ConflictChoice: { browserName: 'aui-filing-destination-conflict-choice-requested', description: 'Request keep-both or replace for an existing name.', detail: z.object({ resolution: z.enum(['rename', 'overwrite']).describe('Requested choice.') }) },
    FieldChange: { browserName: 'aui-filing-destination-field-change-requested', description: 'Request a metadata value.', detail: z.object({ key: z.string().describe('Field key.'), value: z.union([z.string(), z.number(), z.boolean(), z.null()]).describe('Requested value; null asks to unset it.') }) },
    Confirm: {
      browserName: 'aui-filing-destination-confirm-requested',
      description: 'Request filing exactly as summarised.',
      detail: z.object({
        locationKey: z.string().describe('Accepted location key.'),
        name: z.string().describe('Final name, the suggested one when keeping both.'),
        conflictResolution: z.enum(['', 'rename', 'overwrite']).describe('Accepted choice, blank when no conflict.'),
        values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).describe('Accepted metadata values.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'location', 'details', 'name-status', 'fields', 'field', 'summary', 'blocker', 'confirm-button', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'File approved document',
      locations: [
        { key: 'site', label: 'Operations', kind: 'site' },
        { key: 'lib', parentKey: 'site', label: 'Documents', kind: 'library' },
        { key: 'contracts', parentKey: 'lib', label: 'Contracts', kind: 'folder', hasChildren: true },
        { key: 'hr', parentKey: 'lib', label: 'HR', kind: 'folder', disabled: true, disabledReason: 'You can read but not add files here' },
      ],
      expandedKeys: ['site', 'lib'],
      locationKey: 'contracts',
      name: 'Supplier agreement.pdf',
      nameStatus: 'exists',
      suggestedName: 'Supplier agreement (2).pdf',
      allowOverwrite: false,
      conflictResolution: 'rename',
      fields: [
        { key: 'type', label: 'Document type', kind: 'choice', required: true, options: [{ value: 'contract', label: 'Contract' }, { value: 'invoice', label: 'Invoice' }] },
        { key: 'expires', label: 'Expires on', kind: 'date', hint: 'Leave blank if it does not expire' },
      ],
      values: { type: 'contract', expires: '' },
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`<aui-filing-destination label=${String(props.label ?? '')} .locations=${(props.locations as TreeNode[]) ?? []} .expandedKeys=${(props.expandedKeys as string[]) ?? []} location-key=${String(props.locationKey ?? '')} name=${String(props.name ?? '')} name-status=${String(props.nameStatus ?? 'unchecked')} suggested-name=${String(props.suggestedName ?? '')} ?allow-overwrite=${props.allowOverwrite === true} conflict-resolution=${String(props.conflictResolution ?? '')} .fields=${(props.fields as FilingField[]) ?? []} .values=${(props.values as Record<string, FilingFieldValue>) ?? {}} confirm-label=${String(props.confirmLabel ?? 'File document')} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')} @aui-filing-destination-location-select-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-filing-destination-location-expand-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-filing-destination-name-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-filing-destination-conflict-choice-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-filing-destination-field-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-filing-destination-confirm-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-filing-destination>`,
});

registerComponent(FilingDestinationEntry);
