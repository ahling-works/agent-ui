import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, hasAriaLabel, registerComponent, warnDev } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { slottedControls } from '../../slotted-controls.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { OverlayController, deepActiveElement } from '../../controllers/overlay-controller.js';
import styles from './dialog.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this dialog' },
  streaming: {
    title: 'This dialog is still arriving',
    detail: 'What it is asking for is not settled yet.',
  },
  empty: {
    title: 'Nothing to show in this dialog',
    detail: 'It opened with no heading and nothing inside it.',
    action: 'Close it and ask again',
  },
  error: {
    title: 'Could not show this dialog',
    detail: 'It arrived without a heading, so what it is asking is unreadable.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this dialog was open',
    detail: 'Changes made here may not be saved. Reconnect to check their status.',
    action: 'Reconnect',
  },
  ready: { title: 'Dialog' },
} as const satisfies SurfaceStateCopy;

/** Why the dialog is asking to close. Reported; never acted on here. */
export const DIALOG_DISMISS_REASONS = ['escape', 'backdrop', 'outside', 'close-control'] as const;

export type DialogDismissReason = (typeof DIALOG_DISMISS_REASONS)[number];

/** How the panel participates in the page. */
export const DIALOG_VARIANTS = ['modal', 'anchored', 'alert'] as const;
export type DialogVariant = (typeof DIALOG_VARIANTS)[number];

/** Which side of its inline anchor an anchored panel opens on. */
export const DIALOG_PLACEMENTS = ['top', 'bottom', 'start', 'end'] as const;
export type DialogPlacement = (typeof DIALOG_PLACEMENTS)[number];

const MAX_HEADING_LENGTH = 300;
const MAX_DESCRIPTION_LENGTH = 2_000;
const MAX_ID_LENGTH = 128;
const MAX_IDREFS_LENGTH = 512;
const ID_TOKEN = /^[A-Za-z][A-Za-z0-9_.:-]*$/;

function safeId(value: string): string {
  const candidate = value.trim();
  return candidate.length <= MAX_ID_LENGTH && ID_TOKEN.test(candidate) ? candidate : '';
}

function safeIdrefs(value: string): string {
  const candidate = value.trim();
  if (candidate.length === 0 || candidate.length > MAX_IDREFS_LENGTH) return '';
  const tokens = candidate.split(/\s+/);
  return tokens.every((token) => token.length <= MAX_ID_LENGTH && ID_TOKEN.test(token))
    ? tokens.join(' ')
    : '';
}

const idSchema = limitedText().max(MAX_ID_LENGTH).refine((value) => value === '' || safeId(value) !== '');
const idrefsSchema = limitedText()
  .max(MAX_IDREFS_LENGTH)
  .refine((value) => value === '' || safeIdrefs(value) !== '');

/**
 * One focused panel with a heading, a body and a place for the host's own
 * controls. It may be modal, anchored and nonmodal, or an alert dialog.
 *
 * ### Why the native `<dialog>`, and what that buys
 *
 * Measured 2026-08-18 in `wagonworks-installer`: 12 files draw their own modal
 * and not one of them uses `<dialog>`. Every one therefore hand-rolls the same
 * four things, and gets at least one of them wrong:
 *
 *  - **Focus trapping.** The native element traps focus in the top layer for
 *    free. A hand-rolled trap is a keydown listener that has to know every
 *    focusable shape, and when it misses one the focus leaves the dialog
 *    SILENTLY — nothing throws, nothing looks wrong, and a keyboard user is
 *    simply tabbing around a page they cannot see.
 *  - **Focus restoration.** Closing a modal `<dialog>` returns focus to
 *    whatever opened it. The one exception is DOM teardown: removing an open
 *    dialog bypasses `close()` and leaves focus on the document body. This
 *    component remembers the deepest active element before opening solely for
 *    that teardown fallback, including controls inside nested shadow roots.
 *  - **Escape.** The element fires `cancel` on Escape. One keybinding, defined
 *    by the platform, that cannot drift from the close button beside it.
 *  - **Inertness.** Everything behind a modal dialog becomes inert without a
 *    single `aria-hidden` to maintain.
 *
 * ### It is CONTROLLED, and it is not an approval gate
 *
 * `open` is the host's prop and this element never flips it. Escape, the
 * backdrop and the close control all `preventDefault()` the native close and
 * report `dismissed` instead, so the element on screen can never disagree with
 * the host's own state. A dialog that closed itself would also be a dialog that
 * could discard a person's work without the host ever hearing about it.
 *
 * Both slots are the host's: the default slot for the body, `actions` for the
 * controls. That is not only layout — a step a person must agree to before it
 * happens belongs to the host application's own light DOM, so a blocked or
 * failed custom element cannot take the control down with it (this repo's
 * issue #18). This component supplies no such control and emits no decision.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-dialog')
export class Dialog extends SurfaceElement {
  static override styles = [stateStyles, slottedControls, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Whether the dialog is on screen. The host owns this; the element never flips it. */
  @property({ type: Boolean, reflect: true }) accessor open = false;

  /** What this dialog is about. Read as the dialog's accessible name. */
  @property({ type: String }) accessor heading = '';

  /** One line under the heading, when the heading alone is not enough. */
  @property({ type: String }) accessor description = '';

  /** How wide the panel is, on the shared sm/md/lg ladder. */
  @property({ type: String, reflect: true }) accessor size: 'sm' | 'md' | 'lg' = 'md';

  /** Whether the panel blocks the page, stays beside its anchor, or announces an urgent decision. */
  @property({ type: String, reflect: true }) accessor variant: DialogVariant = 'modal';

  /** Which side of the inline anchor an anchored panel opens on. */
  @property({ type: String, reflect: true }) accessor placement: DialogPlacement = 'bottom';

  /** Optional id on the actual element carrying the dialog role. */
  @property({ type: String }) accessor panelId = '';

  /** Optional IDREF list that names the actual element carrying the dialog role. */
  @property({ type: String }) accessor labelledBy = '';

  /** Optional IDREF list that describes the actual element carrying the dialog role. */
  @property({ type: String }) accessor describedBy = '';

  /** Optional light-DOM id to receive initial focus when the panel opens. */
  @property({ type: String }) accessor initialFocusId = '';

  /** Whether a person may ask to close this dialog without answering it. */
  @property({ type: Boolean }) accessor dismissible = false;

  /**
   * The platform restores focus on close; this retains it only for DOM
   * teardown.
   *
   * It uses the controller's DEEP probe, not the default one:
   * `document.activeElement` stops at a shadow host, so a control nested inside
   * another component's shadow root would restore to that component rather than
   * to the actual invoking control. Only the focus-return half of the
   * controller is used here — the open/closed edge is the native `<dialog>`'s
   * own `open`, which is a more reliable witness than any bookkeeping beside
   * it, and the focus TRAP is the top layer's and must never be re-implemented.
   */
  private readonly overlay = new OverlayController(this, {
    isOpen: () => this.open,
    probe: deepActiveElement,
  });

  /** Whether this instance has entered the browser's modal top layer. */
  private modalShown = false;

  protected override willUpdate(): void {
    if (!DIALOG_VARIANTS.includes(this.variant)) this.variant = 'modal';
    if (!DIALOG_PLACEMENTS.includes(this.placement)) this.placement = 'bottom';
  }

  protected override firstUpdated(): void {
    this.overlay.seed();
  }

  /**
   * A dialog with no heading is a dialog nobody can name.
   *
   * Model-generated props will eventually arrive with an empty heading, and the
   * honest answer is the error state — which says what is missing — rather than
   * a modal layer with an unnamed `role="dialog"` that a screen reader
   * announces as nothing at all.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.heading.trim() === '' ? 'error' : kind;
  }

  /**
   * An unnamed modal is the accessibility defect a sighted developer never
   * sees: the layer is on screen, the words inside it are readable, and a
   * screen reader announces the whole thing as "dialog". Only warn while it is
   * open — a closed dialog nobody has filled in yet is not a defect.
   */
  protected override reportCompositionDefects(): void {
    if (this.open && this.heading.trim() === '' && !hasAriaLabel(this)) {
      warnDev(
        this,
        'no-accessible-name',
        'is open with an empty heading and no aria-label on the host, so a screen ' +
          'reader announces it as an unnamed dialog. The error state is rendered instead.',
      );
    }
  }

  /**
   * Drives the native element's modal state from the `open` prop.
   *
   * Deliberately NOT a `?open=${this.open}` template binding. Removing the
   * `open` attribute from a modal dialog does not take it out of the top layer
   * — only `close()` does — so an attribute binding would leave an invisible
   * dialog capturing every click on the page.
   *
   * The capability check is for the test environments, not for browsers: jsdom
   * 30 reflects `open` but implements neither `showModal()` nor `close()`, so
   * calling them unguarded would throw a TypeError and take the whole guard
   * suite with it. Where the imperative API is missing there is no top layer to
   * fall out of, and the reflected attribute is the whole of the element's
   * state.
   */
  protected override updated(): void {
    const edge = this.overlay.settle();

    if (this.variant === 'anchored') {
      this.modalShown = false;
      if (edge === 'opening') {
        this.overlay.capture();
        this.focusInitial(this.renderRoot.querySelector<HTMLElement>('.anchored-panel'));
      } else if (edge === 'closing') {
        this.overlay.restore({ preventScroll: true });
      }
      return;
    }

    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog');
    if (!dialog) return;
    const shouldBeOpen = this.open;

    if (typeof dialog.showModal === 'function' && typeof dialog.close === 'function') {
      if (shouldBeOpen && !dialog.open) {
        this.overlay.capture();
        dialog.showModal();
        this.modalShown = true;
        this.focusInitial(dialog);
      } else if (!shouldBeOpen) {
        if (dialog.open) dialog.close();
        this.overlay.release();
        this.modalShown = false;
      }
      return;
    }

    if (shouldBeOpen) dialog.setAttribute('open', '');
    else dialog.removeAttribute('open');
  }

  private focusInitial(fallback: HTMLElement | null): void {
    const requestedId = safeId(this.initialFocusId);
    const requested = requestedId
      ? Array.from(this.querySelectorAll<HTMLElement>('[id]')).find((item) => item.id === requestedId)
      : null;
    if (requested) {
      requested.focus({ preventScroll: true });
      if (deepActiveElement(this) === requested) return;
    }

    if (this.variant === 'alert') {
      (this.renderRoot.querySelector<HTMLElement>('.dismiss') ?? fallback)?.focus({ preventScroll: true });
      return;
    }

    if (this.variant === 'anchored') fallback?.focus({ preventScroll: true });
  }

  override disconnectedCallback(): void {
    // Read the captured target BEFORE super, which is what runs the
    // controller's own hostDisconnected and drops it.
    const anchored = this.variant === 'anchored';
    const returnTarget = this.open && (this.modalShown || anchored) ? this.overlay.returnTarget : null;
    this.modalShown = false;
    super.disconnectedCallback();

    if (anchored && returnTarget) {
      queueMicrotask(() => {
        if (!this.isConnected && returnTarget.isConnected) returnTarget.focus({ preventScroll: true });
      });
      return;
    }

    // Removal blurs the dialog before disconnectedCallback runs, so close()
    // can no longer perform the native restoration. Restore synchronously so
    // a host that intentionally focuses elsewhere after remove() still wins.
    if (!returnTarget?.isConnected) return;
    const active = deepActiveElement(this);
    if (active && active !== this.ownerDocument.body) return;
    returnTarget.focus({ preventScroll: true });
  }

  private requestDismissal(reason: DialogDismissReason): void {
    if (!this.dismissible) return;
    this.dispatchEvent(
      new CustomEvent('aui-dialog-dismissed', {
        detail: { reason },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Escape. The native default — closing the element — is prevented in BOTH
   * branches, including when the dialog is not dismissible: letting the
   * platform close a controlled element would leave `open` saying true while
   * nothing is on screen, and on a non-dismissible dialog it would discard the
   * question entirely.
   */
  private onCancel(event: Event): void {
    event.preventDefault();
    this.requestDismissal('escape');
  }

  /**
   * The panel's own shape: a heading line above the body it will hold, in
   * place of where the panel opens rather than the generic three lines.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    // An `aria-describedby` pointing at an element that does not exist is worse
    // than none: the name computation silently yields nothing where a reader
    // expects the description, so the attribute and the element appear or
    // disappear together.
    const described = this.description.trim() !== '';
    const panelId = safeId(this.panelId);
    const labelledBy = safeIdrefs(this.labelledBy) || 'dialog-heading';
    const describedBy = safeIdrefs(this.describedBy) || (described ? 'dialog-description' : '');

    if (this.variant === 'anchored') {
      return html`
        <span class="anchor-root" part="root" @keydown=${(event: KeyboardEvent) => this.onAnchoredKeyDown(event)}>
          ${this.open && this.dismissible
            ? html`<span class="catcher" @click=${() => this.requestDismissal('outside')}></span>`
            : nothing}
          ${this.open
            ? html`<div
                class="panel anchored-panel"
                part="panel"
                id=${panelId || nothing}
                role="dialog"
                aria-modal="false"
                aria-labelledby=${labelledBy}
                aria-describedby=${describedBy || nothing}
                tabindex="-1"
              >${this.renderPanelContent(described ? this.description.trim() : '')}</div>`
            : nothing}
        </span>
      `;
    }

    return html`
      <dialog
        class="root"
        part="root"
        id=${panelId || nothing}
        role=${this.variant === 'alert' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby=${labelledBy}
        aria-describedby=${describedBy || nothing}
        tabindex=${this.variant === 'alert' ? '-1' : nothing}
        @cancel=${(event: Event) => this.onCancel(event)}
      >
        <div
          class="backdrop"
          part="backdrop"
          @click=${() => this.requestDismissal('backdrop')}
        ></div>
        <div class="panel" part="panel">${this.renderPanelContent(described ? this.description.trim() : '')}</div>
      </dialog>
    `;
  }

  private onAnchoredKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !this.open || !this.dismissible) return;
    event.stopPropagation();
    this.requestDismissal('escape');
  }

  private renderPanelContent(description: string): TemplateResult {
    const closeLabel = formatMessage(getLocaleContext(this), 'dialog.close', 'Close');
    return html`
      <div class="head">
        <h2 class="heading" part="heading" id="dialog-heading">${this.heading}</h2>
        ${this.dismissible
          ? html`<button
              class="dismiss"
              type="button"
              @click=${() => this.requestDismissal('close-control')}
            >
              ${closeLabel}
            </button>`
          : nothing}
      </div>
      <p
        class="description"
        part="description"
        id="dialog-description"
        ?hidden=${description === ''}
      >${description}</p>
      <div class="body" part="body"><slot></slot></div>
      <div class="actions" part="actions"><slot name="actions"></slot></div>
    `;
  }
}

export const DialogEntry = defineComponent({
  name: 'Dialog',
  tagName: 'aui-dialog',
  description:
    'Put one focused question or task in a modal, anchored nonmodal, or alert dialog. Name what ' +
    'it is about in heading — the task itself, "Rename this workspace", not "Notice" — and ' +
    'put the body in the default slot and the host application\'s own controls in the ' +
    '"actions" slot. It is CONTROLLED: it never closes itself, it reports Dismissed and the ' +
    'host decides whether open becomes false, so an unsaved answer is never thrown away ' +
    'behind the host\'s back. Set dismissible only when leaving without answering is a real ' +
    'option. Reach for a Drawer instead when the content is a side panel a person works ' +
    'alongside the page rather than one question that blocks it.',
  whenToUse:
    'Use modal for one task that blocks the page, anchored for a compact panel beside its trigger, ' +
    'and alert for an urgent or destructive decision. Name the task itself in heading and put the ' +
    'host\'s own controls in the "actions" slot.',
  doNotUse:
    'Do not use it for a full-height side panel, a passing confirmation, or where something must ' +
    'close itself — it is controlled and only reports Dismissed.',
  alternatives: ['Drawer', 'Popover', 'ActionCard'],
  a2uiEligibility: 'a2ui-eligible',
  props: z.object({
    open: z
      .boolean()
      .describe(
        'Whether the dialog is on screen. The host owns this value; the dialog reports a ' +
          'dismissal request and never flips it itself.',
      ),
    heading: limitedText()
      .max(MAX_HEADING_LENGTH)
      .describe(
        'What this dialog is about, read as its accessible name, e.g. "Rename this workspace".',
      ),
    description: limitedText()
      .max(MAX_DESCRIPTION_LENGTH)
      .optional()
      .describe('One line under the heading, when the heading alone is not enough.'),
    size: z
      .enum(['sm', 'md', 'lg'])
      .optional()
      .describe(
        'How wide the panel is: "sm" for a single short question, "md" for a form, "lg" for ' +
          'something with a table or a document in it. Defaults to "md".',
      ),
    variant: z
      .enum(DIALOG_VARIANTS)
      .optional()
      .describe(
        'How the panel participates in the page: "modal" blocks the page, "anchored" stays ' +
          'beside its inline trigger without trapping focus, and "alert" is a modal alertdialog ' +
          'for an urgent or destructive decision. Defaults to "modal".',
      ),
    placement: z
      .enum(DIALOG_PLACEMENTS)
      .optional()
      .describe(
        'Which side of the inline anchor an anchored panel opens on: "top", "bottom", "start" ' +
          'or "end". Defaults to "bottom".',
      ),
    panelId: idSchema
      .optional()
      .describe(
        'Optional safe id applied to the actual element carrying the dialog role so a trigger ' +
          'can reference it with aria-controls.',
      ),
    labelledBy: idrefsSchema
      .optional()
      .describe(
        'Optional bounded IDREF list that names the actual dialog panel. When omitted, heading ' +
          'names the panel.',
      ),
    describedBy: idrefsSchema
      .optional()
      .describe(
        'Optional bounded IDREF list that describes the actual dialog panel. When omitted, the ' +
          'description prop supplies the relationship.',
      ),
    initialFocusId: idSchema
      .optional()
      .describe(
        'Optional safe id of a projected light-DOM control to focus when opening. For an alert ' +
          'dialog, point this at the least destructive action.',
      ),
    dismissible: z
      .boolean()
      .optional()
      .describe(
        'Whether a person may ask to close this dialog without answering it. When true, ' +
          'Escape, the modal backdrop or anchored outside area, and a Close control each report ' +
          'Dismissed. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the dialog can be shown.'),
  }),
  elementProperties: [
    { name: 'open', kind: 'boolean' },
    { name: 'heading', kind: 'string' },
    { name: 'description', kind: 'string' },
    { name: 'size', kind: 'string' },
    { name: 'variant', kind: 'string' },
    { name: 'placement', kind: 'string' },
    { name: 'panelId', kind: 'string' },
    { name: 'labelledBy', kind: 'string' },
    { name: 'describedBy', kind: 'string' },
    { name: 'initialFocusId', kind: 'string' },
    { name: 'dismissible', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Dismissed: {
      browserName: 'aui-dialog-dismissed',
      description:
        'Report that a person asked to close this dialog. The dialog stays on screen until ' +
        'the host sets open to false.',
      detail: z.object({
        reason: z
          .enum(DIALOG_DISMISS_REASONS)
          .describe(
            'How the dismissal was asked for: "escape", "backdrop", "outside", or "close-control".',
          ),
      }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'backdrop', 'panel', 'heading', 'description', 'body', 'actions', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      open: true,
      heading: 'Rename this workspace',
      description: 'The new name appears everywhere this workspace is listed.',
      size: 'md',
      variant: 'modal',
      placement: 'bottom',
      dismissible: true,
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-dialog
      ?open=${props.open === true}
      heading=${String(props.heading ?? '')}
      description=${String(props.description ?? '')}
      size=${String(props.size ?? 'md')}
      variant=${String(props.variant ?? 'modal')}
      placement=${String(props.placement ?? 'bottom')}
      panelId=${String(props.panelId ?? '')}
      labelledBy=${String(props.labelledBy ?? '')}
      describedBy=${String(props.describedBy ?? '')}
      initialFocusId=${String(props.initialFocusId ?? '')}
      ?dismissible=${props.dismissible === true}
      state=${String(props.state ?? 'ready')}
      @aui-dialog-dismissed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-dialog>
  `,
});

registerComponent(DialogEntry);
