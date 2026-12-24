import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import styles from './toast.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this message' },
  streaming: {
    title: 'This message is still arriving',
    detail: 'Its wording may change before it settles.',
  },
  empty: {
    title: 'Nothing to announce',
    detail: 'Nothing has happened that is worth interrupting for.',
    action: 'Ask what changed',
  },
  error: {
    title: 'Could not show this message',
    detail: 'It arrived with no words in it, so there is nothing to announce.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this message could be announced',
    detail: 'This message may be out of date. Reconnect to check the latest status.',
    action: 'Reconnect',
  },
  ready: { title: 'Message' },
} as const satisfies SurfaceStateCopy;

/** What kind of thing happened. Drives the palette and the announcement urgency. */
export const TOAST_TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const;

export type ToastTone = (typeof TOAST_TONES)[number];

/**
 * One short message about something that already happened, announced to a
 * screen reader as it arrives.
 *
 * ### The live region is the entire point
 *
 * Measured 2026-08-18 in `wagonworks-installer`: 27 files hand-wire an
 * `aria-live` region and there is no shared primitive at all. Announcing is
 * also the one part of a toast that is invisible when it is wrong — a missing
 * `role`, a region added to the DOM at the same moment as its text, or
 * `aria-live` on an element that is then re-created rather than updated, all
 * look identical to a sighted developer and are all silent. Twenty-seven
 * independent chances to get that right is twenty-seven chances to get it
 * wrong, so it is settled here once:
 *
 *  - `role="status"` with `aria-live="polite"` waits for a pause. That is
 *    correct for everything a person did not need interrupting for.
 *  - `danger` alone gets `role="alert"` and `aria-live="assertive"`, which cuts
 *    in. Something that failed is worth the interruption; "Saved" is not, and a
 *    surface where everything interrupts is one where people turn the
 *    announcements off.
 *  - `aria-atomic="true"` on both, so the message is read whole rather than as
 *    whichever words changed.
 *
 * ### Tone is never the only signal
 *
 * `tone` sets `data-palette`, every rule in the stylesheet resolves to a
 * `--aui-palette-*` role, and five colourways come free from styling written
 * once. What tone does NOT do is carry the meaning: the mark is
 * `aria-hidden`, and a toast that says only "Saved" in green and "Failed" in
 * red says nothing in greyscale, in forced-colors, or out loud. Put what
 * happened in the words.
 *
 * ### It reports, it does not decide
 *
 * It offers at most one action, and pressing it reports a press and nothing
 * more. A step a person must agree to before it happens belongs in
 * `aui-action-card`, whose controls are projected light-DOM children of the
 * host app (this repo's issue #18) — never a control that vanishes on its own
 * after a few seconds.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). It never dismisses itself and owns no timer: how long a
 * message stays is the host's call, and a component that removed itself would
 * take the message away mid-sentence from whoever reads slowly.
 */
@customElement('aui-toast')
export class Toast extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What happened, in one line, in a person's words. */
  @property({ type: String }) accessor message = '';

  /** What kind of thing happened. Sets the palette and the announcement urgency. */
  @property({ type: String, reflect: true }) accessor tone: ToastTone = 'neutral';

  /** The words on the one thing worth doing about this. Empty offers nothing. */
  @property({ type: String, attribute: 'action-label' }) accessor actionLabel = '';

  /** Whether a person may put this message away before the host does. */
  @property({ type: Boolean }) accessor dismissible = false;

  /** The tone actually rendered, after the unrecognised-value fallback. */
  private get toneKind(): ToastTone {
    return TOAST_TONES.includes(this.tone) ? this.tone : 'neutral';
  }

  /**
   * A message with no words is not a message.
   *
   * Model-generated props will eventually arrive with an empty message, and the
   * honest answer is the error state rather than an empty live region — which
   * announces nothing, looks like a deliberate blank card, and is the exact
   * failure the 27 hand-rolled regions were trying to avoid.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.message.trim() === '' ? 'error' : kind;
  }

  override willUpdate(): void {
    // `data-palette` rather than one `:host([tone='...'])` rule per tone:
    // root.css maps the attribute to the eight --aui-palette-* roles and
    // custom properties inherit through every shadow boundary below it, so
    // this stylesheet is authored once and never learns which palette it got.
    //
    // `neutral` deliberately has no [data-palette] block in root.css — the
    // neutral values ARE the base rule, so the attribute matches nothing and
    // the roles resolve to the inherited defaults, which is the intended
    // fallback (see tools/guards/palette-contract.test.ts).
    this.setAttribute('data-palette', this.toneKind);
  }

  /**
   * One line, the shape of the one-line message this toast will show. Its
   * size is not stated anywhere: the arrival states lay it over the real
   * message (`reservesReadyBox`), so it is the toast's own box at every size
   * and every `--aui-density`, and `toast.css` states nothing about it.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /**
   * A toast stack reflows every message below it the moment one starts
   * loading; the arrival states keep the toast's own box (the reserved-size
   * contract, `docs/components/states.md`). `renderReady` draws honestly from
   * blank props — an empty message, no action, not dismissible.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  private activateAction(): void {
    // Not while the message is still arriving: `reservesReadyBox` keeps the
    // real action in the tree under `streaming`, and a press on wording that
    // "may change before it settles" is dropped the same way `busy` would
    // drop one.
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-toast-action-activated', {
        detail: { actionLabel: this.actionLabel },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private requestDismissal(): void {
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-toast-dismissed', {
        detail: { message: this.message },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected override renderReady(): TemplateResult {
    // `role="alert"` is assertive and cuts in; everything else is a polite
    // `status`. Only a failure has earned the interruption — the same rule the
    // shared state block applies to `error`.
    const urgent = this.toneKind === 'danger';
    const arriving = this.stateKind === 'streaming';

    return html`
      <div
        class="root"
        part="root"
        role=${urgent ? 'alert' : 'status'}
        aria-live=${urgent ? 'assertive' : 'polite'}
        aria-atomic="true"
        aria-busy=${arriving ? 'true' : nothing}
      >
        <span class="mark" part="mark" aria-hidden="true"></span>
        <span class="message" part="message">${this.message}</span>
        ${this.actionLabel.trim() === ''
          ? nothing
          : html`<button
              class="action"
              part="action"
              type="button"
              ?disabled=${arriving}
              @click=${this.activateAction}
            >
              ${this.actionLabel}
            </button>`}
        ${this.dismissible
          ? html`<button
              class="dismiss"
              part="dismiss"
              type="button"
              ?disabled=${arriving}
              @click=${this.requestDismissal}
            >
              ${formatMessage(this.locale.context, 'toast.dismiss', 'Dismiss')}
            </button>`
          : nothing}
      </div>
    `;
  }
}

export const ToastEntry = defineComponent({
  name: 'Toast',
  tagName: 'aui-toast',
  description:
    'Say in one line what just happened, and have it announced to a screen reader as it ' +
    'arrives. Put what happened in message — "Report saved to your workspace", never "Done" ' +
    '— because the words are the only signal that survives greyscale and a screen reader; ' +
    'tone only colours it. Use tone "danger" for something that failed, which is the one ' +
    'tone that interrupts. Offer at most one actionLabel, for the one thing worth doing ' +
    'about it. It never dismisses itself and holds no timer: how long the message stays is ' +
    'the host\'s call. It reports a press and nothing more — a step a person must agree to ' +
    'before it happens belongs in an ActionCard, not in something that disappears.',
  whenToUse:
    'Say in one line what just happened, in words that carry the whole signal without their ' +
    'colour, and offer at most one action worth taking about it.',
  doNotUse:
    'Do not use it for a step a person must agree to before it happens, for anything they will ' +
    'need to read again later, or for a message that must persist — the host decides when it goes.',
  alternatives: ['Banner', 'Callout', 'ActionCard'],
  props: z.object({
    message: z
      .string()
      .describe(
        'What happened, in one line, in a person"s words, e.g. "Report saved to your workspace".',
      ),
    tone: z
      .enum(TOAST_TONES)
      .optional()
      .describe(
        'What kind of thing happened: "neutral", "info", "success", "warning", or "danger". ' +
          '"danger" is announced assertively and interrupts; the rest wait for a pause. ' +
          'Defaults to "neutral".',
      ),
    actionLabel: z
      .string()
      .optional()
      .describe(
        'The words on the one thing worth doing about this, e.g. "View it". Omit to offer ' +
          'nothing.',
      ),
    dismissible: z
      .boolean()
      .optional()
      .describe(
        'Whether a person may put this message away before the host does. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the message can be shown.'),
  }),
  elementProperties: [
    { name: 'message', kind: 'string' },
    { name: 'tone', kind: 'string' },
    { name: 'actionLabel', kind: 'string' },
    { name: 'dismissible', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ActionActivated: {
      browserName: 'aui-toast-action-activated',
      description: 'Report that a person pressed the action this message offered.',
      detail: z.object({
        actionLabel: z.string().describe('The label of the action that was pressed.'),
      }),
    },
    Dismissed: {
      browserName: 'aui-toast-dismissed',
      description:
        'Report that a person put this message away. The host decides when it leaves the ' +
        'screen.',
      detail: z.object({
        message: z.string().describe('The message that was put away.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'mark', 'message', 'action', 'dismiss', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      message: 'Report saved to your workspace.',
      tone: 'success',
      actionLabel: 'View it',
      dismissible: true,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-toast
      message=${String(props.message ?? '')}
      tone=${String(props.tone ?? 'neutral')}
      action-label=${String(props.actionLabel ?? '')}
      ?dismissible=${props.dismissible === true}
      state=${String(props.state ?? 'ready')}
      @aui-toast-action-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-toast-dismissed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-toast>
  `,
});

registerComponent(ToastEntry);
