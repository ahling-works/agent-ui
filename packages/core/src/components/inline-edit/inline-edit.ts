import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './inline-edit.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this value ready' },
  streaming: {
    title: 'This value is still arriving',
    detail: 'It can be edited once it is complete.',
  },
  empty: {
    title: 'Nothing to edit here',
    detail: 'No value is attached to this place.',
    action: 'Choose something to edit',
  },
  error: {
    title: 'Could not show this value',
    detail: 'It arrived without a name, or it is too long to edit in place.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last saved value',
    detail: 'Changes cannot be saved until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Editable value' },
} as const satisfies SurfaceStateCopy;

/** The longest value this element shows or edits. One line of text, not a document. */
export const INLINE_EDIT_VALUE_LIMIT = 500;

export type InlineEditCommitReason = 'enter' | 'blur';

type Validation = '' | 'required' | 'tooLong';

/**
 * One short value, shown as text and edited where it sits.
 *
 * ### What is the host's and what is this element's
 *
 * `value` is the host's and this element never writes it. What a person types
 * is a draft held here and nowhere else; committing reports the draft beside
 * the value it would replace, and the text on screen stays the host's `value`
 * until the host changes it. Whether the editor is open is this element's own
 * view state, like focus, with one exception: `errorMessage` holds it open,
 * because a rejection that closed the editor would throw away the words it is
 * about.
 *
 * ### Commit and cancel
 *
 * The conventions are TextInput's (`docs/components/text-input.md`): Enter
 * commits, Escape cancels, and leaving the input commits, because that is what
 * a native change does and what a person who tabbed away expects of a rename.
 * A commit that would change nothing reports nothing. Composition keys are
 * left to the input method.
 *
 * ### When the host changes something mid-edit
 *
 * An editor nobody has typed in follows `value`, and leaving it reports
 * nothing. Once there are typed words, they stay and `value` waits behind them.
 * Leaving while `busy` commits when `busy` clears, unless the person came back.
 * An editor closed by `readOnly` or by leaving `ready` keeps its typed words
 * and reopens on them, without reporting anything, once editing is possible.
 *
 * ### One tab stop
 *
 * The value is text, so it can be selected and copied; the edit button beside
 * it is the single stop that opens the editor, and F2 on it does the same. A
 * `busy` or arriving control keeps that stop and drops the press, for the
 * reason Button gives: disabling it would move focus away mid-wait.
 */
@customElement('aui-inline-edit')
export class InlineEdit extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What this value is, e.g. "Project name". The accessible name of the editor. */
  @property({ type: String }) accessor label = '';

  /** The accepted value. Host-owned; this element never changes it. */
  @property({ type: String }) accessor value = '';

  /** Shown in place of an empty value, and inside the empty editor. */
  @property({ type: String }) accessor placeholder = '';

  /** The longest value accepted, in characters. 0 leaves it unlimited. */
  @property({ type: Number }) accessor maxlength = 0;

  /** Whether an empty or whitespace-only value is refused. */
  @property({ type: Boolean }) accessor required = false;

  /** Whether the value can be read and copied but not changed. */
  @property({ type: Boolean, attribute: 'readonly', reflect: true }) accessor readOnly = false;

  /** Whether the host is saving. Editing is blocked until it clears. */
  @property({ type: Boolean, reflect: true }) accessor busy = false;

  /** Why the host refused the last commit. Keeps the editor open while set. */
  @property({ type: String, attribute: 'error-message' }) accessor errorMessage = '';

  @state() private accessor editing = false;
  @state() private accessor draft = '';
  @state() private accessor validation: Validation = '';

  /** The host value the draft started from. A draft equal to it is not an edit. */
  private base = '';
  /** An edit with typed words, closed because the surface could not be edited. */
  private held: { readonly focused: boolean } | null = null;
  private leftWhileBusy = false;
  /** The person withdrew the refused edit, so its message no longer holds the editor open. */
  @state() private accessor withdrawn = false;

  private composing = false;
  private focusAfterUpdate: 'input' | 'caret' | 'button' | null = null;
  private wasOpen = false;

  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    if (typeof this.value !== 'string' || this.value.length > INLINE_EDIT_VALUE_LIMIT) return 'error';
    return this.requireNonBlank(kind, String(this.label ?? ''));
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /** Whether a person may start, change or finish an edit right now. */
  private get canEdit(): boolean {
    return this.state === 'ready' && this.stateKind === 'ready' && !this.readOnly && !this.busy;
  }

  private get hostError(): string {
    return typeof this.errorMessage === 'string' && !this.withdrawn ? this.errorMessage.trim() : '';
  }

  private get editorOpen(): boolean {
    return this.state === 'ready' && !this.readOnly && (this.editing || this.hostError !== '');
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('errorMessage')) this.withdrawn = false;
    if (changed.has('value')) this.followValue();
    this.holdOrResume();
    if (!this.editorOpen) this.composing = false;
    this.keepFocusAcrossSwap();
  }

  /**
   * A value the host changed while nobody was typing replaces the draft, so a
   * later rejection reopens on the accepted text rather than on stale words.
   * A value put back to what the draft started from is a rollback: the draft
   * is what the rejection is about, and stays.
   */
  private followValue(): void {
    const value = typeof this.value === 'string' ? this.value : '';
    const typed = this.draft !== this.base;
    // The host showing the person's own words has not settled them yet: it may still roll back.
    if (this.composing || value === this.draft || (typed && (this.editing || this.held !== null || value === this.base))) return;
    this.draft = value;
    this.base = value;
    // The untouched text was selected to be typed over; its replacement is too.
    if (this.editing && this.shadowRoot?.activeElement) this.focusAfterUpdate = 'input';
  }

  /** Close an edit the surface can no longer take, and reopen it on its typed words when it can. */
  private holdOrResume(): void {
    const open = !this.readOnly && this.state === 'ready';
    const focused = Boolean(this.shadowRoot?.activeElement);
    if (this.editing && !open) {
      this.editing = false;
      this.leftWhileBusy = false;
      if (this.draft !== this.base) this.held = { focused };
    } else if (this.held !== null && open) {
      const { activeElement, body } = this.ownerDocument;
      const nowhere = activeElement === null || activeElement === body;
      const { focused: wasFocused } = this.held;
      this.held = null;
      // The host took the words meanwhile, so there is nothing left to edit.
      const accepted = this.draft === this.value;
      if (focused || (wasFocused && nowhere)) this.focusAfterUpdate = accepted ? 'button' : 'caret';
      this.editing = !accepted;
    }
  }

  /**
   * Opening and closing replace the focused control with another. When the
   * host causes the swap (a refusal reopens the editor, an acceptance closes
   * it) and focus was on the control being removed, it moves to the one that
   * takes its place instead of falling to the document. Focus that is
   * elsewhere is never pulled back.
   */
  private keepFocusAcrossSwap(): void {
    const open = this.editorOpen;
    const swapped = open !== this.wasOpen;
    this.wasOpen = open;
    if (!swapped || this.focusAfterUpdate !== null || !this.shadowRoot?.activeElement) return;
    this.focusAfterUpdate = open ? 'caret' : 'button';
  }

  protected override updated(): void {
    if (this.leftWhileBusy && !this.busy) {
      this.leftWhileBusy = false;
      if (this.editing) this.commit('blur');
    }
    const target = this.focusAfterUpdate;
    this.focusAfterUpdate = null;
    if (target === 'input' || target === 'caret') {
      const input = this.inputElement;
      input?.focus();
      // A fresh edit selects the value to replace it; a refused one keeps the
      // caret where the person left it.
      if (target === 'input') input?.select();
    } else if (target === 'button' && !this.editorOpen) {
      // Only when the editor really closed: a host that answered the commit
      // with an errorMessage kept it open, and focus is already in it.
      this.renderRoot.querySelector<HTMLButtonElement>('.edit')?.focus();
    }
  }

  private get inputElement(): HTMLInputElement | null {
    return this.renderRoot.querySelector<HTMLInputElement>('.input');
  }

  /** Focus the editor when it is open, otherwise the edit button. */
  override focus(options?: FocusOptions): void {
    const target = this.renderRoot.querySelector<HTMLElement>('.input, .edit');
    if (target) target.focus(options);
    else super.focus(options);
  }

  private message(id: string, fallback: string, values?: Record<string, string | number>): string {
    return formatMessage(getLocaleContext(this), `inlineEdit.${id}`, fallback, values);
  }

  /**
   * The same words the kit's schemas use for the same refusals
   * (`validation-messages.ts`), so a person and a model read one vocabulary.
   */
  private get validationMessage(): string {
    if (this.validation === 'required') return this.message('validation.required', 'Required');
    if (this.validation === 'tooLong') {
      return this.message('validation.tooLong', 'String must contain at most {maximum} character(s)', {
        maximum: this.maxlength,
      });
    }
    return '';
  }

  private startEditing(): void {
    if (!this.canEdit) return;
    this.draft = this.value;
    this.base = this.value;
    this.validation = '';
    this.editing = true;
    this.focusAfterUpdate = 'input';
  }

  private validate(draft: string): Validation {
    if (this.required && draft.trim() === '') return 'required';
    if (this.maxlength > 0 && draft.length > this.maxlength) return 'tooLong';
    return '';
  }

  private commit(reason: InlineEditCommitReason): void {
    if (!this.canEdit) return;
    const draft = this.draft;
    // Unchanged comes first: a person who opened the editor and left it as it
    // was has asked for nothing, even where the untouched value would not pass.
    // So has one whose value the host replaced while the draft stayed as it was.
    const unchanged = draft === this.value || draft === this.base;
    this.validation = unchanged ? '' : this.validate(draft);
    if (this.validation !== '') {
      this.editing = true;
      return;
    }
    this.editing = false;
    if (reason === 'enter') this.focusAfterUpdate = 'button';
    if (unchanged) {
      this.draft = this.value;
      this.base = this.value;
      this.withdrawn = true;
      return;
    }
    this.withdrawn = false;
    this.dispatchEvent(
      new CustomEvent('aui-inline-edit-commit-requested', {
        detail: { value: draft, previousValue: this.value, reason },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private cancel(): void {
    // Withdrawing an open edit asks the host for nothing, so a save in progress does not hold it up.
    if (!this.canEdit && !(this.busy && this.editing)) return;
    const draft = this.draft;
    this.editing = false;
    this.validation = '';
    this.draft = this.value;
    this.base = this.value;
    this.focusAfterUpdate = 'button';
    this.dispatchEvent(
      new CustomEvent('aui-inline-edit-cancel-requested', {
        detail: { value: draft, reason: 'escape' },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private onInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!this.canEdit) return;
    this.draft = input.value;
    this.validation = '';
    // Typing after a rejection is a new edit, so leaving the input commits it.
    // It starts from the value on show, which may be the refused words.
    if (!this.editing) this.base = this.value;
    this.editing = true;
  }

  private onEditorKeydown(event: KeyboardEvent): void {
    if (this.composing || event.isComposing || event.keyCode === 229) return;
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    // Neither key reaches the form or the dialog around this editor: Enter is
    // this edit's commit and Escape is this edit's cancel, and nothing more.
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (event.key === 'Enter') this.commit('enter');
    else this.cancel();
  }

  /** Leaving commits an edit in progress; a commit already handled is not repeated. */
  private onBlur(): void {
    if (!this.editing || this.composing) return;
    if (this.busy) this.leftWhileBusy = true;
    else this.commit('blur');
  }

  private onReadingKeydown(event: KeyboardEvent): void {
    if (event.key !== 'F2' || event.repeat) return;
    event.preventDefault();
    this.startEditing();
  }

  private renderStatus(): TemplateResult {
    // Always in the tree and filled only while saving: a live region announces
    // a change to its text, not its own arrival.
    return html`<span class="status" part="status" role="status"
      >${this.busy ? this.message('saving', 'Saving') : nothing}</span
    >`;
  }

  private renderEditor(): TemplateResult {
    const message = this.validationMessage || this.hostError;
    return html`
      <div class="root" part="root" data-editing aria-busy=${this.busy ? 'true' : nothing}>
        <input
          class="input"
          type="text"
          .value=${live(this.draft)}
          aria-label=${this.label}
          aria-required=${this.required ? 'true' : nothing}
          aria-invalid=${message === '' ? nothing : 'true'}
          aria-describedby=${message === '' ? nothing : 'inline-edit-message'}
          placeholder=${this.placeholder || nothing}
          maxlength=${this.maxlength > 0 ? this.maxlength : nothing}
          autocomplete="off"
          enterkeyhint="done"
          dir="auto"
          ?readonly=${this.busy}
          @input=${(event: Event) => this.onInput(event)}
          @keydown=${(event: KeyboardEvent) => this.onEditorKeydown(event)}
          @blur=${() => this.onBlur()}
          @focus=${() => { this.leftWhileBusy = false; }}
          @compositionstart=${() => { this.composing = true; }}
          @compositionend=${() => { this.composing = false; }}
        />
        ${this.renderStatus()}
        <span id="inline-edit-message" class="message" role="alert">${message}</span>
      </div>
    `;
  }

  private renderReading(): TemplateResult {
    const blocked = !this.canEdit;
    const shown = this.value || this.placeholder || this.message('unset', 'Not set');
    return html`
      <div
        class="root"
        part="root"
        role="group"
        aria-label=${this.label}
        aria-busy=${this.busy || this.stateKind === 'streaming' ? 'true' : nothing}
        @keydown=${(event: KeyboardEvent) => this.onReadingKeydown(event)}
      >
        <span class="value" part="value" dir="auto" ?data-unset=${this.value === ''}>${shown}</span>
        ${this.renderStatus()}
        ${this.readOnly
          ? nothing
          : html`<button
              class="edit"
              part="edit-button"
              type="button"
              aria-label=${this.message('edit', 'Edit {label}', { label: this.label })}
              aria-disabled=${blocked ? 'true' : nothing}
              @click=${() => this.startEditing()}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />
              </svg>
            </button>`}
      </div>
    `;
  }

  /** One line and the button beside it: the shape this draws when ready. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.editorOpen ? this.renderEditor() : this.renderReading();
  }
}

export const InlineEditEntry = defineComponent({
  name: 'InlineEdit',
  tagName: 'aui-inline-edit',
  description:
    'Show one short value as text that a person can edit in place: a title to rename, a label to change. ' +
    'The value is read-only text beside an edit button; activating the button, or pressing F2 on it, swaps ' +
    'the text for an input holding the value. Enter commits, Escape cancels, and leaving the input commits. ' +
    'CommitRequested carries value and previousValue and is a request, not a saved change: keep showing the ' +
    'accepted text by setting value yourself, set busy while saving, and set errorMessage to refuse the edit ' +
    'and keep the editor open on what was typed. Clear errorMessage when the edit is accepted or cancelled. ' +
    'An unchanged commit reports nothing, and with required an empty one shows "Required" instead of ' +
    'reporting. Give label the name of the value, not an instruction: it names the editor and the button ' +
    '("Edit Project name"). Use readOnly when the value may be read but not changed.',
  whenToUse:
    'One short value sits in a heading, a row or a card and the person should be able to rename it without ' +
    'opening a form.',
  doNotUse:
    'The value is part of a form that is submitted together (use TextInput in a Field), it runs to several ' +
    'lines (use Textarea), or it is one of a fixed set of choices (use Select).',
  alternatives: ['TextInput', 'Textarea', 'RecordHeader'],
  props: z.object({
    label: limitedText()
      .max(120)
      .describe('What this value is, e.g. "Project name". The accessible name of the editor and of "Edit <label>".'),
    value: limitedText()
      .max(INLINE_EDIT_VALUE_LIMIT)
      .describe('The accepted value, at most 500 characters. Host-owned: it changes only when the host sets it.'),
    placeholder: limitedText()
      .max(120)
      .optional()
      .describe('Shown in place of an empty value and inside the empty editor, e.g. "Untitled project".'),
    maxlength: wholeNumber()
      .nonnegative()
      .max(INLINE_EDIT_VALUE_LIMIT)
      .optional()
      .describe('The longest value accepted, in characters. Use 0 to leave it unlimited. Defaults to 0.'),
    required: z
      .boolean()
      .optional()
      .describe('Whether an empty or whitespace-only value is refused with "Required" instead of reported.'),
    readOnly: z
      .boolean()
      .optional()
      .describe('Whether the value can be read and copied but not edited. The edit button is not drawn.'),
    busy: z
      .boolean()
      .optional()
      .describe('Whether the host is saving. Shows "Saving" and blocks editing until it is false again.'),
    errorMessage: limitedText()
      .max(300)
      .optional()
      .describe(
        'Why the host refused the last commit, e.g. "A project with this name already exists." Keeps the ' +
          'editor open and is announced with the input. Clear it once the edit is accepted or cancelled.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the value can be shown and edited.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'value', kind: 'string' },
    { name: 'placeholder', kind: 'string' },
    { name: 'maxlength', kind: 'number' },
    { name: 'required', kind: 'boolean' },
    { name: 'readOnly', kind: 'boolean' },
    { name: 'busy', kind: 'boolean' },
    { name: 'errorMessage', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    CommitRequested: {
      browserName: 'aui-inline-edit-commit-requested',
      description:
        'Request that the host accept an edited value, on Enter or on leaving the input. A request is not a ' +
        'saved value; an unchanged or invalid draft is not reported.',
      detail: z.object({
        value: z.string().describe('The text the person proposes.'),
        previousValue: z.string().describe('The host value the proposal would replace.'),
        reason: z.enum(['enter', 'blur']).describe('An explicit Enter key, or focus leaving the input.'),
      }),
    },
    CancelRequested: {
      browserName: 'aui-inline-edit-cancel-requested',
      description:
        'Report that the person abandoned an edit with Escape. The editor has closed on the host value; ' +
        'clear errorMessage if one was set.',
      detail: z.object({
        value: z.string().describe('The draft text that was abandoned.'),
        reason: z.literal('escape').describe('An explicit Escape key outside IME composition.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'value', 'status', 'edit-button', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Project name',
      value: 'Q3 renewal review',
      placeholder: 'Untitled project',
      maxlength: 80,
      required: true,
      readOnly: false,
      busy: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-inline-edit
      label=${String(props.label ?? '')}
      .value=${props.value ?? ''}
      placeholder=${String(props.placeholder ?? '')}
      .maxlength=${Number(props.maxlength ?? 0)}
      ?required=${props.required === true}
      ?readonly=${props.readOnly === true}
      ?busy=${props.busy === true}
      error-message=${String(props.errorMessage ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-inline-edit-commit-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-inline-edit-cancel-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-inline-edit>
  `,
});

registerComponent(InlineEditEntry);
