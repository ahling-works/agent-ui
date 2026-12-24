import { html, css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './status-pill.css?inline';

const STATE_COPY = {
  loading: { title: 'Working out this status' },
  streaming: {
    title: 'This status is still arriving',
    detail: 'It may change again before it settles.',
  },
  empty: {
    title: 'No status to show',
    detail: 'Nothing here has reached a state worth reporting.',
    action: 'Ask for something',
  },
  error: {
    title: 'Could not show this status',
    detail: 'It arrived without a word to name what it is.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last known status',
    detail: 'The connection dropped, so this may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Status' },
} as const satisfies SurfaceStateCopy;

/**
 * The tones a status can carry — roles, never hues, exactly as the palette
 * names are. `neutral` is deliberately first and is the default: most statuses
 * are not an alarm, and a catalog whose easiest option is coloured produces
 * screens where everything is shouting.
 */
export const PILL_TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const;

export type PillTone = (typeof PILL_TONES)[number];

/**
 * One glyph per tone, so the pills are told apart with the colour removed.
 *
 * Plain characters rather than icons: they inherit the type ramp, need no
 * asset, survive a font that never loads, and cost nothing in the bundle
 * budget. Each is `aria-hidden` — the word beside it is the real answer.
 */
const TONE_MARKS: Record<PillTone, string> = {
  neutral: '•',
  info: 'i',
  success: '✓',
  warning: '!',
  danger: '✕',
};

/**
 * A short word for the state of one thing, with a glyph and a border.
 *
 * **Colour is never the only signal.** The word is always present, the glyph
 * differs per tone, and the border is drawn in every tone — so the pill is
 * still readable in greyscale, under any form of colour vision deficiency, and
 * for anyone who meets it only through a screen reader. The colour is a fast
 * second channel for the readers who have it, and nothing more.
 *
 * The five colourways come from the palette layer, not from five rules here:
 * the host reflects its tone to `[data-palette]`, the token layer repoints the
 * eight palette roles for that subtree, and the CSS below reads the roles
 * without ever learning which palette it was handed. That indirection is why
 * status-pill, callout, badge and alert are not four near-identical
 * components.
 *
 * Reports a status; it decides nothing. Nothing here is a control.
 */
@customElement('aui-status-pill')
export class StatusPill extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The status itself, in a person's words. Always shown. */
  @property({ type: String }) accessor label = '';

  /** Which colourway to carry: neutral, info, success, warning, or danger. */
  @property({ type: String }) accessor tone: PillTone = 'neutral';

  /** The tone actually rendered. A tone nobody defined falls back to neutral. */
  private get toneKind(): PillTone {
    return PILL_TONES.includes(this.tone) ? this.tone : 'neutral';
  }

  /** A decorative mark cannot stand in for the status words it repeats. */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.label.trim() === '' ? 'error' : kind;
  }

  /**
   * Reflects the tone to the HOST as `data-palette`.
   *
   * It has to be the host, not a node in the shadow root: the palette blocks
   * live in the token layer's global stylesheet, whose selectors only ever
   * match elements in the document tree. Set on a shadow node, `[data-palette]`
   * would match nothing and the pill would silently stay neutral. Set on the
   * host, the eight custom properties resolve there and inherit inwards
   * through the shadow boundary, which custom properties do.
   *
   * `neutral` REMOVES the attribute rather than setting `data-palette="neutral"`
   * — there is no neutral palette block (neutral is the base rule), so the
   * attribute would match nothing and the pill would inherit whatever palette
   * an ancestor had set instead of being neutral.
   */
  protected override updated(): void {
    const tone = this.toneKind;
    if (tone === 'neutral') this.removeAttribute('data-palette');
    else this.setAttribute('data-palette', tone);
  }

  /** One pill-shaped line, the width the status will occupy. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /**
   * A status sits at the end of a row that must not move while it resolves.
   * The arrival states keep the pill's own box (`docs/components/states.md`,
   * "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * Its own offline copy says this in words: "Showing the last known
   * status." A status is exactly the kind of fact worth reading stale with a
   * clear warning, rather than replaced by a blank frame.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    return html`
      <span class="pill" part="root">
        <span class="mark" part="mark" aria-hidden="true">${TONE_MARKS[this.toneKind]}</span>
        <span class="label" part="label">${this.label}</span>
      </span>
    `;
  }
}

export const StatusPillEntry = defineComponent({
  name: 'StatusPill',
  tagName: 'aui-status-pill',
  description:
    'Say what state one thing is in, in a word or two. Give label the words a person would ' +
    'use — "Needs attention", "Sent", "Overdue" — never a code or a raw enum value, because ' +
    'the word is the status: the colour and the glyph only repeat it faster. Leave tone at ' +
    '"neutral" unless the status genuinely is good, urgent or wrong; a screen where every ' +
    'pill is coloured says nothing. It reports a status and is not a control.',
  props: z.object({
    label: z
      .string()
      .describe('The status in a person"s words, e.g. "Needs attention". Always shown.'),
    tone: z
      .enum(PILL_TONES)
      .optional()
      .describe(
        'Which colourway to carry: neutral, info, success, warning, or danger. Defaults to neutral.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the status is known.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'tone', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'mark', 'label', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Needs attention',
      tone: 'warning',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-status-pill
      label=${String(props.label ?? '')}
      tone=${String(props.tone ?? 'neutral')}
      state=${String(props.state ?? 'ready')}
    ></aui-status-pill>
  `,
});

registerComponent(StatusPillEntry);
