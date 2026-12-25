import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent, warnDev } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { FormValueController } from '../../controllers/form-value-controller.js';
import { FormAssociation, asStrings, formDataOf } from '../../form-association.js';
import styles from './select.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this list ready' },
  streaming: {
    title: 'The choices are still arriving',
    detail: 'The list is not complete yet.',
  },
  empty: {
    title: 'Nothing to choose from',
    detail: 'This list arrived with no options in it.',
    action: 'Ask a different question',
  },
  error: {
    title: 'Could not show this list',
    detail: 'It arrived with nothing to name what is being chosen.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this choice was saved',
    detail: 'Your selection may not be saved. Reconnect to check its status.',
    action: 'Reconnect',
  },
  ready: { title: 'Choice' },
} as const satisfies SurfaceStateCopy;

const optionSchema = z.object({
  value: z.string().describe('The value reported when this row is picked.'),
  label: z.string().describe('The words a person reads on this row.'),
  disabled: z
    .boolean()
    .optional()
    .describe('Whether this row cannot be picked, while still being worth seeing.'),
});

/** One row of the list: the value reported, the words a person reads. */
export type SelectOption = z.infer<typeof optionSchema>;

/** What a form says when this list is required and nothing is picked. */
const REQUIRED_MESSAGE = 'A choice is needed here before the form can be sent.';

/**
 * Pick one of a long, known set — or several, with `multiple`. Designed to sit
 * in the default slot of a `aui-field`, which supplies the visible label, the
 * hint and the error.
 *
 * ### Why the native `<select>`, and not a hand-rolled listbox
 *
 * The platform control already ships keyboard traversal, type-ahead, and the
 * operating system's own picker on a phone — a full-screen wheel on iOS, a
 * bottom sheet on Android — none of which a `role="listbox"` reimplementation
 * gets for free. A hand-rolled listbox is a large accessibility surface
 * (roving focus, `aria-activedescendant`, type-ahead buffering, virtualised
 * scrolling) that has to be got right in every browser and every screen
 * reader, and this library has no requirement that asks for one. `ChoiceRow`
 * already covers the case a `<select>` is genuinely wrong for: a short
 * enumerable set where every option should be visible at once.
 *
 * ### Why it carries its own `label` even inside a Field
 *
 * The same reason `aui-text-input` does: a Field's label is rendered in the
 * FIELD's shadow root, and neither `aria-labelledby` nor an implicit `<label>`
 * wrapper crosses a shadow boundary. A control that leaned on its wrapper for
 * a name would have no name at all. Give it the same words as the Field's
 * label.
 *
 * Reports what was picked; it never acts on it. Takes data and tokens only —
 * no transport, no host handle, no protocol vocabulary (P1).
 *
 * ### In a form
 *
 * Form-associated: inside a `<form>` it submits the picked value under its
 * `name` attribute — one entry per pick when `multiple` is set — and
 * `required` on the host makes an unanswered list `valueMissing`. See
 * `docs/components/using-components.md`.
 */
@customElement('aui-select')
export class Select extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** This element carries its own value in a form. See `form-association.ts`. */
  static readonly formAssociated = true;

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  private readonly form = new FormAssociation(this, {
    // One entry per pick when `multiple`, exactly as a native multiple select
    // submits; a single select is one string, and `null` for "not answered".
    formValue: () =>
      this.multiple ? formDataOf(this, this.picked) : (this.picked[0] ?? null),
    empty: () => this.picked.length === 0,
    message: () => REQUIRED_MESSAGE,
    snapshot: () => this.value,
    adopt: (value) => {
      const values = asStrings(value);
      this.value = this.multiple ? values : (values[0] ?? '');
    },
  });

  /** The rows to offer, in the order they should be read. */
  @property({ type: Array }) accessor options: readonly SelectOption[] = [];

  /** The picked value; an array of values when `multiple` is set. */
  @property({ type: Array }) accessor value: string | readonly string[] = '';

  /** The control's accessible name. Match the wrapping Field's label. */
  @property({ type: String }) accessor label = '';

  /** The words shown while nothing is picked yet. Never a substitute for the label. */
  @property({ type: String }) accessor placeholder = '';

  /** Lets a person pick more than one row. The reported value becomes an array. */
  @property({ type: Boolean, reflect: true }) accessor multiple = false;

  /** How large the control is, on the shared 32/40/48 ladder. */
  @property({ type: String, reflect: true }) accessor size: 'sm' | 'md' | 'lg' = 'md';

  /** Whether the list is out of action entirely — not focusable, not pickable. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Whether the current pick has been rejected. Announced as aria-invalid. */
  @property({ type: Boolean, reflect: true }) accessor invalid = false;

  /**
   * A list with nothing in it is the `empty` state, not a ready control.
   *
   * Model-generated props will eventually arrive with no options, and an empty
   * `<select>` is a control a person can focus, open, and find nothing in —
   * with nothing on screen saying why. The designed empty state says it, and
   * says what to do next.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.options.length === 0 ? 'empty' : kind;
  }

  /**
   * The empty state is right for the person and useless to the developer: on
   * screen it is indistinguishable from a host that deliberately set
   * `state="empty"`, and the usual cause is `options` being set as an
   * attribute (arrays have none) or an async fetch that has not landed.
   */
  protected override reportCompositionDefects(): void {
    if (this.options.length === 0) {
      warnDev(
        this,
        'no-options',
        'is ready with no options. Set `options` as a JavaScript property — it is ' +
          'an array and has no attribute. The empty state is rendered instead.',
      );
    }
  }

  /** The single-or-many value shape, and which values that means are picked. */
  private readonly formValue = new FormValueController(this, {
    isMultiple: () => this.multiple,
  });

  private get picked(): readonly string[] {
    const enabled = new Set(this.options.filter((option) => !option.disabled).map((option) => option.value));
    const picked = this.formValue.toValues(this.value).filter((value) => enabled.has(value));
    return this.multiple ? picked : picked.slice(0, 1);
  }

  /** The browser resets this list to the pick it was first rendered with. */
  formResetCallback(): void {
    this.form.reset();
  }

  /** A disabled fieldset or form disables the list with it. */
  formDisabledCallback(disabled: boolean): void {
    this.form.disabledChanged(disabled);
  }

  /** Session restore and back/forward hand the last submitted pick back. */
  formStateRestoreCallback(state: string | File | FormData): void {
    this.form.restore(state);
  }

  private onChange(event: Event): void {
    // Read from the event's own target, not a query: the element that fired is
    // the element that changed, and a stale query result is how a second
    // control in a future variant would report the first one's pick.
    const select = event.target as HTMLSelectElement;
    const chosen = this.formValue.readSelected(select);
    // Two separate calls, so the property and the event detail are independent
    // objects in multiple mode: a listener that mutates the detail must not
    // reach into the value this element is holding.
    this.value = this.formValue.next(chosen);
    this.dispatchEvent(
      new CustomEvent('aui-select-changed', {
        detail: { value: this.formValue.next(chosen) },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected override updated(): void {
    if (this.multiple || this.picked.length > 0) return;
    const control = this.shadowRoot?.querySelector<HTMLSelectElement>('.control');
    // A single native select can pick its first available row automatically.
    // Keep the placeholder (if any) until a supplied choice is available.
    if (control) control.selectedIndex = this.placeholder ? 0 : -1;
  }

  /** Focus the native control so wrapper and Blazor focus calls cross the shadow boundary. */
  override focus(options?: FocusOptions): void {
    this.shadowRoot?.querySelector<HTMLSelectElement>('.control')?.focus(options);
  }

  /**
   * One closed control, because that is the whole ready layout: this component
   * draws no label and no help line of its own, so a stack of three text lines
   * would be a silhouette of a layout it never renders. A `multiple` select is
   * a list box instead, and `select.css` gives the same block that taller shape.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const picked = this.picked;

    // `.selected` is a PROPERTY binding, not the `selected` ATTRIBUTE. The
    // attribute is only an option's DEFAULT selectedness: once a person has
    // touched the control it goes "dirty" and the browser stops following the
    // attribute, so a host correcting the value after a pick would silently
    // fail to change what is on screen — the same trap `aui-text-input`
    // records for `.value`.
    return html`
      <div class="root" part="root">
        <select
          class="control"
          part="control"
          aria-label=${this.label}
          aria-invalid=${this.invalid ? 'true' : nothing}
          ?multiple=${this.multiple}
          ?disabled=${this.disabled}
          @change=${(event: Event) => this.onChange(event)}
        >
          ${this.placeholder && !this.multiple
            ? html`<option value="" disabled .selected=${picked.length === 0}>${this.placeholder}</option>`
            : nothing}
          ${this.options.map(
            (option) => html`<option
              class="option"
              part="option"
              value=${option.value}
              ?disabled=${option.disabled === true}
              .selected=${!option.disabled && picked.includes(option.value)}
            >${option.label}</option>`,
          )}
        </select>
      </div>
    `;
  }
}

export const SelectEntry = defineComponent({
  name: 'Select',
  tagName: 'aui-select',
  description:
    'Pick one of a long, known set — a team, a folder, a document type — or several at once ' +
    'with multiple. Put it in the default slot of a Field, which supplies the visible label, ' +
    'hint and error, and give this control the same words as that label, because a control ' +
    'has to carry its own accessible name. Reach for a ChoiceRow instead when the set is ' +
    'short enough that every option should be visible at once. It reports each pick and acts ' +
    'on none of them: the host decides what a new value means. ' +
    'Form-associated: inside a form it submits the picked value under the element name ' +
    'attribute, one entry per pick when multiple is set.',
  props: z.object({
    options: z.array(optionSchema).describe('The rows to offer, in the order they should be read.'),
    value: z
      .union([z.string(), z.array(z.string())])
      .describe('The picked value, or an array of picked values when multiple is set.'),
    label: z
      .string()
      .describe(
        'The control"s accessible name, e.g. "Owning team". Give it the same words as the wrapping Field"s label.',
      ),
    placeholder: z
      .string()
      .optional()
      .describe(
        'The words shown while nothing is picked yet, e.g. "Choose a team". Ignored when multiple is set, and never a substitute for the label.',
      ),
    multiple: z
      .boolean()
      .optional()
      .describe('Let a person pick more than one row. The reported value becomes an array.'),
    size: z
      .enum(['sm', 'md', 'lg'])
      .optional()
      .describe('How large the control is: "sm", "md" or "lg". Defaults to "md".'),
    disabled: z
      .boolean()
      .optional()
      .describe('Whether the list is out of action entirely — not focusable and not pickable.'),
    invalid: z
      .boolean()
      .optional()
      .describe('Whether the current pick has been rejected. Put the reason in the Field"s error.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the choices can be shown.'),
  }),
  elementProperties: [
    { name: 'options', kind: 'json' },
    { name: 'value', kind: 'json' },
    { name: 'label', kind: 'string' },
    { name: 'placeholder', kind: 'string' },
    { name: 'multiple', kind: 'boolean' },
    { name: 'size', kind: 'string' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'invalid', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    SelectionChanged: {
      browserName: 'aui-select-changed',
      description: 'Report what is picked after a person changes the list.',
      detail: z.object({
        value: z
          .union([z.string(), z.array(z.string())])
          .describe('The picked value, or every picked value as an array when multiple is set.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'control', 'option', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      options: [
        { value: 'finance', label: 'Finance' },
        { value: 'operations', label: 'Operations' },
        { value: 'engineering', label: 'Engineering' },
        { value: 'legal', label: 'Legal', disabled: true },
      ],
      value: 'operations',
      label: 'Which team owns this workspace?',
      placeholder: 'Choose a team',
      multiple: false,
      size: 'md',
      disabled: false,
      invalid: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-select
      .options=${(props.options as SelectOption[]) ?? []}
      .value=${(props.value as string | string[]) ?? ''}
      label=${String(props.label ?? '')}
      placeholder=${String(props.placeholder ?? '')}
      ?multiple=${props.multiple === true}
      size=${String(props.size ?? 'md')}
      ?disabled=${props.disabled === true}
      ?invalid=${props.invalid === true}
      state=${String(props.state ?? 'ready')}
      @aui-select-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-select>
  `,
});

registerComponent(SelectEntry);
