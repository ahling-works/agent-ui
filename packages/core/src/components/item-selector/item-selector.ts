import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './item-selector.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the choices' },
  streaming: { title: 'More choices are still arriving', detail: 'The current selection stays visible while the rest is prepared.' },
  empty: { title: 'Nothing to choose from', detail: 'The host offered no items for this selection.', action: 'Ask a different question' },
  error: { title: 'Could not show these choices', detail: 'The items arrived without a way to tell them apart.' },
  offline: { title: 'Showing the last known selection', detail: 'Reconnect before changing it.' },
  ready: { title: 'Choose items' },
} as const satisfies SurfaceStateCopy;

const MAX_ITEMS = 100;
const MAX_KEY_LENGTH = 256;
const MAX_LABEL_LENGTH = 300;
const MAX_DETAIL_LENGTH = 500;
const MAX_NOUN_LENGTH = 100;

const keySchema = limitedText().trim().min(1).max(MAX_KEY_LENGTH).describe('Opaque host-owned key for this item. Never a displayed index.');

const itemSchema = z.object({
  key: keySchema,
  label: limitedText().trim().min(1).max(MAX_LABEL_LENGTH).describe('What a person reads for this item.'),
  detail: limitedText().max(MAX_DETAIL_LENGTH).optional().describe('A short second line under the label, e.g. a date or a path.'),
  disabled: z.boolean().optional().describe('Whether this item cannot be toggled through this selector right now.'),
});

export type ItemSelectorOption = z.infer<typeof itemSchema>;

function boundedText(value: string, limit: number): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1)}…`;
}

function itemsValid(items: readonly ItemSelectorOption[]): boolean {
  return (
    items.length > 0 &&
    items.length <= MAX_ITEMS &&
    items.every((item) => item.key.trim() !== '' && item.label.trim() !== '') &&
    new Set(items.map((item) => item.key)).size === items.length
  );
}

/**
 * A bounded, host-offered list of items a person chooses among by checkbox —
 * never a decision about which items exist or what choosing them does.
 *
 * Translated from `ChatItemSelector.razor` (WagonWorks desktop), where it
 * selects meetings to cancel or decline before a clearance action runs — a
 * different domain from `aui-destination-batch-picker`, which requires at
 * least one host-prepared destination and couples selection to a
 * navigable folder tree. This element has no destination concept: it is the
 * bare "which of these bounded, opaque-keyed items" primitive, usable
 * wherever a host needs a person to pick among items it already knows about
 * in full (no pagination), which is exactly `ChatItemSelector`'s shape and
 * not `aui-choice-row`'s (single value) or `aui-destination-batch-picker`'s
 * (destination-coupled, paginated) shape.
 *
 * ### Requests, not decisions
 *
 * Every interaction is a request event; `selectedKeys` remains entirely
 * host-controlled and is never mutated locally. This differs deliberately
 * from the original Razor component, which emitted the complete next
 * `SelectedKeys` list on every change (select, select-all, and clear alike).
 * Here, toggling one item requests `{ key, included }` and "select all" and
 * "clear" each request their own named action — the same per-item and
 * per-action request shape `aui-destination-batch-picker` and
 * `aui-file-upload` already use. The host recomputes the next selection,
 * including the original's retain-disabled-selected rule for "clear": this
 * element reports which items are disabled and which are selected, but the
 * decision to retain a disabled item's selection through a clear is the
 * host's business rule, not this element's.
 */
@customElement('aui-item-selector')
export class ItemSelector extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override get reservesReadyBox(): boolean { return true; }

  /**
   * `offline`'s own copy says "Showing the last known selection" — that is
   * only true if the list itself stays on screen underneath the warning.
   */
  protected override get keepsContentWhenOffline(): boolean { return true; }

  /** Accessible name for the whole selection group. */
  @property({ type: String }) accessor label = '';

  /** The bounded, host-offered items. Keys must be unique and non-blank. */
  @property({ type: Array }) accessor items: readonly ItemSelectorOption[] = [];

  /** Accepted selected keys, entirely host-controlled. */
  @property({ type: Array, attribute: 'selected-keys' }) accessor selectedKeys: readonly string[] = [];

  /** The singular noun for one item, e.g. "meeting". */
  @property({ type: String, attribute: 'item-singular' }) accessor itemSingular = 'item';

  /** The plural noun for items, e.g. "meetings". */
  @property({ type: String, attribute: 'item-plural' }) accessor itemPlural = 'items';

  /** What selected items are described as about to have happen, e.g. "will be included". */
  @property({ type: String, attribute: 'action-label' }) accessor actionLabel = 'will be included';

  /** Whether every control in this selector is unavailable. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (this.label.trim() === '') return 'error';
    if (this.items.length > 0 && !itemsValid(this.items)) return 'error';
    if (supplied === 'ready' && this.items.length === 0) return 'empty';
    return supplied;
  }

  private get knownKeys(): ReadonlySet<string> {
    return new Set(this.items.map((item) => item.key));
  }

  private get selectedSet(): ReadonlySet<string> {
    const known = this.knownKeys;
    return new Set(this.selectedKeys.filter((key) => known.has(key)));
  }

  private get interactive(): boolean {
    return this.stateKind === 'ready' && !this.disabled;
  }

  private emit(name: string, detail?: object): void {
    if (!this.interactive) return;
    this.dispatchEvent(new CustomEvent(name, { detail: detail ?? {}, bubbles: true, composed: true }));
  }

  private onToggle(item: ItemSelectorOption, event: Event): void {
    if (!this.interactive || item.disabled) return;
    const included = (event.target as HTMLInputElement).checked;
    this.emit('aui-item-selector-toggle-requested', { key: boundedText(item.key, MAX_KEY_LENGTH), included });
  }

  protected override renderReady(): TemplateResult {
    const items = this.items.slice(0, MAX_ITEMS);
    const selected = this.selectedSet;
    const selectedCount = selected.size;
    const noun = items.length === 1 ? this.itemSingular : this.itemPlural;
    const countCopy = `${selectedCount} of ${items.length} ${noun} selected`;
    const actionLabel = boundedText(this.actionLabel, 200);
    const summaryCopy = selectedCount === 0
      ? `No ${this.itemPlural} selected. The action is unavailable.`
      : `${selectedCount} ${selectedCount === 1 ? this.itemSingular : this.itemPlural} ${actionLabel}.`;
    const allAvailableSelected = items.filter((item) => !item.disabled).every((item) => selected.has(item.key));
    const interactive = this.interactive;

    return html`
      <fieldset class="root" part="root" ?disabled=${this.disabled}>
        <legend class="legend" part="legend">${this.label}</legend>
        <div class="tools" part="tools">
          <span class="count" part="count" aria-live="polite">${countCopy}</span>
          <span class="shortcuts" part="shortcuts">
            <button type="button" part="select-all" ?disabled=${!interactive || allAvailableSelected}
              @click=${() => this.emit('aui-item-selector-select-all-requested')}
            >Select all</button>
            <button type="button" part="clear" ?disabled=${!interactive || selectedCount === 0}
              @click=${() => this.emit('aui-item-selector-clear-requested')}
            >Clear</button>
          </span>
        </div>
        <ul class="list" part="list">
          ${repeat(items, (item) => item.key, (item) => {
            const isSelected = selected.has(item.key);
            const label = boundedText(item.label, MAX_LABEL_LENGTH);
            const detail = item.detail ? boundedText(item.detail, MAX_DETAIL_LENGTH) : '';
            return html`
              <li class="item ${isSelected ? 'is-selected' : ''} ${item.disabled ? 'is-disabled' : ''}" part="item">
                <label>
                  <input type="checkbox" part="checkbox" .checked=${isSelected}
                    ?disabled=${!interactive || item.disabled}
                    aria-label=${label}
                    @change=${(event: Event) => this.onToggle(item, event)}
                  />
                  <span class="copy">
                    <span class="label">${label}</span>
                    ${detail ? html`<span class="detail">${detail}</span>` : nothing}
                  </span>
                </label>
              </li>
            `;
          })}
        </ul>
        <p class="summary" part="summary">${summaryCopy}</p>
      </fieldset>
    `;
  }
}

export const ItemSelectorEntry = defineComponent({
  name: 'ItemSelector',
  tagName: 'aui-item-selector',
  description: 'Choose among a bounded, host-offered list of opaque-keyed items by checkbox, with select-all and clear shortcuts and an exact selected count. Reports every interaction as a request — toggle one item, select all, or clear — and never mutates selectedKeys itself; the host recomputes the next selection, including any rule about retaining disabled items through a clear. Distinct from destination-batch-picker (which requires a destination and pagination) and choice-row (single value): this is the bare bounded multi-select primitive.',
  props: z.object({
    label: limitedText().trim().min(1).max(200).describe('Accessible name for the whole selection group.'),
    items: z.array(itemSchema).max(MAX_ITEMS).describe('The bounded, host-offered items. Keys must be unique and non-blank.'),
    selectedKeys: z.array(keySchema).max(MAX_ITEMS).describe('Accepted selected keys, entirely host-controlled.'),
    itemSingular: limitedText().max(MAX_NOUN_LENGTH).optional().describe('Singular noun for one item, e.g. "meeting".'),
    itemPlural: limitedText().max(MAX_NOUN_LENGTH).optional().describe('Plural noun for items, e.g. "meetings".'),
    actionLabel: limitedText().max(200).optional().describe('What selected items are described as about to have happen, e.g. "will be included".'),
    disabled: z.boolean().optional().describe('Whether every control in this selector is unavailable.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'items', kind: 'json' }, { name: 'selectedKeys', kind: 'json' },
    { name: 'itemSingular', kind: 'string' }, { name: 'itemPlural', kind: 'string' }, { name: 'actionLabel', kind: 'string' },
    { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' },
  ],
  events: {
    ToggleRequested: { browserName: 'aui-item-selector-toggle-requested', description: 'Request inclusion or exclusion of one opaque host-owned item key.', detail: z.object({ key: keySchema, included: z.boolean().describe('Whether the item should become selected.') }) },
    SelectAllRequested: { browserName: 'aui-item-selector-select-all-requested', description: 'Request that every currently enabled item become selected.', detail: z.object({}) },
    ClearRequested: { browserName: 'aui-item-selector-clear-requested', description: 'Request that selection be cleared. The host decides whether a disabled item\'s existing selection is retained.', detail: z.object({}) },
  },
  acceptsChildren: false,
  personalization: null,
  states: STATE_COPY,
  parts: ['root', 'legend', 'tools', 'count', 'shortcuts', 'select-all', 'clear', 'list', 'item', 'checkbox', 'summary', 'state', 'state-glyph', 'state-action'],
  preview: { props: {
    label: 'Choose meetings', itemSingular: 'meeting', itemPlural: 'meetings', actionLabel: 'will be cancelled or declined',
    items: [
      { key: 'evt-1', label: 'Weekly sync', detail: 'Thursday at 2:00 PM' },
      { key: 'evt-2', label: 'Client renewal review', detail: 'Friday at 10:00 AM' },
      { key: 'evt-3', label: 'All-hands', detail: 'Already declined', disabled: true },
    ],
    selectedKeys: ['evt-1'], disabled: false, state: 'ready',
  } },
  render: ({ props, dispatch }) => html`<aui-item-selector
      label=${String(props.label ?? '')} .items=${(props.items as ItemSelectorOption[]) ?? []}
      .selectedKeys=${(props.selectedKeys as string[]) ?? []} item-singular=${String(props.itemSingular ?? 'item')}
      item-plural=${String(props.itemPlural ?? 'items')} action-label=${String(props.actionLabel ?? 'will be included')}
      ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')}
      @aui-item-selector-toggle-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-item-selector-select-all-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-item-selector-clear-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-item-selector>`,
});

registerComponent(ItemSelectorEntry);
