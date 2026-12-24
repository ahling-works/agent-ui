import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './interrupt-prompt.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this question' },
  streaming: {
    title: 'This question is still arriving',
    detail: 'Wait for the complete checkpoint before answering.',
  },
  empty: {
    title: 'No answers are available',
    detail: 'This checkpoint arrived without any choices or a free-text answer.',
    action: 'Ask a different question',
  },
  error: {
    title: 'Could not show this checkpoint',
    detail: 'The question or one of its choices is incomplete.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last checkpoint received',
    detail: 'The connection dropped, so submitting is unavailable.',
    action: 'Reconnect',
  },
  ready: { title: 'Checkpoint' },
} as const satisfies SurfaceStateCopy;

const RESPONSE_PHASES = ['idle', 'pending', 'acknowledged', 'rejected', 'unknown'] as const;
const RESPONSE_COPY = { pending: 'Answer sent. Waiting for the host.', acknowledged: 'Answer acknowledged. The host controls what happens next.', rejected: 'The host declined this answer. Review it before trying again.', unknown: 'Answer outcome unknown. Check the run before submitting again.' } as const;

const MAX_PROMPT_ID_CHARACTERS = 200;
const MAX_QUESTION_CHARACTERS = 1_000;
const MAX_CONTEXT_CHARACTERS = 8_000;
const MAX_CHOICES = 50;
const MAX_CHOICE_ID_CHARACTERS = 200;
const MAX_CHOICE_LABEL_CHARACTERS = 500;
const MAX_CHOICE_DESCRIPTION_CHARACTERS = 2_000;
const MAX_ACTION_LABEL_CHARACTERS = 100;

const interruptChoiceSchema = z.object({
  id: limitedText()
    .trim()
    .min(1)
    .max(MAX_CHOICE_ID_CHARACTERS)
    .describe('Stable identity reported in choice and submit requests.'),
  label: limitedText()
    .trim()
    .min(1)
    .max(MAX_CHOICE_LABEL_CHARACTERS)
    .describe('Concise answer visible to the person.'),
  description: limitedText()
    .max(MAX_CHOICE_DESCRIPTION_CHARACTERS)
    .optional()
    .describe('Optional plain-text explanation of what this answer means.'),
});

/** One explicit answer the host permits at an agent checkpoint. */
export type InterruptChoice = z.infer<typeof interruptChoiceSchema>;

function isChoice(choice: InterruptChoice): boolean {
  return (
    choice !== null &&
    typeof choice === 'object' &&
    typeof choice.id === 'string' &&
    choice.id.trim() !== '' &&
    choice.id === choice.id.trim() &&
    choice.id.length <= MAX_CHOICE_ID_CHARACTERS &&
    typeof choice.label === 'string' &&
    choice.label.trim() !== '' &&
    choice.label.length <= MAX_CHOICE_LABEL_CHARACTERS &&
    (choice.description === undefined ||
      (typeof choice.description === 'string' && choice.description.length <= MAX_CHOICE_DESCRIPTION_CHARACTERS))
  );
}

/**
 * A host-controlled pause in an agent run.
 *
 * The element asks one accessible question and reports intent. It never
 * resumes, cancels, invokes, or persists an agent action itself. The host owns
 * `selected`, decides `canSubmit`, projects any controlled free-text field,
 * and accepts or rejects every request event.
 */
@customElement('aui-interrupt-prompt')
export class InterruptPrompt extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Stable host identity included in every request so async work cannot cross prompts. */
  @property({ type: String, attribute: 'prompt-id' }) accessor promptId = '';

  /** The question the person must answer before the agent may continue. */
  @property({ type: String }) accessor question = '';

  /** Optional plain-text explanation of why the agent paused. */
  @property({ type: String }) accessor context = '';

  /** Explicit answers offered by the host. Ids must be stable and unique. */
  @property({ type: Array }) accessor choices: readonly InterruptChoice[] = [];

  /** Id selected by the host; choice requests never mutate it locally. */
  @property({ type: String }) accessor selected = '';

  /** Expose the named `free-text` slot for a host-owned input. */
  @property({ type: Boolean }) accessor allowFreeText = false;

  /** Whether host validation currently permits a submit request. */
  @property({ type: Boolean }) accessor canSubmit = false;

  /** Whether the host is processing a request for this prompt. */
  @property({ type: Boolean, reflect: true }) accessor busy = false;

  /** Host acknowledgment of this prompt response; never a claim that the run resumed. */
  @property({ type: String, attribute: 'response-phase' }) accessor responsePhase: (typeof RESPONSE_PHASES)[number] = 'idle';

  /** Whether this prompt is entirely out of action. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Visible words on the primary request control. */
  @property({ type: String }) accessor submitLabel = 'Continue';

  /** Visible words on the cancellation request control. */
  @property({ type: String }) accessor cancelLabel = 'Cancel';

  @state() private accessor focusIndex = 0;

  private restoreChoiceFocus = false;

  private focusedChoiceId = '';

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (
      !RESPONSE_PHASES.includes(this.responsePhase) ||
      typeof this.promptId !== 'string' ||
      typeof this.question !== 'string' ||
      typeof this.context !== 'string' ||
      typeof this.submitLabel !== 'string' ||
      typeof this.cancelLabel !== 'string' ||
      typeof this.selected !== 'string' ||
      typeof this.allowFreeText !== 'boolean' ||
      typeof this.canSubmit !== 'boolean' ||
      typeof this.busy !== 'boolean' ||
      typeof this.disabled !== 'boolean' ||
      this.promptId.trim() === '' ||
      this.promptId !== this.promptId.trim() ||
      this.promptId.length > MAX_PROMPT_ID_CHARACTERS ||
      this.question.trim() === '' ||
      this.question.length > MAX_QUESTION_CHARACTERS ||
      this.context.length > MAX_CONTEXT_CHARACTERS ||
      this.submitLabel.trim() === '' ||
      this.submitLabel.length > MAX_ACTION_LABEL_CHARACTERS ||
      this.cancelLabel.trim() === '' ||
      this.cancelLabel.length > MAX_ACTION_LABEL_CHARACTERS
    ) {
      return 'error';
    }
    if (!Array.isArray(this.choices) || this.choices.length > MAX_CHOICES) return 'error';
    const ids = new Set<string>();
    for (const choice of this.choices) {
      if (!isChoice(choice) || ids.has(choice.id)) return 'error';
      ids.add(choice.id);
    }
    if (this.selected !== '' && !ids.has(this.selected)) return 'error';
    if (supplied === 'ready' && this.choices.length === 0 && !this.allowFreeText) return 'empty';
    return supplied;
  }

  private get tabStopIndex(): number {
    return Math.min(Math.max(this.focusIndex, 0), Math.max(this.choices.length - 1, 0));
  }

  private get interactive(): boolean {
    return this.stateKind === 'ready' && !this.busy && !this.disabled && (this.responsePhase === 'idle' || this.responsePhase === 'rejected');
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!changed.has('promptId') && !changed.has('choices') && !changed.has('selected')) return;

    const activeElement = this.shadowRoot?.activeElement;
    const activeChoice = activeElement instanceof HTMLElement && activeElement.classList.contains('choice')
      ? activeElement
      : null;
    this.restoreChoiceFocus = activeChoice !== null;
    this.focusedChoiceId = changed.has('promptId') ? '' : activeChoice?.dataset['choiceId'] ?? '';

    const choices = Array.isArray(this.choices) ? this.choices : [];
    const selectedIndex = choices.findIndex((choice) => choice.id === this.selected);
    const focusedIndex = choices.findIndex((choice) => choice.id === this.focusedChoiceId);
    this.focusIndex = focusedIndex >= 0 ? focusedIndex : selectedIndex >= 0 ? selectedIndex : 0;
  }

  protected override updated(): void {
    if (!this.restoreChoiceFocus) return;
    this.restoreChoiceFocus = false;
    this.focusedChoiceId = '';
    if (!this.isConnected || !this.interactive) return;
    this.renderRoot.querySelector<HTMLButtonElement>('.choice[tabindex="0"]')?.focus();
  }

  override disconnectedCallback(): void {
    this.restoreChoiceFocus = false;
    this.focusedChoiceId = '';
    super.disconnectedCallback();
  }

  private requestChoice(choice: InterruptChoice, index: number): void {
    if (!this.interactive || this.choices[index]?.id !== choice.id) return;
    this.focusIndex = index;
    this.dispatchEvent(
      new CustomEvent('aui-interrupt-choice-requested', {
        detail: { promptId: this.promptId, id: choice.id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private onChoiceKeyDown(event: KeyboardEvent, index: number): void {
    if (!this.interactive) return;
    const count = this.choices.length;
    if (count === 0) return;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % count;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    if (next === null) return;
    event.preventDefault();
    this.requestChoice(this.choices[next]!, next);
    this.renderRoot.querySelectorAll<HTMLButtonElement>('.choice')[next]?.focus();
  }

  private requestSubmit(): void {
    if (!this.interactive || !this.canSubmit) return;
    this.dispatchEvent(
      new CustomEvent('aui-interrupt-submit-requested', {
        detail: { promptId: this.promptId, selected: this.selected },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private requestCancel(): void {
    if (!this.interactive) return;
    this.dispatchEvent(
      new CustomEvent('aui-interrupt-cancel-requested', {
        detail: { promptId: this.promptId },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderChoice(choice: InterruptChoice, index: number, interactive: boolean): TemplateResult {
    const checked = choice.id === this.selected;
    return html`
      <button
        type="button"
        class="choice"
        part="choice"
        role="radio"
        aria-checked=${String(checked)}
        tabindex=${index === this.tabStopIndex ? 0 : -1}
        data-choice-id=${choice.id}
        ?disabled=${!interactive}
        @click=${() => this.requestChoice(choice, index)}
        @keydown=${(event: KeyboardEvent) => this.onChoiceKeyDown(event, index)}
      >
        <span class="indicator" part="indicator" aria-hidden="true"></span>
        <span class="choice-copy">
          <span class="choice-label">${choice.label}</span>
          ${choice.description ? html`<span class="choice-description">${choice.description}</span>` : nothing}
        </span>
      </button>
    `;
  }

  private renderPrompt(kind: SurfaceState = 'ready'): TemplateResult {
    const interactive = this.interactive;
    const notice = kind === 'loading' || kind === 'streaming' || kind === 'offline';
    const copy = InterruptPrompt.stateCopy[kind];
    const localeContext = getLocaleContext(this);
    return html`
      <section
        class="root"
        part="root"
        aria-labelledby="interrupt-question"
        aria-busy=${this.busy || kind === 'loading' || kind === 'streaming' ? 'true' : nothing}
        aria-disabled=${this.disabled ? 'true' : nothing}
      >
        <header class="heading" part="heading">
          <span class="eyebrow">${formatMessage(localeContext, 'interruptPrompt.eyebrow', 'Agent checkpoint')}</span>
          <h2 id="interrupt-question" class="question" part="question">${this.question}</h2>
          ${this.context ? html`<p class="context" part="context">${this.context}</p>` : nothing}
          ${notice
            ? html`<span class="state state-notice" part="state" data-kind=${kind}>
                ${this.renderStateBody(
          kind,
          formatMessage(localeContext, `interruptPrompt.state.${kind}.title`, copy.title),
          copy.detail ? formatMessage(localeContext, `interruptPrompt.state.${kind}.detail`, copy.detail) : undefined,
        )}
              </span>`
            : nothing}
        </header>
        ${this.choices.length > 0
          ? html`<div class="choices" part="choices" role="radiogroup" aria-labelledby="interrupt-question">
              ${this.choices.map((choice, index) => this.renderChoice(choice, index, interactive))}
            </div>`
          : nothing}
        ${this.allowFreeText
          ? html`<div class="free-text" part="free-text" ?inert=${!interactive} aria-disabled=${String(!interactive)}><slot name="free-text"></slot></div>`
          : nothing}
        ${this.responsePhase !== 'idle' ? html`<p class="response-status" part="response-status" role="status">${formatMessage(localeContext, `interruptPrompt.response.${this.responsePhase}`, RESPONSE_COPY[this.responsePhase])}</p>` : nothing}
        <div class="actions" part="actions">
          <button type="button" class="cancel" part="cancel" ?disabled=${!interactive} @click=${this.requestCancel}>
            ${this.cancelLabel === 'Cancel'
              ? formatMessage(localeContext, 'interruptPrompt.cancel', 'Cancel')
              : this.cancelLabel}
          </button>
          <button
            type="button"
            class="submit"
            part="submit"
            ?disabled=${!interactive || !this.canSubmit}
            @click=${this.requestSubmit}
          >
            ${this.submitLabel === 'Continue'
              ? formatMessage(localeContext, 'interruptPrompt.continue', 'Continue')
              : this.submitLabel}
          </button>
        </div>
      </section>
    `;
  }

  /**
   * The question, then the two controls that answer it.
   *
   * Kept to two bars for the reason `ApprovalCard`'s is: the silhouette is
   * drawn inside `.state-notice`, a chip pinned to the prompt's top corner at
   * 45% of its width, and the prompt itself stays on screen behind it.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderPrompt();
  }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const copy = InterruptPrompt.stateCopy[kind];
    const context = getLocaleContext(this);
    return html`
      <div
        class=${kind === 'ready' ? 'state-region' : 'state-region state'}
        part=${kind === 'ready' ? nothing : 'state'}
        data-kind=${kind}
        ?hidden=${kind === 'ready'}
      >
        ${this.renderStateBody(
          kind,
          formatMessage(context, `interruptPrompt.state.${kind}.title`, copy.title),
          copy.detail !== undefined ? formatMessage(context, `interruptPrompt.state.${kind}.detail`, copy.detail) : undefined,
          copy.action !== undefined ? formatMessage(context, `interruptPrompt.state.${kind}.action`, copy.action) : undefined,
        )}
      </div>
    `;
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (
      typeof this.question === 'string' &&
      this.question.trim() !== '' &&
      (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')
    ) {
      return this.renderSurface(this.renderPrompt(kind));
    }
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

const interruptChoicesSchema = z.array(interruptChoiceSchema).max(MAX_CHOICES).superRefine((choices, context) => {
  const ids = new Set<string>();
  for (const [index, choice] of choices.entries()) {
    if (!ids.has(choice.id)) {
      ids.add(choice.id);
      continue;
    }
    context.addIssue({
      code: 'custom',
      path: [index, 'id'],
      message: 'Choice ids must be unique within one prompt.',
    });
  }
});

export const InterruptPromptEntry = defineComponent({
  name: 'InterruptPrompt',
  tagName: 'aui-interrupt-prompt',
  description:
    'Pause an agent run for one explicit human answer. The host controls the selected id, validates any ' +
    'projected free-text input, and decides whether submit is available. This surface only reports choice, ' +
    'submit, and cancel requests; it never resumes, cancels, persists, or invokes agent work itself. Every ' +
    'request includes promptId so delayed host work can reject a request after the surface advances.',
  whenToUse:
    'Stop a run for one explicit human answer the agent cannot supply — a choice between ' +
    'host-supplied options, with free text projected in when the answer is open-ended. Carry ' +
    'promptId through so a late answer can be rejected.',
  doNotUse:
    'Do not use it for consent to an operation with consequences, and do not expect it to resume, ' +
    'cancel or persist the run itself: it reports choice, submit and cancel requests only.',
  alternatives: ['ApprovalCard', 'ActionCard', 'ChoiceRow'],
  props: z.object({
    promptId: limitedText()
      .trim()
      .min(1)
      .max(MAX_PROMPT_ID_CHARACTERS)
      .optional()
      .describe(
        'Stable prompt identity included in every request to prevent delayed work crossing prompts. ' +
          'Optional in the v1 catalog for compatibility; the surface fails closed until the host supplies it.',
      ),
    question: limitedText()
      .trim()
      .min(1)
      .max(MAX_QUESTION_CHARACTERS)
      .describe('The accessible question the person must answer before the agent may continue.'),
    context: limitedText()
      .max(MAX_CONTEXT_CHARACTERS)
      .optional()
      .describe('Optional plain-text explanation of why the agent paused.'),
    choices: interruptChoicesSchema.describe('Permitted answers with non-empty, unique ids.'),
    selected: limitedText()
      .max(MAX_CHOICE_ID_CHARACTERS)
      .describe('Choice id selected by the host, or an empty string when unanswered.'),
    allowFreeText: z.boolean().optional().describe('Expose the free-text slot for a host-owned controlled input.'),
    canSubmit: z.boolean().describe('Whether host validation currently permits a submit request.'),
    responsePhase: z.enum(RESPONSE_PHASES).optional().describe('Host response acknowledgment: idle, pending, acknowledged, rejected, or unknown. Acknowledged does not mean the run resumed; unknown prevents duplicate submission.'),
    busy: z.boolean().optional().describe('Whether the host is processing a request for this prompt.'),
    disabled: z.boolean().optional().describe('Whether the prompt is entirely out of action.'),
    submitLabel: limitedText()
      .trim()
      .min(1)
      .max(MAX_ACTION_LABEL_CHARACTERS)
      .optional()
      .describe('Visible words on the primary request control. Defaults to Continue.'),
    cancelLabel: limitedText()
      .trim()
      .min(1)
      .max(MAX_ACTION_LABEL_CHARACTERS)
      .optional()
      .describe('Visible words on the cancellation request control. Defaults to Cancel.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'promptId', kind: 'string' },
    { name: 'question', kind: 'string' },
    { name: 'context', kind: 'string' },
    { name: 'choices', kind: 'json' },
    { name: 'selected', kind: 'string' },
    { name: 'allowFreeText', kind: 'boolean' },
    { name: 'canSubmit', kind: 'boolean' },
    { name: 'busy', kind: 'boolean' },
    { name: 'responsePhase', kind: 'string' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'submitLabel', kind: 'string' },
    { name: 'cancelLabel', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ChoiceRequested: {
      browserName: 'aui-interrupt-choice-requested',
      description: 'Report a request to select one explicit answer without mutating host-controlled state.',
      detail: z.object({
        promptId: limitedText()
          .max(MAX_PROMPT_ID_CHARACTERS)
          .describe('Stable identity of the prompt that produced this request.'),
        id: limitedText().max(MAX_CHOICE_ID_CHARACTERS).describe('Stable id of the requested answer.'),
      }),
    },
    SubmitRequested: {
      browserName: 'aui-interrupt-submit-requested',
      description: 'Report that the person asked the host to submit the checkpoint answer.',
      detail: z.object({
        promptId: limitedText()
          .max(MAX_PROMPT_ID_CHARACTERS)
          .describe('Stable identity of the prompt that produced this request.'),
        selected: limitedText()
          .max(MAX_CHOICE_ID_CHARACTERS)
          .describe('Choice id currently accepted by the host, if any.'),
      }),
    },
    CancelRequested: {
      browserName: 'aui-interrupt-cancel-requested',
      description: 'Report that the person asked the host to cancel the checkpoint.',
      detail: z.object({
        promptId: limitedText()
          .max(MAX_PROMPT_ID_CHARACTERS)
          .describe('Stable identity of the prompt that produced this request.'),
      }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'heading', 'question', 'context', 'choices', 'choice', 'indicator', 'free-text', 'actions', 'response-status', 'cancel', 'submit', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      promptId: 'deployment-target',
      question: 'Which deployment should the agent prepare?',
      context: 'Nothing will be deployed until you review the generated plan.',
      choices: [
        { id: 'staging', label: 'Staging', description: 'Prepare a reversible validation deployment.' },
        { id: 'production', label: 'Production', description: 'Prepare the governed production plan.' },
      ],
      selected: 'staging',
      allowFreeText: true,
      canSubmit: true,
      busy: false,
      disabled: false,
      submitLabel: 'Continue',
      cancelLabel: 'Cancel',
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-interrupt-prompt
      prompt-id=${String(props.promptId ?? '')}
      question=${String(props.question ?? '')}
      context=${String(props.context ?? '')}
      .choices=${(props.choices as InterruptChoice[]) ?? []}
      selected=${String(props.selected ?? '')}
      .allowFreeText=${props.allowFreeText === true}
      .canSubmit=${props.canSubmit === true}
      .busy=${props.busy === true}
      response-phase=${String(props.responsePhase ?? 'idle')}
      .disabled=${props.disabled === true}
      submit-label=${String(props.submitLabel ?? 'Continue')}
      cancel-label=${String(props.cancelLabel ?? 'Cancel')}
      state=${String(props.state ?? 'ready')}
      @aui-interrupt-choice-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-interrupt-submit-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-interrupt-cancel-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('free-text')}</aui-interrupt-prompt>
  `,
});

registerComponent(InterruptPromptEntry);
