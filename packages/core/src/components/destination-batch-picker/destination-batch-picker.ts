import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import '@ahling_dev/agent-ui-core/components/breadcrumb';
import '@ahling_dev/agent-ui-core/components/checkbox';
import '@ahling_dev/agent-ui-core/components/choice-row';
import '@ahling_dev/agent-ui-core/components/pagination';
import '@ahling_dev/agent-ui-core/components/record-list';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import type { Crumb } from '@ahling_dev/agent-ui-core/components/breadcrumb';
import type { RecordListItem } from '@ahling_dev/agent-ui-core/components/record-list';
import styles from './destination-batch-picker.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading destinations and items' },
  streaming: { title: 'More items are arriving', detail: 'The current selection stays visible while the batch is prepared.' },
  empty: { title: 'Nothing to move', detail: 'There are no files or meetings in this batch.', action: 'Choose another source' },
  error: { title: 'Could not prepare this batch', detail: 'The destination or selected items are inconsistent.', action: 'Retry' },
  offline: { title: 'Showing the last prepared batch', detail: 'Reconnect before changing or running it.', action: 'Reconnect' },
  ready: { title: 'Choose destination and items' },
} as const satisfies SurfaceStateCopy;

const keySchema = limitedText().trim().min(1).max(200);
const destinationSchema = z.object({
  key: keySchema.describe('Opaque host-owned key for this destination. Never use a displayed row index as authority.'),
  title: limitedText().trim().min(1).max(512).describe('Destination name shown to the person.'),
  detail: limitedText().max(1_024).optional().describe('Short path or provider context shown under the destination name.'),
});
const itemSchema = z.object({
  key: keySchema.describe('Opaque host-owned key for this item. Never use a displayed row index as authority.'),
  title: limitedText().trim().min(1).max(512).describe('File or meeting name shown to the person.'),
  kind: z.enum(['file', 'meeting']).describe('The business kind shown beside the item.'),
  detail: limitedText().max(1_024).optional().describe('Short date, folder, or meeting context shown under the title.'),
});
const crumbSchema = z.object({
  id: keySchema.describe('Opaque host-owned key for this place.'),
  label: limitedText().trim().min(1).max(512).describe('Place name shown in the destination trail.'),
});

export type DestinationBatchDestination = z.infer<typeof destinationSchema>;
export type DestinationBatchItem = z.infer<typeof itemSchema>;

@customElement('aui-destination-batch-picker')
export class DestinationBatchPicker extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor label = '';
  @property({ type: Array }) accessor destinations: readonly DestinationBatchDestination[] = [];
  @property({ type: String, attribute: 'destination-key' }) accessor destinationKey = '';
  @property({ type: Array }) accessor path: readonly Crumb[] = [];
  @property({ type: Array }) accessor items: readonly DestinationBatchItem[] = [];
  @property({ type: Array, attribute: 'selected-keys' }) accessor selectedKeys: readonly string[] = [];
  @property({ type: Number, attribute: 'selected-item-count' }) accessor selectedItemCount = 0;
  @property({ type: Number, attribute: 'total-item-count' }) accessor totalItemCount = 0;
  @property({ type: String, attribute: 'selection-mode' }) accessor selectionMode: 'all' | 'review' = 'review';
  @property({ type: Number }) accessor page = 1;
  @property({ type: Number, attribute: 'page-count' }) accessor pageCount = 1;
  @property({ type: String, attribute: 'action-label' }) accessor actionLabel = 'Continue';
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  protected override get keepsContentWhenOffline(): boolean { return true; }
  protected override get reservesReadyBox(): boolean { return true; }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    const destinationKeys = new Set(this.destinations.map((destination) => destination.key));
    const itemKeys = new Set(this.items.map((item) => item.key));
    const selected = new Set(this.selectedKeys);
    const invalid = this.label.trim() === '' || this.actionLabel.trim() === '' ||
      destinationKeys.size !== this.destinations.length || itemKeys.size !== this.items.length || selected.size !== this.selectedKeys.length ||
      (this.destinationKey !== '' && !destinationKeys.has(this.destinationKey)) || this.selectedKeys.some((key) => !itemKeys.has(key)) ||
      !Number.isInteger(this.selectedItemCount) || this.selectedItemCount < 0 || !Number.isInteger(this.totalItemCount) || this.totalItemCount < this.selectedItemCount ||
      !Number.isInteger(this.page) || this.page < 1 || !Number.isInteger(this.pageCount) || this.pageCount < 1 || this.page > this.pageCount ||
      !['all', 'review'].includes(this.selectionMode);
    if (invalid) return 'error';
    if (supplied === 'ready' && this.items.length === 0) return 'empty';
    return supplied;
  }

  private emitRequest(name: string, detail: object): void {
    if (this.disabled || this.stateKind !== 'ready') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private onDestination(event: Event): void {
    event.stopPropagation();
    const destinationKey = (event as CustomEvent<{ id?: string }>).detail?.id;
    if (destinationKey) this.emitRequest('aui-destination-requested', { destinationKey });
  }

  private onCrumb(event: Event): void {
    event.stopPropagation();
    const pathKey = (event as CustomEvent<{ id?: string }>).detail?.id;
    if (pathKey) this.emitRequest('aui-destination-path-requested', { pathKey });
  }

  private onMode(event: Event): void {
    event.stopPropagation();
    const mode = (event as CustomEvent<{ value?: string }>).detail?.value;
    if (mode === 'all' || mode === 'review') this.emitRequest('aui-batch-selection-mode-requested', { mode });
  }

  private onChecked(itemKey: string, event: Event): void {
    event.stopPropagation();
    const included = (event as CustomEvent<{ checked?: boolean }>).detail?.checked;
    if (typeof included === 'boolean') this.emitRequest('aui-batch-item-selection-requested', { itemKey, included });
  }

  private onPage(event: Event): void {
    event.stopPropagation();
    const page = (event as CustomEvent<{ page?: number }>).detail?.page;
    if (Number.isInteger(page)) this.emitRequest('aui-batch-page-requested', { page });
  }

  private destinationRecords(): readonly RecordListItem[] {
    return this.destinations.map((destination) => ({
      id: destination.key, title: destination.title, note: destination.detail,
      kind: destination.key === this.destinationKey ? 'Selected' : 'Folder',
      tone: destination.key === this.destinationKey ? 'success' : 'neutral',
    }));
  }

  private renderPicker(interactive: boolean): TemplateResult {
    const countLabel = `${this.selectedItemCount} of ${this.totalItemCount} selected`;
    return html`
      <section class="root" part="root" aria-label=${this.label} aria-disabled=${interactive ? nothing : 'true'}>
        <div class="destination" part="destination">
          <header><div><span class="eyebrow">Destination</span><strong>${this.destinations.find((destination) => destination.key === this.destinationKey)?.title ?? 'Choose a folder'}</strong></div></header>
          ${this.path.length > 0 ? html`<aui-breadcrumb .items=${this.path} state="ready" @aui-breadcrumb-item-activated=${this.onCrumb}></aui-breadcrumb>` : nothing}
          <aui-record-list label="Available destinations" .records=${this.destinationRecords()} selectable state="ready" @aui-record-list-activated=${this.onDestination}></aui-record-list>
        </div>
        <div class="batch" part="batch">
          <header><div><span class="eyebrow">Batch</span><strong>${countLabel}</strong></div><span class="count" aria-live="polite">${countLabel}</span></header>
          <aui-choice-row label="Items to include" .options=${[
            { value: 'all', label: 'Include all', description: `${this.totalItemCount} prepared items` },
            { value: 'review', label: 'Review individually', description: 'Include or exclude each file or meeting' },
          ]} .value=${this.selectionMode} ?disabled=${!interactive} state="ready" @aui-choice-change=${this.onMode}></aui-choice-row>
          <ul class="items" part="items" aria-label="Items in this batch">
            ${repeat(this.items, (item) => item.key, (item) => html`<li part="item">
              <aui-checkbox label=${item.title} .checked=${this.selectionMode === 'all' || this.selectedKeys.includes(item.key)} ?disabled=${!interactive || this.selectionMode === 'all'} state="ready" @aui-checked-changed=${(event: Event) => this.onChecked(item.key, event)}></aui-checkbox>
              <span class="item-kind">${item.kind === 'file' ? 'File' : 'Meeting'}</span>
              ${item.detail ? html`<span class="item-detail">${item.detail}</span>` : nothing}
            </li>`)}
          </ul>
          ${this.pageCount > 1 ? html`<aui-pagination .page=${this.page} .pageCount=${this.pageCount} state="ready" @aui-page-requested=${this.onPage}></aui-pagination>` : nothing}
          <footer><span>${countLabel}</span><button type="button" ?disabled=${!interactive || this.destinationKey === '' || this.selectedItemCount === 0} @click=${() => this.emitRequest('aui-batch-action-requested', { destinationKey: this.destinationKey, selectedItemCount: this.selectedItemCount })}>${this.actionLabel} · ${this.selectedItemCount}</button></footer>
        </div>
      </section>`;
  }

  protected override renderReady(): TemplateResult { return this.renderPicker(!this.disabled && this.stateKind === 'ready'); }
}

const propsSchema = z.object({
  label: limitedText().trim().min(1).max(200).describe('Accessible name for the destination and batch editor.'),
  destinations: z.array(destinationSchema).min(1).max(100).describe('Bounded destination proposals prepared by the host. Keys must be unique.'),
  destinationKey: keySchema.or(z.literal('')).describe('Opaque key for the destination currently accepted by the host, or blank until chosen.'),
  path: z.array(crumbSchema).max(20).describe('Accepted destination trail from the provider root to the current folder.'),
  items: z.array(itemSchema).max(100).describe('One bounded page of files or meetings prepared by the host. Keys must be unique.'),
  selectedKeys: z.array(keySchema).max(100).describe('Accepted keys selected on the visible page. Keys must be unique.'),
  selectedItemCount: wholeNumber().min(0).describe('Exact accepted selected-item count across all pages.'),
  totalItemCount: wholeNumber().min(0).describe('Exact prepared-item count across all pages.'),
  selectionMode: z.enum(['all', 'review']).describe('Whether all prepared items are included or each visible item can be reviewed.'),
  page: wholeNumber().min(1).describe('One-based page currently accepted and shown by the host.'),
  pageCount: wholeNumber().min(1).describe('Known total page count.'),
  actionLabel: limitedText().trim().min(1).max(100).describe('Explicit action words shown beside the exact selected count.'),
  disabled: z.boolean().optional().describe('Keep the accepted proposal visible but prevent changes and execution.'),
  state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
});

export const DestinationBatchPickerEntry = defineComponent({
  name: 'DestinationBatchPicker', tagName: 'aui-destination-batch-picker',
  description: 'Change a destination, include or exclude individual files and meetings, page through a bounded batch, and keep the exact accepted item count and explicit action visible. The host retains resolved provider objects and re-prepares every request; this surface reports only opaque keys and never treats a displayed row index as an authority-bearing target.',
  props: propsSchema,
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'destinations', kind: 'json' }, { name: 'destinationKey', kind: 'string' }, { name: 'path', kind: 'json' },
    { name: 'items', kind: 'json' }, { name: 'selectedKeys', kind: 'json' }, { name: 'selectedItemCount', kind: 'number' }, { name: 'totalItemCount', kind: 'number' },
    { name: 'selectionMode', kind: 'string' }, { name: 'page', kind: 'number' }, { name: 'pageCount', kind: 'number' }, { name: 'actionLabel', kind: 'string' },
    { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    DestinationRequested: { browserName: 'aui-destination-requested', description: 'Request a different host-prepared destination.', detail: z.object({ destinationKey: keySchema.describe('Opaque host-owned destination key requested by the person.') }) },
    DestinationPathRequested: { browserName: 'aui-destination-path-requested', description: 'Request an accepted ancestor in the destination trail.', detail: z.object({ pathKey: keySchema.describe('Opaque host-owned path key requested by the person.') }) },
    SelectionModeRequested: { browserName: 'aui-batch-selection-mode-requested', description: 'Request all items or individual review.', detail: z.object({ mode: z.enum(['all', 'review']).describe('Requested inclusion mode.') }) },
    ItemSelectionRequested: { browserName: 'aui-batch-item-selection-requested', description: 'Request inclusion or exclusion of one opaque host-owned item key.', detail: z.object({ itemKey: keySchema.describe('Opaque host-owned item key requested by the person.'), included: z.boolean().describe('Whether the item should remain in the batch.') }) },
    PageRequested: { browserName: 'aui-batch-page-requested', description: 'Request another one-based page from the host.', detail: z.object({ page: wholeNumber().min(1).describe('One-based page requested by the person.') }) },
    ActionRequested: { browserName: 'aui-batch-action-requested', description: 'Request the visible action against the host accepted destination and selection.', detail: z.object({ destinationKey: keySchema.describe('Opaque accepted destination key.'), selectedItemCount: wholeNumber().min(1).describe('Exact accepted selected-item count shown with the action.') }) },
  },
  acceptsChildren: false, parts: ['root', 'destination', 'batch', 'items', 'item', 'state', 'state-glyph', 'state-action'], personalization: null, states: STATE_COPY,
  preview: { props: {
    label: 'Move project records', destinations: [{ key: 'client-files', title: 'Client files', detail: 'Northwind / 2026' }, { key: 'archive', title: 'Archive', detail: 'Operations / Closed' }],
    destinationKey: 'client-files', path: [{ id: 'root', label: 'Shared files' }, { id: 'clients', label: 'Clients' }, { id: 'client-files', label: 'Northwind' }],
    items: [{ key: 'proposal', title: 'Renewal proposal.docx', kind: 'file', detail: 'Modified today' }, { key: 'review', title: 'Renewal review', kind: 'meeting', detail: 'Thursday at 2:00 PM' }, { key: 'notes', title: 'Account notes.pdf', kind: 'file', detail: 'Modified Monday' }],
    selectedKeys: ['proposal', 'review'], selectedItemCount: 2, totalItemCount: 3, selectionMode: 'review', page: 1, pageCount: 1, actionLabel: 'Move selected items', disabled: false, state: 'ready',
  } },
  render: ({ props, dispatch }) => html`<aui-destination-batch-picker label=${String(props.label ?? '')} .destinations=${(props.destinations as DestinationBatchDestination[]) ?? []} destination-key=${String(props.destinationKey ?? '')} .path=${(props.path as Crumb[]) ?? []} .items=${(props.items as DestinationBatchItem[]) ?? []} .selectedKeys=${(props.selectedKeys as string[]) ?? []} .selectedItemCount=${Number(props.selectedItemCount ?? 0)} .totalItemCount=${Number(props.totalItemCount ?? 0)} selection-mode=${String(props.selectionMode ?? 'review')} .page=${Number(props.page ?? 1)} .pageCount=${Number(props.pageCount ?? 1)} action-label=${String(props.actionLabel ?? 'Continue')} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')}
    @aui-destination-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-destination-path-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-batch-selection-mode-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-batch-item-selection-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-batch-page-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-batch-action-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-destination-batch-picker>`,
});

registerComponent(DestinationBatchPickerEntry);
