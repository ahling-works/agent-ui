import { css, html, noChange, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import '@ahling_dev/agent-ui-core/components/avatar';
import { focusIsNowhere, whenPersonMoves } from '../../controllers/person-moved.js';
import { horizontalArrowStep } from '../../keyboard-navigation.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import { SURFACE_STATES, type SurfaceState } from '../../states.js';
import {
  maxPeopleSchema, nextResult, PEOPLE_QUERY_LIMIT, requestIdSchema, resultsSchema, selectedSchema,
  type PeoplePickerPerson, type PeoplePickerResult,
} from './people-picker-model.js';
import styles from './people-picker.css?inline';

export type { PeoplePickerPerson, PeoplePickerResult } from './people-picker-model.js';

const STATE_COPY = {
  loading: { title: 'Loading the people picker' },
  streaming: { title: 'People are still arriving', detail: 'The people already chosen stay visible.' },
  empty: { title: 'No directory to search', detail: 'The host offered nobody to choose from.', action: 'Connect a directory' },
  error: { title: 'Could not show the people picker', detail: 'The directory or the people already chosen could not be read.', action: 'Retry' },
  offline: { title: 'Directory search is offline', detail: 'Reconnect before changing who is chosen.', action: 'Reconnect' },
  ready: { title: 'Choose people' },
} as const satisfies SurfaceStateCopy;

const QUERY_EVENT = 'aui-people-picker-query-changed';
const ADD_EVENT = 'aui-people-picker-add-requested';
const REMOVE_EVENT = 'aui-people-picker-remove-requested';

const cross = html`<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m4 4 8 8m0-8-8 8" fill="none"
  stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

/**
 * Search a host-provided directory and choose one or several people.
 *
 * The WAI-ARIA Authoring Practices combobox with a listbox popup: focus stays
 * in the input, the arrow keys move `aria-activedescendant` through the
 * results, Enter chooses. The people already chosen sit before the input as
 * chips, each with its own remove button.
 *
 * ### The search contract is Combobox's
 *
 * Every edit raises the request id and reports it with the text. The host
 * answers by passing `results` with that id as `resultsRequestId`; an answer
 * carrying any other id is an answer to a question no longer being asked, and
 * is not drawn. Request 0 is the answer to the empty input a picker opens with.
 *
 * ### Requests, not decisions
 *
 * `selected` belongs to the host. Choosing a result asks to add that person
 * and removing a chip asks to remove them; neither changes the chips until the
 * host passes `selected` back. Only the draft in the input is kept here, and
 * it is cleared when the host's `selected` shows the person just asked for,
 * which is the one moment it is known not to be needed again.
 */
@customElement('aui-people-picker')
export class PeoplePicker extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Visible name of the picker, such as "Reviewers". */
  @property({ type: String }) accessor label: string | null = '';

  /** The people chosen so far. Host-controlled. */
  @property({ attribute: false }) accessor selected: readonly PeoplePickerPerson[] = [];

  /** The host's answer to the request named by `resultsRequestId`. */
  @property({ attribute: false }) accessor results: readonly PeoplePickerResult[] | undefined;

  /** The request id `results` answers. 0 is the empty input. */
  @property({ type: Number, attribute: 'results-request-id' }) accessor resultsRequestId = 0;

  /** Whether more than one person may be chosen. */
  @property({ type: Boolean }) accessor multiple = true;

  /** The most people allowed. */
  @property({ type: Number }) accessor max: number | null | undefined;

  /** Hint shown in the empty input. */
  @property({ type: String }) accessor placeholder: string | null = '';

  /** Whether the host is still searching. */
  @property({ type: Boolean }) accessor busy = false;

  /** Make the input and every remove button inert. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  @state() private accessor requestId = 0;
  @state() private accessor open = false;
  @state() private accessor activeId: string | undefined;
  @state() private accessor query = '';

  private chosen: readonly PeoplePickerPerson[] | undefined = [];
  private answer: { readonly requestId: number; readonly people: readonly PeoplePickerResult[] } | undefined;
  private composing = false;
  /** The person asked for and not yet seen in `selected`. */
  private pendingAdd: string | undefined;
  /** The focused chip whose removal was asked for, so focus has somewhere to go when it disappears. */
  private pendingRemove: { readonly id: string; readonly index: number } | undefined;
  /** Whether focus was still that chip's just before the render that dropped it. */
  private refocusRemoved = false;
  /** Set until the person focuses or presses anything after asking for that removal. */
  private stopAwaiting: (() => void) | undefined;
  private announceCleared = false;

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('selected')) {
      this.readSelected();
    }
    this.refocusRemoved = this.focusStayedOnRemoved();
    if (!changed.has('results') && !changed.has('resultsRequestId')) return;
    if (this.results === undefined) {
      this.answer = undefined;
      return;
    }
    // A malformed answer, or a late one to an earlier question, is no answer: the choices already accepted stay.
    const people = resultsSchema.safeParse(this.results);
    const requestId = requestIdSchema.safeParse(this.resultsRequestId);
    if (people.success && requestId.success && requestId.data === this.requestId) {
      this.answer = { requestId: requestId.data, people: people.data };
    }
  }

  private readSelected(): void {
    const parsed = selectedSchema.safeParse(this.selected);
    this.chosen = parsed.success ? parsed.data : undefined;
    // A host may pass an equal list back any number of times before it accepts, so the request waits.
    if (this.pendingAdd === undefined || !this.chosen?.some(({ id }) => id === this.pendingAdd)) return;
    this.pendingAdd = undefined;
    if (this.query === '') return;
    // The draft found its person. Start again from the empty input, as a new question.
    this.query = '';
    this.requestId += 1;
    this.announceCleared = true;
  }

  override disconnectedCallback(): void {
    this.forgetRemoval();
    super.disconnectedCallback();
  }

  private forgetRemoval(): void {
    this.pendingRemove = undefined;
    this.stopAwaiting?.();
    this.stopAwaiting = undefined;
  }

  /** Someone who has moved on keeps their place. */
  private focusStayedOnRemoved(): boolean {
    const active = this.renderRoot instanceof ShadowRoot ? this.renderRoot.activeElement : null;
    if (active) return active instanceof HTMLElement && active.dataset.id === this.pendingRemove?.id;
    return this.stopAwaiting !== undefined && focusIsNowhere(this.ownerDocument);
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (this.announceCleared) {
      this.announceCleared = false;
      this.reportQuery();
    }
    // Nothing in here can take focus until the field can be edited again.
    if (!this.pendingRemove || !this.editable) return;
    const { id, index } = this.pendingRemove;
    if (this.chosen?.some((person) => person.id === id)) return;
    this.forgetRemoval();
    if (!this.refocusRemoved) return;
    const buttons = this.removeButtons();
    (buttons[Math.min(index, buttons.length - 1)] ?? this.input)?.focus();
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error' || !this.chosen) return 'error';
    if (this.max != null && !maxPeopleSchema.safeParse(this.max).success) return 'error';
    return this.requireNonBlank(supplied, this.label ?? '');
  }

  /** Loading and streaming keep the field's box, so the form under it does not move. */
  protected override get reservesReadyBox(): boolean { return true; }

  /** Who was chosen is still worth reading while the directory is unreachable. */
  protected override get keepsContentWhenOffline(): boolean {
    return Boolean(this.label?.trim()) && this.chosen !== undefined;
  }

  /** The label line over the field. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  override focus(options?: FocusOptions): void {
    this.input?.focus(options);
  }

  private get input(): HTMLInputElement | null {
    return this.renderRoot.querySelector('input');
  }

  private removeButtons(): HTMLButtonElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLButtonElement>('[part="remove"]')];
  }

  private t(key: string, fallback: string, values?: Record<string, string | number>): string {
    return formatMessage(getLocaleContext(this), `peoplePicker.${key}`, fallback, values);
  }

  private get editable(): boolean {
    return !this.disabled && this.stateKind === 'ready';
  }

  private get people(): readonly PeoplePickerPerson[] {
    return this.chosen ?? [];
  }

  /** Whether another person would be one too many. A single-person picker replaces instead. */
  private get full(): boolean {
    return this.multiple && this.max != null && this.people.length >= this.max;
  }

  private get currentResults(): readonly PeoplePickerResult[] | undefined {
    return this.answer?.requestId === this.requestId ? this.answer.people : undefined;
  }

  private get searching(): boolean {
    return this.busy || (this.requestId > 0 && this.currentResults === undefined);
  }

  /** Why this result cannot be chosen, or undefined when it can. */
  private refusal(result: PeoplePickerResult): string | undefined {
    if (result.disabledReason) return result.disabledReason;
    return this.people.some(({ id }) => id === result.id) ? this.t('alreadyAdded', 'Already added') : undefined;
  }

  private emit(name: string, detail: object): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private reportQuery(): void {
    this.emit(QUERY_EVENT, { query: this.query, requestId: this.requestId });
  }

  private readonly openResults = (): void => {
    if (this.editable && !this.full) this.open = true;
  };

  private readonly closeResults = (): void => {
    this.open = false;
    this.activeId = undefined;
  };

  private readonly edit = (event: Event): void => {
    if (!this.editable || this.full || (event instanceof InputEvent && event.isComposing)) return;
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement) || input.value === this.query) return;
    this.query = input.value;
    this.requestId += 1;
    this.pendingAdd = undefined;
    this.forgetRemoval();
    this.activeId = undefined;
    this.open = true;
    this.reportQuery();
  };

  private readonly startComposition = (): void => {
    this.composing = true;
  };

  private readonly finishComposition = (event: CompositionEvent): void => {
    this.composing = false;
    this.edit(event);
  };

  private choose(result: PeoplePickerResult): void {
    if (!this.editable || !this.open || this.full || this.refusal(result) !== undefined) return;
    if (!this.currentResults?.includes(result)) return;
    this.closeResults();
    this.pendingAdd = result.id;
    this.emit(ADD_EVENT, { id: result.id, name: result.name });
  }

  private requestRemove(person: PeoplePickerPerson, index: number): void {
    if (!this.editable) return;
    const focused = this.renderRoot instanceof ShadowRoot && this.renderRoot.activeElement?.matches('[part="remove"]');
    this.forgetRemoval();
    if (focused) {
      this.pendingRemove = { id: person.id, index };
      this.stopAwaiting = whenPersonMoves(this.ownerDocument, () => { this.stopAwaiting = undefined; });
    }
    this.emit(REMOVE_EVENT, { id: person.id, name: person.name });
  }

  private navigate(step: -1 | 1): void {
    if (this.full) return;
    this.open = true;
    this.activeId = nextResult(this.currentResults ?? [], (result) => this.refusal(result) !== undefined, this.activeId, step);
    if (this.activeId === undefined) return;
    void this.updateComplete.then(() => {
      this.renderRoot.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    if (!this.editable || this.composing || event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const emptyDraft = event.currentTarget instanceof HTMLInputElement && event.currentTarget.value === '';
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
        const active = this.currentResults?.find(({ id }) => id === this.activeId);
        if (!this.open || !active) return;
        event.preventDefault();
        this.choose(active);
        return;
      }
      case 'Backspace':
      case 'ArrowLeft':
      case 'ArrowRight': {
        // With nothing typed there is no caret to move and nothing to delete, so the key reaches the last chip.
        const back = event.key === 'Backspace' || horizontalArrowStep(this, event.key) === -1;
        const last = this.removeButtons().at(-1);
        // A key held to clear the draft must not run on into the people.
        if (!emptyDraft || !back || !last || (event.key === 'Backspace' && event.repeat)) return;
        event.preventDefault();
        last.focus();
      }
    }
  };

  private onChipKey(event: KeyboardEvent, person: PeoplePickerPerson, index: number): void {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      if (!event.repeat) this.requestRemove(person, index);
      return;
    }
    const step = horizontalArrowStep(this, event.key);
    if (step === null) return;
    event.preventDefault();
    const buttons = this.removeButtons();
    (index + step >= buttons.length ? this.input : buttons[Math.max(0, index + step)])?.focus();
  }

  private feedback(open: boolean): string {
    if (this.full) {
      return this.max === 1
        ? this.t('limit.one', 'Only one person can be added. Remove them to add someone else.')
        : this.t('limit.other', 'You can add up to {max} people. Remove one to add another.', { max: this.max! });
    }
    if (!open) return '';
    if (this.searching) return this.t('searching', 'Searching…');
    const count = this.currentResults?.length;
    if (count === undefined) return '';
    if (count === 0) return this.t('empty', 'No people match.');
    return this.t(count === 1 ? 'count.one' : 'count.other', count === 1 ? '{count} person' : '{count} people', { count });
  }

  private renderChip(person: PeoplePickerPerson, index: number): TemplateResult {
    return html`<li class="chip" part="chip">
      <span class="face" aria-hidden="true"><aui-avatar name=${person.name} image-url=${person.imageUrl ?? nothing} size="sm" state="ready"></aui-avatar></span>
      <span class="chip-name" dir="auto">${person.name}</span>
      <button type="button" class="remove" part="remove" data-id=${person.id} ?disabled=${!this.editable}
        aria-label=${this.t('remove', 'Remove {name}', { name: person.name })}
        @click=${() => { this.requestRemove(person, index); }}
        @keydown=${(event: KeyboardEvent) => { this.onChipKey(event, person, index); }}>${cross}</button>
    </li>`;
  }

  private renderResult(result: PeoplePickerResult, index: number, active: boolean): TemplateResult {
    const refusal = this.refusal(result);
    return html`<li id=${`result-${index}`} class="result" part="option" role="option"
      aria-selected=${String(active)} aria-disabled=${refusal === undefined ? nothing : 'true'}
      @mousedown=${(event: MouseEvent) => { event.preventDefault(); }}
      @click=${() => { this.choose(result); }}>
      <span class="face" aria-hidden="true"><aui-avatar name=${result.name} image-url=${result.imageUrl ?? nothing} size="md" state="ready"></aui-avatar></span>
      <span class="who">
        <span class="name" dir="auto">${result.name}</span>
        ${result.detail ? html`<span class="detail" dir="auto">${result.detail}</span>` : nothing}
      </span>
      ${refusal === undefined ? nothing : html`<span class="reason" dir="auto">${refusal}</span>`}
    </li>`;
  }

  protected override renderReady(): TemplateResult {
    const editable = this.editable;
    const open = this.open && editable && !this.full;
    const results = this.currentResults ?? [];
    const expanded = open && results.length > 0;
    const activeIndex = expanded ? results.findIndex((result) => result.id === this.activeId && this.refusal(result) === undefined) : -1;
    const people = this.people;
    return html`<div class="root" part="root">
      <label part="label" for="query">${this.label}</label>
      <div class="field" part="field" ?data-full=${this.full}>
        ${people.length === 0 ? nothing : html`<ul class="chips" part="chips" aria-label=${this.t('selected', 'Chosen for {label}', { label: this.label ?? '' })}>
          ${repeat(people, (person) => person.id, (person, index) => this.renderChip(person, index))}
        </ul>`}
        <input id="query" part="input" role="combobox" type="text" autocomplete="off" spellcheck="false"
          maxlength=${PEOPLE_QUERY_LIMIT} aria-autocomplete="list" placeholder=${this.placeholder || nothing}
          aria-expanded=${String(expanded)} aria-controls="results" aria-describedby=${this.full ? 'feedback' : nothing}
          aria-activedescendant=${activeIndex === -1 ? nothing : `result-${activeIndex}`}
          .value=${this.composing ? noChange : live(this.query)} ?disabled=${!editable} ?readonly=${this.full}
          @focus=${this.openResults} @click=${this.openResults} @blur=${this.closeResults}
          @input=${this.edit} @compositionstart=${this.startComposition}
          @compositionend=${this.finishComposition} @keydown=${this.onKey}>
      </div>
      <ul id="results" part="list" role="listbox" aria-label=${this.label ?? ''} aria-busy=${this.searching ? 'true' : nothing} ?hidden=${!expanded}>
        ${results.map((result, index) => this.renderResult(result, index, activeIndex === index))}
      </ul>
      <p id="feedback" class="feedback" part="feedback" role="status">${this.feedback(open)}</p>
    </div>`;
  }
}

export const PeoplePickerEntry = defineComponent({
  name: 'PeoplePicker',
  tagName: 'aui-people-picker',
  description:
    'Search a host-provided directory and choose one or several people, shown as removable chips before the input. ' +
    'The host performs every search: answer each query event by passing results with the same requestId as resultsRequestId, or the answer is ignored as stale. ' +
    'It is host-controlled: choosing a result and removing a chip are requests, and the chips change only when you pass selected back.',
  whenToUse: 'A person picks people out of a directory too large to list: reviewers, assignees, attendees, who to share with.',
  doNotUse: 'Do not use it for choices that are not people, or when every candidate fits on screen and can simply be ticked.',
  alternatives: ['Combobox', 'ItemSelector', 'Select'],
  props: z.object({
    label: limitedText().trim().min(1).max(160).describe('Visible name of the picker, such as "Reviewers".'),
    selected: selectedSchema.optional().describe('The people chosen so far, in order. Set it after you accept an add or remove request. Ids must be unique.'),
    results: resultsSchema.optional().describe('People matching the request named by resultsRequestId. Give disabledReason to show someone who cannot be added. Ids must be unique.'),
    resultsRequestId: requestIdSchema.optional().describe('The requestId from the query event that results answers. Use 0 for results offered before anything is typed.'),
    multiple: z.boolean().optional().describe('Whether more than one person may be chosen. Defaults to true. When false, choosing asks to replace the current person.'),
    max: maxPeopleSchema.optional().describe('The most people allowed. Once reached, the input stops searching and says why.'),
    placeholder: limitedText().max(120).optional().describe('Hint shown in the empty input, e.g. "Search by name or email".'),
    busy: z.boolean().optional().describe('Whether the host is still searching. The picker says "Searching" until results arrive.'),
    disabled: z.boolean().optional().describe('Whether the host prevents searching, adding and removing.'),
    state: z.enum(SURFACE_STATES).describe('Designed state of the control, independent of any one search. Loading and streaming keep the field box; offline keeps the chosen people visible but inert.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'selected', kind: 'json' }, { name: 'results', kind: 'json' },
    { name: 'resultsRequestId', kind: 'number' }, { name: 'multiple', kind: 'boolean' }, { name: 'max', kind: 'number' },
    { name: 'placeholder', kind: 'string' }, { name: 'busy', kind: 'boolean' }, { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    QueryChanged: {
      browserName: QUERY_EVENT,
      description: 'Request people matching the text entered. The host performs the search and echoes requestId as resultsRequestId.',
      detail: z.object({
        query: z.string().describe('Current draft text. Empty after an accepted choice clears the input.'),
        requestId: requestIdSchema.describe('Request identifier to echo as resultsRequestId.'),
      }),
    },
    AddRequested: {
      browserName: ADD_EVENT,
      description: 'Request that the host add one person from the results. Pass them back in selected to accept.',
      detail: z.object({
        id: z.string().describe('Opaque directory key of the requested person.'),
        name: z.string().describe('The name that appeared in the list.'),
      }),
    },
    RemoveRequested: {
      browserName: REMOVE_EVENT,
      description: 'Request that the host remove one chosen person. Pass selected back without them to accept.',
      detail: z.object({
        id: z.string().describe('Opaque directory key of the person to remove.'),
        name: z.string().describe('The name on the chip.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'field', 'chips', 'chip', 'remove', 'input', 'list', 'option', 'feedback', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Reviewers', placeholder: 'Search by name or email', multiple: true, max: 5, busy: false, disabled: false, state: 'ready',
      selected: [{ id: 'u-maria', name: 'Maria Santos', detail: 'maria.santos@example.com' }],
      resultsRequestId: 0,
      results: [
        { id: 'u-marcus', name: 'Marcus Wright', detail: 'Design lead' },
        { id: 'u-mei', name: 'Mei Tanaka', detail: 'mei.tanaka@example.com' },
        { id: 'u-omar', name: 'Omar Haddad', detail: 'Finance', disabledReason: 'On leave until Monday' },
      ],
    },
  },
  render: ({ props, dispatch }) => html`<aui-people-picker
    .label=${props.label} .selected=${props.selected ?? []} .results=${props.results}
    .resultsRequestId=${props.resultsRequestId ?? 0} .multiple=${props.multiple ?? true} .max=${props.max}
    .placeholder=${props.placeholder ?? ''} .busy=${props.busy ?? false} .disabled=${props.disabled ?? false}
    .state=${props.state}
    @aui-people-picker-query-changed=${(event: CustomEvent<{ query: string; requestId: number }>) => dispatch?.(event.detail)}
    @aui-people-picker-add-requested=${(event: CustomEvent<{ id: string; name: string }>) => dispatch?.(event.detail)}
    @aui-people-picker-remove-requested=${(event: CustomEvent<{ id: string; name: string }>) => dispatch?.(event.detail)}
  ></aui-people-picker>`,
});

registerComponent(PeoplePickerEntry);
