import { css, html, noChange, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { SURFACE_STATES, type SurfaceState } from '../../states.js';
import {
  COMBOBOX_QUERY_LIMIT, nextOption, requestIdSchema, resultSchema,
  type ComboboxOption, type ComboboxResult,
} from './combobox-model.js';
import styles from './combobox.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the picker' },
  streaming: { title: 'Choices are arriving' },
  empty: { title: 'No choices available', action: 'Try a different search' },
  error: { title: 'Could not search for choices', action: 'Search again' },
  offline: { title: 'Search is offline', action: 'Reconnect' },
  ready: { title: 'Search for a choice' },
} as const satisfies SurfaceStateCopy;

const QUERY_EVENT = 'aui-combobox-query-changed';
const SELECT_EVENT = 'aui-combobox-option-selected';

@customElement('aui-combobox')
export class Combobox extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor label: string | null = '';
  @property({ attribute: false }) accessor result: ComboboxResult | undefined;
  @property({ type: Boolean }) accessor disabled = false;

  @state() private accessor requestId = 0;
  @state() private accessor open = false;
  @state() private accessor activeValue: string | undefined;

  private acceptedResult: ComboboxResult | undefined;
  private requestedQuery: string | undefined;
  private queryText = '';
  private composing = false;

  get query(): string {
    return this.queryText;
  }

  @property({ type: String })
  set query(value: string | null) {
    const query = value ?? '';
    if (query === this.queryText) return;
    this.queryText = query;
    this.requestedQuery = undefined;
    this.acceptedResult = undefined;
    this.activeValue = undefined;
  }

  protected override get stateKind(): SurfaceState {
    return this.requireNonBlank(super.stateKind, this.label ?? '');
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span>`;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return Boolean(this.label?.trim());
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has('result')) return;
    if (this.result === undefined) {
      this.acceptedResult = undefined;
      return;
    }
    const result = resultSchema.safeParse(this.result);
    if (result.success && this.matchesRequest(result.data)) this.acceptedResult = result.data;
  }

  override focus(options?: FocusOptions): void {
    this.renderRoot.querySelector<HTMLInputElement>('input')?.focus(options);
  }

  private get editable(): boolean {
    return !this.disabled && this.stateKind === 'ready';
  }

  private get currentResult(): ComboboxResult | undefined {
    return this.matchesRequest(this.acceptedResult) ? this.acceptedResult : undefined;
  }

  private matchesRequest(result: ComboboxResult | undefined): boolean {
    const awaitingQuery = this.requestId === 0 ? this.query : this.requestedQuery;
    return result?.requestId === this.requestId && result.query === awaitingQuery;
  }

  private get options(): readonly ComboboxOption[] {
    const result = this.currentResult;
    return result?.kind === 'ready' ? result.options : [];
  }

  private readonly openResults = (): void => {
    if (this.editable) this.open = true;
  };

  private readonly closeResults = (): void => {
    this.open = false;
    this.activeValue = undefined;
  };

  private readonly edit = (event: Event): void => {
    if (!this.editable || (event instanceof InputEvent && event.isComposing)) return;
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement) || input.value === this.query) return;
    this.query = input.value;
    this.requestedQuery = this.query;
    this.requestId += 1;
    this.activeValue = undefined;
    this.open = true;
    this.dispatchEvent(new CustomEvent(QUERY_EVENT, {
      bubbles: true, composed: true, detail: { query: this.query, requestId: this.requestId },
    }));
  };

  private readonly startComposition = (): void => {
    this.composing = true;
  };

  private readonly finishComposition = (event: CompositionEvent): void => {
    this.composing = false;
    this.edit(event);
  };

  private choose(option: ComboboxOption): void {
    if (!this.editable || !this.open || option.disabled) return;
    if (!this.options.includes(option)) return;
    this.closeResults();
    this.dispatchEvent(new CustomEvent(SELECT_EVENT, {
      bubbles: true, composed: true, detail: { value: option.value, label: option.label, query: this.query },
    }));
  }

  private navigate(step: -1 | 1): void {
    this.open = true;
    this.activeValue = nextOption(this.options, this.activeValue, step);
    if (this.activeValue === undefined) return;
    void this.updateComplete.then(() => {
      const active = this.renderRoot.querySelector('[aria-selected="true"]');
      active?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    if (!this.editable || this.composing || event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        this.navigate(event.key === 'ArrowDown' ? 1 : -1);
        return;
      case 'Escape':
        if (!this.open) return;
        event.preventDefault();
        event.stopPropagation();
        this.closeResults();
        return;
      case 'Enter': {
        const active = this.options.find(({ value }) => value === this.activeValue);
        if (!this.open || !active || active.disabled) return;
        event.preventDefault();
        this.choose(active);
      }
    }
  };

  private announce(open: boolean): string {
    if (!open) return '';
    const locale = getLocaleContext(this);
    const result = this.currentResult;
    if (result?.kind === 'error') return formatMessage(locale, 'combobox.error', 'Search failed. Edit your search to try again.');
    if (result?.kind === 'loading' || (!result && this.requestedQuery === this.query)) {
      return formatMessage(locale, 'combobox.loading', 'Searching…');
    }
    if (!result) return '';
    const count = this.options.length;
    if (count === 0) return formatMessage(locale, 'combobox.empty', 'No matches.');
    return formatMessage(locale, count === 1 ? 'combobox.count.one' : 'combobox.count.other', count === 1 ? '{count} result' : '{count} results', { count });
  }

  protected override renderReady(): TemplateResult {
    const open = this.open && this.editable;
    const options = this.options;
    const expanded = open && options.length > 0;
    const activeIndex = expanded ? options.findIndex(({ value, disabled }) => value === this.activeValue && !disabled) : -1;
    return html`<div part="root">
      <label part="label" for="query">${this.label}</label>
      <input id="query" part="input" role="combobox" type="text" autocomplete="off"
        maxlength=${COMBOBOX_QUERY_LIMIT} aria-autocomplete="list"
        aria-expanded=${String(expanded)} aria-controls="options"
        aria-activedescendant=${activeIndex === -1 ? nothing : `option-${activeIndex}`}
        .value=${this.composing ? noChange : live(this.query)} ?disabled=${!this.editable}
        @focus=${this.openResults} @click=${this.openResults} @blur=${this.closeResults}
        @input=${this.edit} @compositionstart=${this.startComposition}
        @compositionend=${this.finishComposition} @keydown=${this.onKey}>
      <ul id="options" part="list" role="listbox" aria-label=${this.label} ?hidden=${!expanded}>
        ${options.map((option, index) => this.renderOption(option, index, activeIndex === index))}
      </ul>
      <p class="feedback" part="feedback" role="status">${this.announce(open)}</p>
    </div>`;
  }

  private renderOption(option: ComboboxOption, index: number, active: boolean): TemplateResult {
    return html`<li id=${`option-${index}`} part="option" role="option"
      aria-selected=${String(active)} aria-disabled=${option.disabled ? 'true' : nothing}
      @mousedown=${(event: MouseEvent) => { event.preventDefault(); }}
      @click=${() => { this.choose(option); }} dir="auto">${option.label}</li>`;
  }
}

export const ComboboxEntry = defineComponent({
  name: 'Combobox',
  tagName: 'aui-combobox',
  description: 'Search a host-provided list and choose one result without leaving the form. Echo the query event requestId in each result. Use Select when all choices are already known.',
  props: z.object({
    label: limitedText().trim().min(1).max(160).describe('Visible name of the picker, such as Assign to.'),
    query: limitedText().max(COMBOBOX_QUERY_LIMIT).optional().describe('Current input text. Set to the selected option label after the host accepts a choice.'),
    result: resultSchema.optional().describe('Result for the current request. Echo the requestId and query from the query event. Use 0 for initial results.'),
    disabled: z.boolean().optional().describe('Whether the host prevents editing and selection.'),
    state: z.enum(SURFACE_STATES).describe('Designed state of the control, independent of the lookup result.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'query', kind: 'string' },
    { name: 'result', kind: 'json' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    QueryChanged: {
      browserName: QUERY_EVENT,
      description: 'Request choices for the text the person entered. The host performs the search.',
      detail: z.object({
        query: z.string().describe('Current draft text.'),
        requestId: requestIdSchema.describe('Request identifier to echo in the result.'),
      }),
    },
    OptionSelected: {
      browserName: SELECT_EVENT,
      description: 'Request that the host accept one result.',
      detail: z.object({
        value: z.string().describe('Opaque key of the requested choice.'),
        label: z.string().describe('The label that appeared in the list.'),
        query: z.string().describe('Draft query at the moment of selection.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'input', 'list', 'option', 'feedback', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Assign to', query: 'mar', state: 'ready',
      result: { kind: 'ready', requestId: 0, query: 'mar', options: [
        { value: 'maria', label: 'Maria Santos' },
        { value: 'marcus', label: 'Marcus Wright' },
      ] },
    },
  },
  render: ({ props, dispatch }) => html`<aui-combobox
    .label=${props.label} .query=${props.query ?? ''} .result=${props.result}
    .disabled=${props.disabled ?? false} .state=${props.state}
    @aui-combobox-query-changed=${(event: CustomEvent<{ query: string; requestId: number }>) => dispatch?.(event.detail)}
    @aui-combobox-option-selected=${(event: CustomEvent<{ value: string; label: string; query: string }>) => dispatch?.(event.detail)}
  ></aui-combobox>`,
});

registerComponent(ComboboxEntry);
