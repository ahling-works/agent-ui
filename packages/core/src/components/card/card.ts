import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './card.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this card' },
  streaming: {
    title: 'This card is still arriving',
    detail: 'What it holds is not settled yet.',
  },
  empty: {
    title: 'Nothing is grouped here yet',
    detail: 'This card has no contents to show.',
    action: 'Add something to it',
  },
  error: {
    title: 'Could not show this card',
    detail: 'It is marked as something a person can open, but arrived with no heading to name it by.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this card was filled',
    detail: 'What it shows may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Card' },
} as const satisfies SurfaceStateCopy;

/**
 * One bounded group of related content: a heading, a body, and a footer for
 * whatever acts on it.
 *
 * ### Why `interactive` moves the heading and not the box
 *
 * The obvious implementation of "a card you can click" is to make the whole
 * root a `<button>`. It is wrong twice over. HTML forbids interactive content
 * inside a button, and a card's body and footer are slotted — the host puts
 * its own links and buttons there, and nesting them produces a tree browsers
 * repair unpredictably. Even where it parses, a screen reader flattens the
 * whole card into ONE control whose accessible name is every word inside it.
 *
 * So the heading becomes a real `<button>`: one control, one name, in the tab
 * order, activated by Space and Enter because that is what a native button
 * already does. The card's full area stays clickable through a stretched
 * pseudo-element on that button (`::after`, inset 0), which costs no DOM node
 * and no second tab stop; the body and footer are positioned above it so the
 * host's own controls still receive their clicks. A card marked interactive
 * with no heading has no control to name, so it resolves to the error state
 * rather than shipping a click target nobody can reach with a keyboard.
 *
 * ### Why one component rather than ten stylesheets
 *
 * Measured 2026-08-18 in `wagonworks-installer`: 10 stylesheets each drawing a
 * panel, with radius and shadow drifting between them — the two properties a
 * reader reads as "is this the same kind of thing?". Both come from tokens
 * here, and the three treatments those files were reaching for are one recipe
 * axis (`:host([variant='...'])`), with density as a second
 * (`:host([padding='...'])`).
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). A card is a container, never an approval gate: a step a
 * person must agree to before it happens belongs in `aui-action-card`, whose
 * confirm and decline controls are the host application's own projected
 * children (this repo's issue #18).
 */
@customElement('aui-card')
export class Card extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The one line naming what this card groups. */
  @property({ type: String }) accessor heading = '';

  /** How this card separates itself from the surface behind it. */
  @property({ type: String, reflect: true }) accessor variant: 'raised' | 'outline' | 'soft' =
    'raised';

  /** How much room the contents get, on the shared 12/16/24 ladder. */
  @property({ type: String, reflect: true }) accessor padding: 'sm' | 'md' | 'lg' = 'md';

  /** Whether opening this card is itself an action a person can take. */
  @property({ type: Boolean, reflect: true }) accessor interactive = false;

  /**
   * An interactive card with no heading is a click target with no name.
   *
   * A keyboard user would reach a control that announces nothing, and everyone
   * else would get a box that responds to a click for no stated reason. The
   * error state at least says which half is missing.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.interactive && this.heading.trim() === '' ? 'error' : kind;
  }

  private activate(): void {
    // Not while the card is still arriving: `reservesReadyBox` keeps the real
    // heading button in the tree under `streaming`, focusable and named, and
    // a press on a card whose contents are not settled yet is dropped the
    // same way a busy control's is.
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-card-activated', {
        detail: { heading: this.heading },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderHeading(): TemplateResult | typeof nothing {
    if (this.heading.trim() === '') return nothing;
    // A native <button> already fires click for both Space and Enter, so no
    // key handling of its own — a hand-rolled keydown handler is how the two
    // keys drift apart.
    return this.interactive
      ? html`<button type="button" class="heading" part="heading" @click=${() => this.activate()}>
          ${this.heading}
        </button>`
      : html`<span class="heading" part="heading">${this.heading}</span>`;
  }

  /**
   * The heading line, then the block of content it names.
   *
   * A card is a bounded panel, so its placeholder is a panel: one line where
   * the heading will be and one block for the body under it. Three generic
   * lines would stand in for a card by drawing something a card never looks
   * like. Its size is not stated anywhere: `reservesReadyBox` lays it over
   * the real card, so the two lines fill the card's own height at every
   * `padding` and every `--aui-density`.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  /**
   * The two arrival states keep the card's box (the reserved-size contract,
   * `docs/components/states.md`). Content still arriving stays on screen,
   * with the live indicator over it rather than under it: the body is the
   * host's own projected children — they are already in the light DOM and
   * already rendered — so replacing the card with a notice hides content
   * that has demonstrably arrived, which is the one thing `streaming` must
   * not do. `loading` fills the same box with the silhouette instead.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * A card whose connection dropped still shows what it grouped.
   *
   * The contents are read, not edited — nothing here carries a value a person
   * could act on believing it current — so the honest answer is the last
   * content plus the stale marker, not an empty panel that reads as "there was
   * never anything here".
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    // The footer region is always rendered, empty slot and all: a consumer's
    // `::part(footer)` selector must not start matching only once somebody
    // happens to project a child into it.
    return html`
      <div class="root" part="root">
        ${this.renderHeading()}
        <div class="body" part="body"><slot></slot></div>
        <div class="footer" part="footer"><slot name="footer"></slot></div>
      </div>
    `;
  }
}

export const CardEntry = defineComponent({
  name: 'Card',
  tagName: 'aui-card',
  description:
    'Group related content into one bounded block — a summary, a record, a panel in a list ' +
    'of them. Put the content in the default slot and anything that acts on it in the ' +
    '"footer" slot. Name it with heading; that heading is what a person reads first and, ' +
    'when interactive is set, the control they press to open it. Use variant to say how far ' +
    'the card stands off the surface behind it and padding to fit the density around it. It ' +
    'groups things; a step a person must agree to before it happens belongs in an ActionCard.',
  props: z.object({
    heading: z
      .string()
      .optional()
      .describe(
        'The one line naming what this card groups, e.g. "Workspace summary". Required in ' +
          'practice when interactive is set — it becomes the control\'s name.',
      ),
    variant: z
      .enum(['raised', 'outline', 'soft'])
      .optional()
      .describe(
        'How the card separates itself from the surface behind it: "raised" for a lifted ' +
          'panel, "outline" for a hairline on an already-filled surface, "soft" for a quiet ' +
          'tint. Defaults to "raised".',
      ),
    padding: z
      .enum(['sm', 'md', 'lg'])
      .optional()
      .describe('How much room the contents get: "sm", "md" or "lg". Defaults to "md".'),
    interactive: z
      .boolean()
      .optional()
      .describe(
        'Whether opening this card is itself an action. The heading becomes a real button — ' +
          'reachable by Tab, activated by Space or Enter — and the whole card becomes a click ' +
          'target. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the contents can be shown.'),
  }),
  elementProperties: [
    { name: 'heading', kind: 'string' },
    { name: 'variant', kind: 'string' },
    { name: 'padding', kind: 'string' },
    { name: 'interactive', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Activated: {
      browserName: 'aui-card-activated',
      description: 'Report that a person opened this card.',
      detail: z.object({
        heading: z.string().describe('The heading of the card that was opened.'),
      }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'heading', 'body', 'footer', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      heading: 'Workspace summary',
      variant: 'raised',
      padding: 'md',
      interactive: true,
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-card
      heading=${String(props.heading ?? '')}
      variant=${String(props.variant ?? 'raised')}
      padding=${String(props.padding ?? 'md')}
      ?interactive=${props.interactive === true}
      state=${String(props.state ?? 'ready')}
      @aui-card-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-card>
  `,
});

registerComponent(CardEntry);
