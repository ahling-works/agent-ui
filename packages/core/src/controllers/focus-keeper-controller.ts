import type { ReactiveController, ReactiveControllerHost } from 'lit';

export type FocusKeeperHost = ReactiveControllerHost & HTMLElement;

export interface FocusKeeperOptions {
  /** The control that carries `key` right now, if it is drawn. */
  readonly find: (key: string) => HTMLElement | undefined;
  /** Where focus goes when `key` is gone. `order` is the keys as last drawn. */
  readonly fallback: (key: string, order: readonly string[]) => string | undefined;
}

/**
 * Keeps keyboard focus inside a set of keyed controls across a re-render.
 *
 * A host that removes the focused item, or passes through `loading` on the way
 * to a new answer, takes the focused control out of the page. The browser then
 * drops focus on `<body>` and a keyboard user starts again from the top.
 *
 * Focus is only given back while nobody else has it. If the person focuses or
 * presses anything else during the gap, the claim is dropped.
 *
 * Each control carries its key in `data-key`.
 */
export class FocusKeeperController implements ReactiveController {
  private held: string | undefined;
  private order: readonly string[] = [];
  private watch: AbortController | undefined;

  constructor(
    private readonly host: FocusKeeperHost,
    private readonly options: FocusKeeperOptions,
  ) {
    host.addController(this);
  }

  /** Focus `key` now, or once it is drawn if the host has not rendered it yet. */
  focus(key: string | undefined, options?: FocusOptions): void {
    if (!this.host.isConnected) return;
    const target = key === undefined ? undefined : this.reachable(key);
    if (target) {
      target.focus(options);
      return;
    }
    this.hold(key ?? '');
  }

  hostUpdate(): void {
    const active = this.host.shadowRoot?.activeElement;
    const key = active instanceof HTMLElement ? active.dataset.key : undefined;
    if (key === undefined) return;
    this.held = key;
    this.order = [...this.host.shadowRoot!.querySelectorAll<HTMLElement>('[data-key]')].map((control) => control.dataset.key!);
  }

  hostUpdated(): void {
    if (this.held === undefined) return;
    if (this.host.shadowRoot?.activeElement || this.focusIsElsewhere()) {
      this.release();
      return;
    }
    const target = this.reachable(this.held) ?? this.fallbackTarget(this.held);
    if (!target) {
      this.hold(this.held);
      return;
    }
    this.release();
    target.focus({ preventScroll: true });
  }

  hostDisconnected(): void {
    this.release();
  }

  private fallbackTarget(key: string): HTMLElement | undefined {
    const next = this.options.fallback(key, this.order);
    return next === undefined ? undefined : this.reachable(next);
  }

  /** Under `loading` the last content is kept as an inert spacer, which cannot take focus. */
  private reachable(key: string): HTMLElement | undefined {
    const control = this.options.find(key);
    return control?.closest('[inert]') ? undefined : control;
  }

  private focusIsElsewhere(): boolean {
    const { activeElement, body } = this.host.ownerDocument;
    return activeElement !== null && activeElement !== body && activeElement !== this.host;
  }

  /** Wait for a control to come back, giving up as soon as the person moves on. */
  private hold(key: string): void {
    this.held = key;
    if (this.watch) return;
    this.watch = new AbortController();
    const { signal } = this.watch;
    const moveOn = () => this.release();
    for (const type of ['focusin', 'pointerdown', 'keydown'] as const) {
      this.host.ownerDocument.addEventListener(type, moveOn, { capture: true, signal });
    }
  }

  private release(): void {
    this.held = undefined;
    this.order = [];
    this.watch?.abort();
    this.watch = undefined;
  }
}
