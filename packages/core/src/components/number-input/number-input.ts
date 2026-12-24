import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import { FormAssociation } from '../../form-association.js';
import styles from './number-input.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this number ready' },
  streaming: {
    title: 'The number is still arriving',
    detail: 'Its current value is not known yet.',
  },
  empty: {
    title: 'No number to enter',
    detail: 'This field has no quantity attached to it.',
    action: 'Ask a different question',
  },
  error: {
    title: 'Could not show this number field',
    detail: 'It arrived without enough information to name the value.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this number was saved',
    detail: 'Wait for the connection to return before changing it.',
    action: 'Reconnect',
  },
  ready: { title: 'Number' },
} as const satisfies SurfaceStateCopy;

/** What a form says when this field is required and holds no number. */
const REQUIRED_MESSAGE = 'This field needs a number before the form can be sent.';
/** What a form says when the host's number sits outside the declared range. */
const RANGE_MESSAGE = 'This number is outside the range this field accepts.';
/** What a form says when the value is not a number at all. */
const BAD_INPUT_MESSAGE = 'This field was given something that is not a number.';

type RequestEventName =
  | 'aui-number-input-requested'
  | 'aui-number-input-decrement-requested'
  | 'aui-number-input-increment-requested';

/**
 * One host-controlled numeric field with native number semantics and optional
 * step controls. It reports requested values but never adopts them: the host
 * remains the only authority for the value displayed on the next render.
 *
 * ### In a form
 *
 * Form-associated: inside a `<form>` it submits its number as a string under
 * its `name` attribute, `required` on the host makes a missing number
 * `valueMissing`, and a host value outside `min`/`max` is reported as
 * `rangeUnderflow`/`rangeOverflow`. See `docs/components/using-components.md`.
 */
@customElement('aui-number-input')
export class NumberInput extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** This element carries its own value in a form. See `form-association.ts`. */
  static readonly formAssociated = true;

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  private readonly form = new FormAssociation(this, {
    formValue: () => (Number.isFinite(this.value) ? String(this.value) : null),
    empty: () => typeof this.value !== 'number' || !Number.isFinite(this.value),
    flags: () => ({
      badInput: typeof this.value !== 'number',
      rangeUnderflow: Number.isFinite(this.value) && Number.isFinite(this.min) && this.value < this.min,
      rangeOverflow: Number.isFinite(this.value) && Number.isFinite(this.max) && this.value > this.max,
    }),
    message: (flags) =>
      this.error.trim() ||
      (flags.badInput === true
        ? BAD_INPUT_MESSAGE
        : flags.valueMissing === true
          ? REQUIRED_MESSAGE
          : RANGE_MESSAGE),
    snapshot: () => this.value,
    adopt: (value) => {
      const next = typeof value === 'string' ? Number(value) : value;
      this.value = typeof next === 'number' ? next : Number.NaN;
    },
  });

  /** The authoritative number supplied by the host. */
  @property({ type: Number }) accessor value = 0;

  /** The visible and accessible name of the number field. */
  @property({ type: String }) accessor label = '';

  /** Guidance shown below the label and associated with the native input. */
  @property({ type: String }) accessor help = '';

  /** A human-readable validation error, announced when present. */
  @property({ type: String }) accessor error = '';

  /** The smallest value the host accepts. NaN means no lower bound. */
  @property({ type: Number }) accessor min = Number.NaN;

  /** The largest value the host accepts. NaN means no upper bound. */
  @property({ type: Number }) accessor max = Number.NaN;

  /** The amount requested by either step control. Must be greater than zero. */
  @property({ type: Number }) accessor step = 1;

  /** Whether the field and both step controls are unavailable. */
  @property({ type: Boolean }) accessor disabled = false;

  /** Whether the value can be inspected but not changed. */
  @property({ type: Boolean, attribute: 'readonly' }) accessor readOnly = false;

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (
      typeof this.label !== 'string' ||
      this.label.trim() === '' ||
      typeof this.value !== 'number' ||
      !Number.isFinite(this.value) ||
      typeof this.min !== 'number' ||
      (!Number.isFinite(this.min) && !Number.isNaN(this.min)) ||
      typeof this.max !== 'number' ||
      (!Number.isFinite(this.max) && !Number.isNaN(this.max)) ||
      typeof this.step !== 'number' ||
      !Number.isFinite(this.step) ||
      this.step <= 0 ||
      (Number.isFinite(this.min) && Number.isFinite(this.max) && this.min > this.max)
    ) return 'error';
    return supplied;
  }

  /** The browser resets this field to the number it was first rendered with. */
  formResetCallback(): void {
    this.form.reset();
  }

  /** A disabled fieldset or form disables the field with it. */
  formDisabledCallback(disabled: boolean): void {
    this.form.disabledChanged(disabled);
  }

  /** Session restore and back/forward hand the last submitted number back. */
  formStateRestoreCallback(state: string | File | FormData): void {
    this.form.restore(state);
  }

  private get effectiveStep(): number {
    return Number.isFinite(this.step) && this.step > 0 ? this.step : 1;
  }

  private clamp(requested: number): number {
    let value = requested;
    if (Number.isFinite(this.min)) value = Math.max(this.min, value);
    if (Number.isFinite(this.max)) value = Math.min(this.max, value);
    return value;
  }

  private emitRequest(name: RequestEventName, requested: number): void {
    if (!Number.isFinite(requested) || this.disabled || this.readOnly || this.stateKind !== 'ready') return;
    const value = this.clamp(requested);
    this.dispatchEvent(
      new CustomEvent(name, {
        detail: { value },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private requestInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const requested = input.valueAsNumber;
    if (!Number.isFinite(requested)) {
      // Empty text is also how native number inputs expose an in-progress
      // sign or decimal separator. Keep that transient edit in the control so
      // a person can finish the number; change/blur restores the host value if
      // it never becomes a finite request.
      if (this.disabled || this.readOnly || this.stateKind !== 'ready') {
        this.restoreHostValue(input);
      }
      return;
    }
    this.emitRequest('aui-number-input-requested', requested);
    // A request is not acceptance. Restore the value the host still owns so a
    // rejected or ignored edit cannot leave the native control visually ahead
    // of the public property indefinitely. A synchronous host listener may set
    // `value` during dispatch; that accepted value is the one restored here.
    this.restoreHostValue(input);
  }

  private restoreHostValue(input: HTMLInputElement): void {
    input.value = Number.isFinite(this.value) ? String(this.value) : '';
  }

  private requestStep(direction: -1 | 1): void {
    // Precision keeps common decimal steps (0.1 + 0.2) from leaking a binary
    // floating-point tail into the public request event.
    const requested = Number.parseFloat(
      (this.value + direction * this.effectiveStep).toPrecision(15),
    );
    this.emitRequest(
      direction < 0
        ? 'aui-number-input-decrement-requested'
        : 'aui-number-input-increment-requested',
      requested,
    );
  }

  private renderNotice(kind: SurfaceState): TemplateResult | typeof nothing {
    if (kind !== 'loading' && kind !== 'streaming' && kind !== 'offline') return nothing;
    const copy = NumberInput.stateCopy[kind];
    return html`
      <span
        class="state state-notice"
        part="state"
        data-kind=${kind}
        aria-label=${`${copy.title}${copy.detail ? `. ${copy.detail}` : ''}`}
      >${stateMark(kind)}
        <span class="notice-title">${copy.title}</span>
        ${copy.detail ? html`<span class="notice-detail">${copy.detail}</span>` : nothing}
      </span>
    `;
  }

  private renderNumber(kind: SurfaceState = 'ready'): TemplateResult {
    const context = this.locale.context;
    const describedBy = [this.help ? 'number-input-help' : '', this.error ? 'number-input-error' : '']
      .filter(Boolean)
      .join(' ');
    const inactive = kind !== 'ready';
    const controlsDisabled = this.disabled || this.readOnly || inactive;
    const atMin = Number.isFinite(this.min) && this.value <= this.min;
    const atMax = Number.isFinite(this.max) && this.value >= this.max;

    return html`
      <div
        class="root"
        part="root"
        aria-busy=${kind === 'loading' || kind === 'streaming' ? 'true' : nothing}
      >
        <div class="heading">
          <label class="label" part="label" for="number-input-control">${this.label}</label>
          ${this.renderNotice(kind)}
        </div>
        <p id="number-input-help" class="help" part="help" ?hidden=${!this.help}>${this.help}</p>

        <div class="control" part="control">
          <button
            class="stepper decrement"
            part="decrement"
            type="button"
            aria-label=${formatMessage(context, 'numberInput.decrease', 'Decrease {label}', { label: this.label })}
            ?disabled=${controlsDisabled || atMin}
            @click=${() => this.requestStep(-1)}
          >
            <span aria-hidden="true">−</span>
          </button>
          <input
            id="number-input-control"
            class="input"
            part="input"
            type="number"
            inputmode="decimal"
            .value=${Number.isFinite(this.value) ? String(this.value) : ''}
            min=${Number.isFinite(this.min) ? String(this.min) : nothing}
            max=${Number.isFinite(this.max) ? String(this.max) : nothing}
            step=${String(this.effectiveStep)}
            aria-label=${this.label}
            aria-describedby=${describedBy || nothing}
            aria-invalid=${this.error ? 'true' : nothing}
            ?disabled=${this.disabled || inactive}
            ?readonly=${this.readOnly}
            @input=${(event: Event) => this.requestInput(event)}
            @change=${(event: Event) => this.restoreHostValue(event.target as HTMLInputElement)}
          />
          <button
            class="stepper increment"
            part="increment"
            type="button"
            aria-label=${formatMessage(context, 'numberInput.increase', 'Increase {label}', { label: this.label })}
            ?disabled=${controlsDisabled || atMax}
            @click=${() => this.requestStep(1)}
          >
            <span aria-hidden="true">+</span>
          </button>
        </div>

        <p id="number-input-error" class="error" part="error" role="alert" ?hidden=${!this.error}>
          ${this.error}
        </p>
      </div>
    `;
  }

  protected override renderReady(): TemplateResult {
    return this.renderNumber();
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    const content = kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline'
      ? this.renderNumber(kind)
      : this.renderStateBlock(kind);
    return this.renderSurface(content);
  }
}

const VALUE_DETAIL = z.object({
  value: z.number().finite().describe('The requested value, already clamped to the declared range.'),
});

export const NumberInputEntry = defineComponent({
  name: 'NumberInput',
  tagName: 'aui-number-input',
  description:
    'Ask for a quantity with a native number field and optional decrement and increment controls. ' +
    'The host owns the value: typing or pressing a step control only requests a clamped next value, ' +
    'and the component never treats that request as accepted. Use help for guidance and error for a ' +
    'rejected value; both are associated with the native input. ' +
    'Form-associated: inside a form it submits its number as a string under the element ' +
    'name attribute, and a value outside min or max is reported as a range error.',
  props: z.object({
    value: z.number().finite().describe('The authoritative number supplied by the host.'),
    label: z.string().trim().min(1).describe('The visible and accessible name of the number field.'),
    help: z.string().optional().describe('Guidance shown below the label and read with the input.'),
    error: z
      .string()
      .optional()
      .describe('A human-readable validation error. Leave empty while the value is accepted.'),
    min: z.number().finite().optional().describe('The smallest value the host accepts.'),
    max: z.number().finite().optional().describe('The largest value the host accepts.'),
    step: z.number().finite().positive().optional().describe('The positive amount requested by each step control.'),
    disabled: z.boolean().optional().describe('Whether the field and step controls are unavailable.'),
    readOnly: z.boolean().optional().describe('Whether the value can be inspected but not changed.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the number can be shown.'),
  }),
  elementProperties: [
    { name: 'value', kind: 'number' },
    { name: 'label', kind: 'string' },
    { name: 'help', kind: 'string' },
    { name: 'error', kind: 'string' },
    { name: 'min', kind: 'number' },
    { name: 'max', kind: 'number' },
    { name: 'step', kind: 'number' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'readOnly', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    InputRequested: {
      browserName: 'aui-number-input-requested',
      description: 'Ask the host to adopt a number typed into the native field.',
      detail: VALUE_DETAIL,
    },
    DecrementRequested: {
      browserName: 'aui-number-input-decrement-requested',
      description: 'Ask the host to adopt one clamped step below the authoritative value.',
      detail: VALUE_DETAIL,
    },
    IncrementRequested: {
      browserName: 'aui-number-input-increment-requested',
      description: 'Ask the host to adopt one clamped step above the authoritative value.',
      detail: VALUE_DETAIL,
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'help', 'control', 'decrement', 'input', 'increment', 'error', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      value: 4,
      label: 'Concurrent tasks',
      help: 'Choose between 1 and 12 tasks.',
      error: '',
      min: 1,
      max: 12,
      step: 1,
      disabled: false,
      readOnly: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-number-input
      .value=${Number(props.value ?? 0)}
      label=${String(props.label ?? '')}
      help=${String(props.help ?? '')}
      error=${String(props.error ?? '')}
      .min=${props.min === undefined ? Number.NaN : Number(props.min)}
      .max=${props.max === undefined ? Number.NaN : Number(props.max)}
      .step=${Number(props.step ?? 1)}
      ?disabled=${props.disabled === true}
      ?readonly=${props.readOnly === true}
      state=${String(props.state ?? 'ready')}
      @aui-number-input-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-number-input-decrement-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-number-input-increment-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-number-input>
  `,
});

registerComponent(NumberInputEntry);
