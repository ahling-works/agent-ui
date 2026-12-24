import { html, css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './spinner.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this indicator ready' },
  streaming: {
    title: 'What is being waited for is still arriving',
    detail: 'The wait has no name attached to it yet.',
  },
  empty: {
    title: 'Nothing is being waited for',
    detail: 'No work is in flight on this surface.',
    action: 'Start the work',
  },
  error: {
    title: 'Could not show this indicator',
    detail: 'It arrived with nothing to say what is being waited for.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while waiting',
    detail: 'Whatever was running may have stopped part way.',
    action: 'Reconnect',
  },
  ready: { title: 'Working' },
} as const satisfies SurfaceStateCopy;

/** The shared small/medium/large control ladder, as one recipe axis. */
export const SPINNER_SIZES = ['sm', 'md', 'lg'] as const;

export type SpinnerSize = (typeof SPINNER_SIZES)[number];

/**
 * A wait, said out loud.
 *
 * ### The label is the component
 *
 * Measured 2026-08-18 in `wagonworks-installer`: six files spinning their own
 * indicator, and every one of them was a bare shape — no `role`, no text, no
 * accessible name. To a screen reader that is not a slow screen, it is an
 * empty one, and the reader has no way to tell "still working" from "finished
 * with nothing to show". So `label` is required here and an empty one is the
 * `error` state, exactly as `aui-button` treats a control with no words on
 * it: a silent indicator is not a smaller feature, it is the wrong answer.
 *
 * The words are rendered as visible text inside a `role="status"` region
 * rather than hidden behind an `aria-label`, so sighted readers get the same
 * sentence — a spinning shape and the sentence "Checking your Microsoft 365
 * connection" are not the same information.
 *
 * ### Why it does not rotate
 *
 * The token contract is the only legal source of easing and it ships three
 * cubic-beziers — there is no linear. An eased infinite rotation visibly
 * hitches once per turn, so this draws three dots that breathe out of phase
 * instead, which is motion the token set expresses honestly. See
 * `spinner.css`.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). It reports nothing and owns no control: it is a statement
 * that something is happening, not a place to cancel it.
 */
@customElement('aui-spinner')
export class Spinner extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** How large the indicator is, on the shared small/medium/large ladder. */
  @property({ type: String, reflect: true }) accessor size: SpinnerSize = 'md';

  /** What is being waited for. Read aloud, and shown beside the dots. */
  @property({ type: String }) accessor label = '';

  /**
   * Coerces an unrecognised size to `md` BEFORE the attribute reflects.
   *
   * The dots get their width and height ONLY from `:host([size='...'])`, so an
   * unknown value renders them at zero — an indicator that is in the DOM,
   * announces correctly, and cannot be seen. Lit allows a reactive property to
   * be changed in `willUpdate` without scheduling a further update.
   */
  protected override willUpdate(): void {
    if (!SPINNER_SIZES.includes(this.size)) this.size = 'md';
  }

  /**
   * A wait with no words is a wait nobody can hear.
   *
   * The same rule `aui-button` applies to a control with no label: the
   * honest answer to an empty one is the error state, which says what is
   * missing, rather than an animated shape that is invisible to a screen
   * reader and looks deliberate to everyone else.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.label.trim() === '' ? 'error' : kind;
  }

  /** One line, the shape of the dots-and-label row this indicator will show. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /**
   * An indicator that reflowed while its own label arrived would be the
   * layout jump it exists to prevent. The arrival states keep the row's own
   * box (`docs/components/states.md`, "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    // `role="status"` (polite, atomic) rather than `role="progressbar"`: there
    // is no value to report, and a progressbar with no aria-valuenow is a
    // widget claiming a measurement it does not have. The dots are decoration
    // and are hidden from the accessibility tree so the region announces one
    // sentence rather than a sentence and three unnamed shapes.
    return html`
      <div class="root" part="root" role="status">
        <span class="indicator" part="indicator" aria-hidden="true">
          <span class="dot"></span><span class="dot"></span><span class="dot"></span>
        </span>
        <span class="label">${this.label}</span>
      </div>
    `;
  }
}

export const SpinnerEntry = defineComponent({
  name: 'Spinner',
  tagName: 'aui-spinner',
  description:
    'Say that something is running and name what it is. Always give it a label describing ' +
    'the work — "Checking your Microsoft 365 connection", not "Loading" — because the label ' +
    'is the only part a screen reader hears and the only part that tells a person whether ' +
    'the wait is theirs to worry about. Use size "sm" beside a line of text, "md" inside a ' +
    'card, "lg" for a whole surface. If the wait replaces content that will arrive in a ' +
    'known shape, use a Skeleton instead so the layout does not jump.',
  props: z.object({
    label: z
      .string()
      .trim()
      .min(1)
      .describe(
        'What is being waited for, e.g. "Checking your Microsoft 365 connection". Shown ' +
          'beside the dots and read aloud. Must not be blank.',
      ),
    size: z
      .enum(SPINNER_SIZES)
      .optional()
      .describe(
        'How large the indicator is: "sm" beside a line of text, "md" inside a card, "lg" ' +
          'for a whole surface. Defaults to "md".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" while the work is running.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'size', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'indicator', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Checking your Microsoft 365 connection',
      size: 'md',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-spinner
      label=${String(props.label ?? '')}
      size=${String(props.size ?? 'md')}
      state=${String(props.state ?? 'ready')}
    ></aui-spinner>
  `,
});

registerComponent(SpinnerEntry);
