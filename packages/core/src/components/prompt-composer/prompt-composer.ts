import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import styles from './prompt-composer.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this composer ready' },
  streaming: {
    title: 'This composer is still arriving',
    detail: 'What it is for is not settled yet.',
  },
  empty: {
    title: 'Nothing to write to here',
    detail: 'No conversation is attached to this composer.',
    action: 'Open a conversation',
  },
  error: {
    title: 'Could not show this composer',
    detail: 'It arrived with nothing to name the box, so what to type here is unknown.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this text was sent',
    detail: 'Your draft may not be saved. Reconnect before sending it.',
    action: 'Reconnect',
  },
  ready: { title: 'Composer' },
} as const satisfies SurfaceStateCopy;

const TEST_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

function safeTestId(value: unknown): string | typeof nothing {
  return typeof value === 'string' && TEST_ID.test(value) ? value : nothing;
}

/**
 * The multi-line box a person writes into, with its controls on the same
 * object.
 *
 * ### Why the toolbar is inside the border
 *
 * The obvious build is a `<textarea>` with a row of buttons underneath it.
 * That is two objects: the reader sees a text box, and then separately sees
 * some controls near it, and has to work out that the controls act on the box.
 * Every hand-rolled composer in this fleet is built that way
 * (`wagonworks-installer` ChatComposerBox.razor, Agui/ChatComposer.razor), and
 * it is the single detail that makes them read as unfinished.
 *
 * So the border, the radius and the fill belong to the CONTAINER, the textarea
 * inside is drawn with none of its own, and the toolbar row sits on the
 * container's floor. Focus follows the same rule — the ring is drawn on the
 * container (`.root:has(.field:focus-visible)`), because a ring around the
 * textarea alone would re-cut the object in half the moment somebody typed.
 *
 * ### Enter and Shift+Enter
 *
 * Enter submits; Shift+Enter inserts a newline. This is the most-expected
 * behaviour of a composer and the one most often got wrong, so it is handled
 * explicitly and narrowly: only a bare Enter is intercepted, and only when the
 * IME is not mid-composition (`event.isComposing`). Every other key, including
 * Shift+Enter, falls through to the textarea's own default — which is what
 * actually inserts the newline, so the two behaviours cannot drift apart.
 *
 * Reports what a person wrote and when they were done writing it; it never
 * sends anything and has no transport (P1). It is not an approval gate either:
 * a step a person must agree to before it happens belongs in
 * `aui-action-card`, whose controls the host application owns.
 */
@customElement('aui-prompt-composer')
export class PromptComposer extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The text currently in the box. */
  @property({ type: String }) accessor value = '';

  /**
   * The box's accessible name.
   *
   * Carried by the control itself for the reason `aui-text-input` records:
   * a label rendered in some wrapper's shadow root cannot name a control in
   * another tree, so a composer that leaned on its surroundings would have no
   * name at all.
   */
  @property({ type: String }) accessor label = 'Message';

  /** An example of what belongs here. Never a substitute for the label. */
  @property({ type: String }) accessor placeholder = '';

  /** Whether what was last submitted is still being worked on. */
  @property({ type: Boolean, reflect: true }) accessor busy = false;

  /** Whether the box is out of action entirely — not focusable, not editable. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** The longest value accepted, in characters. 0 leaves it unlimited. */
  @property({ type: Number }) accessor maxlength = 0;

  /** The words on the control that submits. */
  @property({ type: String, attribute: 'send-label' }) accessor sendLabel = 'Send';

  /** Controlled-only stable selector forwarded to the actual textarea. */
  @property({ attribute: false }) accessor textareaTestId = '';

  /** Controlled-only stable selector forwarded to the actual send button. */
  @property({ attribute: false }) accessor sendTestId = '';

  /** One quiet line under the box, for whatever a reader has to be told. */
  @property({ type: String }) accessor disclaimer = '';

  @state() private accessor hasAttachments = false;

  private onAttachmentsChanged(event: Event): void {
    const slot = event.currentTarget as HTMLSlotElement;
    this.hasAttachments = slot.assignedElements({ flatten: true }).length > 0;
  }

  /**
   * A box nobody can name.
   *
   * Model-generated props will eventually arrive with an empty label, and the
   * honest answer is the error state — which says what is missing — rather
   * than a text box that announces nothing to a screen reader and looks
   * perfectly deliberate to everyone else.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.label.trim() === '' ? 'error' : kind;
  }

  /** Whether there is anything here worth submitting. */
  private get hasText(): boolean {
    return this.value.trim() !== '';
  }

  /** The native limit also has to hold for values supplied through the API. */
  private get lengthLimit(): number {
    return Number.isFinite(this.maxlength) && this.maxlength > 0 ? Math.trunc(this.maxlength) : 0;
  }

  private get withinLengthLimit(): boolean {
    return this.lengthLimit === 0 || this.value.length <= this.lengthLimit;
  }

  private get canSubmit(): boolean {
    return (
      !this.disabled && !this.busy && this.hasText && this.withinLengthLimit &&
      this.stateKind === 'ready'
    );
  }

  /**
   * The box grew 44px the moment it started loading; the arrival states now
   * keep its own box (`docs/components/states.md`, "Reserved size"). The
   * send control stays in the tree while streaming, reports `aria-busy`, and
   * `canSubmit` above already drops the press for the same reason `busy` does.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  private get field(): HTMLTextAreaElement | null {
    // `this.renderRoot`, never `document`: this element's own tree is the only
    // one it may reach into, and a document-wide query would find another
    // composer's textarea the moment a second one is on screen.
    return this.renderRoot.querySelector<HTMLTextAreaElement>('.field');
  }

  /**
   * Moves focus to the real editing control.
   *
   * A custom element host is not the text box exposed to assistive technology,
   * so focusing the host would leave keyboard input nowhere useful. Keeping
   * this as the element's standard `focus()` contract also lets protocol and
   * framework adapters restore focus without reaching into the shadow root.
   * Before the ready state has rendered, or while disabled, there is no valid
   * target and the request deliberately does nothing.
   */
  override focus(options?: FocusOptions): void {
    if (this.disabled) return;
    this.field?.focus(options);
  }

  /**
   * Grows the box to fit what is in it, up to the max the stylesheet sets.
   *
   * `height = 'auto'` first is not optional: `scrollHeight` on an element that
   * already has an explicit height reports that height, so measuring without
   * releasing it first would let the box grow and never shrink back.
   *
   * The cap is `max-block-size` in CSS rather than a number here, so the
   * measured value is simply clamped and the overflow scrolls — one place
   * decides the ceiling, and it is the place that can also see the density
   * tokens the ceiling is built from.
   */
  private autoGrow(): void {
    const field = this.field;
    if (!field) return;
    field.style.height = 'auto';
    // A layout engine that reports nothing (a non-rendering test environment,
    // an element in a hidden subtree) must leave the box alone rather than
    // collapse it to zero — an unmeasurable box is not an empty one.
    if (field.scrollHeight > 0) field.style.height = `${field.scrollHeight}px`;
  }

  private emitInputChanged(): void {
    this.dispatchEvent(
      new CustomEvent('aui-composer-input-changed', {
        detail: { value: this.value },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private onInput(event: Event): void {
    // Read from the bound current target rather than a query: the element that
    // owns this listener is the element that changed.
    const field = event.currentTarget as HTMLTextAreaElement;
    if (this.disabled) {
      field.value = this.value;
      return;
    }
    this.value = field.value;
    this.emitInputChanged();
  }

  private onKeyDown(event: KeyboardEvent): void {
    // Only a BARE Enter is ours. Shift+Enter is deliberately not handled here:
    // letting the textarea insert its own newline is what keeps the two keys
    // from drifting apart, which a hand-rolled `insertText` branch would
    // guarantee. `isComposing` is what keeps an IME candidate-confirming Enter
    // from submitting a half-typed word — the failure that makes a composer
    // unusable in Japanese, Chinese and Korean.
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.submit();
  }

  /**
   * Reports that the person is done writing, and clears the box.
   *
   * Whitespace alone is not something to submit, and a busy or disabled
   * composer drops the attempt here rather than by becoming un-pressable: a
   * control that leaves the tab order mid-wait takes away the only thing
   * explaining why nothing is happening.
   *
   * The clear emits its own `input-changed` so a host holding `value` in its
   * own state stays in step — a controlled host that heard only `submitted`
   * would re-render the sent text straight back into the box.
   */
  private submit(): void {
    if (!this.canSubmit) return;
    const value = this.value;
    this.dispatchEvent(
      new CustomEvent('aui-composer-submitted', {
        detail: { value },
        bubbles: true,
        composed: true,
      }),
    );
    // Event listeners run synchronously and may replace the draft (or remove
    // this element). Never let completion of the older request erase that
    // newer host state or emit from a disconnected component.
    if (!this.isConnected || this.value !== value) return;
    this.value = '';
    this.emitInputChanged();
  }

  protected override updated(): void {
    // After every render, not only after typing: a host that sets `value`
    // itself — restoring a draft, correcting a word — has to grow the box too.
    this.autoGrow();
  }

  /**
   * The input area, then the row of controls under it.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span><span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    // `.value` is a PROPERTY binding: the value attribute is only a textarea's
    // default, so binding it would let the box drift from the value the host
    // set the moment anybody typed.
    //
    // `aria-busy` sits on the send control and the label stays put beside it.
    // Swapping the words for a spinner would leave the one control on this
    // surface with no accessible name during exactly the interval a person is
    // most likely to be asking what is going on.
    const context = this.locale.context;
    const label = this.label === 'Message'
      ? formatMessage(context, 'promptComposer.label', 'Message')
      : this.label;
    const sendLabel = this.sendLabel === 'Send'
      ? formatMessage(context, 'promptComposer.send', 'Send')
      : this.sendLabel;
    const attachmentsLabel = formatMessage(
      context,
      'promptComposer.attachments',
      'Attachments',
    );
    return html`
      <div
        class="root"
        part="root"
        aria-busy=${this.busy ? 'true' : nothing}
        aria-disabled=${this.disabled ? 'true' : nothing}
      >
        <textarea
          class="field"
          part="field"
          rows="1"
          .value=${this.value}
          aria-label=${label}
          aria-keyshortcuts="Enter"
          aria-invalid=${this.withinLengthLimit ? nothing : 'true'}
          data-testid=${safeTestId(this.textareaTestId)}
          placeholder=${this.placeholder || nothing}
          maxlength=${this.lengthLimit || nothing}
          ?disabled=${this.disabled}
          @input=${(event: Event) => this.onInput(event)}
          @keydown=${(event: KeyboardEvent) => this.onKeyDown(event)}
        ></textarea>

        <div
          class="attachments"
          part="attachments"
          role="group"
          aria-label=${attachmentsLabel}
          ?hidden=${!this.hasAttachments}
          ?inert=${this.disabled}
        >
          <slot
            name="attachments"
            @slotchange=${(event: Event) => this.onAttachmentsChanged(event)}
          ></slot>
        </div>

        <div
          class="toolbar"
          part="toolbar"
          role="toolbar"
          aria-label="Message actions"
          ?inert=${this.disabled}
        >
          <slot name="toolbar"></slot>
          <div class="actions" part="actions">
            <button
              class="send"
              part="send"
              type="button"
              ?disabled=${this.disabled || !this.hasText || !this.withinLengthLimit}
              aria-disabled=${this.busy ? 'true' : nothing}
              aria-busy=${this.busy || this.stateKind === 'streaming' ? 'true' : nothing}
              data-testid=${safeTestId(this.sendTestId)}
              @click=${() => this.submit()}
            >
              <span class="send-glyph" part="send-glyph" aria-hidden="true" inert
                ><slot name="send-glyph"></slot
              ></span>
              <span class="send-label" part="send-label">${sendLabel}</span>
            </button>
          </div>
        </div>
      </div>

      <p class="disclaimer" part="disclaimer" ?hidden=${this.disclaimer.trim() === ''}>
        ${this.disclaimer}
      </p>
    `;
  }
}

export const PromptComposerEntry = defineComponent({
  name: 'PromptComposer',
  tagName: 'aui-prompt-composer',
  description:
    'Take what a person writes, however many lines it runs to, and report it when they are ' +
    'done. Enter reports it; Shift+Enter starts a new line; the box grows with the text and ' +
    'then scrolls rather than pushing the conversation off the screen. Set busy while the ' +
    'last thing submitted is still being worked on — the control keeps its words and stays ' +
    'reachable. Put host affordances such as knowledge or model pickers in the "toolbar" ' +
    'slot, attachment chips in "attachments", and a decorative noninteractive icon in ' +
    '"send-glyph"; they sit on the same object as the text. Controlled hosts may forward ' +
    'stable test IDs to the actual textarea and send button. Use disclaimer for the one ' +
    'quiet line a reader has to be told. It reports text and nothing else: a step a person ' +
    'must agree to before it happens belongs in an ActionCard.',
  whenToUse:
    'Give a person the place they write the next message, however many lines it runs to. Set busy ' +
    'while the last submission is still being worked on, and put attach, knowledge or model ' +
    'pickers in the "toolbar" slot.',
  doNotUse:
    'Do not use it as a consent control — it reports text and nothing else. Do not use it for one ' +
    'short answer inside a form.',
  alternatives: ['Textarea', 'TextInput', 'ActionCard'],
  a2uiEligibility: 'a2ui-eligible',
  props: z.object({
    value: z.string().describe('The text currently in the box.'),
    label: z
      .string()
      .optional()
      .describe(
        'The box"s accessible name, e.g. "Message". Carried by the control itself, because a ' +
          'label drawn by anything around it cannot name this one. Defaults to "Message".',
      ),
    placeholder: z
      .string()
      .optional()
      .describe(
        'An example of what belongs here, e.g. "Ask about this workspace". Never a substitute ' +
          'for the label.',
      ),
    busy: z
      .boolean()
      .optional()
      .describe(
        'Whether what was last submitted is still being worked on. The send control keeps its ' +
          'words and stays reachable; further attempts are ignored. Defaults to false.',
      ),
    disabled: z
      .boolean()
      .optional()
      .describe('Whether the box is out of action entirely — not focusable and not editable.'),
    maxlength: wholeNumber()
      .nonnegative()
      .optional()
      .describe('The longest value accepted, in characters. Use 0 to leave it unlimited.'),
    sendLabel: z
      .string()
      .optional()
      .describe('The words on the control that submits, e.g. "Send". Defaults to "Send".'),
    disclaimer: z
      .string()
      .optional()
      .describe(
        'One quiet line under the box, e.g. "Answers can be wrong. Check anything that ' +
          'matters." Kept to a single line; leave it empty when there is nothing to say.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the box can be written in.'),
  }),
  elementProperties: [
    { name: 'value', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'placeholder', kind: 'string' },
    { name: 'busy', kind: 'boolean' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'maxlength', kind: 'number' },
    { name: 'sendLabel', kind: 'string' },
    {
      name: 'textareaTestId',
      kind: 'string',
      description:
        'Controlled-only stable data-testid forwarded to the actual textarea. Accepts 1-128 ' +
        'letters, digits, periods, underscores, colons or hyphens. It is absent from the ' +
        'model-facing props schema and cannot inject attributes or markup.',
    },
    {
      name: 'sendTestId',
      kind: 'string',
      description:
        'Controlled-only stable data-testid forwarded to the actual send button. Accepts 1-128 ' +
        'letters, digits, periods, underscores, colons or hyphens. It is absent from the ' +
        'model-facing props schema and cannot inject attributes or markup.',
    },
    { name: 'disclaimer', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Submitted: {
      browserName: 'aui-composer-submitted',
      description: 'Report the text a person finished writing, by Enter or by the send control.',
      detail: z.object({
        value: z.string().describe('The text that was submitted. The box is cleared after it.'),
      }),
    },
    InputChanged: {
      browserName: 'aui-composer-input-changed',
      description:
        'Report the text in the box after it changes, including the clear that follows a submit.',
      detail: z.object({
        value: z.string().describe('The text the box was left holding.'),
      }),
    },
  },
  acceptsChildren: true,
  slots: [
    {
      name: 'toolbar',
      description: 'Controls such as knowledge or model pickers, placed before the send action.',
    },
    {
      name: 'attachments',
      description: 'Attachment chips or rows in a labelled group between the editor and toolbar.',
    },
    {
      name: 'send-glyph',
      description: 'One decorative, inert glyph shown beside the send label.',
    },
  ],
  parts: [
    'root',
    'field',
    'attachments',
    'toolbar',
    'actions',
    'send',
    'send-glyph',
    'send-label',
    'disclaimer',
    'state',
    'state-glyph',
    'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      value: 'Summarise what changed in this workspace last week',
      label: 'Message',
      placeholder: 'Ask about this workspace',
      busy: false,
      disabled: false,
      maxlength: 4000,
      sendLabel: 'Send',
      disclaimer: 'Answers can be wrong. Check anything that matters.',
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => {
    const toolbar = children('toolbar');
    const attachments = children('attachments');
    const sendGlyph = children('send-glyph');
    return html`<aui-prompt-composer
      value=${String(props.value ?? '')}
      label=${String(props.label ?? 'Message')}
      placeholder=${String(props.placeholder ?? '')}
      ?busy=${props.busy === true}
      ?disabled=${props.disabled === true}
      .maxlength=${Number(props.maxlength ?? 0)}
      send-label=${String(props.sendLabel ?? 'Send')}
      disclaimer=${String(props.disclaimer ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-composer-submitted=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-composer-input-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${toolbar == null || toolbar === nothing ? nothing : html`<span slot="toolbar">${toolbar}</span>`}${
      attachments == null || attachments === nothing
        ? nothing
        : html`<span slot="attachments">${attachments}</span>`
    }${sendGlyph == null || sendGlyph === nothing
      ? nothing
      : html`<span slot="send-glyph" aria-hidden="true" inert>${sendGlyph}</span>`}</aui-prompt-composer>`;
  },
});

registerComponent(PromptComposerEntry);
