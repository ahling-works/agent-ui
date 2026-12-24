import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { FormAssociation } from '../../form-association.js';
import styles from './checkbox.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this option ready' },
  streaming: {
    title: 'This option is still arriving',
    detail: 'Whether it is ticked is not known yet.',
  },
  empty: {
    title: 'Nothing to tick here',
    detail: 'No option has been put to you on this screen.',
    action: 'Ask a different question',
  },
  error: {
    title: 'Could not show this option',
    detail: 'It arrived with no words on it, so what ticking it would mean is unknown.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this answer was saved',
    detail: 'The last confirmed answer remains until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Option' },
} as const satisfies SurfaceStateCopy;

const MAX_LABEL_LENGTH = 200;

/** What a form says when this box is required and nobody has ticked it. */
const REQUIRED_MESSAGE = 'This box has to be ticked before the form can be sent.';

/**
 * One labelled box a person ticks: an independent yes/no that stands on its
 * own. Designed to sit in the default slot of a `aui-field`, which supplies
 * the hint and the error.
 *
 * **This captures a preference; it is NOT an approval gate.** A checkbox
 * records an independent yes/no — include archived documents, keep the draft —
 * and nothing it emits authorises an action. Anything a person must approve
 * before it happens belongs in `aui-action-card`, whose confirm and decline
 * controls are projected light-DOM children of the host app, so a blocked or
 * failed custom element can never take the consent control down with it (this
 * repo's issue #18). Never label one "I approve": an approval must not live
 * inside a shadow root.
 *
 * ### Why it carries its own `label` even inside a Field
 *
 * The same reason `aui-text-input` does: a Field's label is rendered in the
 * FIELD's shadow root, and neither `aria-labelledby` nor an implicit `<label>`
 * wrapper crosses a shadow boundary. The `<label>` here is inside this
 * component's own root, so it does name the box — and `aria-label` carries the
 * same words so the name survives even if the visible text is ever restyled
 * away.
 *
 * ### Indeterminate is a DOM property, never a class
 *
 * A half-ticked box (some children of a group selected, not all) exists only
 * as `input.indeterminate`; there is no attribute for it and no `:checked`
 * state that describes it. Drawing it with a class alone would leave the
 * control announcing a plain "not ticked" — the exact opposite of what a
 * partially-selected group means. So the property is bound and
 * `aria-checked="mixed"` is set alongside it.
 *
 * Reports what was requested; it never acts on it. `checked` and
 * `indeterminate` are host-controlled, so the native input is restored after
 * each proposal until the host confirms the next answer. Takes data and
 * tokens only — no transport, no host handle, no protocol vocabulary (P1).
 *
 * ### In a form
 *
 * Form-associated: inside a `<form>` a ticked box submits `on` under its
 * `name` attribute and an unticked one submits nothing at all — the native
 * checkbox contract — and `required` on the host makes an unticked box
 * `valueMissing`. See `docs/components/using-components.md`.
 */
@customElement('aui-checkbox')
export class Checkbox extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** This element carries its own value in a form. See `form-association.ts`. */
  static readonly formAssociated = true;

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  private readonly form = new FormAssociation(this, {
    // `'on'` or nothing, exactly as a native checkbox: an unticked box is not
    // an empty entry in the submitted data, it is no entry at all.
    formValue: () => (this.checked ? 'on' : null),
    empty: () => !this.checked,
    message: () => REQUIRED_MESSAGE,
    snapshot: () => this.checked,
    adopt: (value) => {
      this.checked = value === true || value === 'on';
    },
  });

  /** What ticking this box means. Read as the control's accessible name. */
  @property({ type: String }) accessor label = '';

  /** Whether the box is ticked. */
  @property({ type: Boolean }) accessor checked = false;

  /** Whether the confirmed answer is partly yes — some of what this covers, not all. */
  @property({ type: Boolean, reflect: true }) accessor indeterminate = false;

  /** Whether the box is out of action entirely — not focusable, not tickable. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Whether the confirmed answer can be inspected but not changed. */
  @property({ type: Boolean, attribute: 'readonly', reflect: true }) accessor readOnly = false;

  /** Whether the current answer has been rejected. Announced as aria-invalid. */
  @property({ type: Boolean, reflect: true }) accessor invalid = false;

  /**
   * A box with no words is a box nobody can name.
   *
   * Model-generated props will eventually arrive with an empty label, and the
   * honest answer is the error state — which says what is missing — rather
   * than an unlabelled square that is invisible to a screen reader and looks
   * deliberate to everyone else. The same rule `aui-button` applies.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && (typeof this.label !== 'string' || this.label.trim() === '')
      ? 'error'
      : kind;
  }

  /** The browser resets this box to the answer it was first rendered with. */
  formResetCallback(): void {
    this.form.reset();
  }

  /** A disabled fieldset or form disables the box with it. */
  formDisabledCallback(disabled: boolean): void {
    this.form.disabledChanged(disabled);
  }

  /** Session restore and back/forward hand the last submitted answer back. */
  formStateRestoreCallback(state: string | File | FormData): void {
    this.form.restore(state);
  }

  private preserveReadOnly(event: Event): void {
    if (this.readOnly) event.preventDefault();
  }

  private onChange(event: Event): void {
    // Read from the event's own target rather than a query: the element that
    // fired is the element that changed.
    const input = event.target as HTMLInputElement;
    const requested = input.checked;
    // The native checkbox mutates before `change`. Restore the host-confirmed
    // properties synchronously so a delayed or rejected controlled update
    // never leaves the DOM disagreeing with the public properties.
    input.checked = this.checked;
    input.indeterminate = this.indeterminate;
    if (this.disabled || this.readOnly || this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-checked-changed', {
        detail: { checked: requested },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * The box, then the words beside it — the one row this component draws.
   * Its size is not stated anywhere: `reservesReadyBox` lays it over the real
   * row, so the box and the line fill the row's own height, with nothing for
   * `checkbox.css` to state.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-block"></span
      ><span class="sk-line"></span></span>`;
  }

  /**
   * The two arrival states keep the row's box (the reserved-size contract,
   * `docs/components/states.md`): a list of checkboxes whose box grew the
   * moment one started loading would shove every option below it down. The
   * real box is the spacer under `loading` — hidden and inert — and stays on
   * screen under `streaming`; `onChange` already refuses a tick outside
   * `ready`, restoring the host-confirmed value synchronously, so nothing
   * further has to disable it.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    // `.checked` and `.indeterminate` are PROPERTY bindings. The `checked`
    // attribute is only the input's DEFAULT state, so binding it would let the
    // box drift from the value the host set the moment anybody ticked it; and
    // `indeterminate` has no attribute at all.
    //
    // `aria-checked` is set ONLY for the mixed case. A native checkbox already
    // exposes ticked and unticked from its own state, and an `aria-checked`
    // that contradicts that state is a defect axe reports — "mixed" is the one
    // value the native state cannot express on its own.
    return html`
      <div class="root" part="root">
        <label class="box">
          <input
            class="control"
            part="control"
            type="checkbox"
            aria-label=${this.label}
            aria-checked=${this.indeterminate ? 'mixed' : nothing}
            aria-readonly=${this.readOnly ? 'true' : nothing}
            aria-invalid=${this.invalid ? 'true' : nothing}
            .checked=${this.checked}
            .indeterminate=${this.indeterminate}
            ?disabled=${this.disabled}
            @click=${(event: Event) => this.preserveReadOnly(event)}
            @change=${(event: Event) => this.onChange(event)}
          />
          <span class="label" part="label">${this.label}</span>
        </label>
      </div>
    `;
  }
}

export const CheckboxEntry = defineComponent({
  name: 'Checkbox',
  tagName: 'aui-checkbox',
  description:
    'Ask one independent yes/no question and let a person answer it with a tick. Use it when ' +
    'the answer stands on its own — include archived documents, keep the draft — and reach ' +
    'for a RadioGroup instead when exactly one of several answers must be chosen. Put it in ' +
    'the default slot of a Field, which supplies the hint and the error. Set indeterminate ' +
    'when the box stands for a group only some of whose members are selected. It captures a ' +
    'PREFERENCE, never an approval: anything a person must agree to before it happens belongs ' +
    'in an ActionCard, whose controls the host application owns. ' +
    'Form-associated: inside a form a ticked box submits on under the element name attribute ' +
    'and an unticked one submits nothing at all.',
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(MAX_LABEL_LENGTH)
      .describe('What ticking this box means, e.g. "Include archived documents".'),
    checked: z.boolean().describe('Whether the box is ticked.'),
    indeterminate: z
      .boolean()
      .optional()
      .describe(
        'Whether the confirmed answer is partly yes — this box stands for a group and only some of its members are selected. A tick proposes resolving it.',
      ),
    disabled: z
      .boolean()
      .optional()
      .describe('Whether the box is out of action entirely — not focusable and not tickable.'),
    readOnly: z
      .boolean()
      .optional()
      .describe('Whether the confirmed answer can be inspected but not changed.'),
    invalid: z
      .boolean()
      .optional()
      .describe(
        'Whether the current answer has been rejected. Put the reason in the Field"s error.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the option can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'checked', kind: 'boolean' },
    { name: 'indeterminate', kind: 'boolean' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'readOnly', kind: 'boolean' },
    { name: 'invalid', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    CheckedChanged: {
      browserName: 'aui-checked-changed',
      description: 'Report the tick requested by a person without mutating host-controlled state.',
      detail: z.object({
        checked: z.boolean().describe('Whether the box was left ticked.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'control', 'label', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Include archived documents in the briefing',
      checked: true,
      indeterminate: false,
      disabled: false,
      readOnly: false,
      invalid: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-checkbox
      label=${String(props.label ?? '')}
      .checked=${props.checked === true}
      ?indeterminate=${props.indeterminate === true}
      ?disabled=${props.disabled === true}
      ?readonly=${props.readOnly === true}
      ?invalid=${props.invalid === true}
      state=${String(props.state ?? 'ready')}
      @aui-checked-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-checkbox>
  `,
});

registerComponent(CheckboxEntry);
