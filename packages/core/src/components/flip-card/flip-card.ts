import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { z } from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './flip-card.css?inline';

const STATE_COPY = {
  loading: { title: 'Laying out the card' },
  streaming: { title: 'The card is still being drawn', detail: 'You can turn it once it is ready.' },
  empty: { title: 'No card yet', detail: 'Nothing has been dealt here.', action: 'Deal a card' },
  error: { title: 'Could not show this card', detail: 'It arrived without a name.', action: 'Retry' },
  offline: { title: 'Showing the last card received', detail: 'The connection dropped, so turning it is paused.', action: 'Reconnect' },
  ready: { title: 'Card' },
} as const satisfies SurfaceStateCopy;

export type FlipCardDetail = { readonly turned: boolean };

const safeImage = (value: string): string | null => {
  try {
    const base = typeof location === 'undefined' ? 'https://invalid.example' : location.href;
    const url = new URL(value, base);
    return ['https:', 'http:', 'blob:'].includes(url.protocol) ? value : null;
  } catch {
    return null;
  }
};

/**
 * One card that waits face down until a person turns it.
 *
 * The face is absent from the accessibility tree until `turned` is true. A
 * card whose answer a screen reader could already hear would not be face down
 * for that person.
 */
@customElement('aui-flip-card')
export class FlipCard extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor heading = '';
  @property({ type: String }) accessor text = '';
  @property({ type: String, attribute: 'image-src' }) accessor imageSrc = '';
  @property({ type: String, attribute: 'image-alt' }) accessor imageAlt = '';
  @property({ type: Boolean, reflect: true }) accessor turned = false;

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    if (this.heading.trim() !== '') return 'ready';
    return this.text.trim() === '' && this.imageSrc === '' ? 'empty' : 'error';
  }

  private turn(): void {
    const detail: FlipCardDetail = { turned: !this.turned };
    this.dispatchEvent(new CustomEvent('aui-flip-requested', { bubbles: true, composed: true, detail }));
  }

  private renderFace(): TemplateResult {
    const image = safeImage(this.imageSrc);
    if (this.imageSrc !== '' && image !== null) {
      return html`<img class="face front" part="face" src=${image} alt=${this.turned ? this.imageAlt : ''} aria-hidden=${this.turned ? 'false' : 'true'} />`;
    }
    return html`<span class="face front words" part="face" aria-hidden=${this.turned ? 'false' : 'true'}>${this.text}</span>`;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block card-silhouette"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const name = this.turned
      ? formatMessage(context, 'flipCard.turnBack', '{heading}, face up. Turn it back', { heading: this.heading })
      : formatMessage(context, 'flipCard.turn', '{heading}, face down. Turn it over', { heading: this.heading });
    return html`<div class="root" part="root">
      <button type="button" class="card" part="card" aria-label=${name} aria-describedby=${this.turned ? 'said' : nothing} @click=${() => { this.turn(); }}>
        <span class="face back" part="back" aria-hidden="true"></span>${this.renderFace()}
      </button>
      <span id="said" class="said" aria-live="polite">${this.turned ? this.text || this.imageAlt : ''}</span>
    </div>`;
  }
}

export const FlipCardEntry = defineComponent({
  name: 'FlipCard',
  tagName: 'aui-flip-card',
  description:
    'Lay one card face down and let a person turn it over when they are ready. Give it a heading, and either words or an ' +
    'image with alternative text for its face. Pressing only asks to turn; the host answers with turned.',
  whenToUse: 'Give one daily draw, prompt or answer a moment of anticipation.',
  doNotUse: 'Do not hide anything a person needs in order to act, and do not lay out a grid of them to browse; use Card.',
  alternatives: ['Card', 'Disclosure'],
  props: z.object({
    heading: z.string().describe('What the card is, said aloud whichever way it lies.'),
    text: z.string().optional().describe('The words on its face.'),
    imageSrc: z.string().optional().describe('An image for its face, supplied by the host. Replaces the words visually.'),
    imageAlt: z.string().optional().describe('What the image shows, announced only once turned.'),
    turned: z.boolean().optional().describe('Whether it lies face up, owned by the host.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'heading', kind: 'string' },
    { name: 'text', kind: 'string' },
    { name: 'imageSrc', kind: 'string' },
    { name: 'imageAlt', kind: 'string' },
    { name: 'turned', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    FlipRequested: {
      browserName: 'aui-flip-requested',
      description: 'Ask the host to turn the card. Never a receipt.',
      detail: z.object({ turned: z.boolean().describe('The side the person asked for; true is face up.') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'card', 'back', 'face', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { heading: 'Today’s card', text: 'Start with what is already in your hands.', turned: true, state: 'ready' } },
  render: ({ props, dispatch }) => html`
    <aui-flip-card
      .heading=${String(props.heading ?? '')}
      .text=${String(props.text ?? '')}
      .imageSrc=${String(props.imageSrc ?? '')}
      .imageAlt=${String(props.imageAlt ?? '')}
      ?turned=${props.turned === true}
      state=${String(props.state ?? 'ready')}
      @aui-flip-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-flip-card>
  `,
});

registerComponent(FlipCardEntry);
