import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, hasAriaLabel, registerComponent, warnDev } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './drawer.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this panel' },
  streaming: {
    title: 'This panel is still arriving',
    detail: 'What it holds is not settled yet.',
  },
  empty: {
    title: 'Nothing to show in this panel',
    detail: 'It opened with no heading and nothing inside it.',
    action: 'Close it and ask again',
  },
  error: {
    title: 'Could not show this panel',
    detail: 'It arrived without a heading, so what it holds is unreadable.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this panel was open',
    detail: 'Changes made here may not be saved. Reconnect to check their status.',
    action: 'Reconnect',
  },
  ready: { title: 'Panel' },
} as const satisfies SurfaceStateCopy;

/** Why the drawer is asking to close. Reported; never acted on here. */
export const DRAWER_DISMISS_REASONS = ['escape', 'backdrop', 'close-control'] as const;

export type DrawerDismissReason = (typeof DRAWER_DISMISS_REASONS)[number];

/**
 * A full-height panel docked to one edge of the surface, over what is behind
 * it: filters, details, a settings pane, a source list.
 *
 * ### Why the native `<dialog>` for something that is not a dialog box
 *
 * Measured 2026-08-18 in `wagonworks-installer`: 14 files draw their own side
 * panel. What they are each re-implementing is not the panel — a box docked to
 * an edge is ten lines of CSS — it is the modal behaviour around it, and that
 * is the part the platform already ships:
 *
 *  - **Focus trapping**, for free, in the top layer. A hand-rolled trap is a
 *    keydown listener that has to know every focusable shape, and when it
 *    misses one focus leaves the panel SILENTLY.
 *  - **Focus restoration** to whatever opened it. Hand-rolled versions read
 *    `document.activeElement`, which is exactly why they break inside a shadow
 *    root: it resolves to the shadow HOST, not the focused control, so the
 *    restore lands on the wrong element. Nothing here reads `document`.
 *  - **Escape**, as one platform-defined `cancel` event that cannot drift from
 *    the close control beside it.
 *  - **Inertness** of everything behind it, with no `aria-hidden` to maintain.
 *
 * A drawer that must NOT block the page behind it is a different component and
 * not this one — this is the modal kind, and the whole reason it is worth
 * having is that the modality is the platform's rather than hand-written.
 *
 * ### It is CONTROLLED, and it is not an approval gate
 *
 * `open` is the host's prop and this element never flips it. Escape, the
 * backdrop and the close control all `preventDefault()` the native close and
 * report `dismissed` instead, so what is on screen can never disagree with the
 * host's own state — and a half-filled form in the panel is never discarded
 * behind the host's back.
 *
 * The body is the host's default slot. A step a person must agree to before it
 * happens belongs in `aui-action-card`, projected from the host's own light
 * DOM (this repo's issue #18); this component supplies no such control and
 * emits no decision.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-drawer')
export class Drawer extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Whether the drawer is on screen. The host owns this; the element never flips it. */
  @property({ type: Boolean, reflect: true }) accessor open = false;

  /** What this panel holds. Read as the panel's accessible name. */
  @property({ type: String }) accessor heading = '';

  /** Which edge the panel is docked to, in reading order rather than in pixels. */
  @property({ type: String, reflect: true }) accessor side: 'start' | 'end' = 'end';

  /** How wide the panel is, on the shared sm/md/lg ladder. */
  @property({ type: String, reflect: true }) accessor size: 'sm' | 'md' | 'lg' = 'md';

  /** Whether a person may ask to close this panel. */
  @property({ type: Boolean }) accessor dismissible = false;

  /** Focus owner captured before the modal enters the top layer. */
  private returnFocusTo: HTMLElement | null = null;

  /** Whether this instance currently owns an open native/fallback dialog. */
  private modalOpen = false;

  /**
   * A panel with no heading is a panel nobody can name.
   *
   * Model-generated props will eventually arrive with an empty heading, and the
   * honest answer is the error state — which says what is missing — rather than
   * an unnamed `role="dialog"` covering half the surface that a screen reader
   * announces as nothing at all.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.heading.trim() === '' ? 'error' : kind;
  }

  /**
   * Same defect as Dialog's, and invisible for the same reason: a panel
   * covering half the surface that a screen reader announces as nothing.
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
   * panel capturing every click on the page.
   *
   * The capability check is for the test environments, not for browsers: jsdom
   * 30 reflects `open` but implements neither `showModal()` nor `close()`, so
   * calling them unguarded would throw a TypeError and take the whole guard
   * suite with it. Where the imperative API is missing there is no top layer to
   * fall out of, and the reflected attribute is the whole of the element's
   * state.
   */
  protected override updated(): void {
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog');
    if (!dialog) {
      if (this.modalOpen) this.finishClose();
      return;
    }
    const shouldBeOpen = this.open;

    if (typeof dialog.showModal === 'function' && typeof dialog.close === 'function') {
      if (shouldBeOpen && !dialog.open) {
        this.startOpen();
        dialog.showModal();
        this.modalOpen = true;
        // A drawer with no focusable slotted content still needs a stable
        // initial focus target. Browsers that chose a descendant keep it.
        if ((this.renderRoot as ShadowRoot).activeElement === null) dialog.focus();
      } else if (!shouldBeOpen && this.modalOpen) {
        if (dialog.open) dialog.close();
        this.finishClose();
      }
      return;
    }

    if (shouldBeOpen && !this.modalOpen) {
      this.startOpen();
      dialog.setAttribute('open', '');
      dialog.focus();
      this.modalOpen = true;
    } else if (!shouldBeOpen && this.modalOpen) {
      dialog.removeAttribute('open');
      this.finishClose();
    }
  }

  override disconnectedCallback(): void {
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog');
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    const target = this.returnFocusTo;
    this.modalOpen = false;
    this.returnFocusTo = null;
    super.disconnectedCallback();
    // Removal itself moves focus to the document body after this callback.
    // Restore in the following microtask so that adjustment cannot overwrite it.
    queueMicrotask(() => {
      if (target?.isConnected) target.focus();
    });
  }

  private startOpen(): void {
    const root = this.getRootNode() as Document | ShadowRoot;
    const active = root.activeElement;
    this.returnFocusTo =
      active && active !== this && typeof (active as HTMLElement).focus === 'function'
        ? (active as HTMLElement)
        : null;
  }

  private finishClose(): void {
    this.modalOpen = false;
    const target = this.returnFocusTo;
    this.returnFocusTo = null;
    if (target?.isConnected) target.focus();
  }

  /** Reassert controlled state if native code (for example a dialog form) closes it. */
  private onClose(event: Event): void {
    // Native close notifications can arrive after the host has reopened the dialog.
    if (event.currentTarget instanceof HTMLDialogElement && event.currentTarget.open) return;
    if (this.open && this.isConnected) {
      this.modalOpen = false;
      this.requestUpdate();
    } else if (this.modalOpen) {
      this.finishClose();
    }
  }

  private requestDismissal(reason: DrawerDismissReason): void {
    if (!this.dismissible) return;
    this.dispatchEvent(
      new CustomEvent('aui-drawer-dismissed', {
        detail: { reason },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Escape. The native default — closing the element — is prevented in BOTH
   * branches, including when the panel is not dismissible: letting the platform
   * close a controlled element would leave `open` saying true while nothing is
   * on screen.
   */
  private onCancel(event: Event): void {
    event.preventDefault();
    this.requestDismissal('escape');
  }

  /**
   * The panel's own shape: a heading line above the body it will hold, in
   * place of where the panel docks rather than the generic three lines.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const copy = Drawer.stateCopy[kind];
    const context = getLocaleContext(this);
    return html`
      <div
        class=${kind === 'ready' ? 'state-region' : 'state-region state'}
        part=${kind === 'ready' ? nothing : 'state'}
        data-kind=${kind}
        ?hidden=${kind === 'ready'}
      >
        ${this.renderStateBody(
          kind,
          formatMessage(context, `drawer.state.${kind}.title`, copy.title),
          copy.detail !== undefined ? formatMessage(context, `drawer.state.${kind}.detail`, copy.detail) : undefined,
          copy.action !== undefined ? formatMessage(context, `drawer.state.${kind}.action`, copy.action) : undefined,
        )}
      </div>
    `;
  }

  protected override renderReady(): TemplateResult {
    // No key handling of its own: `cancel` is the platform's Escape, and a
    // hand-rolled keydown handler beside it is how the two drift apart.
    return html`
      <dialog
        class="root"
        part="root"
        tabindex="-1"
        aria-labelledby="drawer-heading"
        @cancel=${(event: Event) => this.onCancel(event)}
        @close=${this.onClose}
      >
        <div
          class="backdrop"
          part="backdrop"
          aria-hidden="true"
          @click=${() => this.requestDismissal('backdrop')}
        ></div>
        <div class="panel" part="panel">
          <div class="head">
            <h2 class="heading" part="heading" id="drawer-heading">${this.heading}</h2>
            ${this.dismissible
              ? html`<button
                  class="dismiss"
                  type="button"
                  @click=${() => this.requestDismissal('close-control')}
                >
                  ${formatMessage(getLocaleContext(this), 'drawer.close', 'Close')}
                </button>`
              : nothing}
          </div>
          <div class="body" part="body"><slot></slot></div>
        </div>
      </dialog>
    `;
  }
}

export const DrawerEntry = defineComponent({
  name: 'Drawer',
  tagName: 'aui-drawer',
  description:
    'Dock a full-height panel to one edge of the surface for work that belongs beside the ' +
    'page rather than on top of it — filters, a detail view, a source list, settings. Name ' +
    'what the panel holds in heading and put its content in the default slot. Use side "end" ' +
    'for a panel a person opens from the content (details, filters) and "start" for one that ' +
    'navigates. It is CONTROLLED: it never closes itself, it reports Dismissed and the host ' +
    'decides whether open becomes false, so a half-filled panel is never thrown away. Reach ' +
    'for a Dialog instead when it is one question that must be answered before anything else.',
  props: z.object({
    open: z
      .boolean()
      .describe(
        'Whether the drawer is on screen. The host owns this value; the drawer reports a ' +
          'dismissal request and never flips it itself.',
      ),
    heading: z
      .string()
      .describe('What this panel holds, read as its accessible name, e.g. "Filters".'),
    side: z
      .enum(['start', 'end'])
      .optional()
      .describe(
        'Which edge the panel docks to, in reading order: "start" is the leading edge, "end" ' +
          'the trailing one, so both follow the text direction rather than being pinned left ' +
          'or right. Defaults to "end".',
      ),
    size: z
      .enum(['sm', 'md', 'lg'])
      .optional()
      .describe(
        'How wide the panel is: "sm" for a short list, "md" for a form or a detail view, ' +
          '"lg" for something with a table in it. Defaults to "md".',
      ),
    dismissible: z
      .boolean()
      .optional()
      .describe(
        'Whether a person may ask to close this panel. When true, Escape, the backdrop and a ' +
          'Close control each report Dismissed. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the panel can be shown.'),
  }),
  elementProperties: [
    { name: 'open', kind: 'boolean' },
    { name: 'heading', kind: 'string' },
    { name: 'side', kind: 'string' },
    { name: 'size', kind: 'string' },
    { name: 'dismissible', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Dismissed: {
      browserName: 'aui-drawer-dismissed',
      description:
        'Report that a person asked to close this panel. The panel stays on screen until the ' +
        'host sets open to false.',
      detail: z.object({
        reason: z
          .enum(DRAWER_DISMISS_REASONS)
          .describe(
            'How the dismissal was asked for: "escape", "backdrop", or "close-control".',
          ),
      }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'backdrop', 'panel', 'heading', 'body', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      open: true,
      heading: 'Filters',
      side: 'end',
      size: 'md',
      dismissible: true,
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-drawer
      ?open=${props.open === true}
      heading=${String(props.heading ?? '')}
      side=${String(props.side ?? 'end')}
      size=${String(props.size ?? 'md')}
      ?dismissible=${props.dismissible === true}
      state=${String(props.state ?? 'ready')}
      @aui-drawer-dismissed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-drawer>
  `,
});

registerComponent(DrawerEntry);
