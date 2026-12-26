import type { ReactiveController } from 'lit';
import { horizontalArrowStep } from '../keyboard-navigation.js';
import { FocusReturnController, type FocusReturnHost } from './focus-return-controller.js';

export type RadioChoice = { readonly value: string; readonly disabled?: boolean | undefined };

export interface RadioChoiceOptions {
  readonly choices: () => readonly RadioChoice[];
  readonly value: () => string;
  /** False while the host is mediating, or while the set is not ready to answer. */
  readonly interactive: () => boolean;
  readonly request: (value: string) => void;
}

/**
 * One host-controlled answer drawn as `role="radio"` buttons.
 *
 * The buttons carry their value in `data-focus-key`. Arrow keys move and ask, as a
 * native radio group does; nothing is chosen until the host changes the value.
 */
export class RadioChoiceController implements ReactiveController {
  /** The radio that has focus. It keeps the tab stop until focus leaves. */
  private focused: string | undefined;
  /**
   * The last value asked for, until the host shows it. Without it, pressing the
   * current answer to take back an unanswered request would say nothing.
   */
  private asked: string | undefined;
  private readonly focusReturn: FocusReturnController;

  constructor(
    private readonly host: FocusReturnHost,
    private readonly options: RadioChoiceOptions,
  ) {
    this.focusReturn = new FocusReturnController(host, {
      available: () => this.radios().some((radio) => !radio.closest('[inert]')),
      fallback: () => (this.tabStop === undefined ? [] : [this.tabStop]),
    });
    host.addController(this);
  }

  hostUpdate(): void {
    if (this.asked === this.options.value()) this.asked = undefined;
  }

  /** The one value whose radio Tab reaches. */
  get tabStop(): string | undefined {
    const choices = this.options.choices();
    const value = this.options.value();
    return (
      choices.find((choice) => choice.value === this.focused) ??
      choices.find((choice) => choice.value === value && choice.disabled !== true) ??
      choices.find((choice) => choice.disabled !== true) ??
      choices[0]
    )?.value;
  }

  focus(options?: FocusOptions): void {
    this.focusReturn.focus(this.tabStop ?? '', options);
  }

  choose(choice: RadioChoice): void {
    if (!this.options.interactive() || choice.disabled === true) return;
    const current = choice.value === this.options.value();
    if (current && this.asked === undefined) return;
    this.asked = current ? undefined : choice.value;
    this.options.request(choice.value);
  }

  readonly onFocus = (event: FocusEvent): void => {
    this.focused = (event.currentTarget as HTMLElement).dataset.focusKey;
    this.host.requestUpdate();
  };

  readonly onBlur = (): void => {
    this.focused = undefined;
    this.host.requestUpdate();
  };

  readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey || !this.options.interactive()) return;
    // A held Enter presses a button over and over. One press is one request.
    if (event.key === 'Enter' && event.repeat) {
      event.preventDefault();
      return;
    }
    const from = (event.currentTarget as HTMLElement).dataset.focusKey;
    const next = this.target(event.key, from);
    if (!next) return;
    event.preventDefault();
    if (event.repeat || next.value === from) return;
    this.radios().find((radio) => radio.dataset.focusKey === next.value)?.focus();
    this.choose(next);
  };

  private target(key: string, from: string | undefined): RadioChoice | undefined {
    const choices = this.options.choices();
    const open = choices.filter((choice) => choice.disabled !== true);
    if (key === 'Home') return open[0];
    if (key === 'End') return open.at(-1);
    const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : horizontalArrowStep(this.host, key);
    if (step === null) return undefined;
    const start = choices.findIndex((choice) => choice.value === from);
    for (let hop = 1; hop <= choices.length; hop++) {
      const choice = choices[(start + step * hop + choices.length * 2) % choices.length];
      if (choice && choice.disabled !== true) return choice;
    }
    return undefined;
  }

  private radios(): HTMLElement[] {
    return [...(this.host.shadowRoot?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
  }
}
