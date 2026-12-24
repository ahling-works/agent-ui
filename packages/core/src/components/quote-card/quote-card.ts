import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { z } from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { isSafeNavigationTarget } from '../../navigation-target.js';
import styles from './quote-card.css?inline';

const STATE_COPY = {
  loading: { title: 'Finding the words' },
  streaming: { title: 'The passage is still arriving', detail: 'The words already shown are exact.' },
  empty: { title: 'No passage chosen yet', detail: 'Nothing has been quoted here.', action: 'Choose a passage' },
  error: { title: 'Could not show this passage', detail: 'It arrived without its words or its source.', action: 'Retry' },
  offline: { title: 'Showing the last passage received', detail: 'The connection dropped, so saving is paused.', action: 'Reconnect' },
  ready: { title: 'Passage' },
} as const satisfies SurfaceStateCopy;

export const MAX_QUOTE_VIEWS = 5;
export type QuoteView = { readonly label: string; readonly text: string };
export type QuoteSaveDetail = { readonly quoteKey: string; readonly saved: boolean };

const isView = (value: unknown): value is QuoteView => {
  if (typeof value !== 'object' || value === null) return false;
  const view = value as Partial<QuoteView>;
  return typeof view.label === 'string' && view.label.trim() !== '' && typeof view.text === 'string' && view.text.trim() !== '';
};

/**
 * Exact words from a source, with interpretation kept visibly apart from them.
 *
 * There is ONE place for commentary. Asking for another view replaces what is
 * there, so reading deeper never makes the card taller than its longest view
 * needs, and never puts two interpretations on screen to compete.
 */
@customElement('aui-quote-card')
export class QuoteCard extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String, attribute: 'quote-key' }) accessor quoteKey = '';
  @property({ type: String }) accessor quote = '';
  @property({ type: String }) accessor source = '';
  @property({ type: String }) accessor href = '';
  @property({ type: String }) accessor note = '';
  @property({ attribute: false }) accessor views: readonly QuoteView[] = [];
  @property({ type: Boolean, reflect: true }) accessor savable = false;
  @property({ type: Boolean, reflect: true }) accessor saved = false;
  @state() private accessor depth = 0;

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    const views: unknown = this.views;
    if (!Array.isArray(views) || views.length > MAX_QUOTE_VIEWS || !views.every(isView)) return 'error';
    if (this.quote.trim() === '') return this.source.trim() === '' ? 'empty' : 'error';
    return this.source.trim() === '' ? 'error' : 'ready';
  }

  /** The host's note comes first and carries no label; every other view names whose it is. */
  private get layers(): readonly QuoteView[] {
    return this.note.trim() === '' ? this.views : [{ label: '', text: this.note }, ...this.views];
  }

  private save(): void {
    const detail: QuoteSaveDetail = { quoteKey: this.quoteKey, saved: !this.saved };
    this.dispatchEvent(new CustomEvent('aui-quote-save-requested', { bubbles: true, composed: true, detail }));
  }

  private renderSource(): TemplateResult {
    const link = isSafeNavigationTarget(this.href) ? this.href : null;
    return html`<cite class="source" part="source">${link
      ? html`<a href=${link} target="_blank" rel="noopener noreferrer">${this.source}</a>`
      : this.source}</cite>`;
  }

  private renderDeeper(count: number, at: number): TemplateResult | typeof nothing {
    if (count < 2) return nothing;
    const context = getLocaleContext(this);
    const name = at === count - 1
      ? formatMessage(context, 'quoteCard.back', 'Back to the start')
      : formatMessage(context, 'quoteCard.deeper', 'Another way to read it');
    return html`<button type="button" part="deeper" @click=${() => { this.depth = (at + 1) % count; }}>${name}</button>`;
  }

  private renderSave(): TemplateResult | typeof nothing {
    if (!this.savable) return nothing;
    const context = getLocaleContext(this);
    const name = this.saved ? formatMessage(context, 'quoteCard.saved', 'Saved') : formatMessage(context, 'quoteCard.save', 'Save this');
    return html`<button type="button" part="save" aria-pressed=${this.saved ? 'true' : 'false'} @click=${this.save}>${name}</button>`;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-line"></span><span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const layers = this.layers;
    const at = Math.min(this.depth, Math.max(0, layers.length - 1));
    const layer = layers[at];
    return html`<figure class="root" part="root">
      <blockquote class="quote" part="quote">${this.quote}</blockquote>
      <figcaption>${this.renderSource()}</figcaption>
      ${layer ? html`<p class="view" part="view" aria-live="polite">${layer.label ? html`<strong>${layer.label}.</strong> ` : nothing}${layer.text}</p>` : nothing}
      ${layers.length > 1 || this.savable ? html`<div class="actions" part="actions">${this.renderDeeper(layers.length, at)}${this.renderSave()}</div>` : nothing}
    </figure>`;
  }
}

export const QuoteCardEntry = defineComponent({
  name: 'QuoteCard',
  tagName: 'aui-quote-card',
  description:
    'Show one exact quotation with its source, and keep interpretation apart from it. Put your own sentence in note ' +
    'and other readings in views, each labelled with whose it is; a person steps through them one at a time in the ' +
    'same place. Saving only reports a request, and the host answers with saved.',
  whenToUse: 'Ground a reply in words the host retrieved, when the wording itself matters.',
  doNotUse:
    'Never write or repair a quotation yourself: the host fills quote and source from the stored text. ' +
    'For a claim marker inside prose, use CitationChip.',
  alternatives: ['CitationChip', 'AnswerCard'],
  props: z.object({
    quoteKey: z.string().describe('Opaque host-owned identity, carried on the save event.'),
    quote: z.string().describe('The exact words, supplied by the host.'),
    source: z.string().describe('Who said it and where, in plain words.'),
    href: z.string().optional().describe('Where the source can be read: a web address or a host path. An unsafe address is shown as text.'),
    note: z.string().optional().describe('One sentence connecting the words to the reader. Shown first.'),
    views: z
      .array(z.object({ label: z.string().describe('Whose reading this is.'), text: z.string().describe('What the words mean in that reading.') }))
      .max(MAX_QUOTE_VIEWS)
      .optional()
      .describe('Other readings, shown one at a time on request. At most 5.'),
    savable: z.boolean().optional().describe('Whether to offer saving.'),
    saved: z.boolean().optional().describe('Whether the host has saved it.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'quoteKey', kind: 'string' },
    { name: 'quote', kind: 'string' },
    { name: 'source', kind: 'string' },
    { name: 'href', kind: 'string' },
    { name: 'note', kind: 'string' },
    { name: 'views', kind: 'json' },
    { name: 'savable', kind: 'boolean' },
    { name: 'saved', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    SaveRequested: {
      browserName: 'aui-quote-save-requested',
      description: 'Ask the host to save the quotation, or to stop saving it. Never a receipt.',
      detail: z.object({
        quoteKey: z.string().describe('The quotation this is about.'),
        saved: z.boolean().describe('The saved value the person asked for.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'quote', 'source', 'view', 'actions', 'deeper', 'save', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      quoteKey: 'epictetus-1',
      quote: 'Of things some are in our power, and others are not.',
      source: 'Epictetus, Encheiridion',
      note: 'Sort the week into those two piles.',
      views: [{ label: 'In plain words', text: 'You steer your choices, not the outcome.' }],
      savable: true,
      saved: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-quote-card
      .quoteKey=${String(props.quoteKey ?? '')}
      .quote=${String(props.quote ?? '')}
      .source=${String(props.source ?? '')}
      .href=${String(props.href ?? '')}
      .note=${String(props.note ?? '')}
      .views=${(props.views as QuoteView[]) ?? []}
      ?savable=${props.savable === true}
      ?saved=${props.saved === true}
      state=${String(props.state ?? 'ready')}
      @aui-quote-save-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-quote-card>
  `,
});

registerComponent(QuoteCardEntry);
