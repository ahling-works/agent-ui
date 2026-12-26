import type { ReactiveController, ReactiveControllerHost } from 'lit';

type FocusReturnHost = ReactiveControllerHost & HTMLElement;

type Pending = {
  readonly key: string;
  /** What held focus when the key was recorded. Focus anywhere else since then is the person's own choice. */
  readonly from: Element | null;
};

/**
 * Keeps keyboard focus inside a surface when a render removes, disables or
 * hides the control that held it.
 *
 * Controls opt in with `data-focus-key`. A control that is still there after
 * the render is refocused only if it lost focus; one that is gone hands focus
 * to the first key from `fallback` that is. Focus is never taken back from a control the
 * person has since moved to, and nothing is announced or stored.
 */
export class FocusReturnController implements ReactiveController {
  private pending: Pending | undefined;

  constructor(
    private readonly host: FocusReturnHost,
    private readonly options: {
      /** Whether the surface's controls can take focus right now. */
      readonly available: () => boolean;
      /** Where focus goes when the control named by `key` is gone, best first. */
      readonly fallback: (key: string) => readonly string[];
    },
  ) {
    host.addController(this);
  }

  hostUpdate(): void {
    const active = this.host.shadowRoot?.activeElement;
    const key = active instanceof HTMLElement ? active.dataset.focusKey : undefined;
    if (key !== undefined) this.pending = { key, from: this.host.ownerDocument.activeElement };
  }

  hostUpdated(): void {
    const { pending } = this;
    if (!pending) return;
    const { activeElement, body } = this.host.ownerDocument;
    const own = this.host.shadowRoot?.activeElement;
    if (activeElement !== null && activeElement !== body && activeElement !== pending.from) {
      this.pending = undefined;
      return;
    }
    // Inert or not drawn: wait for the render that brings the controls back.
    if (!this.options.available()) return;
    this.pending = undefined;
    if (own instanceof HTMLElement && own.dataset.focusKey === pending.key) return;
    for (const key of [pending.key, ...this.options.fallback(pending.key)]) {
      const target = this.find(key);
      if (!target) continue;
      target.focus();
      return;
    }
  }

  hostDisconnected(): void {
    this.pending = undefined;
  }

  /** Focuses a control by key, waiting for the first render if it has not happened yet. */
  focus(key: string): void {
    if (!this.host.isConnected) return;
    const target = this.options.available() ? this.find(key) : undefined;
    if (target) {
      target.focus();
      return;
    }
    this.pending = { key, from: this.host.ownerDocument.activeElement };
  }

  private find(key: string): HTMLElement | undefined {
    const all = this.host.shadowRoot?.querySelectorAll<HTMLElement>('[data-focus-key]') ?? [];
    return [...all].find((node) => node.dataset.focusKey === key && !node.matches(':disabled'));
  }
}
