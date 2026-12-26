import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { whenPersonMoves } from './person-moved.js';

export type FocusReturnHost = ReactiveControllerHost & HTMLElement;

export interface FocusReturnOptions {
  /**
   * False while the controls on show are not the ones to choose from, so a
   * claim waits. True when what is drawn is final even with no controls, so a
   * claim ends rather than pull the page back much later. Undefined waits
   * until a control can take focus.
   */
  readonly available?: () => boolean | undefined;
  /** Where focus goes when the control named by `key` is gone, best first. `order` is the keys as last drawn. */
  readonly fallback: (key: string, order: readonly string[]) => readonly string[];
}

type Pending = {
  readonly key: string;
  readonly order: readonly string[];
  /** What held focus when the key was recorded. Focus anywhere else since then is the person's own choice. */
  readonly from: Element | null;
};

/**
 * Keeps keyboard focus inside a surface when a render removes, disables or
 * hides the control that held it.
 *
 * Controls opt in with `data-focus-key`. A control that is still there after
 * the render is refocused only if it lost focus; one that is gone hands focus
 * to the first key from `fallback` that is there. While the controls cannot
 * take focus the claim waits, and it is dropped as soon as the person focuses
 * or presses anything. Focus is never taken from somebody else's control.
 */
export class FocusReturnController implements ReactiveController {
  private pending: Pending | undefined;
  private stopWaiting: (() => void) | undefined;

  constructor(
    private readonly host: FocusReturnHost,
    private readonly options: FocusReturnOptions,
  ) {
    host.addController(this);
  }

  hostUpdate(): void {
    const active = this.host.shadowRoot?.activeElement;
    const key = active instanceof HTMLElement ? active.dataset.focusKey : undefined;
    if (key !== undefined) this.pending = this.claim(key);
  }

  hostUpdated(): void {
    const { pending } = this;
    if (!pending) return;
    if (this.settled(pending)) {
      this.release();
      return;
    }
    const same = this.find(pending.key);
    if (same) {
      this.release();
      same.focus({ preventScroll: true });
      return;
    }
    // Inert or not drawn: wait for the render that brings the controls back.
    if (!this.ready) {
      this.wait();
      return;
    }
    this.release();
    this.next(pending)?.focus();
  }

  hostDisconnected(): void {
    this.release();
  }

  /** Focuses a control by key, waiting for it if the host has not drawn it yet. */
  focus(key: string, options?: FocusOptions): void {
    if (!this.host.isConnected) return;
    const claim = this.claim(key);
    if (this.ready) {
      (this.find(key) ?? this.next(claim))?.focus(options);
      return;
    }
    this.pending = claim;
    this.wait();
  }

  private get ready(): boolean {
    return this.options.available?.() ?? this.controls().some((control) => !control.closest('[inert]'));
  }

  private next({ key, order }: Pending): HTMLElement | undefined {
    for (const candidate of this.options.fallback(key, order)) {
      const target = this.find(candidate);
      if (target) return target;
    }
    return undefined;
  }

  private claim(key: string): Pending {
    return { key, order: this.controls().map(({ dataset }) => dataset.focusKey!), from: this.host.ownerDocument.activeElement };
  }

  /** Whether somebody already holds focus: a live control in here, or anything outside. */
  private settled({ from }: Pending): boolean {
    const own = this.host.shadowRoot?.activeElement;
    // A control that was just disabled or made inert can still read as active until the browser next lays out.
    if (own) return !own.matches(':disabled') && !own.closest('[inert]');
    const { activeElement, body } = this.host.ownerDocument;
    return activeElement !== null && activeElement !== body && activeElement !== from;
  }

  private wait(): void {
    this.stopWaiting ??= whenPersonMoves(this.host.ownerDocument, () => this.release());
  }

  private release(): void {
    this.pending = undefined;
    this.stopWaiting?.();
    this.stopWaiting = undefined;
  }

  private controls(): HTMLElement[] {
    return [...(this.host.shadowRoot?.querySelectorAll<HTMLElement>('[data-focus-key]') ?? [])];
  }

  private find(key: string): HTMLElement | undefined {
    return this.controls().find((node) => node.dataset.focusKey === key && !node.matches(':disabled') && !node.closest('[inert]'));
  }
}
