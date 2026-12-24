import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from 'lit/directives/style-map.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { horizontalArrowStep } from '../../keyboard-navigation.js';
import { FormAssociation } from '../../form-association.js';
import styles from './radio-group.css?inline';

/** What a form says when this question is required and nothing is picked. */
const REQUIRED_MESSAGE = 'An answer is needed here before the form can be sent.';

const STATE_COPY = {
  loading: { title: 'Getting these options ready' },
  streaming: {
    title: 'The options are still arriving',
    detail: 'Wait for the full set before answering.',
  },
  empty: {
    title: 'No options to choose between',
    detail: 'This question arrived with nothing to pick from.',
    action: 'Ask a different question',
  },
  error: {
    title: 'Could not show these options',
    detail: 'They arrived with nothing to name what is being asked.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this answer was saved',
    detail: 'Your selection may not be saved. Reconnect to check its status.',
    action: 'Reconnect',
  },
  ready: { title: 'Options' },
} as const satisfies SurfaceStateCopy;

const MAX_OPTIONS = 100;
const MAX_GROUP_NAME_LENGTH = 128;
const MAX_GROUP_LABEL_LENGTH = 200;
const MAX_OPTION_VALUE_LENGTH = 128;
const MAX_OPTION_LABEL_LENGTH = 300;
const MAX_OPTION_DESCRIPTION_LENGTH = 500;
const MAX_SAMPLE_TEXT_LENGTH = 16;
const SAMPLE_SCALES = ['sm', 'md', 'lg', 'xl'] as const;
const SAMPLE_FONTS = ['system', 'humanist', 'geometric', 'serif', 'mono'] as const;

const colorChannelsSchema = z.object({
  red: wholeNumber().min(0).max(255),
  green: wholeNumber().min(0).max(255),
  blue: wholeNumber().min(0).max(255),
}).strict();

const optionVisualSchema = z.union([
  z.object({
    kind: z.literal('swatch'),
    colors: z
      .array(colorChannelsSchema)
      .min(1)
      .max(2)
      .describe('One or two bounded RGB channel records shown as an inert swatch.'),
  }).strict(),
  z.object({
    kind: z.literal('text'),
    text: limitedText().trim().min(1).max(MAX_SAMPLE_TEXT_LENGTH),
    scale: z.enum(SAMPLE_SCALES).optional(),
    font: z.enum(SAMPLE_FONTS).optional(),
  }).strict(),
]);

/** A bounded, inert visual sample shown beside a radio option's spoken name. */
export type RadioOptionVisual = z.infer<typeof optionVisualSchema>;

const optionSchema = z.object({
  value: limitedText()
    .trim()
    .min(1)
    .max(MAX_OPTION_VALUE_LENGTH)
    .describe('The value reported when this option is picked.'),
  label: limitedText()
    .trim()
    .min(1)
    .max(MAX_OPTION_LABEL_LENGTH)
    .describe('The words a person reads for this option.'),
  description: limitedText()
    .max(MAX_OPTION_DESCRIPTION_LENGTH)
    .optional()
    .describe('A second line under the label, for when the label alone is ambiguous.'),
  disabled: z
    .boolean()
    .optional()
    .describe('Whether this option cannot be picked, while still being worth seeing.'),
  visual: optionVisualSchema
    .optional()
    .describe(
      'An inert colour swatch or short text sample. It is hidden from assistive technology; label remains the spoken option name.',
    ),
});

/** One option: the value reported, the words a person reads. */
export type RadioOption = z.infer<typeof optionSchema>;

function isRadioOption(option: unknown): option is RadioOption {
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
        option.description.length <= MAX_OPTION_DESCRIPTION_LENGTH)) &&
    (!('disabled' in option) ||
      option.disabled === undefined ||
      typeof option.disabled === 'boolean') &&
    (!('visual' in option) ||
      option.visual === undefined ||
      optionVisualSchema.safeParse(option.visual).success)
  );
}

/**
 * Exactly one of several answers, every one of them visible at once.
 *
 * Designed to sit in the default slot of a `aui-field`, which supplies the
 * hint and the error. Reach for `aui-select` when the set is long enough
 * that showing it all would bury the question, and `aui-checkbox` when the
 * answers are independent rather than mutually exclusive.
 *
 * ### The roving tab stop
 *
 * A radio group is a WAI-ARIA composite widget: it is ONE tab stop, not one
 * per option. Tab enters the group and arrow keys move within it, so a
 * fifteen-option question costs one tab press to walk past instead of fifteen.
 * That means exactly one option carries `tabindex="0"` at any moment and every
 * other carries `tabindex="-1"` — `tabStopIndex` below is what guarantees the
 * "exactly one" half, which is also what
 * `tools/guards/a11y-harness.ts#isRovingCompositeMember` requires before it
 * will allow a negative tabindex at all. Zero tab stops would make the whole
 * group unreachable from the keyboard, which is the real defect a roving index
 * introduces; more than one is not roving at all.
 *
 * The tab stop follows the answer: the picked option, or — before anything is
 * picked, or when the pick landed on a disabled option — the first option that
 * can actually take focus.
 *
 * ### Why arrowing also picks, when `aui-choice-row` deliberately does not
 *
 * ChoiceRow moves focus without answering, because each of its chips is a
 * visible answer to a question and arrowing past four of them should not send
 * four answers. This component is the native radio group, and the platform's
 * own behaviour — the one the APG specifies and every screen-reader user
 * already has in their fingers — is that an arrow moves focus AND checks. A
 * radio group that moved focus silently would be the odd one out on the
 * person's own machine. Disabled options are skipped rather than landed on.
 *
 * **This captures a preference; it is NOT an approval gate** — see
 * `aui-action-card` and this repo's issue #18. Takes data and tokens only —
 * no transport, no host handle, no protocol vocabulary (P1). `value` is
 * host-controlled: interaction requests a value, and the native controls are
 * restored until the host confirms it.
 *
 * ### In a form
 *
 * Form-associated: inside a `<form>` it submits the picked option's value
 * under the host element's `name` ATTRIBUTE, and `required` on the host makes
 * an unanswered group `valueMissing`. The `name` PROPERTY is a different
 * thing — it groups the inner native radios inside this shadow root — so a
 * group in a form wants both, and giving them the same words is fine. See
 * `docs/components/using-components.md`.
 */
@customElement('aui-radio-group')
export class RadioGroup extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** This element carries its own value in a form. See `form-association.ts`. */
  static readonly formAssociated = true;

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /**
   * Set by `formDisabledCallback` alone.
   *
   * This is the one entry of the ten with no public `disabled` prop — being
   * out of action is a per-option fact here — so a disabled `<fieldset>` has
   * nothing to write to. Internal state, not a new prop: a host disables the
   * options it owns, and the FORM disables the group.
   */
  @state() private accessor formDisabled = false;

  private readonly form = new FormAssociation(this, {
    formValue: () => (this.value === '' ? null : this.value),
    empty: () => this.value === '',
    message: () => REQUIRED_MESSAGE,
    snapshot: () => this.value,
    adopt: (value) => {
      this.value = typeof value === 'string' ? value : '';
    },
    disable: (disabled) => {
      this.formDisabled = disabled;
    },
  });

  /** The shared form name that binds these options into one group. */
  @property({ type: String }) accessor name = '';

  /** The question these options answer. Names the group for a screen reader. */
  @property({ type: String }) accessor label = '';

  /** The options to offer, in the order they should be read. */
  @property({ type: Array }) accessor options: readonly RadioOption[] = [];

  /** The picked value. Empty until a person has answered. */
  @property({ type: String }) accessor value = '';

  /** Whether the options stack down the surface or run across it. */
  @property({ type: String, reflect: true }) accessor orientation: 'vertical' | 'horizontal' =
    'vertical';
  private focusedControl: HTMLInputElement | null = null;

  private get validatedOptions(): readonly RadioOption[] | null {
    if (!Array.isArray(this.options) || this.options.length > MAX_OPTIONS) return null;
    const values = new Set<string>();
    for (const option of this.options) {
      if (!isRadioOption(option) || values.has(option.value)) return null;
      values.add(option.value);
    }
    return this.options;
  }

  /**
   * A group with nothing to choose between is the `empty` state.
   *
   * Model-generated props will eventually arrive with no options, and an empty
   * `role="radiogroup"` is worse than useless: it is a composite widget that
   * owns no radios, which is both a real ARIA violation and a question with no
   * answers on screen. The designed empty state says so, and says what to do.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    const options = this.validatedOptions;
    if (
      options === null ||
      typeof this.name !== 'string' ||
      this.name.trim() === '' ||
      this.name.length > MAX_GROUP_NAME_LENGTH ||
      typeof this.label !== 'string' ||
      this.label.trim() === '' ||
      this.label.length > MAX_GROUP_LABEL_LENGTH ||
      typeof this.value !== 'string' ||
      this.value.length > MAX_OPTION_VALUE_LENGTH ||
      (this.orientation !== 'vertical' && this.orientation !== 'horizontal')
    ) {
      return 'error';
    }
    return kind === 'ready' && options.length === 0 ? 'empty' : kind;
  }

  /**
   * The one option holding the group's single tab stop.
   *
   * The picked option when it can take focus; otherwise the first option that
   * can. When every option is disabled the FIRST option keeps the marker —
   * the landed contract (pinned in the all-disabled test): the roving pattern
   * stays anchored even though a native disabled radio cannot actually take
   * focus, so the group's shape never depends on its disabled-ness. Changing
   * that to -1 is a reviewable contract change, not a hardening detail.
   */
  private get tabStopIndex(): number {
    const options = this.validatedOptions ?? [];
    const picked = options.findIndex(
      (option) => option.value === this.value && option.disabled !== true,
    );
    if (picked >= 0) return picked;
    const enabled = options.findIndex((option) => option.disabled !== true);
    if (enabled >= 0) return enabled;
    return options.length > 0 ? 0 : -1;
  }

  protected override willUpdate(): void {
    const active = this.focusedControl;
    if (!active) return;
    const option = this.validatedOptions?.find((candidate) => candidate.value === active.value);
    if (this.stateKind !== 'ready' || !option || option.disabled === true) {
      active.blur();
    }
  }

  /** The browser resets this group to the answer it was first rendered with. */
  formResetCallback(): void {
    this.form.reset();
  }

  /** A disabled fieldset or form disables every option in the group. */
  formDisabledCallback(disabled: boolean): void {
    this.form.disabledChanged(disabled);
  }

  /** Session restore and back/forward hand the last submitted answer back. */
  formStateRestoreCallback(state: string | File | FormData): void {
    this.form.restore(state);
  }

  private requestChoice(option: RadioOption): void {
    if (this.formDisabled) return;
    if (option.disabled === true || this.stateKind !== 'ready' || option.value === this.value) return;
    this.dispatchEvent(
      new CustomEvent('aui-radio-changed', {
        detail: { value: option.value },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** The next option in `step`'s direction that can be picked, wrapping. */
  private nextEnabled(from: number, step: number): number | null {
    const options = this.validatedOptions ?? [];
    const count = options.length;
    if (count === 0) return null;
    for (let hop = 1; hop <= count; hop++) {
      const index = (from + step * hop + count * count) % count;
      if (options[index]?.disabled !== true) return index;
    }
    return null;
  }

  private edgeEnabled(fromEnd: boolean): number | null {
    const options = this.validatedOptions ?? [];
    const indexes = options
      .map((_, index) => index)
      .filter((index) => options[index]?.disabled !== true);
    const edge = fromEnd ? indexes[indexes.length - 1] : indexes[0];
    return edge ?? null;
  }

  private moveTo(index: number): void {
    const option = this.validatedOptions?.[index];
    if (!option) return;
    // `this.renderRoot`, never `document` — the controls live inside this
    // component's shadow root, and a document-wide query would either find
    // nothing or find another instance's.
    const radios = [...this.renderRoot.querySelectorAll<HTMLInputElement>('.control')];
    radios[index]?.focus();
    this.requestChoice(option);
  }

  private onKeyDown(event: KeyboardEvent, index: number): void {
    if ((this.validatedOptions?.length ?? 0) === 0) return;
    let next: number | null = null;
    const horizontalStep = horizontalArrowStep(this, event.key);
    if (horizontalStep !== null) {
      const step = this.orientation === 'horizontal'
        ? horizontalStep
        : event.key === 'ArrowRight' ? 1 : -1;
      next = this.nextEnabled(index, step);
    } else if (event.key === 'ArrowDown') next = this.nextEnabled(index, 1);
    else if (event.key === 'ArrowUp') next = this.nextEnabled(index, -1);
    else if (event.key === 'Home') next = this.edgeEnabled(false);
    else if (event.key === 'End') next = this.edgeEnabled(true);
    if (next === null) return;

    // Prevented so an arrow key inside the group moves between options rather
    // than also scrolling the surface underneath it.
    event.preventDefault();
    this.moveTo(next);
  }

  private renderOption(option: RadioOption, index: number): TemplateResult {
    const descriptionId = `radio-description-${index}`;
    return html`
      <label class="option" part="option">
        <input
          class="control"
          part="control"
          type="radio"
          name=${this.name}
          value=${option.value}
          aria-label=${option.label}
          aria-describedby=${option.description ? descriptionId : nothing}
          tabindex=${index === this.tabStopIndex ? 0 : -1}
          .checked=${option.value === this.value}
          ?disabled=${option.disabled === true || this.formDisabled}
          @change=${(event: Event) => this.onChange(event, option)}
          @keydown=${(event: KeyboardEvent) => this.onKeyDown(event, index)}
          @focus=${(event: FocusEvent) => {
            this.focusedControl = event.currentTarget as HTMLInputElement;
          }}
          @blur=${(event: FocusEvent) => {
            if (this.focusedControl === event.currentTarget) this.focusedControl = null;
          }}
        />
        ${this.renderVisual(option.visual)}
        <span class="text">
          <span class="label" part="label">${option.label}</span>
          ${option.description
            ? html`<span class="description" id=${descriptionId}>${option.description}</span>`
            : nothing}
        </span>
      </label>
    `;
  }

  private renderVisual(visual: RadioOptionVisual | undefined): TemplateResult | typeof nothing {
    if (!visual) return nothing;
    if (visual.kind === 'swatch') {
      return html`<span class="visual swatch" part="visual" aria-hidden="true">
        ${visual.colors.map(
          (color) => html`<span class="swatch-color" style=${styleMap({
            backgroundColor: `#${[color.red, color.green, color.blue]
              .map((channel) => channel.toString(16).padStart(2, '0'))
              .join('')}`,
          })}></span>`,
        )}
      </span>`;
    }
    return html`<span
      class="visual text-sample"
      part="visual"
      aria-hidden="true"
      data-scale=${visual.scale ?? 'md'}
      data-font=${visual.font ?? 'system'}
    >${visual.text}</span>`;
  }

  /**
   * Three rows of dot-and-label, because that is what a group of answers looks
   * like. Three is the count, not a guess at the host's: the options have not
   * arrived yet, so the silhouette stands for "a few choices" rather than
   * claiming a number it cannot know. Its size is not stated anywhere:
   * `reservesReadyBox` lays it over the real group, so the rows fill the
   * group's own height at every count and every `--aui-density`.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span
    ><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span
    ><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span>`;
  }

  /**
   * The two arrival states keep the group's box (the reserved-size contract,
   * `docs/components/states.md`): a form whose group grew the moment it
   * started loading would shove every field below it down. The real group is
   * the spacer under `loading` — hidden and inert — and stays on screen
   * under `streaming`; `requestChoice` already refuses a pick outside
   * `ready`, so nothing further has to disable the controls.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const options = this.validatedOptions ?? [];
    const allDisabled = this.formDisabled || options.every((option) => option.disabled === true);
    // The radiogroup element is the root, so it exists only while the group
    // has options to own — the non-ready states render the shared state block
    // instead, and never an ARIA composite with nothing in it.
    return html`
      <div
        class="root"
        part="root"
        role="radiogroup"
        aria-label=${this.label}
        aria-orientation=${this.orientation}
        aria-disabled=${allDisabled ? 'true' : nothing}
      >
        ${repeat(
          options,
          (option) => option.value,
          (option, index) => this.renderOption(option, index),
        )}
      </div>
    `;
  }

  private onChange(event: Event, option: RadioOption): void {
    const control = event.currentTarget as HTMLInputElement;
    const requested = control.checked;
    if (requested) this.requestChoice(option);
    for (const radio of this.renderRoot.querySelectorAll<HTMLInputElement>('.control')) {
      radio.checked = radio.value === this.value;
    }
  }
}

export const RadioGroupEntry = defineComponent({
  name: 'RadioGroup',
  tagName: 'aui-radio-group',
  description:
    'Ask one question whose answer is exactly one of a few, and show every answer at once so ' +
    'a person can compare them. Give each option a description when the label alone would be ' +
    'ambiguous. Put it in the default slot of a Field, which supplies the hint and the error. ' +
    'Reach for a Select when the set is long enough that showing it all would bury the ' +
    'question, and for a Checkbox when the answers are independent rather than mutually ' +
    'exclusive. It captures a PREFERENCE, never an approval: anything a person must agree to ' +
    'before it happens belongs in an ActionCard, whose controls the host application owns. ' +
    'Form-associated: inside a form it submits the picked option value under the element ' +
    'name attribute, which is separate from the name prop that groups the inner radios.',
  props: z.object({
    name: limitedText()
      .trim()
      .min(1)
      .max(MAX_GROUP_NAME_LENGTH)
      .describe(
        'The shared form name that binds these options into one group, e.g. "briefing-depth".',
      ),
    label: limitedText()
      .trim()
      .min(1)
      .max(MAX_GROUP_LABEL_LENGTH)
      .describe(
        'The question these options answer. Read as the group"s accessible name, so give it the same words as the wrapping Field"s label.',
      ),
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
              message: 'Radio option values must be unique.',
            });
          }
          values.add(option.value);
        }
      })
      .describe('At most 100 options, in reading order. Values must be unique.'),
    value: limitedText()
      .max(MAX_OPTION_VALUE_LENGTH)
      .describe('The picked value. Empty until a person has answered.'),
    orientation: z
      .enum(['vertical', 'horizontal'])
      .optional()
      .describe(
        'Whether the options stack down the surface ("vertical") or run across it ("horizontal"). Defaults to "vertical".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the options can be shown.'),
  }),
  elementProperties: [
    { name: 'name', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'options', kind: 'json' },
    { name: 'value', kind: 'string' },
    { name: 'orientation', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    SelectionChanged: {
      browserName: 'aui-radio-changed',
      description: 'Request a different answer without mutating the host-controlled value.',
      detail: z.object({
        value: z.string().describe('The value of the option that is now picked.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'option', 'control', 'visual', 'label', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      name: 'briefing-depth',
      label: 'How much of the workspace should the briefing cover?',
      options: [
        {
          value: 'recent',
          label: 'Recent activity',
          description: 'The last two weeks of changes',
          visual: { kind: 'text', text: 'Aa', scale: 'sm', font: 'system' },
        },
        {
          value: 'quarter',
          label: 'This quarter',
          description: 'Everything since the quarter opened',
          visual: {
            kind: 'swatch',
            colors: [
              { red: 13, green: 111, blue: 106 },
              { red: 250, green: 246, blue: 239 },
            ],
          },
        },
        {
          value: 'everything',
          label: 'The whole workspace',
          description: 'Every document the agent can read',
          disabled: true,
        },
      ],
      value: 'quarter',
      orientation: 'vertical',
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-radio-group
      name=${String(props.name ?? '')}
      label=${String(props.label ?? '')}
      .options=${(props.options as RadioOption[]) ?? []}
      value=${String(props.value ?? '')}
      orientation=${String(props.orientation ?? 'vertical')}
      state=${String(props.state ?? 'ready')}
      @aui-radio-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-radio-group>
  `,
});

registerComponent(RadioGroupEntry);
