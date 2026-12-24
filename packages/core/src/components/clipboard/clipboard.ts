import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './clipboard.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading text to copy' },
  streaming: {
    title: 'Text is still arriving',
    detail: 'Copy becomes available when the value is complete.',
  },
  empty: {
    title: 'Nothing to copy',
    detail: 'No text was provided for this field.',
    action: 'Provide a value',
  },
  error: {
    title: 'Could not show this copy field',
    detail: 'It arrived without a label, so the value cannot be identified safely.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the text received so far',
    detail: 'The connection dropped, so confirm this value before using it.',
    action: 'Reconnect',
  },
  ready: { title: 'Copy field' },
} as const satisfies SurfaceStateCopy;

/**
 * A labelled plain-text value with a host-owned copy action.
 *
 * Pressing the control only emits `aui-clipboard-copy-requested`. The host
 * performs the clipboard write, handles permission and failure, and returns
 * confirmation through `copied`. The component never writes to a system API.
 * Value is interpolated as inert text inside `code`; HTML and Markdown are not
 * parsed, and protocol objects are outside the contract.
 */
@customElement('aui-clipboard')
export class Clipboard extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Person-visible name for the value. */
  @property({ type: String }) accessor label = '';

  /** Plain text to display and return in a copy request. */
  @property({ type: String }) accessor value = '';

  /** Host-controlled confirmation that its most recent write succeeded. */
  @property({ type: Boolean, reflect: true }) accessor copied = false;

  /** Whether the copy request control is unavailable. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  protected override willUpdate(changed: PropertyValues<this>): void {
    // A success belongs to the value the host actually wrote. Preserve an
    // explicit value+confirmation update, but never carry an older success
    // into a replacement value or announce that replacement as copied.
    if (changed.has('value') && changed.get('value') !== undefined && !changed.has('copied')) {
      this.copied = false;
    }
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.label !== 'string' || typeof this.value !== 'string' || this.label.trim() === '') return 'error';
    if (supplied === 'ready' && this.value === '') return 'empty';
    return supplied;
  }

  private requestCopy(): void {
    if (this.disabled || this.value === '' || this.stateKind === 'loading' || this.stateKind === 'streaming') return;
    this.dispatchEvent(
      new CustomEvent('aui-clipboard-copy-requested', {
        detail: { value: this.value },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderNotice(kind: SurfaceState): TemplateResult | typeof nothing {
    if (kind !== 'loading' && kind !== 'streaming' && kind !== 'offline') return nothing;
    const copy = Clipboard.stateCopy[kind];
    return html`
      <span
        class="state state-notice"
        part="state"
        data-kind=${kind}
        aria-label=${`${copy.title}${copy.detail ? `. ${copy.detail}` : ''}`}
      >${stateMark(kind)}
        <span class="notice-title">${copy.title}</span>
        ${copy.detail ? html`<span class="notice-detail">${copy.detail}</span>` : nothing}
      </span>
    `;
  }

  private renderClipboard(kind: SurfaceState = 'ready'): TemplateResult {
    const temporarilyDisabled = kind === 'loading' || kind === 'streaming';
    const context = getLocaleContext(this);
    const copyLabel = formatMessage(context, 'clipboard.copy', 'Copy');
    const copiedLabel = formatMessage(context, 'clipboard.copied', 'Copied');
    const accessibleLabel = this.copied
      ? formatMessage(context, 'clipboard.copyAgain.label', 'Copy {label} again', { label: this.label })
      : formatMessage(context, 'clipboard.copy.label', 'Copy {label}', { label: this.label });
    const confirmation = this.copied
      ? formatMessage(context, 'clipboard.confirmation', '{label} copied', { label: this.label })
      : '';
    return html`
      <section class="root" part="root" aria-labelledby="clipboard-label" aria-busy=${kind === 'streaming' ? 'true' : nothing}>
        <div class="heading" part="heading">
          <span id="clipboard-label" class="label" part="label">${this.label}</span>
          ${this.renderNotice(kind)}
        </div>
        <div class="field" part="field">
          <pre class="value" part="value"><code>${this.value}</code></pre>
          <button
            class="copy"
            part="copy"
            type="button"
            ?disabled=${this.disabled || temporarilyDisabled}
            aria-label=${accessibleLabel}
            @click=${() => this.requestCopy()}
          >
            <span aria-hidden="true">${this.copied ? copiedLabel : copyLabel}</span>
          </button>
        </div>
        <span class="confirmation" part="confirmation" role="status" aria-live="polite" aria-atomic="true">${confirmation}</span>
      </section>
    `;
  }

  /**
   * The label, then the boxed value it names.
   *
   * This runs only when nothing has arrived yet — with any text at all the
   * component keeps the real field on screen and shows the compact notice
   * beside its label instead (`render` below). So what is missing here is the
   * whole field, and the placeholder is field-shaped: one line for the label
   * over one block for the bordered value-and-copy box.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderClipboard();
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (this.value !== '' && (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')) {
      return this.renderSurface(this.renderClipboard(kind));
    }
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

export const ClipboardEntry = defineComponent({
  name: 'Clipboard',
  tagName: 'aui-clipboard',
  description:
    'Show a labelled plain-text or code-like value and let a person request that the host copy it. ' +
    'The component never writes to the clipboard itself: the host handles permission and failure, then ' +
    'sets copied only after a successful write. Value renders as inert text, never HTML or Markdown. ' +
    'Loading and streaming retain the value but disable copying until it is settled; offline retains the ' +
    'last value with a warning. Do not put secrets in a declarative payload.',
  props: z.object({
    label: z.string().describe('Person-visible and accessible name for the value, e.g. "Install command".'),
    value: z.string().describe('Plain text to display and return to the host in a copy request.'),
    copied: z.boolean().optional().describe('Host confirmation that its most recent clipboard write succeeded.'),
    disabled: z.boolean().optional().describe('Whether a person cannot request that this value be copied.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Loading and streaming disable copying; offline retains the last value.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'value', kind: 'string' },
    { name: 'copied', kind: 'boolean' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    CopyRequested: {
      browserName: 'aui-clipboard-copy-requested',
      description: 'Ask the host to copy the plain-text value. This event does not confirm that a write succeeded.',
      detail: z.object({
        value: z.string().describe('The exact plain-text value the person asked the host to copy.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'heading', 'label', 'field', 'value', 'copy', 'confirmation', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Install command',
      value: 'pnpm add @ahling_dev/agent-ui-core',
      copied: false,
      disabled: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-clipboard
      label=${String(props.label ?? '')}
      value=${String(props.value ?? '')}
      ?copied=${props.copied === true}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-clipboard-copy-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-clipboard>
  `,
});

registerComponent(ClipboardEntry);
