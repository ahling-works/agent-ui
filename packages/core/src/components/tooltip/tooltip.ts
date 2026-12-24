import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { TooltipPosition } from './tooltip-position.js';
import styles from './tooltip.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this hint' },
  streaming: {
    title: 'This hint is still arriving',
    detail: 'The words are not settled yet.',
  },
  empty: {
    title: 'Nothing to explain here',
    detail: 'This control arrived with no hint attached to it.',
    action: 'Ask what it does',
  },
  error: {
    title: 'Could not show this hint',
    detail: 'It arrived with no words in it, so there is nothing to read.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this hint arrived',
    detail: 'These words are the last ones received.',
    action: 'Reconnect',
  },
  ready: { title: 'Hint' },
} as const satisfies SurfaceStateCopy;

/** Which side of the trigger the bubble is drawn on, in reading order. */
export const TOOLTIP_PLACEMENTS = ['top', 'bottom', 'start', 'end'] as const;

export type TooltipPlacement = (typeof TOOLTIP_PLACEMENTS)[number];

/**
 * A short explanation attached to the thing it explains.
 *
 * ### Why this exists at all
 *
 * Measured 2026-08-18 in `wagonworks-installer`: 17 files explain a control
 * with the bare `title=` attribute, and nothing else. `title` is the worst
 * available option on every axis that matters — it never appears on touch,
 * where there is no hover; it appears only after a delay a person cannot
 * change; it cannot be styled at all; and most screen readers do not announce
 * it, so the explanation exists for sighted mouse users and for nobody else.
 * This component is the same intent with none of that.
 *
 * ### Reachable by KEYBOARD, and it never takes focus
 *
 * The bubble shows on hover AND on focus — `:hover` and `:focus-within` in one
 * rule — because a hint only a mouse can reach is a hint half the people using
 * the product never see. Escape hides it while the pointer or focus is still
 * on the trigger, per the APG, and moving away brings it back.
 *
 * Nothing here moves focus, and nothing here traps it. The trigger is an
 * ordinary tab stop and Tab leaves it in one press; the bubble itself is never
 * focusable, because a description a person has to step INTO is a dialog, not
 * a tooltip.
 *
 * ### Why the trigger lives inside this shadow root
 *
 * `aria-describedby` is an IDREF, and an IDREF does not cross a shadow
 * boundary: an attribute in the host's light DOM naming an id inside this
 * component resolves to NOTHING, silently, and the description simply never
 * reaches the accessibility tree. So the element that carries the attribute
 * and the element it names have to live on the same side of the boundary, and
 * that puts the tab stop here.
 *
 * What the host projects is therefore the trigger's CONTENT — the word, the
 * glyph, the label it is attached to — and not a control of its own. A slot
 * holding nothing falls back to the tooltip's own words, so the information is
 * never lost to an unlabelled hit area, and the trigger always has a name.
 *
 * A document-level Escape listener exists only while the hint is actually
 * visible. That is what lets a pointer-opened tooltip close when keyboard
 * focus is somewhere else, without leaving a permanent global listener.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). It explains; it never asks for anything, and a step a
 * person must agree to belongs in `aui-action-card` (this repo's issue #18).
 */
@customElement('aui-tooltip')
export class Tooltip extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The explanation itself. One sentence, in the words a person would use. */
  @property({ type: String }) accessor text = '';

  /** Which side of the trigger the bubble is drawn on, in reading order. */
  @property({ type: String, reflect: true }) accessor placement: TooltipPlacement = 'top';

  /** Whether Escape has hidden the bubble for this visit. Never set from outside. */
  @state() private accessor suppressed = false;

  private pointerInside = false;
  private focusInside = false;
  private listeningForEscape = false;
  private readonly positioner = new TooltipPosition(this, () => this.placement);

  /**
   * Capture is intentional: dismiss the transient hint before an enclosing
   * dialog sees the same Escape. Focus stays exactly where the person put it.
   */
  private readonly onDocumentKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.isHintVisible) return;
    event.stopPropagation();
    this.suppressed = true;
    this.syncEscapeListener();
  };

  /**
   * A hint with no words is a hint nobody can read.
   *
   * Model-generated props will eventually arrive with empty text, and the
   * honest answer is the error state — which says what is missing — rather
   * than an empty `role="tooltip"` that a screen reader announces as nothing
   * and a reader sees as an unexplained blank card.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.text.trim() === '' ? 'error' : kind;
  }

  /**
   * Coerces an unrecognised placement to `top` BEFORE the attribute reflects.
   *
   * Three of the four sides are drawn only by `:host([placement='…'])` rules,
   * so an unknown value would leave the bubble wherever the base rule put it
   * while the attribute claimed something else. Lit allows a reactive property
   * to be changed in `willUpdate` without scheduling a further update.
   */
  protected override willUpdate(): void {
    if (!TOOLTIP_PLACEMENTS.includes(this.placement)) this.placement = 'top';
    if (this.stateKind !== 'ready') this.resetInteraction();
  }

  /**
   * Tracks each CSS trigger separately. Ending hover must not resurrect a
   * suppressed focus tooltip (or vice versa) while the other trigger remains.
   */
  private beginInteraction(kind: 'pointer' | 'focus'): void {
    const wasActive = this.hasActiveTrigger;
    if (kind === 'pointer') this.pointerInside = true;
    else this.focusInside = true;

    // A visit begins only at the transition from no triggers to one. Duplicate
    // mouse/focus events cannot accidentally undo an Escape dismissal.
    if (!wasActive) this.suppressed = false;
    this.syncEscapeListener();
  }

  private endInteraction(kind: 'pointer' | 'focus'): void {
    if (kind === 'pointer') this.pointerInside = false;
    else this.focusInside = false;

    if (!this.hasActiveTrigger) this.suppressed = false;
    this.syncEscapeListener();
  }

  private get hasActiveTrigger(): boolean {
    return this.pointerInside || this.focusInside;
  }

  private get isHintVisible(): boolean {
    return this.isConnected && this.stateKind === 'ready' && this.hasActiveTrigger && !this.suppressed;
  }

  /** Idempotently owns the one global listener, and only for visible content. */
  private syncEscapeListener(): void {
    if (this.isHintVisible === this.listeningForEscape) return;

    if (this.isHintVisible) {
      this.ownerDocument.addEventListener('keydown', this.onDocumentKeyDown, true);
      this.listeningForEscape = true;
      this.positioner.open();
      return;
    }

    this.ownerDocument.removeEventListener('keydown', this.onDocumentKeyDown, true);
    this.listeningForEscape = false;
    this.positioner.close();
  }

  private resetInteraction(): void {
    this.pointerInside = false;
    this.focusInside = false;
    this.suppressed = false;
    this.syncEscapeListener();
  }

  override disconnectedCallback(): void {
    this.resetInteraction();
    super.disconnectedCallback();
  }

  /**
   * The bubble's own shape: one line, since the hint it holds is one sentence
   * of text rather than a multi-line panel.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult {
    return html`
      <div
        class="root"
        part="root"
        ?data-suppressed=${this.suppressed}
        @mouseenter=${() => this.beginInteraction('pointer')}
        @mouseleave=${() => this.endInteraction('pointer')}
        @focusin=${() => this.beginInteraction('focus')}
        @focusout=${() => this.endInteraction('focus')}
      >
        <span class="trigger" part="trigger" tabindex="0" aria-describedby="tooltip-bubble">
          <slot>${this.text}</slot>
        </span>
        <span class="bubble" part="bubble" role="tooltip" id="tooltip-bubble">${this.text}</span>
      </div>
    `;
  }
}

export const TooltipEntry = defineComponent({
  name: 'Tooltip',
  tagName: 'aui-tooltip',
  description:
    'Explain one control in one sentence, attached to the control itself. Project the words ' +
    'or the glyph being explained as the child; the tooltip supplies the tab stop and the ' +
    'description, so it reaches a keyboard and a screen reader rather than a mouse alone — ' +
    'which is the whole reason not to use a title attribute. Put the explanation in text, ' +
    'as a phrase a person would say out loud, and never anything they cannot afford to ' +
    'miss: a tooltip is hidden most of the time, so a warning, an error or a step someone ' +
    'must take belongs in a Callout, a Field hint or an ActionCard instead. Project content, ' +
    'not a control — a button inside a tooltip is a control whose description cannot reach ' +
    'it.',
  props: z.object({
    text: z
      .string()
      .describe(
        'The explanation itself, as one plain sentence, e.g. "Only people in this workspace ' +
          'can open it."',
      ),
    placement: z
      .enum(TOOLTIP_PLACEMENTS)
      .optional()
      .describe(
        'Which side of the trigger the bubble opens on: "top", "bottom", "start" or "end", ' +
          'in reading order rather than in pixels. Defaults to "top".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the hint can be shown.'),
  }),
  elementProperties: [
    { name: 'text', kind: 'string' },
    { name: 'placement', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'trigger', 'bubble', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      text: 'Only people in this workspace can open it.',
      placement: 'top',
      state: 'ready',
    },
  },
  render: ({ props, children }) => html`
    <aui-tooltip
      text=${String(props.text ?? '')}
      placement=${String(props.placement ?? 'top')}
      state=${String(props.state ?? 'ready')}
    >${children('children')}</aui-tooltip>
  `,
});

registerComponent(TooltipEntry);
