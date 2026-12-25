import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import {
  defineComponent,
  devWarningsEnabled,
  registerComponent,
  warnDev,
} from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { slottedControls } from '../../slotted-controls.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './undo-receipt.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this receipt' },
  streaming: {
    title: 'This receipt is still arriving',
    detail: 'Whether it can be undone is not settled until it finishes.',
  },
  empty: {
    title: 'Nothing to report',
    detail: 'No completed action was given to show a receipt for.',
    action: 'Ask what happened',
  },
  error: {
    title: 'Could not show this receipt',
    detail: 'It arrived without naming the action it covers or when it completed.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this receipt was showing',
    detail: 'The action itself already happened. Whether it can still be undone is unknown until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Receipt' },
} as const satisfies SurfaceStateCopy;

/**
 * Where a completed action's reversal has got to.
 *
 * Named for the reversal, not the action: the action is already done by the
 * time this element renders at all, in every phase. `reversible` is
 * deliberately not the default (see `phase`'s own doc) — a receipt that
 * cannot prove a reversal is still open must never render as if one were.
 */
export const RECEIPT_PHASES = [
  'reversible',
  'reversing',
  'reversed',
  'reversal-failed',
  'irreversible',
] as const;

export type ReceiptPhase = (typeof RECEIPT_PHASES)[number];

const PHASE_STATUS: Record<ReceiptPhase, string> = {
  reversible: 'This can still be undone.',
  reversing: 'Undoing this now.',
  reversed: 'This was undone.',
  'reversal-failed': 'The undo did not go through. This was not changed back.',
  irreversible: 'This cannot be undone.',
};

const MAX_SUMMARY_LENGTH = 320;
const MAX_TIMESTAMP_LENGTH = 120;
const MAX_STATUS_LENGTH = 200;

function isBoundedNonBlank(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength;
}

function boundedStatusCopy(value: unknown): string {
  return isBoundedNonBlank(value, MAX_STATUS_LENGTH) ? value : '';
}

/**
 * The completed-action fact, always rendered. `actionSummary` is the
 * original action's own name — "Moved 3 files into Contracts" — carried
 * through every phase unedited, because an action keeps its name through the
 * whole flow: this element never rewrites it to "Action completed" or drops
 * it once the reversal is gone.
 */
const SILHOUETTE = html`<span class="sk-row"><span class="sk-line"></span
  ><span class="sk-line"></span></span><span class="sk-line"></span>`;

/**
 * A completed action, and its reversal for exactly as long as one genuinely
 * exists.
 *
 * ### Why this is not `Toast`
 *
 * A toast is transient and its dismissal is meaningless — nothing was
 * promised past the moment it is read. A reversal receipt is the opposite:
 * it states a durable fact (the action happened) beside a durable promise
 * (it can be undone) that the host can revoke at any time, and revoking it
 * is itself something the person must be told. The fact half of this
 * element NEVER disappears, in any phase — see `renderReady`, which draws
 * `actionSummary` and `completedAt` identically whether `phase` is
 * `reversible` or `irreversible`. Only the offer changes.
 *
 * ### Two failure modes this element is built to refuse
 *
 * Offering an undo that will fail, and silently dropping the affordance so
 * a person never learns the window closed. The first is why `phase` has no
 * "assume reversible" fallback: an unrecognised phase resolves to
 * `irreversible`, never `reversible` (see the `phase` getter). The second is
 * why there is no clock anywhere in this file: `phase` is host-declared
 * state, read fresh on every render, never a value this element counts down
 * itself. A component that expired its own receipt would disagree with the
 * host the moment their two clocks drifted.
 *
 * ### The reversal control is the host's, never this element's
 *
 * This element never calls Graph or any other network, and never reverses
 * anything. It has no confirm event and no receipt key: the `actions` slot
 * is rendered only while `phase` is `reversible`, and what the host projects
 * into it is wired, by the host, directly to the host's own opaque reversal
 * handle. A blocked, unupgraded, or throwing custom element can therefore
 * never fabricate a press on a control it does not own and never silently
 * remove the host's own button — the same consent boundary `ActionCard` and
 * `ApprovalCard` hold (`README.md`, "Consent boundary and copy rules").
 */
@customElement('aui-undo-receipt')
export class UndoReceipt extends SurfaceElement {
  static override styles = [stateStyles, slottedControls, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /**
   * What happened, in the action's own words — "Moved 3 files into
   * Contracts", never "Action completed". Carried unedited into every
   * phase's fact line.
   */
  @property({ type: String, attribute: 'action-summary' }) accessor actionSummary = '';

  /** When the action completed, already formatted by the host for reading. */
  @property({ type: String, attribute: 'completed-at' }) accessor completedAt = '';

  /**
   * Where the reversal has got to.
   *
   * Host-declared, read fresh on every render — never a value this element
   * advances on its own. Defaults to `irreversible`: a receipt given no
   * phase at all must never assume a reversal is open.
   */
  @property({ type: String }) accessor phase: ReceiptPhase = 'irreversible';

  /** A plain-language status line. Overrides the phase's built-in copy. */
  @property({ type: String, attribute: 'status-copy' }) accessor statusCopy = '';

  private get phaseKind(): ReceiptPhase {
    return RECEIPT_PHASES.includes(this.phase) ? this.phase : 'irreversible';
  }

  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    if (!isBoundedNonBlank(this.actionSummary, MAX_SUMMARY_LENGTH)) return 'error';
    if (!isBoundedNonBlank(this.completedAt, MAX_TIMESTAMP_LENGTH)) return 'error';
    return 'ready';
  }

  /** Translations for this receipt were published under `undoReceipt`. */
  protected override get stateMessageKey(): string {
    return 'undoReceipt';
  }

  protected override renderLoading(): TemplateResult {
    return SILHOUETTE;
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * The consent boundary has one failure mode that renders perfectly: a
   * `reversible` receipt with nothing in its `actions` slot offers an undo
   * with nothing on screen able to take it. Nothing else in the library can
   * catch this — the state machine has no view into the host's markup.
   */
  protected override reportCompositionDefects(): void {
    if (!devWarningsEnabled()) return;
    queueMicrotask(() => {
      if (!this.isConnected || this.phaseKind !== 'reversible') return;
      const projected = Array.from(this.children).some(
        (child) => child.getAttribute('slot') === 'actions',
      );
      if (projected) return;
      warnDev(
        this,
        'missing-actions',
        'is offering a reversal with nothing in its "actions" slot. This element never ' +
          'supplies its own undo control, so nothing on screen can request one.',
      );
    });
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const phase = this.phaseKind;
    const status =
      boundedStatusCopy(this.statusCopy) ||
      formatMessage(context, `undoReceipt.phase.${phase}`, PHASE_STATUS[phase]);
    const actionsAvailable = phase === 'reversible';

    return html`
      <div class="receipt" part="root" data-phase=${phase} role="group" aria-labelledby="undo-receipt-summary">
        <div class="fact" part="fact">
          <span class="summary" part="summary" id="undo-receipt-summary" dir="auto"
            >${this.actionSummary}</span
          >
          <span class="timestamp" part="timestamp" dir="auto">${this.completedAt}</span>
        </div>
        <span class="status" part="status" role="status" aria-atomic="true" dir="auto"
          >${status}</span
        >
        <div class="actions" part="actions" ?hidden=${!actionsAvailable}>
          <slot name="actions"></slot>
        </div>
      </div>
    `;
  }
}

export const UndoReceiptEntry = defineComponent({
  name: 'UndoReceipt',
  tagName: 'aui-undo-receipt',
  description:
    'State a completed action and offer its reversal for exactly as long as the reversal is ' +
    'genuinely available. Put actionSummary in the action\'s own words — "Moved 3 files into ' +
    'Contracts", never "Action completed" — and keep it on screen in every phase; only the ' +
    'offer to undo changes, never the fact that it happened. Set phase to "reversible" only ' +
    'while the host still holds a working reversal handle, and project the undo control into ' +
    'the "actions" slot, which renders only in that phase. This element never calls Graph or ' +
    'any network, never reverses anything itself, and owns no timer: it never expires its own ' +
    'receipt, because availability is host-declared state, not a clock this element keeps.',
  whenToUse:
    'Report a completed, durable action whose reversal may or may not still be open, and let ' +
    'a person request it while it is. Use this instead of Toast the moment "it can still be ' +
    'undone" is a fact worth keeping on screen rather than a message that may be dismissed.',
  doNotUse:
    'Do not use it for a transient notice with nothing to reverse — that is Toast. Do not wait ' +
    'for it to supply an undo control or emit a request-to-reverse event: the host projects the ' +
    'control and wires it to its own reversal handle. Do not drive "phase" from a countdown; set ' +
    'it from the host\'s own knowledge of whether the reversal handle is still good.',
  alternatives: ['Toast', 'ActionCard', 'ApprovalCard'],
  props: z.object({
    actionSummary: limitedText()
      .trim()
      .min(1)
      .max(MAX_SUMMARY_LENGTH)
      .describe(
        'What happened, in the action\'s own words, e.g. "Moved 3 files into Contracts". Never ' +
          '"Action completed" — the name survives into every phase of the receipt.',
      ),
    completedAt: limitedText()
      .trim()
      .min(1)
      .max(MAX_TIMESTAMP_LENGTH)
      .describe('When the action completed, already formatted for reading, e.g. "Filed 3:14 PM".'),
    phase: z
      .enum(RECEIPT_PHASES)
      .describe(
        'Where the reversal has got to: "reversible" while the host still holds a working ' +
          'reversal handle, "reversing" while a request is in flight, "reversed" or ' +
          '"reversal-failed" once it settles, or "irreversible" when no reversal is or is no ' +
          'longer available. Never derive this from a timer; it is host-declared.',
      ),
    statusCopy: limitedText()
      .trim()
      .max(MAX_STATUS_LENGTH)
      .optional()
      .describe(
        'A plain-language status line, in a person\'s words. Overrides the phase\'s built-in ' +
          'status copy — use it to say exactly why a reversal failed or when the window closes.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the receipt itself can be shown.'),
  }),
  elementProperties: [
    { name: 'actionSummary', kind: 'string' },
    { name: 'completedAt', kind: 'string' },
    { name: 'phase', kind: 'string' },
    { name: 'statusCopy', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'fact', 'summary', 'timestamp', 'status', 'actions', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      actionSummary: 'Moved 3 files into Contracts',
      completedAt: 'Filed 3:14 PM',
      phase: 'reversible',
      statusCopy: 'You can undo this until you close the app.',
      state: 'ready',
    },
  },
  render: ({ props, children }) => html`
    <aui-undo-receipt
      action-summary=${String(props.actionSummary ?? '')}
      completed-at=${String(props.completedAt ?? '')}
      phase=${String(props.phase ?? 'irreversible')}
      status-copy=${String(props.statusCopy ?? '')}
      state=${String(props.state ?? 'ready')}
    >${children('actions')}</aui-undo-receipt>
  `,
});

registerComponent(UndoReceiptEntry);
