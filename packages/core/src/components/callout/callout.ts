import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './callout.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this note' },
  streaming: {
    title: 'This note is still being written',
    detail: 'Its wording may change before it settles.',
  },
  empty: {
    title: 'No note to show',
    detail: 'Nothing has been observed about this yet.',
    action: 'Ask for a read on it',
  },
  error: {
    title: 'Could not show this note',
    detail: 'It arrived without a title or a body to read.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this note arrived',
    detail: 'What it says is unknown until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Note' },
} as const satisfies SurfaceStateCopy;

/**
 * Why the note is on screen: the agent's own read, a neutral fact, something
 * to be careful about, or something that WAS said and is no longer true.
 */
export const CALLOUT_TONES = ['agent', 'info', 'caution', 'superseded'] as const;

export type CalloutTone = (typeof CALLOUT_TONES)[number];

/**
 * Tone to palette. `superseded` maps to NOTHING on purpose — see the class
 * comment. Every other tone re-points the eight palette roles for this
 * element's subtree by putting [data-palette] on the host: the palette rules
 * live in the host document's stylesheet, so an attribute inside the shadow
 * root would never match them, while custom properties set on the host DO
 * inherit inward across the boundary.
 */
const TONE_PALETTE: Record<CalloutTone, string> = {
  agent: 'primary',
  info: 'info',
  caution: 'warning',
  superseded: '',
};

/** The words a retired note carries, as text rather than as a colour. */
/**
 * A block of agent commentary beside an answer — the accent-edged "here is my
 * read on this" note.
 *
 * ### Why `superseded` exists, and why it is not just another accent
 *
 * Chat transcripts persist, and a message has no way to say it stopped being
 * true. Measured 2026-08-17 in PostHog `$dead_click`: failed proposals ("I
 * need the exact SharePoint link", "couldn't reach your workspace") were still
 * sitting in transcripts reading as current after the causes were fixed, and
 * people were still clicking them. A surface that can only add messages can
 * only make that worse.
 *
 * So `superseded` is a RETIREMENT, not a fourth colour. It drops the palette
 * entirely, strikes the title, dims the body, dashes the edge, and — the part
 * that survives greyscale, forced-colors and a screen reader — states
 * "No longer current" as real text. A reader who cannot see any of the other
 * three signals still hears the one that matters.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). It renders commentary; it never asks for a decision. A
 * callout is NOT an approval gate: anything a person must approve before it
 * happens belongs in `aui-action-card`, whose controls are projected
 * light-DOM children of the host app (this repo's issue #18).
 */
@customElement('aui-callout')
export class Callout extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Why this note is on screen: agent, info, caution, or superseded. */
  @property({ type: String }) accessor tone: CalloutTone = 'agent';

  /** The one line naming what this note is about. */
  @property({ type: String }) accessor title = '';

  /** The tone actually rendered, after the unrecognised-value fallback. */
  private get toneKind(): CalloutTone {
    return CALLOUT_TONES.includes(this.tone) ? this.tone : 'agent';
  }

  /**
   * Puts the tone's palette on the HOST, where the document's palette rules
   * can see it. Done here rather than in `render()` because the host element
   * is outside this component's own template.
   */
  protected override willUpdate(): void {
    const palette = TONE_PALETTE[this.toneKind];
    if (palette) this.dataset['palette'] = palette;
    else delete this.dataset['palette'];
  }

  /**
   * The line naming the note, then the note itself.
   *
   * The body is host-projected, so a bar-per-line silhouette would be a guess
   * about someone else's content; one panel reserves the space the slot will
   * take without claiming to know its shape. Its size is not stated anywhere:
   * `reservesReadyBox` lays it over the real note, so the two lines fill the
   * note's own height at every size.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  /**
   * A note that is still being written, or one written before the connection
   * dropped, is still a note: what is already in the slot stays on screen and
   * the block over it says which of the two this is — with the stale marker
   * under `offline`. `loading` has nothing yet, and `empty` and `error` are
   * not partial notes but different facts, so both replace it.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const tone = this.toneKind;
    const retired = tone === 'superseded';
    const retiredLabel = formatMessage(
      getLocaleContext(this),
      'callout.superseded',
      'No longer current',
    );

    return html`
      <div class="root" part="root" data-tone=${tone} role="status" aria-atomic="false">
        <div class="head" ?hidden=${!this.title && !retired}>
          <span class="title" part="title">${this.title}</span>
          ${retired ? html`<span class="retired">${retiredLabel}</span>` : nothing}
        </div>
        <div class="body" part="body"><slot></slot></div>
      </div>
    `;
  }
}

export const CalloutEntry = defineComponent({
  name: 'Callout',
  tagName: 'aui-callout',
  description:
    'Set the agent\'s own commentary apart from the answer it is about: a short read, a ' +
    'neutral note, or something to be careful of. Put the note itself in the default slot ' +
    'and name what it is about in title. Use tone "superseded" to RETIRE a message that has ' +
    'stopped being true — a transcript keeps old messages forever, and a superseded callout ' +
    'is struck through and labelled "No longer current" so nobody acts on it again. It is ' +
    'commentary, never a decision: anything a person must approve belongs in an ActionCard.',
  props: z.object({
    tone: z
      .enum(CALLOUT_TONES)
      .describe(
        'Why the note is on screen: "agent" for the assistant\'s own read, "info" for a ' +
          'neutral fact, "caution" for something to be careful of, "superseded" for a message ' +
          'that was true and no longer is.',
      ),
    title: z
      .string()
      .optional()
      .describe('The one line naming what this note is about, e.g. "What I make of this".'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the note can be shown.'),
  }),
  elementProperties: [
    { name: 'tone', kind: 'string' },
    { name: 'title', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'title', 'body', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      tone: 'agent',
      title: "What I make of this renewal",
      state: 'ready',
    },
  },
  render: ({ props, children }) => html`
    <aui-callout
      tone=${String(props.tone ?? 'agent')}
      title=${String(props.title ?? '')}
      state=${String(props.state ?? 'ready')}
    >${children('children')}</aui-callout>
  `,
});

registerComponent(CalloutEntry);
