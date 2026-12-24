import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { FormAssociation } from '../../form-association.js';
import styles from './slider.css?inline';

/** What a form says when this range is required and holds no position. */
const REQUIRED_MESSAGE = 'This range needs a position before the form can be sent.';
/** What a form says when the host's position sits outside the declared range. */
const RANGE_MESSAGE = 'This position is outside the range this control accepts.';

const STATE_COPY = {
  loading: { title: 'Getting this range ready' },
  streaming: {
    title: 'This range is still arriving',
    detail: 'Its current position is not known yet.',
  },
  empty: {
    title: 'No range to choose from',
    detail: 'Nothing here can be adjusted.',
    action: 'Ask a different question',
  },
  error: {
    title: 'Could not show this range',
    detail: 'Its label or numeric limits are not valid.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this value was saved',
    detail: 'The last confirmed position remains on screen until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Range' },
} as const satisfies SurfaceStateCopy;

/** The proposed position reported by either phase of a native range gesture. */
export type SliderRequestDetail = Readonly<{ value: number }>;

/**
 * A native, host-controlled range input.
 *
 * The browser owns pointer, touch, keyboard, RTL and platform accessibility
 * behaviour; Slider only styles the native control and reports proposed
 * values. `input` requests are continuous while a gesture moves and `change`
 * requests commit the gesture. Neither request mutates `value`: the host may
 * accept, clamp, validate or reject the proposal, then render the next value.
 *
 * ### In a form
 *
 * Form-associated: inside a `<form>` it submits the position on screen as a
 * string under its `name` attribute, `required` on the host makes a missing
 * position `valueMissing`, and a host value outside `min`/`max` is reported as
 * `rangeUnderflow`/`rangeOverflow`. See `docs/components/using-components.md`.
 */
@customElement('aui-slider')
export class Slider extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** This element carries its own value in a form. See `form-association.ts`. */
  static readonly formAssociated = true;

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  private readonly form = new FormAssociation(this, {
    // The position actually on screen — the clamped one — because that is the
    // answer a person can see they are giving. A host value outside the
    // declared range is still reported, as the flags below.
    formValue: () => (Number.isFinite(this.value) ? String(this.confirmedValue) : null),
    empty: () => typeof this.value !== 'number' || !Number.isFinite(this.value),
    flags: () => ({
      rangeUnderflow: Number.isFinite(this.value) && this.value < this.min,
      rangeOverflow: Number.isFinite(this.value) && this.value > this.max,
    }),
    message: (flags) => (flags.valueMissing === true ? REQUIRED_MESSAGE : RANGE_MESSAGE),
    snapshot: () => this.value,
    adopt: (value) => {
      const next = typeof value === 'string' ? Number(value) : value;
      this.value = typeof next === 'number' ? next : Number.NaN;
    },
  });

  /** Visible words that name the adjustable value. */
  @property({ type: String }) accessor label = '';

  /** Current host-confirmed value. User gestures never mutate it locally. */
  @property({ type: Number }) accessor value = 0;

  /** Lowest allowed value. Must be finite and less than max. */
  @property({ type: Number }) accessor min = 0;

  /** Highest allowed value. Must be finite and greater than min. */
  @property({ type: Number }) accessor max = 100;

  /** Native movement increment. Must be a finite number greater than zero. */
  @property({ type: Number }) accessor step = 1;

  /** Human-readable current value, such as "About 30 minutes". */
  @property({ type: String, attribute: 'value-text' }) accessor valueText = '';

  /** Whether the range is out of action entirely. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Last continuous proposal, retained for the native control that produced it. */
  private readonly pendingProposals = new WeakMap<HTMLInputElement, number>();

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (
      typeof this.label !== 'string' ||
      this.label.trim() === '' ||
      typeof this.valueText !== 'string' ||
      !Number.isFinite(this.value) ||
      !Number.isFinite(this.min) ||
      !Number.isFinite(this.max) ||
      !Number.isFinite(this.step) ||
      this.max <= this.min ||
      this.step <= 0
    ) {
      return 'error';
    }
    return supplied;
  }

  /** The browser resets this range to the position it first rendered with. */
  formResetCallback(): void {
    this.form.reset();
  }

  /** A disabled fieldset or form disables the range with it. */
  formDisabledCallback(disabled: boolean): void {
    this.form.disabledChanged(disabled);
  }

  /** Session restore and back/forward hand the last submitted position back. */
  formStateRestoreCallback(state: string | File | FormData): void {
    this.form.restore(state);
  }

  private get confirmedValue(): number {
    return Math.min(this.max, Math.max(this.min, this.value));
  }

  private get position(): number {
    return ((this.confirmedValue - this.min) / (this.max - this.min)) * 100;
  }

  private request(event: Event, phase: 'input' | 'change'): void {
    const control = event.currentTarget as HTMLInputElement;
    const nativeProposal = control.valueAsNumber;
    const pendingProposal = this.pendingProposals.get(control);
    // Restoring a controlled native input during `input` means some browsers
    // report that restored value again at `change`. Retain the final continuous
    // proposal so the commit event still names where the gesture actually
    // ended when the host deliberately rejected or delayed intermediate input.
    const proposed =
      phase === 'change' &&
      pendingProposal !== undefined &&
      nativeProposal === this.confirmedValue
        ? pendingProposal
        : nativeProposal;

    if (phase === 'input') {
      if (Number.isFinite(nativeProposal)) this.pendingProposals.set(control, nativeProposal);
      else this.pendingProposals.delete(control);
    }
    if (phase === 'change') this.pendingProposals.delete(control);

    // A range mutates its own DOM value before firing either native event.
    // Restore the host-confirmed position synchronously so the element remains
    // genuinely controlled even when the host rejects or delays the request.
    control.valueAsNumber = this.confirmedValue;
    if (!Number.isFinite(proposed) || this.disabled) return;

    this.dispatchEvent(
      new CustomEvent(`aui-slider-${phase}-requested`, {
        detail: { value: proposed } satisfies SliderRequestDetail,
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * The heading line, then the track under it — the two rows this component
   * draws. `slider.css` flattens the second bar to the track's own 8px pill so
   * the placeholder does not promise a second line of prose.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const shownValue = this.valueText.trim() || String(this.confirmedValue);

    return html`
      <div class="root" part="root">
        <div class="heading" part="heading">
          <label class="label" part="label" for="slider-control">${this.label}</label>
          <span class="value" part="value" aria-hidden="true">${shownValue}</span>
        </div>
        <div class="control-wrap">
          <span class="track" part="track" aria-hidden="true">
            <span class="fill" part="fill" style=${`inline-size: ${this.position}%`}></span>
          </span>
          <input
            id="slider-control"
            class="control"
            part="control"
            type="range"
            min=${this.min}
            max=${this.max}
            step=${this.step}
            .valueAsNumber=${this.confirmedValue}
            aria-label=${this.label}
            aria-valuetext=${this.valueText.trim() || nothing}
            ?disabled=${this.disabled}
            @input=${(event: Event) => this.request(event, 'input')}
            @change=${(event: Event) => this.request(event, 'change')}
          />
          <span
            class="thumb"
            part="thumb"
            style=${`inset-inline-start: ${this.position}%`}
            aria-hidden="true"
          ></span>
        </div>
      </div>
    `;
  }
}

export const SliderEntry = defineComponent({
  name: 'Slider',
  tagName: 'aui-slider',
  description:
    'Let a person propose one numeric value from a bounded range. Slider is strictly host-controlled: ' +
    'it emits continuous InputRequested events while the native thumb moves and one ChangeRequested ' +
    'event when the gesture commits, but never changes its value prop. The host accepts, validates or ' +
    'rejects each proposal. Use valueText when the number needs human words, such as "About 30 minutes". ' +
    'Use a TextInput or Select when exact entry or a short set of named options matters more than position. ' +
    'Form-associated: inside a form it submits the position on screen as a string under the element name attribute.',
  props: z.object({
    label: z.string().trim().min(1).describe('Visible words naming what the range adjusts, e.g. "Briefing length".'),
    value: z.number().finite().describe('Current host-confirmed value. User gestures never mutate it locally.'),
    min: z.number().finite().describe('Lowest allowed value. Must be less than max.'),
    max: z.number().finite().describe('Highest allowed value. Must be greater than min.'),
    step: z.number().finite().positive().describe('Native movement increment. Must be greater than zero.'),
    valueText: z
      .string()
      .optional()
      .describe('Human-readable current value announced instead of the bare number, e.g. "About 30 minutes".'),
    disabled: z.boolean().optional().describe('Whether the range is out of action entirely.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the confirmed value and limits are known.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'value', kind: 'number' },
    { name: 'min', kind: 'number' },
    { name: 'max', kind: 'number' },
    { name: 'step', kind: 'number' },
    { name: 'valueText', kind: 'string' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    InputRequested: {
      browserName: 'aui-slider-input-requested',
      description: 'Report a proposed value continuously while the native range gesture moves.',
      detail: z.object({
        value: z.number().finite().describe('Value proposed by the native range control.'),
      }),
    },
    ChangeRequested: {
      browserName: 'aui-slider-change-requested',
      description: 'Report the proposed value when the native range gesture commits.',
      detail: z.object({
        value: z.number().finite().describe('Committed value proposed by the native range control.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'heading', 'label', 'value', 'track', 'fill', 'control', 'thumb', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Briefing length',
      value: 30,
      min: 10,
      max: 60,
      step: 5,
      valueText: 'About 30 minutes',
      disabled: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-slider
      label=${String(props.label ?? '')}
      .value=${Number(props.value ?? 0)}
      .min=${Number(props.min ?? 0)}
      .max=${Number(props.max ?? 100)}
      .step=${Number(props.step ?? 1)}
      value-text=${String(props.valueText ?? '')}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-slider-input-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-slider-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-slider>
  `,
});

registerComponent(SliderEntry);
