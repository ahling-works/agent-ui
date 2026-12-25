import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, hasAriaLabel, registerComponent, warnDev } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './canvas.css?inline';

const STATE_COPY = {
  loading: { title: 'Opening this canvas' },
  streaming: {
    title: 'This canvas is still filling in',
    detail: 'What it holds is not settled yet.',
  },
  empty: {
    title: 'Nothing to work on here',
    detail: 'The canvas opened with no heading and nothing on it.',
    action: 'Close it and ask again',
  },
  error: {
    title: 'Could not open this canvas',
    detail: 'It arrived without a heading, so what it holds is unreadable.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this canvas was open',
    detail: 'Changes made here may not be saved. Reconnect to check their status.',
    action: 'Reconnect',
  },
  ready: { title: 'Canvas' },
} as const satisfies SurfaceStateCopy;

/** Why the canvas is asking to close. Reported; never acted on here. */
export const CANVAS_DISMISS_REASONS = ['escape', 'close-control'] as const;

export type CanvasDismissReason = (typeof CANVAS_DISMISS_REASONS)[number];

/**
 * The full surface, given over to one thing: a chart read at size, a grid with
 * every column visible, a document being written rather than previewed.
 *
 * ### It is the HOST's answer to `aui-expand-requested`
 *
 * An expandable component (`packages/core/src/expandable.ts`) emits a request
 * and stops. This is what a host puts on screen when it grants one: the canvas
 * holds the same component again, rendered with `display-mode="fullscreen"`.
 * The two halves never reference each other — no component imports this file,
 * and this file knows nothing about what is slotted into it. That separation is
 * what keeps a component from opening a modal over its own host's page.
 *
 * ### Why the native `<dialog>`, and why full-bleed is not a bigger Drawer
 *
 * The modal machinery is the platform's, for the reasons `drawer.ts` sets out
 * at length and does not need repeating: focus trapping in the top layer, focus
 * restoration that survives a shadow root, Escape as one `cancel` event, and
 * inertness with no `aria-hidden` to maintain.
 *
 * What differs is the scrim, and it is a deletion rather than a restyle. A
 * drawer dims the page because the page is still THERE beside it and the dim is
 * the depth cue. A canvas covers it, so a scrim under an opaque full-bleed
 * panel is a layer nobody can see, paying for a `backdrop-filter` blur of
 * content that is not visible. There is likewise no backdrop click target: a
 * dismissal region with no visible extent is a control a person finds by
 * accident, which is the wrong way to lose a half-finished document. Escape and
 * the close control are the two ways out, and both are announced.
 *
 * ### It is CONTROLLED
 *
 * `open` is the host's prop and this element never flips it. Escape and the
 * close control both `preventDefault()` the native close and report
 * `dismissed`, so what is on screen can never disagree with the host's state —
 * and work in progress on the canvas is never discarded behind the host's back.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-canvas')
export class Canvas extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Whether the canvas is on screen. The host owns this; the element never flips it. */
  @property({ type: Boolean, reflect: true }) accessor open = false;

  /** What is being worked on here. Read as the canvas's accessible name. */
  @property({ type: String }) accessor heading = '';

  /** A second line under the heading, for what the surface is for. */
  @property({ type: String }) accessor subheading = '';

  /**
   * How the work sits in the available width: `wide` fills it, `centred` holds
   * a readable measure in the middle for prose.
   */
  @property({ type: String, reflect: true }) accessor measure: 'wide' | 'centred' = 'wide';

  /** Whether a person may ask to close this canvas. */
  @property({ type: Boolean }) accessor dismissible = false;

  /** Focus owner captured before the modal enters the top layer. */
  private returnFocusTo: HTMLElement | null = null;

  /** Whether this instance currently owns an open native/fallback dialog. */
  private modalOpen = false;

  /**
   * A canvas with no heading is a canvas nobody can name — and it covers the
   * whole surface, so there is nothing else left on screen to infer it from.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.heading.trim() === '' ? 'error' : kind;
  }

  protected override reportCompositionDefects(): void {
    if (this.open && this.heading.trim() === '' && !hasAriaLabel(this)) {
      warnDev(
        this,
        'no-accessible-name',
        'is open with an empty heading and no aria-label on the host, so a screen ' +
          'reader announces the whole surface as an unnamed dialog. The error state is ' +
          'rendered instead.',
      );
    }
  }

  /**
   * Drives the native element's modal state from the `open` prop.
   *
   * The reasoning, the jsdom capability check and the fallback branch are
   * Drawer's, deliberately kept identical: removing the `open` attribute from a
   * modal dialog does not take it out of the top layer, so an attribute binding
   * would leave an invisible full-viewport layer eating every click on the page
   * — worse here than in a drawer, because the layer is the whole page.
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

  /** Reassert controlled state if native code closes it. */
  private onClose(): void {
    if (this.open && this.isConnected) {
      this.modalOpen = false;
      this.requestUpdate();
    } else if (this.modalOpen) {
      this.finishClose();
    }
  }

  private requestDismissal(reason: CanvasDismissReason): void {
    if (!this.dismissible) return;
    this.dispatchEvent(
      new CustomEvent('aui-canvas-dismissed', {
        detail: { reason },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private onCancel(event: Event): void {
    event.preventDefault();
    this.requestDismissal('escape');
  }

  /** A heading line, a toolbar rule, and the sheet of work below them. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const copy = Canvas.stateCopy[kind];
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
          formatMessage(context, `canvas.state.${kind}.title`, copy.title),
          copy.detail !== undefined
            ? formatMessage(context, `canvas.state.${kind}.detail`, copy.detail)
            : undefined,
          copy.action !== undefined
            ? formatMessage(context, `canvas.state.${kind}.action`, copy.action)
            : undefined,
        )}
      </div>
    `;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    return html`
      <dialog
        class="root"
        part="root"
        tabindex="-1"
        aria-labelledby="canvas-heading"
        @cancel=${(event: Event) => this.onCancel(event)}
        @close=${() => this.onClose()}
      >
        <div class="panel" part="panel">
          <header class="head" part="head">
            <div class="titles">
              <h2 class="heading" part="heading" id="canvas-heading">${this.heading}</h2>
              ${this.subheading === ''
                ? nothing
                : html`<p class="subheading" part="subheading">${this.subheading}</p>`}
            </div>
            ${this.dismissible
              ? html`<button
                  class="dismiss"
                  type="button"
                  @click=${() => this.requestDismissal('close-control')}
                >
                  ${formatMessage(context, 'canvas.close', 'Close canvas')}
                </button>`
              : nothing}
            <div class="tools" part="tools"><slot name="toolbar"></slot></div>
          </header>
          <div class="sheet" part="sheet"><slot></slot></div>
        </div>
      </dialog>
    `;
  }
}

export const CanvasEntry = defineComponent({
  name: 'Canvas',
  tagName: 'aui-canvas',
  description:
    'Give the whole surface over to one piece of work: a chart read at size, a grid with ' +
    'every column visible, a document being written rather than previewed. Open it when a ' +
    'surface reports Expanded, and put that same surface inside it with displayMode ' +
    '"fullscreen". Name what is being worked on in heading. It is CONTROLLED: it never ' +
    'closes itself, it reports Dismissed and the host decides whether open becomes false, so ' +
    'unfinished work on the canvas is never thrown away. Reach for a Drawer instead when the ' +
    'work belongs beside the page, and a Dialog when it is one question to answer.',
  props: z.object({
    open: z
      .boolean()
      .describe(
        'Whether the canvas is on screen. The host owns this value; the canvas reports a ' +
          'dismissal request and never flips it itself.',
      ),
    heading: z
      .string()
      .describe('What is being worked on here, read as the accessible name, e.g. "Revenue by month".'),
    subheading: z
      .string()
      .optional()
      .describe('One line under the heading saying what this surface is for. Defaults to empty.'),
    measure: z
      .enum(['wide', 'centred'])
      .optional()
      .describe(
        'How the work sits in the width: "wide" fills the canvas, for a chart, a grid or a ' +
          'board; "centred" holds a readable measure in the middle, for prose. Defaults to ' +
          '"wide".',
      ),
    dismissible: z
      .boolean()
      .optional()
      .describe(
        'Whether a person may ask to close this canvas. When true, Escape and a Close control ' +
          'each report Dismissed. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the canvas can be shown.'),
  }),
  elementProperties: [
    { name: 'open', kind: 'boolean' },
    { name: 'heading', kind: 'string' },
    { name: 'subheading', kind: 'string' },
    { name: 'measure', kind: 'string' },
    { name: 'dismissible', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Dismissed: {
      browserName: 'aui-canvas-dismissed',
      description:
        'Report that a person asked to close this canvas. It stays on screen until the host ' +
        'sets open to false.',
      detail: z.object({
        reason: z
          .enum(CANVAS_DISMISS_REASONS)
          .describe('How the dismissal was asked for: "escape" or "close-control".'),
      }),
    },
  },
  acceptsChildren: true,
  parts: [
    'root',
    'panel',
    'head',
    'heading',
    'subheading',
    'tools',
    'sheet',
    'state',
    'state-glyph',
    'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      open: true,
      heading: 'Revenue by month',
      subheading: 'Every column, at full width',
      measure: 'wide',
      dismissible: true,
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-canvas
      ?open=${props.open === true}
      heading=${String(props.heading ?? '')}
      subheading=${String(props.subheading ?? '')}
      measure=${String(props.measure ?? 'wide')}
      ?dismissible=${props.dismissible === true}
      state=${String(props.state ?? 'ready')}
      @aui-canvas-dismissed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-canvas>
  `,
});

registerComponent(CanvasEntry);
