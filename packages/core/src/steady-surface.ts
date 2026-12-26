import { html, nothing, type LitElement, type TemplateResult } from 'lit';
import type { SurfaceState } from './states.js';

/**
 * One template for every state that keeps the content on screen.
 *
 * The base class draws `ready`, `offline` and the arrival states from
 * different templates, so a state that leaves `ready` for a moment rebuilds
 * every node under it: the field a person is typing in and the button they are
 * on are replaced, and focus falls to the page. A surface a person works in
 * calls this from `renderStateView` instead, and its nodes survive. The markup
 * is what `renderArrivingLayout` writes, so `state-styles.css` applies as is.
 */
export function renderSteadyContent(
  kind: Exclude<SurfaceState, 'empty' | 'error'>,
  content: TemplateResult,
  block: () => TemplateResult,
): TemplateResult {
  const arriving = kind === 'loading' || kind === 'streaming';
  return html`<div
    class=${arriving ? 'state-keep state-reserved' : 'steady'}
    data-kind=${arriving ? kind : nothing}
    style="display: contents"
  >
    <div
      class="state-keep-content"
      style="display: contents"
      ?inert=${kind === 'loading'}
      aria-hidden=${kind === 'loading' ? 'true' : nothing}
    >${content}</div>
    ${kind === 'ready' ? nothing : block()}
  </div>`;
}

/**
 * Drop the presses a held Enter or Space keeps sending to a button, so one
 * long press is one request.
 */
export function ignoreHeldPress(event: KeyboardEvent): void {
  if (!event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
  const target = event.composedPath()[0];
  if (target instanceof HTMLElement && target.matches('button, summary')) event.preventDefault();
}

type FocusHost = LitElement & { readonly state: SurfaceState };

/**
 * Keeps focus inside a surface whose own renders would drop it: a state that
 * makes the content inert for a moment, or a render that removes the control
 * the person is on.
 */
export class KeptFocus {
  protected committing = false;
  private dropped = false;
  protected parked: HTMLElement | undefined;

  constructor(protected readonly host: FocusHost) {}

  protected get active(): Element | null {
    const root = this.host.renderRoot;
    return root instanceof ShadowRoot ? root.activeElement : null;
  }

  /** Whether focus is inside the host or nowhere, so moving it takes it from nobody. */
  get free(): boolean {
    if (!this.host.isConnected) return false;
    if (this.active) return true;
    const root = this.host.getRootNode() as Document | ShadowRoot;
    const page = this.host.ownerDocument;
    const outer = root.activeElement ?? page.activeElement;
    return outer === null || outer === page.body || ('host' in root && outer === root.host);
  }

  /**
   * Run one Lit commit, noting whether it removed the focused control.
   *
   * Loading makes the content inert, which takes focus off the control without
   * removing it. That control is remembered and gets its focus back.
   */
  commit(run: () => void): void {
    const before = this.active;
    this.committing = true;
    try {
      run();
    } finally {
      this.committing = false;
    }
    if (this.host.state === 'loading') {
      if (before instanceof HTMLElement) this.parked = before;
      this.dropped = false;
      return;
    }
    const held = before ?? this.parked;
    this.parked = undefined;
    this.dropped = held !== null && held !== undefined && !held.isConnected;
    if (!before && held?.isConnected && this.free) (held as HTMLElement).focus({ preventScroll: true });
  }

  /** Whether the last commit removed the control that had focus, and nothing has taken it since. */
  get lost(): boolean {
    return this.dropped && this.active === null && this.free;
  }
}

/**
 * Where focus goes when a controlled surface gets its answer.
 *
 * A press asks the host for something and the answer arrives later, or never.
 * Focus may follow the answer only when it is the answer to the latest press
 * and the person has not gone elsewhere since.
 */
export class RequestedFocus extends KeptFocus {
  private wanted: { readonly key: string; readonly control: EventTarget | null } | undefined;

  /** The person pressed `control`; focus is owed to the answer named `key`. */
  ask(key: string, control: EventTarget | null): void {
    this.wanted = { key, control };
  }

  forget(): void {
    this.wanted = undefined;
    this.parked = undefined;
  }

  /**
   * Bind to `focusout`. Leaving the pressed control calls the move off, unless
   * the element caused it (a render), the window did (it will come back), or
   * the surface is between states and has made its content inert.
   */
  readonly left = (event: FocusEvent): void => {
    if (!this.wanted || this.committing || event.target !== this.wanted.control) return;
    if (this.active === event.target) return;
    if (this.host.state !== 'ready' && event.relatedTarget === null) return;
    this.wanted = undefined;
  };

  /** True once, when `key` answers the latest press and focus may still move. Loading only delays it. */
  answers(key: string | undefined): boolean {
    if (this.wanted === undefined || this.wanted.key !== key || this.host.state === 'loading') return false;
    this.wanted = undefined;
    return this.free;
  }
}
