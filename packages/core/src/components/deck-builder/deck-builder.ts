import { artifactContextProp, artifactContextDetail, validArtifactContext, type ArtifactContext } from '../../artifact-context.js';
import { html, css, unsafeCSS, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import { builderMotion } from '../../builder-motion.js';
import type { SurfaceState } from '../../states.js';
import '@ahling_dev/agent-ui-core/components/button';
import '@ahling_dev/agent-ui-core/components/select';
import * as z from 'zod';
import { deckSchema, validDeck, SAMPLE_DECK, type DeckDraft } from './deck-model.js';
import {
  displayModeProp,
  expandableProp,
  expandRequestedEvent,
  renderExpandControl,
  type DisplayMode,
} from '@ahling_dev/agent-ui-core/expandable';
import { expandControlStyles } from '../../expandable-styles.js';
import styles from './deck-builder.css?inline';

export { deckSchema } from './deck-model.js';
export type { DeckDraft, DeckSlide } from './deck-model.js';

const STATE_COPY = {
  loading: { title: 'Preparing your deck' },
  streaming: { title: 'Receiving your deck' },
  empty: { title: 'No deck to build', detail: 'Create a deck to begin.', action: 'Create deck' },
  error: { title: 'Could not read this deck', detail: 'Check the deck content and its revision details.' },
  offline: { title: 'Deck editing is paused', detail: 'Reconnect to continue.' },
  ready: { title: 'Deck builder' },
} satisfies SurfaceStateCopy;

type Panel = 'preview' | 'content';

@customElement('aui-deck-builder')
export class DeckBuilder extends SurfaceElement {
  static override styles = [stateStyles, builderMotion, expandControlStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;
  protected override get reservesReadyBox() { return true; }

  @property({ attribute: false }) accessor deck: DeckDraft | undefined;
  /** Opaque host revision and selection handles; never reflected into HTML. */
  @property({ attribute: false }) accessor artifactContext: ArtifactContext | undefined;
  @property({ type: Boolean }) accessor disabled = false;

  /** Whether this surface offers a control that asks the host for a full canvas. */
  @property({ type: Boolean }) accessor expandable = false;

  /**
   * How much room the host has given this surface. Reflected: inline the
   * authoring box is bounded by the column it was dropped into, and that
   * bound is exactly what a person is escaping when they ask for the canvas.
   */
  @property({ type: String, attribute: 'display-mode', reflect: true })
  accessor displayMode: DisplayMode = 'inline';

  @state() private accessor panel: Panel = 'preview';
  @state() private accessor slideIndex = 0;
  @state() private accessor awaitingHost = false;
  @state() private accessor history: DeckDraft[] = [];
  @state() private accessor optimistic: DeckDraft | undefined;
  private confirmed: DeckDraft | undefined;
  private pending: string[] = [];
  private typingKey = '';
  private renderedContext = '';
  private renderedInput: unknown;
  private awaitingContextContent = false;

  private get blocked() { return this.disabled || this.state !== 'ready' || !validArtifactContext(this.artifactContext) || this.awaitingContextContent; }

  protected override willUpdate(changed: PropertyValues) {
      this.renderedContext = JSON.stringify(this.artifactContext);
      this.renderedInput = this.deck;
      if (changed.has('artifactContext')) {
        const previous = changed.get('artifactContext') as ArtifactContext | undefined;
        const changedArtifact = previous?.artifactId !== this.artifactContext?.artifactId;
        const changedRevision = previous?.baseVersion !== this.artifactContext?.baseVersion;
        const acknowledged = this.pending.includes(JSON.stringify(this.deck));
        if (changedArtifact) { this.slideIndex = 0; }
        if ((changedArtifact || changedRevision) && !changed.has('deck')) this.awaitingContextContent = true;
        if (changedArtifact || (changedRevision && !acknowledged)) {
          this.history = [];
          this.optimistic = undefined;
          this.pending = [];
          this.awaitingHost = false;
          this.typingKey = '';
        }
      }

    if (changed.has('deck')) {
      this.awaitingContextContent = false;
      const accepted = validDeck(this.deck);
      this.confirmed = accepted;
      if (!accepted) { this.optimistic = undefined; this.pending = []; this.awaitingHost = false; return; }
      const identity = JSON.stringify(accepted);
      const matched = this.pending.indexOf(identity);
      if (matched < 0 && this.pending.length) { this.optimistic = undefined; this.pending = []; }
      else if (matched >= 0) this.pending.splice(0, matched + 1);
      if (JSON.stringify(this.optimistic) === identity) this.optimistic = undefined;
      this.awaitingHost = this.pending.length > 0;
    }
  }

  protected override get stateKind(): SurfaceState {
    if (!validArtifactContext(this.artifactContext) || this.awaitingContextContent) return 'error';
    return super.stateKind === 'ready' && !this.confirmed ? (this.deck === undefined ? 'empty' : 'error') : super.stateKind;
  }

  private change(edit: (draft: DeckDraft) => void, undo = false, typing = '') {
      if (this.renderedContext !== JSON.stringify(this.artifactContext) || this.renderedInput !== this.deck) return;
    if (this.blocked || !this.confirmed) return;
    const before = this.optimistic ?? this.confirmed;
    const draft = structuredClone(before);
    edit(draft);
    const valid = validDeck(draft);
    if (!valid) return;
    if (!undo && (!typing || typing !== this.typingKey)) this.history = [...this.history.slice(-19), structuredClone(before)];
    this.typingKey = typing;
    this.optimistic = valid;
    this.awaitingHost = true;
    this.pending.push(JSON.stringify(valid));
    this.dispatchEvent(new CustomEvent('aui-deck-builder-change-requested', { detail: { deck: valid, ...artifactContextDetail(this.artifactContext) }, bubbles: true, composed: true }));
  }

  private endTyping() { this.typingKey = ''; }

  private button(label: string, click: () => void, disabled = false, primary = false, small = false) {
    return html`<aui-button label=${label} variant=${primary ? 'solid' : 'outline'} tone="neutral" size=${small ? 'sm' : 'md'} ?disabled=${disabled || this.blocked}
      @click=${(event: Event) => { event.stopPropagation(); if (!disabled && !this.blocked) click(); }}>${label}</aui-button>`;
  }

  private undo() {
    const last = this.history.at(-1);
    if (!last) return;
    this.history = this.history.slice(0, -1);
    this.change(d => Object.assign(d, last), true);
  }

  private preview(draft: DeckDraft) {
    const index = Math.min(this.slideIndex, Math.max(0, draft.slides.length - 1));
    const slide = draft.slides[index];
    return html`<div class="preview">
      <div class="slide">
        <strong class="slide-heading">${slide?.heading || 'Untitled slide'}</strong>
        <ul class="slide-lines">${(slide?.lines.length ? slide.lines : ['']).map(line => html`<li>${line}</li>`)}</ul>
      </div>
      <div class="pager">${this.button('Previous', () => { this.slideIndex = index - 1; }, index === 0, false, true)}
        <span>Slide ${draft.slides.length ? index + 1 : 0} of ${draft.slides.length}</span>
        ${this.button('Next', () => { this.slideIndex = index + 1; }, index + 1 >= draft.slides.length, false, true)}</div>
    </div>`;
  }

  private content(draft: DeckDraft) {
    const index = Math.min(this.slideIndex, Math.max(0, draft.slides.length - 1));
    const slide = draft.slides[index];
    if (!slide) return html`<p>Add a slide to begin.</p>`;
    return html`<div class="content-editor">
      <label>Deck title<input aria-label="Deck title" maxlength="512" .value=${draft.title} ?disabled=${this.blocked}
        @input=${(event: Event) => { const value = (event.target as HTMLInputElement).value; if (value.trim()) this.change(d => { d.title = value; }, false, 'deck-title'); }}
        @blur=${() => this.endTyping()}/></label>
      <label>Slide<aui-select label="Slide" .value=${String(index)} .options=${draft.slides.map((s, i) => ({ value: String(i), label: s.heading || `Slide ${i + 1}` }))} state="ready" ?disabled=${this.blocked}
        @aui-select-changed=${(event: CustomEvent<{ value: string }>) => { event.stopPropagation(); this.slideIndex = Number(event.detail.value); }}></aui-select></label>
      <label>Slide heading<input aria-label="Slide heading" maxlength="512" .value=${slide.heading} ?disabled=${this.blocked}
        @input=${(event: Event) => this.change(d => { d.slides[index]!.heading = (event.target as HTMLInputElement).value; }, false, `slide-${index}-heading`)}
        @blur=${() => this.endTyping()}/></label>
      <div class="bullets">
        ${slide.lines.map((line, lineIndex) => html`<div class="bullet-row">
          <input aria-label=${`Bullet ${lineIndex + 1}`} maxlength="512" .value=${line} ?disabled=${this.blocked}
            @input=${(event: Event) => this.change(d => { d.slides[index]!.lines[lineIndex] = (event.target as HTMLInputElement).value; }, false, `slide-${index}-line-${lineIndex}`)}
            @blur=${() => this.endTyping()}/>
          ${this.button('Remove', () => this.change(d => { d.slides[index]!.lines.splice(lineIndex, 1); }), slide.lines.length <= 1, false, true)}
        </div>`)}
        ${this.button('Add bullet', () => this.change(d => { d.slides[index]!.lines.push(''); }), slide.lines.length >= 32, false, true)}
      </div>
      <div class="slide-actions">
        ${this.button('Move earlier', () => this.change(d => { const a = d.slides, next = index - 1; if (next < 0) return; [a[index], a[next]] = [a[next]!, a[index]!]; this.slideIndex = next; }), index === 0, false, true)}
        ${this.button('Move later', () => this.change(d => { const a = d.slides, next = index + 1; if (next >= a.length) return; [a[index], a[next]] = [a[next]!, a[index]!]; this.slideIndex = next; }), index + 1 >= draft.slides.length, false, true)}
        ${this.button('Add slide', () => this.change(d => { d.slides.push({ heading: 'New slide', lines: [''] }); this.slideIndex = d.slides.length - 1; }), draft.slides.length >= 64, false, true)}
        ${this.button('Remove slide', () => this.change(d => { d.slides.splice(index, 1); this.slideIndex = Math.max(0, index - 1); }), draft.slides.length <= 1, false, true)}
      </div>
    </div>`;
  }

  protected override renderReady() {
    const draft = this.optimistic ?? this.confirmed;
    if (!draft) return html`<div class="root placeholder" part="root"></div>`;
    const editing = this.panel === 'content';
    return html`<section class="root" part="root">
      <header><div><strong title=${draft.title}>${draft.title || 'Untitled deck'}</strong><p>${draft.slides.length} slides</p></div><span>PPTX</span>${renderExpandControl(this, { expandable: this.expandable, displayMode: this.displayMode, surface: draft.title, localeKey: 'deckBuilder', tagBase: 'deck-builder' })}</header>
      <div class=${`body ${editing ? 'editing' : 'preview-only'}`} part="canvas">
        ${editing
          ? html`<div class="live-preview" aria-label="Live deck preview">${this.preview(draft)}</div><div class="inspector" data-builder-motion="inspector">${this.content(draft)}</div>`
          : this.preview(draft)}
      </div>
      <footer><div class="actions">${this.button(editing ? 'Preview' : 'Edit slides', () => { this.panel = editing ? 'preview' : 'content'; }, false, true)}</div>
        ${this.button('Undo', () => this.undo(), !this.history.length)}</footer>
    </section>`;
  }
}

export const DeckBuilderEntry = defineComponent({
  name: 'DeckBuilder', tagName: 'aui-deck-builder',
  description: 'Preview and customize a proposed PowerPoint deck inside chat as an ordered list of slides, each a heading with bullet lines. Show a live slide preview beside a compact editor for the title, slide order and bullet content. Emit the complete draft for host validation; never generate, save, upload or confirm a file directly. This is a structured deck only — no theming, imagery or layout-design props; a designed presentation is explicitly out of scope. Use the controlled adapter or wire the generated MCP Apps resource to host tools.',
  props: z.object({ artifactContext: artifactContextProp,
    deck: deckSchema.describe('The complete proposed deck: a title and an ordered list of slides, each a heading with bullet lines. The host keeps file identity and destination.'),
    disabled: z.boolean().optional().describe('Disable changes during generation or after confirmation.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('The host-provided surface state.'),
    expandable: expandableProp,
    displayMode: displayModeProp,
  }),
  elementProperties: [{ name: 'artifactContext', kind: 'json' }, { name: 'deck', kind: 'json' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' }, { name: 'expandable', kind: 'boolean' }, { name: 'displayMode', kind: 'string' }],
  events: {
    Expanded: expandRequestedEvent('deck-builder'),
    ChangeRequested: {
      browserName: 'aui-deck-builder-change-requested',
      description: 'Propose a complete edited deck for the host to validate and return as the deck property.',
      detail: z.object({ artifactContext: artifactContextProp, deck: deckSchema.describe('The bounded proposed deck; this request never writes a file.') }),
    },
  },
  acceptsChildren: false, personalization: null, states: STATE_COPY, parts: ['root', 'canvas', 'expand', 'state', 'state-glyph', 'state-action'],
  preview: { props: { deck: SAMPLE_DECK, state: 'ready', expandable: true } },
  render: ({ props, dispatch }) => html`<aui-deck-builder .artifactContext=${props.artifactContext} .deck=${props.deck} ?disabled=${props.disabled === true} state=${String(props.state)} ?expandable=${props.expandable === true} display-mode=${String(props.displayMode ?? 'inline')} @aui-deck-builder-change-requested=${(e: Event) => dispatch?.((e as CustomEvent).detail)} @aui-deck-builder-expand-requested=${(e: Event) => dispatch?.((e as CustomEvent).detail)}></aui-deck-builder>`,
});
registerComponent(DeckBuilderEntry);
