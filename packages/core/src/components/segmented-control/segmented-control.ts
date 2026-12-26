import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { RadioChoiceController } from '../../controllers/radio-choice-controller.js';
import { formatNumber, getLocaleContext, type LocaleContext } from '../../localization.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './segmented-control.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the options' },
  streaming: { title: 'The options are still arriving', detail: 'Wait for the full set before choosing.' },
  empty: {
    title: 'No options to choose between',
    detail: 'This setting arrived with nothing to pick from.',
    action: 'Ask for the options again',
  },
  error: {
    title: 'Could not show these options',
    detail: 'It needs a name and up to six options, each with its own value and label.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last known choice',
    detail: 'The connection dropped, so it cannot be changed here yet.',
    action: 'Reconnect',
  },
  ready: { title: 'Options' },
} as const satisfies SurfaceStateCopy;

export const SEGMENTED_CONTROL_LIMITS = Object.freeze({
  label: 160,
  value: 128,
  optionLabel: 40,
  count: 9_999_999,
  maxOptions: 6,
});

const LIMITS = SEGMENTED_CONTROL_LIMITS;

const optionSchema = z.object({
  value: limitedText().trim().min(1).max(LIMITS.value).describe('The value reported when this option is chosen. Unique in the set.'),
  label: limitedText().trim().min(1).max(LIMITS.optionLabel).describe('One or two short words a person reads.'),
  count: wholeNumber().min(0).max(LIMITS.count).optional().describe('How many things this option covers, drawn after the label.'),
  disabled: z.boolean().optional().describe('Whether this option cannot be chosen right now.'),
});

/** One option in the strip: the value reported and the words a person reads. */
export type SegmentedControlOption = z.infer<typeof optionSchema>;

/** What a request carries: the value the person asked for. */
export type SegmentedControlSelectionDetail = { readonly value: string };

const propsSchema = z.object({
  label: limitedText().trim().min(1).max(LIMITS.label).describe('What is being chosen, such as "Time range". Read as the accessible name of the group and not drawn.'),
  options: z
    .array(optionSchema)
    .max(LIMITS.maxOptions)
    .superRefine((options, context) => {
      if (new Set(options.map((option) => option.value)).size !== options.length) {
        context.addIssue({ code: 'custom', message: 'Option values must be unique.' });
      }
    })
    .describe('Up to six options in reading order; one alone is no choice. Values must be unique.'),
  value: limitedText().max(LIMITS.value).describe('The chosen value, set by the host. Empty when nothing is chosen.'),
  size: z.enum(['sm', 'md']).optional().describe('Height of the strip: "md" by default, "sm" for a dense toolbar.'),
  stretch: z.boolean().optional().describe('Whether the options share the full width of the container. Defaults to false.'),
  disabled: z.boolean().optional().describe('Whether the whole strip is unavailable while its choice stays readable. Defaults to false.'),
  state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Use "ready" once the options can be shown.'),
});

/**
 * One value chosen from a few short options in a single compact strip.
 *
 * The value belongs to the host: a press reports what was asked for, and the
 * strip changes only when `value` does.
 */
@customElement('aui-segmented-control')
export class SegmentedControl extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What is being chosen. The accessible name of the group. */
  @property({ type: String }) accessor label = '';
  @property({ type: Array }) accessor options: readonly SegmentedControlOption[] = [];
  /** The chosen value. Only the host changes it. */
  @property({ type: String }) accessor value = '';
  @property({ type: String, reflect: true }) accessor size: 'sm' | 'md' = 'md';
  @property({ type: Boolean, reflect: true }) accessor stretch = false;
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  private readonly choice = new RadioChoiceController(this, {
    choices: () => this.drawnOptions,
    value: () => this.value,
    interactive: () => this.stateKind === 'ready' && !this.disabled,
    request: (value) =>
      this.dispatchEvent(
        new CustomEvent<SegmentedControlSelectionDetail>('aui-segmented-control-selection-requested', {
          detail: { value },
          bubbles: true,
          composed: true,
        }),
      ),
  });

  /** Checked once per update, because every option's render reads the state. */
  private valid = false;

  protected override willUpdate(): void {
    const { label, options, value, size } = this;
    this.valid = propsSchema.safeParse({ label, options, value, size, state: 'ready' }).success;
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready' && supplied !== 'streaming' && supplied !== 'offline') return supplied;
    if (supplied === 'ready' && Array.isArray(this.options) && this.options.length === 0) return 'empty';
    return this.valid ? supplied : 'error';
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /** Under `loading` the strip is drawn before its options are known to be good. */
  private get drawnOptions(): readonly SegmentedControlOption[] {
    return this.valid ? this.options : [];
  }

  /** Focus the chosen option, or the first one that can be chosen. */
  override focus(options?: FocusOptions): void {
    this.choice.focus(options);
  }

  private renderOption(option: SegmentedControlOption, tabStop: string | undefined, context: LocaleContext): TemplateResult {
    const inert = this.disabled || option.disabled === true || this.stateKind !== 'ready';
    return html`<button
      class="option"
      part="option"
      type="button"
      role="radio"
      data-focus-key=${option.value}
      aria-checked=${String(option.value === this.value)}
      aria-disabled=${inert ? 'true' : nothing}
      tabindex=${option.value === tabStop ? 0 : -1}
      @click=${() => this.choice.choose(option)}
      @keydown=${this.choice.onKeyDown}
      @focus=${this.choice.onFocus}
      @blur=${this.choice.onBlur}
    ><span class="label" part="label" dir="auto">${option.label}</span
      >${option.count === undefined
        ? nothing
        : html` <span class="count" part="count">${formatNumber(option.count, context)}</span>`}</button>`;
  }

  protected override renderReady(): TemplateResult {
    const options = this.drawnOptions;
    const { tabStop } = this.choice;
    const context = getLocaleContext(this);
    if (options.length === 0) return html`<div class="root" part="root"></div>`;
    return html`<div
      class="root"
      part="root"
      role="radiogroup"
      aria-label=${this.label}
      aria-disabled=${this.disabled || this.stateKind !== 'ready' ? 'true' : nothing}
    >
      ${repeat(options, (option) => option.value, (option) => this.renderOption(option, tabStop, context))}
    </div>`;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }
}

export const SegmentedControlEntry = defineComponent({
  name: 'SegmentedControl',
  tagName: 'aui-segmented-control',
  description:
    'Let a person choose one value from up to six short options in one compact strip, such as a time range, ' +
    'a unit or a density. Keep each label to one or two words and pass the chosen value. The strip reports ' +
    'what was asked for and changes only when the host sets value. It chooses a VALUE: to switch between ' +
    'views of the same thing use Tabs, whose "pill" variant looks similar, and for longer options, ' +
    'descriptions or a form answer use RadioGroup.',
  whenToUse: 'Use it for a small setting that applies at once, where every option is worth seeing and fits on one line.',
  doNotUse:
    'Do not use it to switch views (Tabs), for more than six options (Select), for options that need explaining ' +
    '(RadioGroup) or a preview (OptionCards), for on and off (Toggle), or to approve anything (ActionCard).',
  alternatives: ['Tabs', 'RadioGroup', 'OptionCards', 'Select', 'Toggle'],
  props: propsSchema,
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'options', kind: 'json' },
    { name: 'value', kind: 'string' },
    { name: 'size', kind: 'string' },
    { name: 'stretch', kind: 'boolean' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    SelectionRequested: {
      browserName: 'aui-segmented-control-selection-requested',
      description: 'Report the value a person asked for. Nothing changes until the host sets value.',
      detail: z.object({ value: z.string().describe('The value of the option that was asked for.') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'option', 'label', 'count', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Show requests',
      options: [
        { value: 'open', label: 'Open', count: 12 },
        { value: 'waiting', label: 'Waiting', count: 3 },
        { value: 'closed', label: 'Closed', count: 148 },
      ],
      value: 'open',
      size: 'md',
      stretch: false,
      disabled: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-segmented-control
      label=${String(props.label ?? '')}
      .options=${(props.options as SegmentedControlOption[]) ?? []}
      value=${String(props.value ?? '')}
      size=${String(props.size ?? 'md')}
      ?stretch=${props.stretch === true}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-segmented-control-selection-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-segmented-control>
  `,
});

registerComponent(SegmentedControlEntry);
