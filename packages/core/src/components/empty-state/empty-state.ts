import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './empty-state.css?inline';

const TEXT_LIMITS = {
  title: 200,
  detail: 2_000,
  actionLabel: 120,
} as const;

function isBoundedText(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength;
}

function isBoundedNonBlankText(value: unknown, maxLength: number): value is string {
  return isBoundedText(value, maxLength) && value.trim() !== '';
}

const STATE_COPY = {
  loading: { title: 'Working out what is here' },
  streaming: {
    title: 'Still counting what is here',
    detail: 'The final tally arrives once every source has reported.',
  },
  empty: {
    title: 'Nothing to describe',
    detail: 'This surface was given no subject to report on.',
    action: 'Name what should appear here',
  },
  error: {
    title: 'Could not describe what is missing',
    detail: 'It arrived without a title, so there is nothing to name.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while checking what is here',
    detail: 'What you see may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Empty state' },
} as const satisfies SurfaceStateCopy;

/**
 * What a surface says when it has nothing to show yet.
 *
 * ### The copy is the component
 *
 * Measured 2026-08-18 in `wagonworks-installer`: 16 Razor files hand-rolling
 * "nothing yet" markup, sharing exactly one CSS class between them. Every one
 * of them re-decided the wording, and the wording is where empty states are
 * lost: "No data", "Nothing to see here", "Sorry, we couldn't find anything"
 * each tell a person that a screen is blank without telling them whether that
 * is normal, whether they did something wrong, or what to do next.
 *
 * So this component takes three fields and enforces the house voice on them
 * by shape: `title` names what is absent, `detail` says why that is expected,
 * and `actionLabel` names the one thing to do about it. No apology, and never
 * a joke — a blank screen is not a good moment to be charming.
 *
 * The same rules `states.ts` enforces on the five designed states apply to
 * this visible copy; they are simply not machine-checkable here, because the
 * words come from the caller rather than from a static field.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-empty-state')
export class EmptyState extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /**
   * What is absent, in a person's words.
   *
   * Deliberately named `title`, shadowing `HTMLElement.title`. The catalog
   * prop, the Lit property and the attribute are one name across every
   * consumer — generated bindings included — and renaming the element property
   * alone would split them. The cost is a native tooltip carrying the same
   * words as the visible title, which is redundant rather than wrong.
   */
  @property({ type: String }) accessor title = '';

  /** One line saying why nothing is here, when the title is not enough. */
  @property({ type: String }) accessor detail = '';

  /** The words on the one control that changes this, if there is one. */
  @property({ type: String, attribute: 'action-label' }) accessor actionLabel = '';

  /** Whether the optional action is unavailable to interaction. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /**
   * An empty state with nothing to say is the failure it exists to prevent.
   *
   * A blank frame where a title should be is exactly the "nothing here, no
   * explanation" screen this component was built to end, so an absent title
   * resolves to the error state rather than rendering a decorative box.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    return isBoundedNonBlankText(this.title, TEXT_LIMITS.title) &&
      isBoundedText(this.detail, TEXT_LIMITS.detail) &&
      (this.actionLabel === '' ||
        isBoundedNonBlankText(this.actionLabel, TEXT_LIMITS.actionLabel)) &&
      typeof this.disabled === 'boolean'
      ? 'ready'
      : 'error';
  }

  /** The shape of its own title and detail lines. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-line"></span>`;
  }

  // `keepsContentWhenOffline` is intentionally left at SurfaceElement's
  // default (`false`): this component renders through the base `render()`
  // path unmodified, so that getter is live, not dead code. The offline copy
  // ("Lost contact while checking what is here") is already an absence-shaped
  // message on its own; stacking the ready "nothing here" title above it
  // would read as redundant rather than more honest, so the offline state
  // stays notice-only here.

  /**
   * Its box is the title/detail/action stack, which does not change shape
   * once it arrives, so the arrival states keep that box instead of a state
   * block of their own (`docs/components/states.md`, "Reserved size").
   * `renderReady()` is already honest with blank props: an empty
   * `title`/`detail` render as empty spans and the action is simply absent
   * when `actionLabel` is empty.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  private activateAction(actionLabel: string): void {
    if (this.disabled || this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-empty-state-action-activated', {
        detail: { actionLabel },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected override renderReady(): TemplateResult {
    // The action is omitted from the DOM rather than hidden. A `[hidden]`
    // button is still a button to every focusable-element query, and one with
    // no label is a control a keyboard user can reach and cannot identify.
    return html`
      <div class="root" part="root">
        <span class="title" part="title">${this.title}</span>
        ${this.detail ? html`<span class="detail" part="detail">${this.detail}</span>` : nothing}
        ${this.actionLabel
          ? html`<button
              class="action"
              part="action"
              type="button"
              ?disabled=${this.disabled}
              aria-busy=${this.stateKind === 'streaming' ? 'true' : nothing}
              @click=${() => this.activateAction(this.actionLabel)}
            >
              ${this.actionLabel}
            </button>`
          : nothing}
      </div>
    `;
  }
}

export const EmptyStateEntry = defineComponent({
  name: 'EmptyState',
  tagName: 'aui-empty-state',
  description:
    'Say what a surface would show, when it has nothing to show yet. Name the absent thing in ' +
    'the title ("No documents in this workspace yet"), say in the detail why that is expected, ' +
    'and give actionLabel the one thing a person can do about it. Never apologise, never write ' +
    '"nothing to see here", and never use it for a failure — something that broke is the error ' +
    'state, which says what failed and offers a retry.',
  props: z.object({
    title: limitedText()
      .trim()
      .min(1)
      .max(TEXT_LIMITS.title)
      .describe('What is absent, in a person"s words, e.g. "No documents in this workspace yet".'),
    detail: limitedText()
      .max(TEXT_LIMITS.detail)
      .optional()
      .describe('One line saying why nothing is here, when the title alone is not enough.'),
    actionLabel: limitedText()
      .trim()
      .min(1)
      .max(TEXT_LIMITS.actionLabel)
      .optional()
      .describe(
        'The words on the one control that changes this, e.g. "Add a document". Omit it when ' +
          'there is genuinely nothing a person can do from here.',
      ),
    disabled: z
      .boolean()
      .optional()
      .describe('Whether the optional action is unavailable to interaction. Defaults to false.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to show the message itself.'),
  }),
  elementProperties: [
    { name: 'title', kind: 'string' },
    { name: 'detail', kind: 'string' },
    { name: 'actionLabel', kind: 'string' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ActionActivated: {
      browserName: 'aui-empty-state-action-activated',
      description: 'Report that a person took up the invitation this empty state offered.',
      detail: z.object({
        actionLabel: limitedText()
          .max(TEXT_LIMITS.actionLabel)
          .describe('The label of the control that was pressed.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'title', 'detail', 'action', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      title: 'No documents in this workspace yet',
      detail: 'Documents you add appear here, newest first.',
      actionLabel: 'Add a document',
      disabled: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-empty-state
      title=${String(props.title ?? '')}
      detail=${String(props.detail ?? '')}
      action-label=${String(props.actionLabel ?? '')}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-empty-state-action-activated=${(event: Event) =>
        dispatch?.((event as CustomEvent).detail)}
    ></aui-empty-state>
  `,
});

registerComponent(EmptyStateEntry);
