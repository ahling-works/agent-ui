import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { FormAssociation } from '../../form-association.js';
import styles from './text-input.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this text box ready' },
  streaming: {
    title: 'The current text is still arriving',
    detail: 'What is already written here is not known yet.',
  },
  empty: {
    title: 'Nothing to type here',
    detail: 'This box has no question attached to it.',
    action: 'Ask a different question',
  },
  error: {
    title: 'Could not show this text box',
    detail: 'It arrived with nothing to name what belongs in it.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this text was saved',
    detail: 'Your answer may not be saved. Reconnect to check its status.',
    action: 'Reconnect',
  },
  ready: { title: 'Text' },
} as const satisfies SurfaceStateCopy;

/** Native input modes that preserve this component's one-line text contract. */
export const TEXT_INPUT_TYPES = ['text', 'search', 'email', 'tel', 'url', 'password'] as const;
export type TextInputType = (typeof TEXT_INPUT_TYPES)[number];

/** What a form says when this box is required and nobody typed in it. */
const REQUIRED_MESSAGE = 'This box needs an answer before the form can be sent.';
const INPUT_ID = /^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,127}$/;
const DESCRIPTION_IDS = /^(?:[A-Za-z0-9_][A-Za-z0-9_.:-]{0,127})(?: [A-Za-z0-9_][A-Za-z0-9_.:-]{0,127}){0,15}$/;
const AUTOCOMPLETE = /^[A-Za-z0-9 -]{0,256}$/;

/**
 * One line of editable text. Designed to sit in the default slot of a
 * `aui-field`, which supplies the visible label, the hint and the error.
 *
 * ### Why it carries its own `label` even inside a Field
 *
 * A control's accessible name has to be resolvable from the control itself. A
 * Field's label is rendered in the FIELD's shadow root, and neither
 * `aria-labelledby` nor an implicit `<label>` wrapper crosses a shadow
 * boundary — IDREFs resolve within one tree, and a label's labelled control is
 * found among its DOM descendants, which slotted content never is. So a text
 * box that leaned on its wrapper for a name would have no name at all. It
 * carries one. Give it the same words as the Field's label.
 *
 * ### Why the addon ends are slots, and why the border moved
 *
 * Five of the blocks this library has to serve are search fields: an icon at
 * the leading end, sometimes a shortcut hint or a clear control at the
 * trailing one. Those affordances are the host's — its own icon set, its own
 * clear control — so they are projected rather than propped.
 *
 * That forced one change to what was already here. The edge, fill and padding
 * moved from the input to the container, and the input inside is now drawn
 * with none of its own; anything else puts the projected icon OUTSIDE the box
 * it belongs to. The states the input owns moved with them, lifted to the
 * container with `:has()`, so hover, focus, invalid, read-only and disabled
 * describe the whole object rather than the text node in the middle of it.
 *
 * Reports what was typed; it never acts on it. There is no submit here and no
 * transport (P1) — the host decides what a new value means.
 *
 * ### In a form
 *
 * Form-associated: inside a `<form>` it submits its text under its `name`
 * attribute, and `required` on the host makes an empty box `valueMissing`.
 * See `docs/components/using-components.md`.
 */
@customElement('aui-text-input')
export class TextInput extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** This element carries its own value in a form. See `form-association.ts`. */
  static readonly formAssociated = true;

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  private readonly form = new FormAssociation(this, {
    formValue: () => String(this.value ?? ''),
    empty: () => String(this.value ?? '').trim() === '',
    message: () => REQUIRED_MESSAGE,
    snapshot: () => this.value,
    adopt: (value) => {
      this.value = typeof value === 'string' ? value : '';
    },
  });

  /** The text currently in the box. */
  @property({ type: String }) accessor value = '';

  /** The control's accessible name. Match the wrapping Field's label. */
  @property({ type: String }) accessor label = '';

  /** ID of the native input. The host element's id remains independent. */
  @property({ type: String, attribute: 'input-id' }) accessor inputId = '';

  /** Space-separated description IDs in this host's tree, linked to the native input. */
  @property({ type: String, attribute: 'described-by' }) accessor describedBy = '';

  /** Native autocomplete tokens, for example off, name or section-profile given-name. */
  @property({ type: String }) accessor autocomplete = '';

  /** Whether the browser may check spelling on the native input. */
  @property({ type: Boolean, reflect: true, converter: {
    fromAttribute: (value: string | null) => value !== 'false',
    toAttribute: (value: boolean) => String(value),
  } }) override accessor spellcheck = true;

  private composing = false;
  private completionHandled = false;
  private descriptionObserver: MutationObserver | undefined;
  private descriptionRoot: Document | ShadowRoot | undefined;

  /** The native one-line text semantics. Unsupported modes fall back to text. */
  @property({ type: String, reflect: true }) accessor type: TextInputType = 'text';

  /** An example of the shape of a valid answer. Never a substitute for the label. */
  @property({ type: String }) accessor placeholder = '';

  /** Whether the box is out of action entirely — not focusable, not editable. */
  @property({ type: Boolean }) accessor disabled = false;

  /** Whether the value can be read and copied but not changed. */
  @property({ type: Boolean, attribute: 'readonly' }) accessor readOnly = false;

  /** Whether the current value has been rejected. Announced as aria-invalid. */
  @property({ type: Boolean }) accessor invalid = false;

  /** The longest value accepted, in characters. 0 leaves it unlimited. */
  @property({ type: Number }) accessor maxlength = 0;

  /** How the box separates itself from the surface behind it. */
  @property({ type: String, reflect: true }) accessor variant: 'default' | 'filled' = 'default';

  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.label.trim() === '' ? 'error' : kind;
  }

  protected override willUpdate(): void {
    if (!TEXT_INPUT_TYPES.includes(this.type)) this.type = 'text';
    if (typeof this.inputId !== 'string' || (this.inputId !== '' && !INPUT_ID.test(this.inputId))) this.inputId = '';
    if (typeof this.describedBy !== 'string' || (this.describedBy !== '' && !DESCRIPTION_IDS.test(this.describedBy))) this.describedBy = '';
    if (typeof this.autocomplete !== 'string' || !AUTOCOMPLETE.test(this.autocomplete)) this.autocomplete = '';
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.composing = false;
    this.completionHandled = false;
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.descriptionObserver?.disconnect();
    this.descriptionObserver = undefined;
    this.descriptionRoot = undefined;
    super.disconnectedCallback();
  }

  protected override updated(): void {
    const root = this.getRootNode();
    const target = this.describedBy && (root instanceof Document || root instanceof ShadowRoot) ? root : undefined;
    if (target !== this.descriptionRoot) {
      this.descriptionObserver?.disconnect();
      this.descriptionRoot = target;
      this.descriptionObserver = target ? new MutationObserver(() => this.linkDescriptions()) : undefined;
      // Only while an ID relationship is requested. Late validation notices and
      // replaced host nodes must remain associated, without inspecting markup.
      if (target) this.descriptionObserver!.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ['id'] });
    }
    this.linkDescriptions();
  }

  private linkDescriptions(): void {
    const input = this.renderRoot.querySelector<HTMLInputElement>('input');
    if (!input || !('ariaDescribedByElements' in input)) return;
    const elements = this.describedBy.split(' ').flatMap((id) => {
      const element = this.descriptionRoot?.getElementById(id);
      return element ? [element] : [];
    });
    const current = input.ariaDescribedByElements ?? [];
    if (current.length !== elements.length || elements.some((element, index) => element !== current[index])) {
      // IDREF attributes cannot cross the shadow boundary. Element reflection
      // may point outward to the host's tree and preserves the actual AT link.
      input.ariaDescribedByElements = elements;
    }
  }

  /** The browser resets this box to the text it was first rendered with. */
  formResetCallback(): void {
    this.form.reset();
  }

  /** A disabled fieldset or form disables the box with it. */
  formDisabledCallback(disabled: boolean): void {
    this.form.disabledChanged(disabled);
  }

  /** Session restore and back/forward hand the last submitted text back. */
  formStateRestoreCallback(state: string | File | FormData): void {
    this.form.restore(state);
  }

  private onInput(event: Event): void {
    // Read from the event's own target rather than a query: the element that
    // fired is the element that changed, and a stale query result is how a
    // second input in a future variant would report the first one's text.
    const input = event.target as HTMLInputElement;
    if (!this.canEdit(input)) return;
    this.completionHandled = false;
    this.value = input.value;
    this.dispatchEvent(
      new CustomEvent('aui-input-changed', {
        detail: { value: this.value },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** Focus the native control so wrapper and Blazor focus calls cross the shadow boundary. */
  override focus(options?: FocusOptions): void {
    this.shadowRoot?.querySelector<HTMLInputElement>('.input')?.focus(options);
  }

  private canEdit(input: HTMLInputElement): boolean {
    return this.stateKind === 'ready' && !this.disabled && !this.readOnly && !input.disabled;
  }

  private onChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!this.canEdit(input) || this.composing || this.completionHandled) return;
    this.requestCompletion(input, 'change');
  }

  private onKeydown(event: KeyboardEvent): void {
    const input = event.target as HTMLInputElement;
    if (!this.canEdit(input) || this.composing || event.isComposing || event.keyCode === 229) return;
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    // Request an edit decision, never implicit form submission or search clear.
    event.preventDefault();
    if (event.repeat) return;
    this.requestCompletion(input, event.key === 'Enter' ? 'enter' : 'escape');
  }

  private requestCompletion(input: HTMLInputElement, reason: 'change' | 'enter' | 'escape'): void {
    this.completionHandled = true;
    this.dispatchEvent(new CustomEvent(reason === 'escape' ? 'aui-input-cancel-requested' : 'aui-input-commit-requested', {
      detail: { value: input.value, reason },
      bubbles: true,
      composed: true,
    }));
  }

  private renderControl(transient: 'loading' | 'streaming' | null = null): TemplateResult {
    // `.value` is a PROPERTY binding, not an attribute: the value attribute is
    // only the input's default, so binding it would let the box drift from the
    // value the host set the moment anybody typed.
    //
    // Both addon ends render every time, empty slot and all: a consumer's
    // `::part(leading)` selector must not start matching only once somebody
    // happens to project a child into it.
    return html`
      <div
        class="root"
        part="root"
        ?data-transient=${transient !== null}
        aria-busy=${transient !== null ? 'true' : nothing}
      >
        <span
          class="leading"
          part="leading"
          ?inert=${transient !== null}
          aria-hidden=${transient !== null ? 'true' : nothing}
        ><slot name="leading"></slot></span>
        <input
          class="input"
          part="input"
          .type=${this.type}
          .value=${live(this.value)}
          id=${this.inputId || nothing}
          aria-label=${this.label}
          autocomplete=${this.autocomplete || nothing}
          .spellcheck=${this.spellcheck}
          aria-invalid=${this.invalid ? 'true' : nothing}
          placeholder=${this.placeholder || nothing}
          maxlength=${this.maxlength > 0 ? this.maxlength : nothing}
          ?disabled=${this.disabled || transient !== null}
          aria-hidden=${transient !== null ? 'true' : nothing}
          ?readonly=${this.readOnly}
          @input=${(event: Event) => this.onInput(event)}
          @change=${(event: Event) => this.onChange(event)}
          @keydown=${(event: KeyboardEvent) => this.onKeydown(event)}
          @compositionstart=${() => { this.composing = true; }}
          @compositionend=${() => { this.composing = false; }}
        />
        <span
          class="trailing"
          part="trailing"
          ?inert=${transient !== null}
          aria-hidden=${transient !== null ? 'true' : nothing}
        ><slot name="trailing"></slot></span>
        ${transient !== null ? this.renderStateBlock(transient) : nothing}
      </div>
    `;
  }

  /**
   * One line, because this box holds one line.
   *
   * The block is drawn INSIDE the box it stands for (`text-input.css` pins it
   * over `.root`), so the silhouette has a 40px-tall control to live in and
   * the default three lines would spill out of it. A single bar is also the
   * honest shape: what is arriving is one run of text.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderControl();
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (kind === 'loading' || kind === 'streaming') {
      return this.renderSurface(this.renderControl(kind));
    }
    return super.render();
  }
}

export const TextInputEntry = defineComponent({
  name: 'TextInput',
  tagName: 'aui-text-input',
  description:
    'Take one line of text from a person. Put it in the default slot of a Field, which ' +
    'supplies the visible label, hint and error, and give this control the same words as ' +
    'that label — a control has to carry its own accessible name. It reports each change ' +
    'through InputChanged for live search. Use CommitRequested for inline rename or other ' +
    'edits that need native change/blur or Enter, and CancelRequested for Escape. Requests ' +
    'carry value and reason; they do not accept, save or revert host state. Ignore commit ' +
    'requests until the host validates the draft. InputId, DescribedBy, Autocomplete and ' +
    'Spellcheck target the actual input; description IDs must belong to the host tree. ' +
    'Use readOnly for a value worth showing and copying but not changing. Put ' +
    'an icon, a unit or a clear control in the "leading" or "trailing" slot and it sits ' +
    'inside the box rather than beside it; reach for variant "filled" on a search field in ' +
    'chrome that is already busy, where the fill alone is affordance enough. ' +
    'Form-associated: inside a form it submits its text under the element name attribute, ' +
    'and required on the element makes an empty box valueMissing.',
  props: z.object({
    value: z.string().describe('The text currently in the box.'),
    label: z
      .string()
      .describe(
        'The control"s accessible name, e.g. "Work email". Give it the same words as the wrapping Field"s label.',
      ),
    inputId: limitedText().max(128).refine((value) => value === '' || INPUT_ID.test(value)).optional()
      .describe('ID of the inner native input, independent of the custom element id. Use a bounded ASCII identifier; omitted leaves the native id unset.'),
    describedBy: limitedText().max(2063).refine((value) => value === '' || DESCRIPTION_IDS.test(value)).optional()
      .describe('Up to 16 space-separated description IDs in the custom element host tree. Element reflection links them to the inner input, including notices inserted later. Other components\' private shadow content is not reachable.'),
    autocomplete: limitedText().max(256).regex(AUTOCOMPLETE).optional()
      .describe('Native autocomplete token string, for example "off", "name" or "section-profile given-name". Letters, digits, spaces and hyphens only; omitted leaves browser policy unchanged.'),
    spellcheck: z.boolean().optional()
      .describe('Whether the browser may check spelling on the inner input. Defaults to true; set false for identifiers and deterministic previews.'),
    type: z
      .enum(TEXT_INPUT_TYPES)
      .optional()
      .describe(
        'Native one-line text semantics: "text", "search", "email", "tel", "url" or "password". ' +
          'Defaults to "text"; executable, file-picker and hidden input types are not accepted.',
      ),
    placeholder: z
      .string()
      .optional()
      .describe('An example of a valid answer, e.g. "name@company.com". Never a substitute for the label.'),
    disabled: z
      .boolean()
      .optional()
      .describe('Whether the box is out of action entirely — not focusable and not editable.'),
    readOnly: z
      .boolean()
      .optional()
      .describe('Whether the value can be read and copied but not changed.'),
    invalid: z
      .boolean()
      .optional()
      .describe('Whether the current value has been rejected. Put the reason in the Field"s error.'),
    maxlength: wholeNumber()
      .nonnegative()
      .optional()
      .describe('The longest value accepted, in characters. Use 0 to leave it unlimited.'),
    variant: z
      .enum(['default', 'filled'])
      .optional()
      .describe(
        'How the box separates itself from the surface behind it: "default" draws a hairline, ' +
          '"filled" draws no edge at all and lets the fill be the affordance — the treatment a ' +
          'search field in a sidebar or navbar wants. Defaults to "default".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the text can be shown.'),
  }),
  elementProperties: [
    { name: 'value', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'inputId', kind: 'string' },
    { name: 'describedBy', kind: 'string' },
    { name: 'autocomplete', kind: 'string' },
    { name: 'spellcheck', kind: 'boolean' },
    { name: 'type', kind: 'string' },
    { name: 'placeholder', kind: 'string' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'readOnly', kind: 'boolean' },
    { name: 'invalid', kind: 'boolean' },
    { name: 'maxlength', kind: 'number' },
    { name: 'variant', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    InputChanged: {
      browserName: 'aui-input-changed',
      description: 'Report the text in the box after a person changes it.',
      detail: z.object({
        value: z.string().describe('The text the box was left holding.'),
      }),
    },
    CommitRequested: {
      browserName: 'aui-input-commit-requested',
      description: 'Request host validation of an edit on native change or Enter. A request is not an accepted or saved value; a following blur is not reported twice.',
      detail: z.object({
        value: z.string().describe('The draft text proposed for the host to accept or reject.'),
        reason: z.enum(['change', 'enter']).describe('The native change boundary or an explicit Enter key, outside IME composition.'),
      }),
    },
    CancelRequested: {
      browserName: 'aui-input-cancel-requested',
      description: 'Request host cancellation on Escape outside IME composition. The host owns restoring its accepted value; the component does not revert or save it.',
      detail: z.object({
        value: z.string().describe('The draft text present when cancellation was requested.'),
        reason: z.literal('escape').describe('An explicit Escape key outside IME composition.'),
      }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'leading', 'input', 'trailing', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      value: 'markus@markus41.io',
      label: 'Work email',
      type: 'text',
      placeholder: 'name@company.com',
      disabled: false,
      readOnly: false,
      invalid: false,
      maxlength: 120,
      variant: 'default',
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-text-input
      value=${String(props.value ?? '')}
      label=${String(props.label ?? '')}
      input-id=${String(props.inputId ?? '')}
      described-by=${String(props.describedBy ?? '')}
      autocomplete=${String(props.autocomplete ?? '')}
      .spellcheck=${props.spellcheck !== false}
      type=${String(props.type ?? 'text')}
      placeholder=${String(props.placeholder ?? '')}
      ?disabled=${props.disabled === true}
      ?readonly=${props.readOnly === true}
      ?invalid=${props.invalid === true}
      .maxlength=${Number(props.maxlength ?? 0)}
      variant=${String(props.variant ?? 'default')}
      state=${String(props.state ?? 'ready')}
      @aui-input-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-input-commit-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-input-cancel-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-text-input>
  `,
});

registerComponent(TextInputEntry);
