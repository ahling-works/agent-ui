import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import styles from './separator.css?inline';

const STATE_COPY = {
  loading: { title: 'Working out where this section ends' },
  streaming: {
    title: 'What follows this break is still arriving',
    detail: 'What the next section holds is not settled yet.',
  },
  empty: {
    title: 'Nothing to divide here',
    detail: 'This surface has one section, so there is nothing to break.',
    action: 'Add a section',
  },
  error: {
    title: 'Could not draw this break',
    detail: 'It arrived facing a direction that is neither across nor down.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before the next section arrived',
    detail: 'What sits below this break is the last thing received.',
    action: 'Reconnect',
  },
  ready: { title: 'Break' },
} as const satisfies SurfaceStateCopy;

/** The two directions a rule can run. */
export const SEPARATOR_ORIENTATIONS = ['horizontal', 'vertical'] as const;

export type SeparatorOrientation = (typeof SEPARATOR_ORIENTATIONS)[number];

/**
 * The break between two sections — a plain rule, or one with the words for
 * what comes next sitting in it.
 *
 * ### Why a component for one line
 *
 * Measured 2026-08-18 in `wagonworks-installer`: there is no shared rule at
 * all, so every surface draws its own `border-top` and picks its own colour,
 * thickness and inset. A hairline is the smallest thing in a design system and
 * the easiest to get inconsistently wrong, because nobody thinks a single line
 * is worth a component until there are thirty of them at four different
 * weights.
 *
 * ### What a reader hears
 *
 * `role="separator"` with `aria-orientation`, so the break exists in the
 * accessibility tree rather than being a purely visual event a reader passes
 * straight through. It is a STRUCTURE role, not a widget: nothing here is
 * focusable, and a `separator` that is not focusable takes no value.
 *
 * A labelled break is the divider-with-text shape ("or", "Earlier today"), and
 * its label is wired through `aria-labelledby` rather than left as loose text
 * inside the element. `separator` takes its name from the author only — its
 * own contents are never its name — so text sitting inside an unlabelled one
 * is text a reader can see in the tree and will not read as the break's name.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-separator')
export class Separator extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Which way the rule runs. */
  @property({ type: String, reflect: true }) accessor orientation: SeparatorOrientation =
    'horizontal';

  /** The words sitting in the break, when it names what comes next. */
  @property({ type: String }) accessor label = '';

  private get labelled(): boolean {
    return this.label.trim() !== '';
  }

  protected override willUpdate(): void {
    // Every geometry hangs off `:host([orientation='...'])`, so an unrecognised
    // value matches no rule and the rule renders at zero size in both axes — a
    // separator that is present, announced, and invisible. Lit allows a
    // reactive property to be changed in `willUpdate` without scheduling a
    // further update.
    if (!SEPARATOR_ORIENTATIONS.includes(this.orientation)) this.orientation = 'horizontal';
    // Whether there are words is a rendering fork the stylesheet has to see:
    // unlabelled, the root IS the line; labelled, it becomes a container with
    // the line drawn either side of the words. A `:has()` selector could ask
    // the same question, but this keeps the answer on the host where a
    // consumer's own `::part(root)` rules can read it too.
    this.toggleAttribute('data-labelled', this.labelled);
  }

  protected override renderReady(): TemplateResult {
    // `aria-labelledby` at the visible words rather than an `aria-label` copy:
    // one node, so the words a person reads and the words a reader hears
    // cannot drift apart. Omitted entirely when there are none — an empty
    // IDREF is a name that silently resolves to nothing.
    return html`
      <div
        class="root"
        part="root"
        role="separator"
        aria-orientation=${this.orientation}
        aria-labelledby=${this.labelled ? 'separator-label' : nothing}
      >
        ${this.labelled
          ? html`<span class="label" part="label" id="separator-label">${this.label}</span>`
          : nothing}
      </div>
    `;
  }

  // The break itself, standing in for the rule before it is drawn.
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /**
   * A break is one hairline, or one line of words in a hairline; a 63px block
   * standing in for it moves the section below. The arrival states keep the
   * rule's own box (`docs/components/states.md`, "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }
}

export const SeparatorEntry = defineComponent({
  name: 'Separator',
  tagName: 'aui-separator',
  description:
    'Draw the break between two sections of a surface. Leave the label off for a plain ' +
    'rule; give it one — "or", "Earlier today" — when the break itself names what comes ' +
    'next, and the words are drawn into the line. Use orientation "vertical" between items ' +
    'sitting side by side in a row, "horizontal" between stacked sections. It is a break, ' +
    'not a heading: if the words below it are a section title a person navigates by, write ' +
    'a heading instead.',
  props: z.object({
    orientation: z
      .enum(SEPARATOR_ORIENTATIONS)
      .optional()
      .describe(
        'Which way the rule runs: "horizontal" between stacked sections, "vertical" between ' +
          'items side by side in a row. Defaults to "horizontal".',
      ),
    label: z
      .string()
      .optional()
      .describe(
        'The words sitting in the break, e.g. "or" or "Earlier today". Leave it out for a ' +
          'plain rule. Read aloud as the name of the break.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to draw the break itself.'),
  }),
  elementProperties: [
    { name: 'orientation', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'label', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      orientation: 'horizontal',
      label: 'Earlier today',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-separator
      orientation=${String(props.orientation ?? 'horizontal')}
      label=${String(props.label ?? '')}
      state=${String(props.state ?? 'ready')}
    ></aui-separator>
  `,
});

registerComponent(SeparatorEntry);
