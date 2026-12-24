import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { FormAssociation } from '../../form-association.js';
import styles from './textarea.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this response ready' },
  streaming: {
    title: 'This response is still arriving',
    detail: 'Wait for the complete prompt before editing.',
  },
  empty: {
    title: 'Nothing to write here',
    detail: 'This response box arrived without a prompt.',
    action: 'Ask a different question',
  },
  error: {
    title: 'Could not show this response box',
    detail: 'It needs a readable label before a person can use it.',
    action: 'Review the field definition',
  },
  offline: {
    title: 'Lost contact before this response was accepted',
    detail: 'Reconnect before making another change.',
    action: 'Reconnect',
  },
  ready: { title: 'Long response' },
} as const satisfies SurfaceStateCopy;

const MIN_ROWS = 2;
const MAX_ROWS = 20;
const DEFAULT_MAXLENGTH = 4_000;
export const MAX_TEXTAREA_LENGTH = 100_000;
const TEXTAREA_CONTROL_ID = 'textarea-control';
const TEXTAREA_LABEL_ID = 'textarea-label';
const TEXTAREA_HELP_ID = 'textarea-help';
const TEXTAREA_ERROR_ID = 'textarea-error';

/** What a form says when this box is required and nothing has been written. */
const REQUIRED_MESSAGE = 'This response is needed before the form can be sent.';
/** What a form says when the host value is longer than the box accepts. */
const TOO_LONG_MESSAGE = 'This response is longer than this box accepts.';

function constrainedRows(rows: number): number {
  if (!Number.isFinite(rows)) return 4;
  return Math.min(MAX_ROWS, Math.max(MIN_ROWS, Math.trunc(rows)));
}

function constrainedMaxlength(maxlength: number): number | undefined {
  if (maxlength === 0) return undefined;
  if (!Number.isFinite(maxlength)) return DEFAULT_MAXLENGTH;
  return Math.min(MAX_TEXTAREA_LENGTH, Math.max(1, Math.trunc(maxlength)));
}

/**
 * A host-controlled native multiline text field.
 *
 * The browser is allowed to collect an edit, but the element never accepts it
 * as authoritative state. It reports both the immediate input request and the
 * native committed change request; the host decides whether to set `value`.
 * Rejected edits are restored to the last host value after each native event.
 *
 * ### In a form
 *
 * Form-associated: inside a `<form>` it submits its text under its `name`
 * attribute, `required` makes an empty box `valueMissing`, and a host value
 * past `maxlength` is reported as `tooLong`. See
 * `docs/components/using-components.md`.
 */
@customElement('aui-textarea')
export class Textarea extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** This element carries its own value in a form. See `form-association.ts`. */
  static readonly formAssociated = true;

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  private readonly form = new FormAssociation(this, {
    formValue: () => String(this.value ?? ''),
    empty: () => String(this.value ?? '').trim() === '',
    flags: () => ({
      tooLong:
        constrainedMaxlength(this.maxlength) !== undefined &&
        String(this.value ?? '').length > constrainedMaxlength(this.maxlength)!,
    }),
    message: (flags) =>
      this.error.trim() || (flags.tooLong === true ? TOO_LONG_MESSAGE : REQUIRED_MESSAGE),
    snapshot: () => this.value,
    adopt: (value) => {
      this.value = typeof value === 'string' ? value : '';
    },
  });

  /** Visible and accessible name for the native textarea. */
  @property({ type: String }) accessor label = '';

  /** Supporting guidance read with the control. */
  @property({ type: String }) accessor help = '';

  /** Host-produced validation message; an empty string means valid. */
  @property({ type: String }) accessor error = '';

  /** Authoritative text supplied by the host. */
  @property({ type: String }) accessor value = '';

  /** Example input, never a substitute for the label. */
  @property({ type: String }) accessor placeholder = '';

  /** Visible native rows, constrained to the inclusive 2–20 range. */
  @property({ type: Number }) accessor rows = 4;

  /** Whether the host requires a non-empty response. */
  @property({ type: Boolean }) accessor required = false;

  /** Longest proposed response. 0 leaves it unlimited; positive limits are bounded for embedded hosts. */
  @property({ type: Number }) accessor maxlength = DEFAULT_MAXLENGTH;

  /** Whether the control is unavailable and unfocusable. */
  @property({ type: Boolean }) accessor disabled = false;

  /** Whether the value may be read and copied but not edited. */
  @property({ type: Boolean, attribute: 'readonly' }) accessor readOnly = false;

  /** Whether the browser may asynchronously decorate misspellings. */
  @property({ type: Boolean, reflect: true }) override accessor spellcheck = false;

  /** Whether to expose the browser's native vertical resize affordance. */
  @property({ type: Boolean, reflect: true }) accessor resizable = false;

  private pendingValue: string | undefined;

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    return typeof this.label === 'string' && this.label.trim() !== '' ? supplied : 'error';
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

  private emitRequest(kind: 'input' | 'change', value: string): void {
    this.dispatchEvent(
      new CustomEvent(`aui-textarea-${kind}-requested`, {
        detail: { value },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private boundedProposal(value: string): string {
    const maxlength = constrainedMaxlength(this.maxlength);
    return maxlength === undefined ? value : value.slice(0, maxlength);
  }

  /** Focus the native control so wrapper and Blazor focus calls cross the shadow boundary. */
  override focus(options?: FocusOptions): void {
    this.shadowRoot?.querySelector<HTMLTextAreaElement>('.control')?.focus(options);
  }

  private onInput(event: Event): void {
    const control = event.currentTarget as HTMLTextAreaElement;
    if (this.disabled || this.readOnly) {
      control.value = this.value;
      this.pendingValue = undefined;
      return;
    }
    const requested = this.boundedProposal(control.value);
    this.pendingValue = requested;
    this.emitRequest('input', requested);
    control.value = this.value;
  }

  private onChange(event: Event): void {
    const control = event.currentTarget as HTMLTextAreaElement;
    if (this.disabled || this.readOnly) {
      control.value = this.value;
      this.pendingValue = undefined;
      return;
    }
    const requested = this.boundedProposal(this.pendingValue ?? control.value);
    this.emitRequest('change', requested);
    control.value = this.value;
    this.pendingValue = undefined;
  }

  protected override updated(changedProperties: Map<PropertyKey, unknown>): void {
    if (changedProperties.has('value')) this.pendingValue = undefined;
  }

  override disconnectedCallback(): void {
    this.pendingValue = undefined;
    super.disconnectedCallback();
  }

  /**
   * The label, then the box itself.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const helpId = this.help.trim() ? TEXTAREA_HELP_ID : '';
    const errorId = this.error.trim() ? TEXTAREA_ERROR_ID : '';
    const describedBy = [helpId, errorId].filter(Boolean).join(' ');

    return html`
      <div class="root" part="root">
        <label id=${TEXTAREA_LABEL_ID} class="label" part="label" for=${TEXTAREA_CONTROL_ID}>
          ${this.label}<span class="required" aria-hidden="true" ?hidden=${!this.required}>*</span>
        </label>
        <p id=${TEXTAREA_HELP_ID} class="help" part="help" ?hidden=${!helpId}>${this.help}</p>
        <div class="control-frame">
          <textarea
            id=${TEXTAREA_CONTROL_ID}
            class="control"
            part="control"
            .value=${this.value}
            .rows=${constrainedRows(this.rows)}
            placeholder=${this.placeholder || nothing}
            aria-describedby=${describedBy || nothing}
            aria-invalid=${errorId ? 'true' : nothing}
            ?required=${this.required}
            maxlength=${constrainedMaxlength(this.maxlength) ?? nothing}
            ?disabled=${this.disabled}
            ?readonly=${this.readOnly}
            .spellcheck=${this.spellcheck}
            @input=${this.onInput}
            @change=${this.onChange}
          ></textarea>
        </div>
        <p id=${TEXTAREA_ERROR_ID} class="error" part="error" role="alert" ?hidden=${!errorId}>${this.error}</p>
      </div>
    `;
  }
}

export const TextareaEntry = defineComponent({
  name: 'Textarea',
  tagName: 'aui-textarea',
  description:
    'Collect a longer plain-text response with a visible label, guidance, and host-owned validation message. ' +
    'The native textarea supplies familiar keyboard, selection, optional resize, and assistive-technology behavior. ' +
    'The host remains authoritative: input and change are requests, and this component never accepts, persists, ' +
    'submits, renders as markup, or otherwise acts on the proposed value. ' +
    'Form-associated: inside a form it submits its text under the element name attribute, ' +
    'and required makes an empty box valueMissing.',
  props: z.object({
    label: z.string().trim().min(1).describe('Visible and accessible name for the response box.'),
    help: z.string().optional().describe('Optional guidance read with the control.'),
    error: z
      .string()
      .optional()
      .describe('Host-produced validation message. Leave empty while the current value is valid.'),
    value: z.string().describe('Authoritative plain-text value supplied by the host.'),
    placeholder: z
      .string()
      .optional()
      .describe('Optional example input. Never use it instead of a label.'),
    rows: wholeNumber()
      .min(MIN_ROWS)
      .max(MAX_ROWS)
      .optional()
      .describe('Visible rows from 2 through 20. Defaults to 4.'),
    required: z.boolean().optional().describe('Whether the host requires a non-empty response.'),
    maxlength: wholeNumber()
      .nonnegative()
      .max(MAX_TEXTAREA_LENGTH)
      .optional()
      .describe(`Longest proposed response, from 1 through ${MAX_TEXTAREA_LENGTH} characters. Use 0 for unlimited. Defaults to ${DEFAULT_MAXLENGTH}.`),
    disabled: z.boolean().optional().describe('Whether the control is unavailable and unfocusable.'),
    readOnly: z
      .boolean()
      .optional()
      .describe('Whether the value may be read and copied but not edited.'),
    spellcheck: z
      .boolean()
      .optional()
      .describe('Whether the browser may asynchronously decorate misspellings. Defaults to false for deterministic embedded rendering.'),
    resizable: z
      .boolean()
      .optional()
      .describe('Whether to expose the browser native vertical resize affordance. Defaults to false for deterministic embedded rendering.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use ready when the field may be edited.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'help', kind: 'string' },
    { name: 'error', kind: 'string' },
    { name: 'value', kind: 'string' },
    { name: 'placeholder', kind: 'string' },
    { name: 'rows', kind: 'number' },
    { name: 'required', kind: 'boolean' },
    { name: 'maxlength', kind: 'number' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'readOnly', kind: 'boolean' },
    { name: 'spellcheck', kind: 'boolean' },
    { name: 'resizable', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    InputRequested: {
      browserName: 'aui-textarea-input-requested',
      description: 'Report the proposed value immediately without changing the host-controlled value.',
      detail: z.object({ value: z.string().describe('Plain-text value proposed by the person.') }),
    },
    ChangeRequested: {
      browserName: 'aui-textarea-change-requested',
      description: 'Report the proposed value at the native change boundary without accepting it.',
      detail: z.object({ value: z.string().describe('Plain-text value proposed by the person.') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'help', 'control', 'error', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Handoff notes',
      help: 'Include the decision, owner, and next safe action.',
      error: '',
      value: 'The customer approved the revised onboarding sequence.',
      placeholder: 'Add context for the next team',
      rows: 5,
      required: true,
      maxlength: DEFAULT_MAXLENGTH,
      disabled: false,
      readOnly: false,
      spellcheck: false,
      resizable: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-textarea
      label=${String(props.label ?? '')}
      help=${String(props.help ?? '')}
      error=${String(props.error ?? '')}
      .value=${String(props.value ?? '')}
      placeholder=${String(props.placeholder ?? '')}
      .rows=${Number(props.rows ?? 4)}
      ?required=${props.required === true}
      .maxlength=${Number(props.maxlength ?? DEFAULT_MAXLENGTH)}
      ?disabled=${props.disabled === true}
      ?readonly=${props.readOnly === true}
      .spellcheck=${props.spellcheck === true}
      ?resizable=${props.resizable === true}
      state=${String(props.state ?? 'ready')}
      @aui-textarea-input-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-textarea-change-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-textarea>
  `,
});

registerComponent(TextareaEntry);
