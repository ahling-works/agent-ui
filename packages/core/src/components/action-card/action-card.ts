import { LitElement, html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import {
  defineComponent,
  devWarningsEnabled,
  registerComponent,
  warnDev,
} from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { formatMessage, getLocaleContext, subscribeLocaleContext } from '../../localization.js';
import styles from './action-card.css?inline';
import { stateStyles } from '../../state-styles.js';
import { slottedControls } from '../../slotted-controls.js';
import { renderArrivingLayout, renderStateBody } from '../../surface-element.js';

/**
 * The silhouette drawn while `loading`: the summary row, the projected
 * explanation under it, then the row where the host's confirm and decline
 * controls will stand.
 *
 * Deliberately the WHOLE card. This card never keeps half of itself on screen
 * for a non-ready state — a consent gate showing a partly-written summary
 * beside controls that are not there yet is the one misreading it exists to
 * prevent — so the silhouette is all a person sees, and it has to reserve the
 * space the decision will need.
 */
const SILHOUETTE = html`<span class="sk-row"><span class="sk-line"></span
  ><span class="sk-line"></span></span><span class="sk-block"></span><span
    class="sk-row"
  ><span class="sk-line"></span><span class="sk-line"></span></span>`;

const STATE_COPY = {
  loading: { title: 'Preparing this action' },
  streaming: {
    title: 'The action is still arriving',
    detail: 'Its details are being written.',
  },
  empty: {
    title: 'No action to show',
    detail: 'Nothing needs your decision right now.',
    action: 'Ask for something',
  },
  error: {
    title: 'Could not show this action',
    detail: 'It arrived without a summary or a body.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this action was pending',
    detail: 'Its outcome is unknown until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Action' },
} as const;

type StateKind = keyof typeof STATE_COPY;

/**
 * Where an offered action has got to. Library vocabulary, deliberately not any
 * run protocol's (P1): `offered` is the phase where a person still holds the
 * decision, and everything that can act on that decision is projected light
 * DOM, never chrome this component owns.
 */
export const ACTION_PHASES = ['offered', 'working', 'succeeded', 'failed', 'declined'] as const;

export type ActionPhase = (typeof ACTION_PHASES)[number];

/** Accent override for the card edge when the phase colour is not the story. */
export const ACTION_TONES = ['neutral', 'caution', 'destructive'] as const;

export type ActionTone = (typeof ACTION_TONES)[number];

const PHASE_STATUS: Record<ActionPhase, string> = {
  offered: 'Waiting for your decision',
  working: 'Working on it',
  succeeded: 'Done',
  failed: 'Did not complete',
  declined: 'You declined this',
};

const MAX_SUMMARY_LENGTH = 320;
const MAX_STATUS_LENGTH = 160;

function isBoundedNonBlank(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength;
}

function boundedStatusCopy(value: unknown): string {
  return isBoundedNonBlank(value, MAX_STATUS_LENGTH) ? value : '';
}

/**
 * Chrome around one action a person is offered, is watching run, or has seen
 * finish. This card owns the frame — phase edge, summary line, status line —
 * and NOTHING inside it: the body is the default slot and the confirm/decline
 * controls are the host-projected `actions` slot.
 *
 * Deliberately no confirm event and no confirm button. The consuming app keeps
 * its own controls as projected light-DOM children, so a blocked or failed
 * custom element can never take a confirm button down with it — the safety
 * control belongs to the app, the card only gives it a place to stand. Unlike
 * ToolCallCard, this is the component for a product approval gate.
 */
@customElement('aui-action-card')
export class ActionCard extends LitElement {
  static override styles = [stateStyles, slottedControls, css`${unsafeCSS(styles)}`];

  /** Where the action has got to. */
  @property({ type: String }) accessor phase: ActionPhase = 'offered';

  /** One plain-language line naming what this action will do or did. */
  @property({ type: String }) accessor summary = '';

  /** A plain-language status line. Overrides the phase's built-in status copy. */
  @property({ type: String, attribute: 'status-copy' }) accessor statusCopy = '';

  /** Accent override: neutral, caution, or destructive. Empty derives from the phase. */
  @property({ type: String }) accessor tone: ActionTone | '' = '';

  /** Which of the designed states to show. `ready` renders the card. */
  @property({ type: String }) accessor state: StateKind = 'ready';

  private stopLocaleSubscription: (() => void) | undefined;

  override connectedCallback(): void {
    super.connectedCallback();
    this.stopLocaleSubscription = subscribeLocaleContext(this, () => this.requestUpdate());
  }

  override disconnectedCallback(): void {
    this.stopLocaleSubscription?.();
    this.stopLocaleSubscription = undefined;
    super.disconnectedCallback();
  }

  /**
   * The consent boundary has one failure mode that renders perfectly.
   *
   * This card deliberately supplies no confirm control and emits no confirm
   * event — the gate belongs to the host's light DOM (issue #18). The cost of
   * that decision is that a host which forgets to project one gets a card
   * offering a decision with nothing on screen able to take it, and every
   * other part of the card looks right. Nothing else in the library can catch
   * this: the state machine has no view into the host's markup.
   *
   * Not a `SurfaceElement`, so this is `updated()` rather than the shared
   * `reportCompositionDefects()` hook — the deferral and the enabled check are
   * spelled out here for the same reasons documented on the base class.
   */
  protected override updated(): void {
    if (!devWarningsEnabled()) return;
    queueMicrotask(() => {
      if (!this.isConnected || this.state !== 'ready' || this.phase !== 'offered') return;
      const projected = Array.from(this.children).some(
        (child) => child.getAttribute('slot') === 'actions',
      );
      if (projected) return;
      warnDev(
        this,
        'missing-actions',
        'is offering a decision with nothing in its "actions" slot. This card never ' +
          'supplies its own confirm control, so nothing on screen can accept or ' +
          'decline the action.',
      );
    });
  }

  override render(): TemplateResult {
    const requestedKind: StateKind = Object.hasOwn(STATE_COPY, this.state) ? this.state : 'error';
    const validSummary = isBoundedNonBlank(this.summary, MAX_SUMMARY_LENGTH);
    const kind: StateKind = requestedKind === 'ready' && !validSummary ? 'error' : requestedKind;
    const copy = STATE_COPY[kind];
    const ready = kind === 'ready';
    const arriving = kind === 'loading' || kind === 'streaming';
    const phase: ActionPhase = ACTION_PHASES.includes(this.phase) ? this.phase : 'offered';
    const tone: ActionTone | '' = ACTION_TONES.includes(this.tone as ActionTone)
      ? this.tone
      : '';
    const status = boundedStatusCopy(this.statusCopy) || formatMessage(
      getLocaleContext(this),
      `actionCard.phase.${phase}`,
      PHASE_STATUS[phase],
    );
    // What the actions row would show once ready, independent of the CURRENT
    // kind: this also drives the reserved-size spacer below, which must match
    // what `ready` itself renders for these same props exactly, not a
    // narrower "and it is actually ready" version of the same question.
    const actionsAvailable = phase === 'offered';
    // Chrome is a spacer, not a display, while a decision is still arriving
    // — see `chromeHidden` below.
    const chromeHidden = !ready && !arriving;

    const chrome = html`
      <div class="header" part="header" ?hidden=${chromeHidden}>
        <span class="dot" aria-hidden="true"></span>
        <span class="summary" part="summary" id="action-card-summary" dir="auto"
          >${validSummary ? this.summary : ''}</span
        >
        <span
          class="status"
          part="status"
          id="action-card-status"
          role="status"
          aria-atomic="true"
          dir="auto"
          >${status}</span
        >
      </div>

      <div class="body" ?hidden=${chromeHidden}>
        <slot></slot>
      </div>

      <div class="actions" part="actions" ?hidden=${chromeHidden || !actionsAvailable}>
        <slot name="actions"></slot>
      </div>
    `;

    const block = html`
      <div
        class="state"
        part="state"
        data-kind=${kind}
        role=${kind === 'error' ? 'alert' : 'status'}
        ?hidden=${ready}
      >
        ${renderStateBody(
        this,
        kind,
        copy.title,
        'detail' in copy ? copy.detail : undefined,
        'action' in copy ? copy.action : undefined,
        SILHOUETTE,
      )}
      </div>
    `;

    // Both the chrome and the state block render every time — same
    // live-region reasoning as SurfaceShell: the status node must already be
    // mounted before its content changes for screen readers to announce
    // phase transitions.
    return html`
      <div
        class="card"
        part="root"
        data-phase=${phase}
        data-tone=${tone || nothing}
        role=${ready ? 'group' : nothing}
        aria-labelledby=${ready ? 'action-card-summary' : nothing}
        aria-describedby=${ready ? 'action-card-status' : nothing}
      >
        ${arriving
          ? // Reserved-size contract (docs/components/states.md, "Reserved
            // size"), with `'loading'` forced regardless of which arrival
            // state this actually is: a consent gate never shows half of
            // itself (see the class doc above), so the chrome must stay
            // invisible and unreachable — `inert`, `aria-hidden` — under
            // BOTH `loading` and `streaming`, not only the first. `block`
            // still carries the real kind, so the notice itself positions
            // and reads correctly for whichever state this is.
            renderArrivingLayout('loading', chrome, block, true)
          : html`<div class="card-body" style="display: contents">${chrome}${block}</div>`}
      </div>
    `;
  }
}

export const ActionCardEntry = defineComponent({
  name: 'ActionCard',
  tagName: 'aui-action-card',
  description:
    'Chrome around one action a person decides on, watches run, or sees finish. ' +
    'Put the explanation of the action in its default slot and the confirm/decline ' +
    'controls in its "actions" slot — this card never supplies its own buttons and ' +
    'emits no confirm event, so the controls always belong to the host. Set phase to ' +
    '"offered" while the decision is still the person\'s to make. Use this instead of ' +
    'ToolCallCard whenever the confirm control is a product safety boundary.',
  whenToUse:
    'Frame one action a person decides on, watches run, and sees finish. Reach for this whenever ' +
    'the confirm control is a product safety boundary: the controls stay host-owned light DOM in ' +
    'the "actions" slot, so no failure of the element can remove the gate.',
  doNotUse:
    'Do not wait for it to supply buttons or emit a confirm event — the host owns both. Do not use ' +
    'it to narrate a step the person never decides on.',
  alternatives: ['ApprovalCard', 'ToolCallCard', 'InterruptPrompt'],
  props: z.object({
    phase: z
      .enum(ACTION_PHASES)
      .describe(
        'Where the action has got to: offered, working, succeeded, failed, or declined.',
      ),
    summary: limitedText()
      .trim()
      .min(1)
      .max(MAX_SUMMARY_LENGTH)
      .describe('One plain-language line naming what this action will do or did.'),
    statusCopy: limitedText()
      .trim()
      .max(MAX_STATUS_LENGTH)
      .optional()
      .describe(
        'A plain-language status line, in a person\'s words. Overrides the phase\'s built-in status copy.',
      ),
    tone: z
      .enum(ACTION_TONES)
      .optional()
      .describe(
        'Accent override for the card edge: neutral, caution, or destructive. Omit to derive from the phase.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the action itself can be shown.'),
  }),
  elementProperties: [
    { name: 'phase', kind: 'string' },
    { name: 'summary', kind: 'string' },
    { name: 'statusCopy', kind: 'string' },
    { name: 'tone', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'header', 'summary', 'status', 'actions', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  /**
   * Without this, every preview surface falls back to the schema-derived
   * sample -- `summary: "sample"`, `phase` pinned to the first enum member --
   * and ActionCard is the first entry of the first category in the catalog,
   * so a placeholder was the first thing a reader saw when they opened it.
   *
   * `phase: 'offered'` is the scenario worth showing: the state this card
   * exists for, where the decision is still the person's to make and the
   * confirm control is a product safety boundary. `tone: 'destructive'`
   * because a decision worth gating is usually one that cannot be taken back.
   */
  preview: {
    props: {
      phase: 'offered',
      summary: 'Delete the archived "Q3 pricing" workspace and the 214 documents in it.',
      statusCopy: 'Waiting for your decision. Nothing has been deleted yet.',
      tone: 'destructive',
      state: 'ready',
    },
  },
  render: ({ props, children }) => html`
    <aui-action-card
      phase=${String(props.phase ?? 'offered')}
      summary=${String(props.summary ?? '')}
      status-copy=${String(props.statusCopy ?? '')}
      tone=${String(props.tone ?? '')}
      state=${String(props.state ?? 'ready')}
    >${children('children')}</aui-action-card>
  `,
});

registerComponent(ActionCardEntry);
