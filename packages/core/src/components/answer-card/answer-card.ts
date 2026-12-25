import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import type { SurfaceState } from '../../states.js';
import styles from './answer-card.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this answer' },
  streaming: {
    title: 'This answer is still arriving',
    detail: 'Sources and the rating control settle once it finishes.',
  },
  empty: {
    title: 'No answer to show',
    detail: 'This reply arrived without any text to read.',
    action: 'Ask the host for the complete reply',
  },
  error: {
    title: 'Could not show this answer',
    detail: 'The reply arrived with incomplete or invalid data.',
    action: 'Ask the host to refresh it',
  },
  offline: {
    title: 'Showing the last answer received',
    detail: 'The connection dropped, so rating this answer is unavailable.',
    action: 'Reconnect to rate this answer',
  },
  ready: { title: 'Answer' },
} as const satisfies SurfaceStateCopy;

const URL_BASE = 'https://source.invalid/';

/** True when `target` contains an ASCII control character or a backslash. */
function hasControlCharacterOrBackslash(target: string): boolean {
  for (let index = 0; index < target.length; index += 1) {
    const code = target.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f || target.charAt(index) === '\\') return true;
  }
  return false;
}

/**
 * Accept only host-routable relative targets and credential-free web URLs.
 *
 * The same predicate `source-chips` uses, restated rather than shared: this
 * repository keeps one component per bundle self-contained (`README.md`, the
 * 12 KB budget), and a shared module reachable from two components would ship
 * in both anyway unless it were hoisted into core, which is a bigger change
 * than one duplicated predicate justifies.
 */
function isSafeSourceTarget(target: string): boolean {
  if (
    target === '' ||
    target !== target.trim() ||
    hasControlCharacterOrBackslash(target) ||
    target.startsWith('//')
  ) {
    return false;
  }
  if (/%(?![0-9a-f]{2})/i.test(target)) return false;

  try {
    const parsed = new URL(target, URL_BASE);
    const isAbsolute = /^[a-z][a-z\d+.-]*:/i.test(target);
    if (isAbsolute) {
      return (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.username === '' &&
        parsed.password === ''
      );
    }
    return parsed.origin === new URL(URL_BASE).origin;
  } catch {
    return false;
  }
}

export const ANSWER_RATINGS = ['unrated', 'up', 'down'] as const;
export type AnswerRating = (typeof ANSWER_RATINGS)[number];

/**
 * Whether the host offers the rating control at all.
 *
 * `ChatMessageLine`'s feedback row in `HomeChat.razor` only ever mounts when
 * three separate host facts all hold at once (a stored message id, a capture
 * channel, and recorded consent) -- an answer with none of that is not
 * "unrated", it was never asked. Collapsing that into the `rating` enum would
 * make "never offered" and "offered, no answer yet" the same value; this is
 * the separate fact that keeps them apart.
 */
export const ANSWER_FEEDBACK_MODES = ['hidden', 'offered'] as const;
export type AnswerFeedbackMode = (typeof ANSWER_FEEDBACK_MODES)[number];

/** One source this answer actually read. */
export type AnswerSource = {
  readonly id: string;
  readonly title: string;
  readonly url?: string;
};

function isAnswerSource(value: unknown): value is AnswerSource {
  if (typeof value !== 'object' || value === null) return false;
  const source = value as Partial<AnswerSource>;
  if (typeof source.id !== 'string' || source.id.trim() === '') return false;
  if (typeof source.title !== 'string' || source.title.trim() === '') return false;
  if (source.url !== undefined && typeof source.url !== 'string') return false;
  return true;
}

/** "1 source used" / "{n} sources used" -- `HomeChat.razor`'s exact wording. */
function sourcesSummary(context: LocaleContext, count: number): string {
  return count === 1
    ? formatMessage(context, 'answerCard.sources.summary.one', '1 source used')
    : formatMessage(context, 'answerCard.sources.summary.other', '{count} sources used', { count });
}

/**
 * An assistant's reply: its text, what it actually read, and whether it was
 * useful.
 *
 * Extracted from `ChatMessageLine.razor` and `ChatMarkdown.razor`
 * (`wagonworks-installer`, read-only) plus the sources disclosure and
 * feedback row `HomeChat.razor` builds around them -- together the most
 * heavily rendered surface in the product and, at the extraction date, the
 * one still using zero catalog wrappers.
 *
 * ### The body is a slot, not a markdown renderer
 *
 * `ChatMarkdown.razor` parses headings, tables, lists, and inline citation
 * tokens matched against a host-supplied binding list -- real parsing logic
 * this repository has no equivalent of, and reimplementing it here would be
 * invention, not extraction. `text` is rendered as inert text, the same
 * stance `aui-streaming-text` already takes ("HTML and Markdown are
 * intentionally not parsed"). A host that needs the richer render projects
 * its own sanitized markup into the `body` slot -- the same seam
 * `ChatMessageLine.TextContent` is for ("host-owned presentation; the host
 * preserves the original answer"). `text` is still required even when a host
 * fills `body`: `HomeChat.razor` always passes both together, and this
 * element's own emptiness check reads `text`/`lead`, never the slot.
 *
 * ### The zero-sources case is designed content, not the empty state
 *
 * 189 of 366 production answers (51.6%, 60-day window) cited nothing.
 * `HomeChat.razor`'s disclosure names three cases: sources present (a list),
 * sources absent with a measured reason (`groundingNote`, one line), and
 * sources absent with nothing measured (silence, pre-#1866). This element
 * keeps the first two and drops the third: an empty `sources` array is
 * `ready`, not `empty`, and always renders the disclosure -- with
 * `groundingNote` when the host has one, and this catalog's own honest
 * default line (the same discipline `aui-source-chips` uses) when it does
 * not. `empty` is reserved for what `ChatMessageLine.Text`/`Lead` blank
 * together actually means: no reply arrived at all.
 *
 * ### The rating control reports, never decides
 *
 * `rating` is host-owned, exactly like `ApprovalCard.decision`: this element
 * never assigns it, only reports `aui-answer-rated` when a person presses
 * one of the two buttons (`HomeChat.razor`'s `SetFeedbackAsync`). `unrated`
 * is its own value, not a third rating alongside up/down, so a person who
 * has not judged the answer is never rendered as having judged it neutrally
 * -- both buttons' `aria-pressed` are `false` until the host says otherwise.
 */
@customElement('aui-answer-card')
export class AnswerCard extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The reply's display head, shown above the body. `ChatMessageLine.Lead`. */
  @property({ type: String }) accessor lead = '';

  /**
   * The reply's plain text. `ChatMessageLine.Text` / `ChatMarkdown.Text`.
   * Rendered as inert text with newlines preserved; see the class doc for why
   * this element does not parse Markdown. A host projecting rich content into
   * the `body` slot still supplies this -- it is what decides `empty`.
   */
  @property({ type: String }) accessor text = '';

  /** Gives this answer the full card measure. `ChatMessageLine.Wide`. Reflected, host CSS hook only. */
  @property({ type: Boolean, reflect: true }) accessor wide = false;

  /** What this answer actually read, in citation order. Empty is a real, common answer. */
  @property({ type: Array }) accessor sources: readonly AnswerSource[] = [];

  /**
   * The measured reason nothing was read, shown inside the zero-sources
   * disclosure. `HomeChat.razor`'s `GroundingNotice`. Omit for this
   * catalog's own honest default line.
   */
  @property({ type: String, attribute: 'grounding-note' }) accessor groundingNote = '';

  /** Whether the rating control is offered at all. See `ANSWER_FEEDBACK_MODES`. */
  @property({ type: String }) accessor feedback: AnswerFeedbackMode = 'hidden';

  /** Host-owned rating. This element never assigns it -- see the class doc. */
  @property({ type: String }) accessor rating: AnswerRating = 'unrated';

  /** Disables the rating buttons while a write is in flight. `entry.FeedbackBusy`. */
  @property({ type: Boolean, attribute: 'feedback-busy' }) accessor feedbackBusy = false;

  /** Status line under the rating row, e.g. "Feedback saved.". `entry.FeedbackStatus`. */
  @property({ type: String, attribute: 'feedback-status' }) accessor feedbackStatus = '';

  /** Opaque host answer identity; required before a correction can be requested. */
  @property({ type: String, attribute: 'answer-id' }) accessor answerId = '';

  /** Separately offered by a host that can open a correction flow. Never implies rating consent. */
  @property({ type: String }) accessor correction: AnswerFeedbackMode = 'hidden';

  /** Optional host-validated claim/selection identity. Empty targets the whole answer. */
  @property({ type: String, attribute: 'correction-target-id' }) accessor correctionTargetId = '';

  /** Human-readable selected claim, shown before the person requests its correction. */
  @property({ type: String, attribute: 'correction-target-label' }) accessor correctionTargetLabel = '';

  @property({ type: Boolean, attribute: 'correction-busy' }) accessor correctionBusy = false;

  /** Acknowledgment or failure supplied by the host, never synthesized after a click. */
  @property({ type: String, attribute: 'correction-status' }) accessor correctionStatus = '';

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.text !== 'string' || typeof this.lead !== 'string') return 'error';
    if (!ANSWER_RATINGS.includes(this.rating)) return 'error';
    if (!ANSWER_FEEDBACK_MODES.includes(this.feedback)) return 'error';
    if (!ANSWER_FEEDBACK_MODES.includes(this.correction)) return 'error';
    if ([this.answerId, this.correctionTargetId, this.correctionTargetLabel, this.correctionStatus]
      .some((value) => typeof value !== 'string')) return 'error';
    if (typeof this.groundingNote !== 'string' || typeof this.feedbackStatus !== 'string') return 'error';
    if (!Array.isArray(this.sources) || !this.sources.every(isAnswerSource)) return 'error';
    if (this.text.trim() === '' && this.lead.trim() === '') {
      return supplied === 'ready' ? 'empty' : supplied;
    }
    return supplied;
  }

  private activateSource(source: AnswerSource): void {
    this.dispatchEvent(
      new CustomEvent('aui-answer-source-activated', {
        detail: { id: source.id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private rate(rating: 'up' | 'down'): void {
    if (this.stateKind !== 'ready' || this.feedbackBusy) return;
    this.dispatchEvent(
      new CustomEvent('aui-answer-rated', { detail: { rating }, bubbles: true, composed: true }),
    );
  }

  private requestCorrection(answerId: string, targetId: string, targetLabel: string): void {
    if (this.stateKind !== 'ready' || this.correction !== 'offered' || this.correctionBusy
      || this.answerId !== answerId || this.correctionTargetId !== targetId || this.correctionTargetLabel !== targetLabel
      || this.answerId.trim() === '' || (this.correctionTargetId !== '' && this.correctionTargetLabel.trim() === '')) return;
    this.dispatchEvent(new CustomEvent('aui-answer-correction-requested', {
      detail: { answerId: this.answerId, ...(this.correctionTargetId !== '' ? { targetId: this.correctionTargetId } : {}) },
      bubbles: true,
      composed: true,
    }));
  }

  private renderCorrection(context: LocaleContext): TemplateResult {
    const answerId = this.answerId;
    const targetId = this.correctionTargetId;
    const targetLabel = this.correctionTargetLabel;
    const targeted = this.correctionTargetId !== '';
    const disabled = this.stateKind !== 'ready' || this.correctionBusy || this.answerId.trim() === ''
      || (targeted && this.correctionTargetLabel.trim() === '');
    return html`<div class="correction">
      ${targeted ? html`<p class="correction-target">${this.correctionTargetLabel}</p>` : nothing}
      <button type="button" class="feedback-button" data-action="correct-answer"
        ?disabled=${disabled} @click=${() => this.requestCorrection(answerId, targetId, targetLabel)}>
        ${targeted
          ? formatMessage(context, 'answerCard.correction.selection', 'Correct this part')
          : formatMessage(context, 'answerCard.correction.answer', 'Correct this answer')}
      </button>
      ${this.correctionStatus.trim() !== ''
        ? html`<p class="feedback-status" role="status">${this.correctionStatus}</p>` : nothing}
    </div>`;
  }

  private renderSource(source: AnswerSource): TemplateResult {
    const linked = source.url !== undefined && isSafeSourceTarget(source.url);
    return html`
      <li class="source-item" part="source-item">
        ${linked
          ? html`<button
              type="button"
              class="source-link"
              part="source-link"
              @click=${() => this.activateSource(source)}
            >${source.title}</button>`
          : html`<span class="source-unavailable" part="source-unavailable"
              >${source.title} — source link unavailable</span
            >`}
      </li>
    `;
  }

  /**
   * The sources disclosure -- always rendered in `ready`, including the zero
   * case. See the class doc, "The zero-sources case is designed content".
   *
   * The zero-case note carries no `part` of its own, unlike the populated
   * list's items: `sources` and `sources-summary` already give a host a hook
   * in both branches, and `tools/guards/parts-contract.test.ts` can only ever
   * prove ONE branch of an array-length-gated pair reachable from this
   * component's single preview payload -- the same reason `approval-card`
   * leaves `.rationale` and `.review-reason-text` unparted rather than
   * granular. The populated branch's `source-item`/`source-link`/
   * `source-unavailable` keep their parts because the preview's two sources
   * (one linked, one not) make both reachable in that one payload.
   */
  private renderSources(context: LocaleContext, sources: readonly AnswerSource[]): TemplateResult {
    if (sources.length === 0) {
      const note = this.groundingNote.trim();
      return html`
        <details class="sources" part="sources" data-empty="true">
          <summary class="sources-summary" part="sources-summary">
            ${formatMessage(context, 'answerCard.sources.noneSummary', 'No sources used')}
          </summary>
          <p class="sources-note">
            ${note !== ''
              ? note
              : formatMessage(
                  context,
                  'answerCard.sources.noneNote',
                  'Nothing was read to produce this answer, so there is nothing to check it against.',
                )}
          </p>
        </details>
      `;
    }
    return html`
      <details class="sources" part="sources">
        <summary class="sources-summary" part="sources-summary">
          ${sourcesSummary(context, sources.length)}
        </summary>
        <ul
          class="sources-list"
          part="sources-list"
          aria-label=${formatMessage(context, 'answerCard.sources.listLabel', 'Sources this answer used')}
        >
          ${sources.map((source) => this.renderSource(source))}
        </ul>
      </details>
    `;
  }

  private renderFeedback(context: LocaleContext, disabled: boolean): TemplateResult {
    const status = this.feedbackStatus.trim();
    return html`
      <div class="feedback" part="feedback">
        <span class="feedback-prompt" part="feedback-prompt">
          ${formatMessage(context, 'answerCard.feedback.prompt', 'Was this useful?')}
        </span>
        <button
          type="button"
          class="feedback-button"
          part="feedback-button"
          data-rating="up"
          aria-label=${formatMessage(context, 'answerCard.feedback.upLabel', 'Helpful answer')}
          aria-pressed=${this.rating === 'up' ? 'true' : 'false'}
          ?disabled=${disabled}
          @click=${() => this.rate('up')}
        >${formatMessage(context, 'answerCard.feedback.up', 'Yes')}</button>
        <button
          type="button"
          class="feedback-button"
          part="feedback-button"
          data-rating="down"
          aria-label=${formatMessage(context, 'answerCard.feedback.downLabel', 'Unhelpful answer')}
          aria-pressed=${this.rating === 'down' ? 'true' : 'false'}
          ?disabled=${disabled}
          @click=${() => this.rate('down')}
        >${formatMessage(context, 'answerCard.feedback.down', 'Needs work')}</button>
        ${status !== '' ? html`<p class="feedback-status" part="feedback-status">${status}</p>` : nothing}
      </div>
    `;
  }

  /** Two bars: the lead, then the body's first line. Sized like the shortest real answer. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const hasLead = this.lead.trim() !== '';
    const sources = Array.isArray(this.sources) ? this.sources : [];
    const disabled = this.stateKind !== 'ready' || this.feedbackBusy;
    return html`
      <section class="root" part="root" aria-busy=${this.state === 'streaming' ? 'true' : nothing}>
        ${hasLead ? html`<p class="lead" part="lead">${this.lead}</p>` : nothing}
        <div class="body" part="body">
          <slot name="body"><span class="text" part="text">${this.text}</span></slot>
          <span class="caret" part="caret" aria-hidden="true" ?hidden=${this.state !== 'streaming'}></span>
        </div>
        ${this.renderSources(context, sources)}
        ${this.feedback === 'offered' ? this.renderFeedback(context, disabled) : nothing}
        ${this.correction === 'offered' ? this.renderCorrection(context) : nothing}
        <div class="trailer" part="trailer"><slot name="trailer"></slot></div>
      </section>
    `;
  }
}

export const AnswerCardEntry = defineComponent({
  name: 'AnswerCard',
  tagName: 'aui-answer-card',
  description:
    'Show one assistant reply: its text, what it actually read, and whether a person found it useful. ' +
    'Always shows the sources disclosure, including the honest zero case ("No sources used") -- an ' +
    'answer that read nothing is a designed, common outcome, never rendered as empty or broken. Project ' +
    'a richer sanitized render into the "body" slot when Markdown or resolved citations are needed; this ' +
    'element itself only ever shows "text" as inert text. The rating control is host-owned: it reports ' +
    '"aui-answer-rated" and never assigns "rating" itself.',
  whenToUse:
    'Render a completed or streaming assistant reply, with the sources it drew on and, once the host has ' +
    'somewhere durable to store it, a Was this useful? control. Set "feedback" to "offered" only when the ' +
    'host can actually record a rating; leave it "hidden" otherwise rather than showing dead buttons.',
  doNotUse:
    'Do not expect Markdown, tables, or inline citation tokens to be parsed from "text" -- project your own ' +
    'sanitized render into the "body" slot instead. Do not read "rating" as anything this element decided; ' +
    'it only reports a press. Do not omit "sources" to skip the disclosure -- an empty array already renders ' +
    'the honest zero case.',
  alternatives: ['StreamingText', 'SourceChips'],
  props: z.object({
    lead: z.string().optional().describe('The reply\'s display head, shown above the body.'),
    text: z
      .string()
      .describe(
        'The reply\'s plain text, rendered as inert text with newlines preserved. Required even when ' +
          '"body" is filled -- it is what decides the empty state.',
      ),
    wide: z.boolean().optional().describe('Gives this answer the full card measure. A host CSS hook only.'),
    sources: z
      .array(
        z.object({
          id: z.string().describe('What the host is handed back when this source is activated.'),
          title: z.string().describe('The source\'s display name, e.g. the file name.'),
          url: z
            .string()
            .refine(isSafeSourceTarget, {
              message: 'Must be a relative target or a credential-free http/https URL.',
            })
            .optional()
            .describe(
              'Where the source lives, when it has a safe relative or credential-free web address. ' +
                'Omit to show the title as unavailable text instead of a control.',
            ),
        }),
      )
      .describe('What this answer actually read, in citation order. An empty array is a real, common answer.'),
    groundingNote: z
      .string()
      .optional()
      .describe(
        'The measured reason nothing was read, shown inside the zero-sources disclosure. Omit for this ' +
          'catalog\'s own honest default line.',
      ),
    feedback: z
      .enum(ANSWER_FEEDBACK_MODES)
      .optional()
      .describe('Whether the rating control is offered at all. Defaults to hidden.'),
    rating: z
      .enum(ANSWER_RATINGS)
      .optional()
      .describe('Host-owned rating. This element never assigns it, only reports a press. Defaults to unrated.'),
    feedbackBusy: z
      .boolean()
      .optional()
      .describe('Disables the rating buttons while a feedback write is in flight.'),
    feedbackStatus: z
      .string()
      .optional()
      .describe('Status line under the rating row, e.g. "Feedback saved." or a failure to try again.'),
    answerId: z.string().optional().describe('Opaque host answer identity required to enable correction. Never a provider credential or raw Graph ID.'),
    correction: z.enum(ANSWER_FEEDBACK_MODES).optional().describe('Offer a separate correction flow only when the host supports it. Defaults to hidden; independent of rating.'),
    correctionTargetId: z.string().optional().describe('Optional opaque host-validated claim or selection identity; omit to correct the whole answer.'),
    correctionTargetLabel: z.string().optional().describe('Visible selected claim or selection description. Required when correctionTargetId is set.'),
    correctionBusy: z.boolean().optional().describe('Disable correction while the host is handling the request.'),
    correctionStatus: z.string().optional().describe('Host acknowledgment or error. A request alone does not mean the answer or preferences were changed.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'lead', kind: 'string' },
    { name: 'text', kind: 'string' },
    { name: 'wide', kind: 'boolean' },
    { name: 'sources', kind: 'json' },
    { name: 'groundingNote', kind: 'string' },
    { name: 'feedback', kind: 'string' },
    { name: 'rating', kind: 'string' },
    { name: 'feedbackBusy', kind: 'boolean' },
    { name: 'feedbackStatus', kind: 'string' },
    { name: 'answerId', kind: 'string' },
    { name: 'correction', kind: 'string' },
    { name: 'correctionTargetId', kind: 'string' },
    { name: 'correctionTargetLabel', kind: 'string' },
    { name: 'correctionBusy', kind: 'boolean' },
    { name: 'correctionStatus', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    CorrectionRequested: {
      browserName: 'aui-answer-correction-requested',
      description: 'Open a host-owned correction flow for an identified answer or selected claim. Does not rate, revise, resubmit actions, or persist preferences.',
      detail: z.object({
        answerId: z.string().describe('Opaque host identity of the answer to correct.'),
        targetId: z.string().optional().describe('Opaque host-validated claim or selection identity when supplied.'),
      }),
    },
    SourceActivated: {
      browserName: 'aui-answer-source-activated',
      description:
        'Report which source a person asked to see. The host opens it; this element never navigates.',
      detail: z.object({ id: z.string().describe('The id of the source that was activated.') }),
    },
    Rated: {
      browserName: 'aui-answer-rated',
      description:
        'Report a person\'s press of the rating control. This element never assigns "rating" itself -- ' +
        'the host persists the rating and passes it back.',
      detail: z.object({ rating: z.enum(['up', 'down']).describe('The rating a person pressed.') }),
    },
  },
  acceptsChildren: true,
  parts: [
    'root', 'lead', 'body', 'text', 'caret', 'sources', 'sources-summary',
    'sources-list', 'source-item', 'source-link', 'source-unavailable', 'feedback',
    'feedback-prompt', 'feedback-button', 'feedback-status', 'trailer',
    'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      lead: 'Two accounts are at risk.',
      text:
        'Renewal risk is concentrated in two accounts. Both cite delayed onboarding, while product usage ' +
        'remains above the retention threshold.',
      sources: [
        { id: 'q3-board-pack', title: 'Q3 board pack.docx', url: 'https://example.invalid/q3' },
        { id: 'renewal-thread', title: 'Renewal thread' },
      ],
      feedback: 'offered',
      rating: 'unrated',
      feedbackStatus: 'Feedback saved.',
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-answer-card
      lead=${String(props.lead ?? '')}
      text=${String(props.text ?? '')}
      ?wide=${props.wide === true}
      .sources=${(props.sources as AnswerSource[]) ?? []}
      grounding-note=${String(props.groundingNote ?? '')}
      feedback=${String(props.feedback ?? 'hidden')}
      rating=${String(props.rating ?? 'unrated')}
      ?feedback-busy=${props.feedbackBusy === true}
      feedback-status=${String(props.feedbackStatus ?? '')}
      answer-id=${String(props.answerId ?? '')}
      correction=${String(props.correction ?? 'hidden')}
      correction-target-id=${String(props.correctionTargetId ?? '')}
      correction-target-label=${String(props.correctionTargetLabel ?? '')}
      ?correction-busy=${props.correctionBusy === true}
      correction-status=${String(props.correctionStatus ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-answer-source-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-answer-rated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-answer-correction-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('body')}${children('trailer')}</aui-answer-card>
  `,
});

registerComponent(AnswerCardEntry);
