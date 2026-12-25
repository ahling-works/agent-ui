import { LitElement, html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { horizontalArrowStep } from '../../keyboard-navigation.js';
import { FormAssociation, asStrings, formDataOf } from '../../form-association.js';
import styles from './choice-row.css?inline';
import { stateStyles } from '../../state-styles.js';
import { renderStateBody } from '../../surface-element.js';

/** What a form says when this row is required and nothing is chosen. */
const REQUIRED_MESSAGE = 'A choice is needed here before the form can be sent.';

/**
 * One bar, because the block that carries it is painted OVER the row's own
 * reserved geometry while loading (see `choice-row.css`): the label and the
 * chips are still in flow underneath, so a silhouette of them would be a
 * second copy of a layout that is already there. A module constant rather than
 * a call — this component extends `LitElement` directly, so the silhouette
 * travels as the last argument of the free `renderStateBody`.
 */
const SILHOUETTE = html`<span class="sk-line"></span>`;

const STATE_COPY = {
  loading: { title: 'Loading the choices' },
  streaming: {
    title: 'The choices are still arriving',
    detail: 'Wait for the full set before answering.',
  },
  empty: {
    title: 'No choices to pick from',
    detail: 'This question has nothing to offer yet.',
    action: 'Ask a different question',
  },
  error: {
    title: 'Could not show these choices',
    detail: 'The list arrived without any options in it.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this answer was saved',
    detail: 'Your selection may not be saved. Reconnect to check its status.',
    action: 'Reconnect',
  },
  ready: { title: 'Choices' },
} as const;

type StateKind = keyof typeof STATE_COPY;

const MAX_OPTIONS = 100;
const MAX_GROUP_LABEL_LENGTH = 200;
const MAX_OPTION_VALUE_LENGTH = 128;
const MAX_OPTION_LABEL_LENGTH = 300;
const MAX_OPTION_DESCRIPTION_LENGTH = 500;

/** One selectable chip: the value reported, the words a person reads. */
export type ChoiceOption = {
  readonly value: string;
  readonly label: string;
  /** A second line under the label, for when the label alone is ambiguous. */
  readonly description?: string;
};

function asValues(value: string | readonly string[]): readonly string[] {
  if (Array.isArray(value)) return value as readonly string[];
  return typeof value === 'string' && value !== '' ? [value] : [];
}

function isChoiceOption(option: unknown): option is ChoiceOption {
  return (
    option !== null &&
    typeof option === 'object' &&
    'value' in option &&
    typeof option.value === 'string' &&
    option.value.trim().length > 0 &&
    option.value.length <= MAX_OPTION_VALUE_LENGTH &&
    'label' in option &&
    typeof option.label === 'string' &&
    option.label.trim().length > 0 &&
    option.label.length <= MAX_OPTION_LABEL_LENGTH &&
    (!('description' in option) ||
      option.description === undefined ||
      (typeof option.description === 'string' &&
        option.description.length <= MAX_OPTION_DESCRIPTION_LENGTH))
  );
}

/**
 * A row of selectable chips for an answer that is one of a known set.
 *
 * **This captures a preference; it is NOT an approval gate.** A choice row
 * records what someone prefers — how to weight relevance, which projects
 * matter — and nothing it emits authorises an action. Anything a human must
 * approve before it happens belongs in `aui-action-card`, whose confirm and
 * decline controls are projected light-DOM children of the host app, so a
 * blocked or failed custom element can never take the consent control down
 * with it (this repo's issue #18). Do not put "Approve"/"Decline" in
 * `options`: an answer widget owning its own controls is fine precisely
 * because losing them loses an answer, not a safety gate.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). `value` is host-controlled: selection is requested and
 * never adopted until the host supplies the confirmed value.
 *
 * ### In a form
 *
 * Form-associated: inside a `<form>` it submits the chosen value under its
 * `name` attribute — one entry per chip when `multiple` is set — and
 * `required` on the host makes an unanswered row `valueMissing`. See
 * `docs/components/using-components.md`.
 */
@customElement('aui-choice-row')
export class ChoiceRow extends LitElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** This element carries its own value in a form. See `form-association.ts`. */
  static readonly formAssociated = true;

  private readonly form = new FormAssociation(this, {
    formValue: () =>
      this.multiple ? formDataOf(this, this.selected) : (this.selected[0] ?? null),
    empty: () => this.selected.length === 0,
    message: () => REQUIRED_MESSAGE,
    snapshot: () => this.value,
    adopt: (value) => {
      const values = asStrings(value);
      this.value = this.multiple ? values : (values[0] ?? '');
    },
  });

  /** The chips to offer, in the order they should be read. */
  @property({ type: Array }) accessor options: readonly ChoiceOption[] = [];

  /** The selected value; an array of values when `multiple` is set. */
  @property({ type: Array }) accessor value: string | readonly string[] = '';

  /** Lets a person pick more than one chip. */
  @property({ type: Boolean }) accessor multiple = false;

  /**
   * Makes every chip inert while the host is mediating the current answer.
   * The current selection remains visible, but no focus movement, value change,
   * or choice event is allowed until the host clears this flag.
   */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** The question this row answers. Names the group for a screen reader. */
  @property({ type: String }) accessor label = '';

  /** Which of the designed states to show. `ready` renders the chips. */
  @property({ type: String }) accessor state: StateKind = 'ready';

  /**
   * Which chip currently holds the group's single tab stop.
   *
   * A radiogroup is ONE tab stop, not one per option (WAI-ARIA composite
   * widget pattern): Tab enters the group, arrow keys move within it. Without
   * a roving tab index a fifteen-option row costs fifteen tab presses to walk
   * past. `tools/guards/keyboard.test.ts` allows the resulting `tabindex="-1"`
   * only for a composite that keeps exactly one member at `tabindex="0"` —
   * which is why this falls back to the first chip when nothing is selected
   * yet, rather than leaving the group unreachable from the keyboard.
   */
  @state() private accessor focusValue = '';
  private focusedChip: HTMLButtonElement | null = null;

  private get validatedOptions(): readonly ChoiceOption[] | null {
    if (!Array.isArray(this.options) || this.options.length > MAX_OPTIONS) return null;
    const values = new Set<string>();
    for (const option of this.options) {
      if (!isChoiceOption(option) || values.has(option.value)) return null;
      values.add(option.value);
    }
    return this.options;
  }

  private get stateKind(): StateKind {
    const supplied: StateKind = Object.hasOwn(STATE_COPY, this.state) ? this.state : 'error';
    const options = this.validatedOptions;
    const validValue = this.multiple
      ? Array.isArray(this.value) &&
        this.value.length <= MAX_OPTIONS &&
        this.value.every(
          (value) => typeof value === 'string' && value.length <= MAX_OPTION_VALUE_LENGTH,
        ) &&
        new Set(this.value).size === this.value.length
      : typeof this.value === 'string' && this.value.length <= MAX_OPTION_VALUE_LENGTH;
    if (
      options === null ||
      typeof this.multiple !== 'boolean' ||
      typeof this.disabled !== 'boolean' ||
      typeof this.label !== 'string' ||
      this.label.trim() === '' ||
      this.label.length > MAX_GROUP_LABEL_LENGTH ||
      !validValue
    ) {
      return 'error';
    }
    return supplied === 'ready' && options.length === 0 ? 'empty' : supplied;
  }

  private get selected(): readonly string[] {
    const optionValues = new Set((this.validatedOptions ?? []).map((option) => option.value));
    return asValues(this.value).filter((value) => optionValues.has(value));
  }

  /** The browser resets this row to the answer it was first rendered with. */
  formResetCallback(): void {
    this.form.reset();
  }

  /** A disabled fieldset or form disables every chip in the row. */
  formDisabledCallback(disabled: boolean): void {
    this.form.disabledChanged(disabled);
  }

  /** Session restore and back/forward hand the last submitted answer back. */
  formStateRestoreCallback(state: string | File | FormData): void {
    this.form.restore(state);
  }

  private get available(): boolean {
    return this.stateKind === 'ready';
  }

  /** The one chip holding the tab stop: the selection, else the roving index. */
  private get tabStopIndex(): number {
    const options = this.validatedOptions ?? [];
    const selectedIndex = options.findIndex((option) => this.selected.includes(option.value));
    if (selectedIndex >= 0) return selectedIndex;
    const focusedIndex = options.findIndex((option) => option.value === this.focusValue);
    return focusedIndex >= 0 ? focusedIndex : 0;
  }

  protected override willUpdate(): void {
    if (this.disabled || this.stateKind !== 'ready') {
      this.focusedChip?.blur();
    }
  }

  private choose(option: ChoiceOption): void {
    // Native disabled buttons suppress trusted activation. Keep this guard too:
    // hosts and tests can dispatch synthetic click events directly, and those
    // must not bypass the same mediated-turn boundary.
    if (this.disabled || !this.available) return;

    const already = this.selected.includes(option.value);
    const values = this.multiple
      ? already
        ? this.selected.filter((value) => value !== option.value)
        : [...this.selected, option.value]
      : [option.value];

    this.focusValue = option.value;

    this.dispatchEvent(
      new CustomEvent('aui-choice-change', {
        detail: { value: option.value, values: [...values] },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Arrow keys move the focus; Space and Enter commit the answer.
   *
   * Deliberately NOT the auto-select-on-arrow behaviour a native radio group
   * has. Every move here is a visible answer to a question someone is being
   * asked, and arrowing past four options should not send four answers. A
   * native `<button>` already fires `click` for both Space and Enter, so this
   * handler only has to own the movement.
   */
  private onKeyDown(event: KeyboardEvent, index: number): void {
    if (this.disabled || !this.available || this.multiple) return;

    const options = this.validatedOptions ?? [];
    const count = options.length;
    if (count === 0) return;
    let next: number | null = null;
    const horizontalStep = horizontalArrowStep(this, event.key);
    if (horizontalStep !== null) next = (index + horizontalStep + count) % count;
    else if (event.key === 'ArrowDown') next = (index + 1) % count;
    else if (event.key === 'ArrowUp') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    if (next === null) return;

    event.preventDefault();
    this.focusValue = options[next]?.value ?? '';
    const chips = this.renderRoot.querySelectorAll<HTMLButtonElement>('.chip');
    chips[next]?.focus();
  }

  private renderChip(option: ChoiceOption, index: number, available: boolean): TemplateResult {
    const checked = this.selected.includes(option.value);
    const disabled = this.disabled || !available;
    // Every checkbox is its own tab stop (that is the native behaviour and
    // what a person expects); a radiogroup keeps exactly one.
    const tabIndex = disabled ? -1 : this.multiple ? 0 : index === this.tabStopIndex ? 0 : -1;
    return html`
      <button
        type="button"
        class="chip"
        part="chip"
        role=${this.multiple ? 'checkbox' : 'radio'}
        aria-checked=${String(checked)}
        tabindex=${tabIndex}
        ?disabled=${disabled}
        @click=${() => this.choose(option)}
        @keydown=${(event: KeyboardEvent) => this.onKeyDown(event, index)}
        @focus=${(event: FocusEvent) => {
          this.focusedChip = event.currentTarget as HTMLButtonElement;
        }}
        @blur=${(event: FocusEvent) => {
          if (this.focusedChip === event.currentTarget) this.focusedChip = null;
        }}
      >
        <span class="chip-label">${option.label}</span>
        ${option.description
          ? html`<span class="chip-description">${option.description}</span>`
          : nothing}
      </button>
    `;
  }

  override render(): TemplateResult {
    // An unrecognised state is coerced to `error` rather than indexed blindly:
    // props arrive model-generated, and a blank frame with no diagnostic is
    // the worst of the available answers.
    const kind = this.stateKind;
    const options = this.validatedOptions ?? [];
    const copy = STATE_COPY[kind];
    const ready = this.available && kind === 'ready';
    const arriving = kind === 'loading' || kind === 'streaming';
    const reserveChoices = ready || arriving;

    return html`
      <div class="root" part="root" data-arriving=${arriving ? '' : nothing}>
        ${reserveChoices
          ? html`
              <span class="label" part="label" id="choice-label">${this.label}</span>
              <div
                class="chips"
                part="chips"
                role=${this.multiple ? 'group' : 'radiogroup'}
                aria-labelledby="choice-label"
                aria-disabled=${this.disabled || arriving ? 'true' : nothing}
              >
                ${repeat(
                  options,
                  (option) => option.value,
                  (option, index) => this.renderChip(option, index, ready),
                )}
              </div>
            `
          : nothing}

        <div
          class="state"
          part="state"
          data-kind=${kind}
          role=${kind === 'error' ? 'alert' : 'status'}
          ?hidden=${ready}
        >
          ${renderStateBody(
          this,
          kind,
          copy.title,
          'detail' in copy ? copy.detail : undefined,
          'action' in copy ? copy.action : undefined,
          SILHOUETTE,
        )}
        </div>
      </div>
    `;
  }
}

const optionSchema = z.object({
  value: limitedText()
    .trim()
    .min(1)
    .max(MAX_OPTION_VALUE_LENGTH)
    .describe('The value reported when this chip is chosen.'),
  label: limitedText()
    .trim()
    .min(1)
    .max(MAX_OPTION_LABEL_LENGTH)
    .describe('The words a person reads on the chip.'),
  description: limitedText()
    .max(MAX_OPTION_DESCRIPTION_LENGTH)
    .optional()
    .describe('A second line under the label, for when the label alone is ambiguous.'),
});

/** One entry of the `options` prop. */
export type ChoiceRowOption = z.infer<typeof optionSchema>;

export const ChoiceRowEntry = defineComponent({
  name: 'ChoiceRow',
  tagName: 'aui-choice-row',
  description:
    'Ask one question whose answer is one of a known set, and let a person answer it in a ' +
    'single click instead of composing prose. Use it for every enumerable answer in an ' +
    'interview — a weighting, a category, a named pick from a directory. Set multiple to ' +
    'let them choose several. It captures a PREFERENCE, never an approval: anything a ' +
    'person must approve before it happens belongs in an ActionCard, whose confirm and ' +
    'decline controls are the host application\'s own projected children. ' +
    'Form-associated: inside a form it submits the chosen value under the element name ' +
    'attribute, one entry per chip when multiple is set.',
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(MAX_GROUP_LABEL_LENGTH)
      .describe('The question this row answers, e.g. "What should the briefing lead with?".'),
    options: z
      .array(optionSchema)
      .max(MAX_OPTIONS)
      .superRefine((options, context) => {
        const values = new Set<string>();
        for (const [index, option] of options.entries()) {
          if (values.has(option.value)) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: [index, 'value'],
              message: 'Choice values must be unique.',
            });
          }
          values.add(option.value);
        }
      })
      .describe('At most 100 chips, in reading order. Values must be unique.'),
    value: z
      .union([
        limitedText().max(MAX_OPTION_VALUE_LENGTH),
        z
          .array(limitedText().max(MAX_OPTION_VALUE_LENGTH))
          .max(MAX_OPTIONS)
          .superRefine((values, context) => {
            if (new Set(values).size !== values.length) {
              context.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'Selected values must be unique.',
              });
            }
          }),
      ])
      .describe('The selected value, or an array of selected values when multiple is set.'),
    multiple: z
      .boolean()
      .optional()
      .describe('Let a person pick more than one chip. Defaults to a single-answer row.'),
    disabled: z
      .boolean()
      .optional()
      .describe(
        'Make every chip inert during a mediated turn. The selection stays visible, but the row cannot move focus, change value, or emit a choice event.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the choices can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'options', kind: 'json' },
    { name: 'value', kind: 'json' },
    { name: 'multiple', kind: 'boolean' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ChoiceChange: {
      browserName: 'aui-choice-change',
      description: 'Request an answer without mutating the host-controlled value.',
      detail: z.object({
        value: z
          .string()
          .describe('The value of the chip just pressed, whether it was picked or unpicked.'),
        values: z
          .array(z.string())
          .describe('Every selected value after this change. A single-answer row carries one.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'chips', 'chip', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'What should your briefing lead with?',
      options: [
        { value: 'revenue', label: 'Revenue growth', description: 'Pipeline, bookings, renewals' },
        { value: 'operations', label: 'Operational execution', description: 'Delivery and blockers' },
        { value: 'customers', label: 'Customer outcomes', description: 'Health, escalations, wins' },
        { value: 'strategy', label: 'Strategic planning', description: 'Longer-horizon decisions' },
      ],
      value: 'operations',
      multiple: false,
      disabled: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-choice-row
      .options=${(props.options as ChoiceOption[]) ?? []}
      .value=${(props.value as string | string[]) ?? ''}
      .multiple=${props.multiple === true}
      .disabled=${props.disabled === true}
      label=${String(props.label ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-choice-change=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-choice-row>
  `,
});

registerComponent(ChoiceRowEntry);
