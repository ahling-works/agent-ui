import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import {
  renderArrivingLayout,
  SurfaceElement,
  type SurfaceStateCopy,
} from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './banner.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this message' },
  streaming: {
    title: 'This message is still arriving',
    detail: 'Its wording is not settled yet.',
  },
  empty: {
    title: 'Nothing to announce',
    detail: 'There is no message for this surface right now.',
    action: 'Ask what changed',
  },
  error: {
    title: 'Could not show this message',
    detail: 'It arrived with no words in it, so only a coloured bar would be left.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this message was refreshed',
    detail: 'What it says may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Message' },
} as const satisfies SurfaceStateCopy;

/** Why the message is on screen. Four colourways of one component. */
export const BANNER_TONES = ['info', 'success', 'warning', 'danger'] as const;

export type BannerTone = (typeof BANNER_TONES)[number];

/**
 * What each tone says in glyph and in words.
 *
 * Both, per tone, and neither optional. Colour is the first signal to
 * disappear — to a colour vision deficiency, to a greyscale print, to forced
 * colours mode, and to every screen reader — so a banner that differs from its
 * neighbour only in hue has told a substantial share of its readers nothing.
 * The glyph survives greyscale and the word survives everything, including
 * being read aloud.
 *
 * `role` differs with the tone too, and for the same reason the state block
 * chooses between `alert` and `status`: only a problem has earned the right to
 * interrupt whatever a person is doing.
 */
const TONE_MARK: Record<BannerTone, { glyph: string; word: string; role: 'status' | 'alert' }> = {
  info: { glyph: 'i', word: 'Note', role: 'status' },
  success: { glyph: '✓', word: 'Done', role: 'status' },
  warning: { glyph: '▲', word: 'Heads up', role: 'alert' },
  danger: { glyph: '!', word: 'Problem', role: 'alert' },
};

/**
 * One message across the top of a surface: what changed, what went wrong, what
 * finished.
 *
 * ### Four colourways, one stylesheet
 *
 * `tone` sets `data-palette` on the host and every rule in this component's
 * stylesheet resolves to a `--aui-palette-*` role, so the stylesheet is
 * authored once and never learns which palette it was handed. That is the
 * whole reason this is one component: the four appearances the installer's 13
 * files were reaching for differ in colour and in nothing else structural.
 *
 * ### Colour is never the signal
 *
 * Each tone carries a glyph AND a word (`TONE_MARK`), and `message` is
 * required — an empty one resolves to the error state rather than rendering a
 * bare coloured bar. WCAG 1.4.1 is the rule, but the practical case is nearer
 * than that: a warning banner and a success banner in the same layout, printed
 * or screenshotted in greyscale, are the same rectangle.
 *
 * ### Why it exists at all
 *
 * Measured 2026-08-18 in `wagonworks-installer`: 13 files carrying banner
 * markup, including an `UpdateBanner.razor` that is reused nowhere — one
 * component built for one screen, which is what happens when a shared one has
 * no home. Both controls here are optional and both are omitted from the DOM
 * rather than hidden: a `[hidden]` button is still a button to every
 * focusable-element query, and one with no label is a control a keyboard user
 * can reach and cannot identify.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). It announces; it never asks for a decision. Anything a
 * person must approve before it happens belongs in `aui-action-card`, whose
 * controls are the host application's own projected children (this repo's
 * issue #18).
 */
@customElement('aui-banner')
export class Banner extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What this banner says, in a person's words. It IS the signal. */
  @property({ type: String }) accessor message = '';

  /** Why the message is on screen: info, success, warning, or danger. */
  @property({ type: String, reflect: true }) accessor tone: BannerTone = 'info';

  /** The words on the one control that acts on this message, if there is one. */
  @property({ type: String, attribute: 'action-label' }) accessor actionLabel = '';

  /** Whether a person may put this message away. */
  @property({ type: Boolean, reflect: true }) accessor dismissible = false;

  /** The tone actually rendered, after the unrecognised-value fallback. */
  private get toneKind(): BannerTone {
    return BANNER_TONES.includes(this.tone) ? this.tone : 'info';
  }

  /**
   * A banner with no words is colour used as the only signal.
   *
   * Rendering a wordless coloured bar would ship exactly the accessibility
   * defect this component's shape exists to prevent, so an empty message
   * resolves to the error state, which says in words what is missing.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.message.trim() === '' ? 'error' : kind;
  }

  override willUpdate(): void {
    // `data-palette` rather than one `:host([tone='...'])` rule per tone — the
    // same virtual-colour indirection Button and Badge use. The palette rules
    // live in the host document's stylesheet, so an attribute inside the shadow
    // root would never match them, while custom properties set on the host DO
    // inherit inward across every nested boundary.
    this.setAttribute('data-palette', this.toneKind);
  }

  /**
   * One line, the shape of the message row this bar will show:
   * `reservesReadyBox` lays it over the real row, so it is the row's own
   * height at every size, with nothing for `banner.css` to state.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /**
   * The two arrival states keep the bar's box (the reserved-size contract,
   * `docs/components/states.md`), but this bar never shows a message that
   * might still be half-written — the same rule error already applies to a
   * blank one. So `'loading'` is forced here regardless of which arrival
   * state this actually is: the real bar stays the spacer, `inert` and
   * `aria-hidden`, under BOTH `loading` and `streaming`, not only the first.
   * `renderStateBlock('streaming')` still carries the real kind, so the
   * notice itself positions and reads correctly.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderStreaming(): TemplateResult {
    return renderArrivingLayout('loading', this.renderReady(), this.renderStateBlock('streaming'), true);
  }

  private emit(type: 'aui-banner-action-activated' | 'aui-banner-dismissed'): void {
    this.dispatchEvent(
      new CustomEvent(type, {
        detail:
          type === 'aui-banner-action-activated'
            ? { actionLabel: this.actionLabel }
            : { message: this.message },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected override renderReady(): TemplateResult {
    const mark = TONE_MARK[this.toneKind];
    const context = getLocaleContext(this);
    const word = formatMessage(context, `banner.tone.${this.toneKind}`, mark.word);
    const dismissLabel = formatMessage(context, 'banner.dismiss', 'Dismiss this message');

    return html`
      <div class="root" part="root" role=${mark.role} aria-atomic="true">
        <span class="mark" part="mark">
          <span class="glyph" aria-hidden="true">${mark.glyph}</span>
          <span class="word">${word}</span>
        </span>
        <span class="message" part="message">${this.message}</span>
        ${this.actionLabel.trim() === ''
          ? nothing
          : html`<button
              type="button"
              class="action"
              part="action"
              @click=${() => this.emit('aui-banner-action-activated')}
            >
              ${this.actionLabel}
            </button>`}
        ${this.dismissible
          ? html`<button
              type="button"
              class="dismiss"
              part="dismiss"
              aria-label=${dismissLabel}
              @click=${() => this.emit('aui-banner-dismissed')}
            >
              <span aria-hidden="true">✕</span>
            </button>`
          : nothing}
      </div>
    `;
  }
}

export const BannerEntry = defineComponent({
  name: 'Banner',
  tagName: 'aui-banner',
  description:
    'Announce one thing across the top of a surface — an update is ready, a save failed, a ' +
    'sync finished. Put the whole point in message; the tone only reinforces what the words ' +
    'already said, and every tone also carries its own glyph and word so the meaning survives ' +
    'greyscale and a screen reader. Add actionLabel when there is exactly one thing to do ' +
    'about it, and set dismissible when a person may reasonably put it away. It announces; a ' +
    'step a person must agree to before it happens belongs in an ActionCard, whose controls ' +
    'the host application owns.',
  props: z.object({
    message: z
      .string()
      .describe('What this banner says, in a person\'s words, e.g. "A new version is ready to install."'),
    tone: z
      .enum(BANNER_TONES)
      .optional()
      .describe(
        'Why the message is on screen: "info", "success", "warning" or "danger". Warning and ' +
          'danger interrupt a screen reader; the other two wait their turn. Defaults to "info".',
      ),
    actionLabel: z
      .string()
      .optional()
      .describe(
        'The words on the one control that acts on this message, e.g. "Restart to finish". ' +
          'Omit it when there is nothing to do.',
      ),
    dismissible: z
      .boolean()
      .optional()
      .describe(
        'Whether a person may put this message away. Leave it false for something they still ' +
          'have to deal with. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the message can be shown.'),
  }),
  elementProperties: [
    { name: 'message', kind: 'string' },
    { name: 'tone', kind: 'string' },
    { name: 'actionLabel', kind: 'string' },
    { name: 'dismissible', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ActionActivated: {
      browserName: 'aui-banner-action-activated',
      description: 'Report that a person pressed this banner\'s action.',
      detail: z.object({
        actionLabel: z.string().describe('The label of the action that was pressed.'),
      }),
    },
    Dismissed: {
      browserName: 'aui-banner-dismissed',
      description: 'Report that a person put this message away.',
      detail: z.object({
        message: z.string().describe('The message that was put away.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'mark', 'message', 'action', 'dismiss', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      message: 'A new version is ready to install.',
      tone: 'info',
      actionLabel: 'Restart to finish',
      dismissible: true,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-banner
      message=${String(props.message ?? '')}
      tone=${String(props.tone ?? 'info')}
      action-label=${String(props.actionLabel ?? '')}
      ?dismissible=${props.dismissible === true}
      state=${String(props.state ?? 'ready')}
      @aui-banner-action-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-banner-dismissed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-banner>
  `,
});

registerComponent(BannerEntry);
