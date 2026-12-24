import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { horizontalArrowStep } from '../../keyboard-navigation.js';
import styles from './suggested-actions.css?inline';

/**
 * A CHIP IS AN OFFER, NEVER A RECEIPT.
 *
 * Extracted from WagonWorks desktop's `HomeSuggestedActions.razor` (#1584):
 * the pressable follow-ups a reply carries, rendered as chips instead of dead
 * prose. Pressing one only REQUESTS — it reports the chosen suggestion's
 * `prompt` so the host can send it as the person's own next message through
 * the ordinary send path. This element never sends anything itself, never
 * calls a provider, and never claims an action has been taken. That is what
 * keeps it composing cleanly beside a consent surface (`aui-approval-card`)
 * rather than competing with it: nothing here can complete what a consent
 * gate exists to hold open.
 *
 * THE FALSE-PROMISE RULE. A suggestion for something the host cannot do is a
 * dead end wearing a button (`WorkspaceActionSet` in the source app, and its
 * own doc comment on `NearestShippedAction`). This element does not — cannot
 * — know the host's shipped-action list; that check belongs to whatever
 * composed `suggestions`, upstream of this component. What this element DOES
 * own is giving a declined ask its honest alternative shape: a suggestion
 * item carrying `alternativeFor` renders with a short "closest available"
 * prefix rather than looking identical to an ordinary suggestion, so a
 * refusal that hands back the nearest real capability reads as an offer, not
 * a signpost out of the product.
 *
 * NEVER A DISPLAYED INDEX. Every item carries its own opaque `key`; the
 * pressed event reports that key and the prompt, never a position in the
 * array, so a host can identify which suggestion was chosen even after the
 * list has reflowed.
 *
 * RESERVES ITS BOX. This strip sits directly under a reply that may still be
 * streaming. A row that pops into existence at full height the moment
 * suggestions land is the exact defect `reservesReadyBox` exists to prevent —
 * see the property for the full contract. `loading` and `streaming` both lay
 * out the same row `ready` will, with either a shimmer or the suggestions
 * already parsed; the empty case draws an invitation at the same minimum
 * height rather than collapsing to nothing, which is the failure mode the
 * original Razor component shipped (`@if (Suggestions is { Count: > 0 })`).
 */

const STATE_COPY = {
  loading: { title: 'Loading suggested next steps' },
  streaming: {
    title: 'More suggestions may still arrive',
    detail: 'What is already here can be pressed now.',
  },
  empty: {
    title: 'Nothing to suggest right now',
    detail: 'Nothing here is required — asking your own next question works just as well.',
    action: 'Ask a question',
  },
  error: {
    title: 'Could not show these suggestions',
    detail: 'One of them arrived without a usable label or prompt.',
    action: 'Ask again',
  },
  offline: {
    title: 'Suggestions paused',
    detail: 'The connection dropped, so pressing one cannot send yet.',
    action: 'Reconnect',
  },
  ready: { title: 'Suggested next steps' },
} as const satisfies SurfaceStateCopy;

/**
 * The cap the source grammar declares (`HomeSuggestedActionGrammar.
 * MaximumSuggestions`): three is the reference shape, four absorbs an
 * enthusiastic model without the strip becoming a second menu. The source
 * extractor DROPS items past this cap rather than refusing the whole block,
 * because it is protecting a chat answer already on screen from a malformed
 * tail. This element receives already-extracted, host-controlled data, so it
 * follows this catalog's own convention instead (`ChoiceRow.MAX_OPTIONS`):
 * a bound this far over is controlled data that arrived wrong, and the
 * catalog's answer to that is the `error` state, not silent truncation.
 */
export const MAX_SUGGESTED_ACTIONS = 4;

const MAX_LABEL_CHARS = 60;
const MAX_PROMPT_CHARS = 500;
const MAX_ALTERNATIVE_CHARS = 200;

/** One pressable next step. */
export type SuggestedActionItem = {
  /** Opaque host-owned identity, carried on the pressed event. Never an index. */
  readonly key: string;
  /** What the chip reads. At most six words in the source grammar's own voice rule. */
  readonly label: string;
  /** The full message to send, in the person's own voice, if this chip is pressed. */
  readonly prompt: string;
  /**
   * Present only when this suggestion is the honest nearest alternative to a
   * request the host just declined. Value is the declined request, in plain
   * words (`WorkspaceUnsupportedCapability.RequestPhrase` in the source app) —
   * shown so the chip reads as "closest thing to what you asked", not as an
   * ordinary suggestion indistinguishable from one nobody declined.
   */
  readonly alternativeFor?: string;
};

function isSuggestedActionItem(value: unknown): value is SuggestedActionItem {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Partial<SuggestedActionItem>;
  if (typeof item.key !== 'string' || item.key.trim() === '') return false;
  if (typeof item.label !== 'string') return false;
  const label = item.label.trim();
  if (label === '' || label.length > MAX_LABEL_CHARS) return false;
  if (typeof item.prompt !== 'string') return false;
  const prompt = item.prompt.trim();
  if (prompt === '' || prompt.length > MAX_PROMPT_CHARS) return false;
  if (item.alternativeFor !== undefined) {
    if (typeof item.alternativeFor !== 'string') return false;
    const alt = item.alternativeFor.trim();
    if (alt === '' || alt.length > MAX_ALTERNATIVE_CHARS) return false;
  }
  return true;
}

function validatedSuggestions(value: unknown): readonly SuggestedActionItem[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length > MAX_SUGGESTED_ACTIONS) return null;
  const seen = new Set<string>();
  for (const candidate of value) {
    if (!isSuggestedActionItem(candidate)) return null;
    if (seen.has(candidate.key)) return null;
    seen.add(candidate.key);
  }
  return value as SuggestedActionItem[];
}

/** What the pressed event reports. A request, never a receipt. */
export type SuggestedActionPressedDetail = {
  readonly key: string;
  readonly prompt: string;
  readonly alternativeFor?: string;
};

/**
 * The pressable follow-ups a reply carries.
 *
 * Pressing a chip only reports the suggestion's `prompt`; the host decides
 * whether and how to send it. This element never calls a provider, never
 * executes anything, and never claims a message has been sent.
 */
@customElement('aui-suggested-actions')
export class SuggestedActions extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Up to four pressable next steps. Empty or absent renders the invitation. */
  @property({ attribute: false }) accessor suggestions: readonly SuggestedActionItem[] = [];

  /**
   * True while an exchange is in flight, exactly as the composer is. A chip
   * that queued an invisible send behind a busy assistant would be the
   * double-submit defect wearing a friendlier face.
   */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /**
   * Whether this strip occupies the same box while its content is still
   * arriving as it will once `ready`.
   *
   * `true`, deliberately not the base default: this surface sits directly
   * under a reply that may still be streaming, so a strip that pops into
   * existence at full height the moment suggestions land drags every sibling
   * below it down the transcript at the exact moment a reader is reading it
   * (`docs/components/states.md`, "Reserved size"). `renderReady()` is
   * therefore safe to call with an empty `suggestions` array — it draws the
   * same invitation the `empty` state uses — which is what opting in requires.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * Promotes malformed controlled data to `error`, and a truly empty,
   * host-declared-ready list to `empty` — the framework's own answer to "an
   * empty state invites an action" (`assertStateCopy` enforces the `empty`
   * entry above has one). `loading` and `streaming` are left alone even when
   * nothing has arrived yet: that is expected mid-flight, not an empty
   * result, and `renderReady()` draws the same invitation either way.
   */
  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.disabled !== 'boolean') return 'error';
    const items = validatedSuggestions(this.suggestions);
    if (items === null) return 'error';
    if (items.length === 0) return supplied === 'ready' ? 'empty' : supplied;
    return supplied;
  }

  private get validItems(): readonly SuggestedActionItem[] {
    return validatedSuggestions(this.suggestions) ?? [];
  }

  private press(item: SuggestedActionItem): void {
    // Native disabled buttons already suppress trusted activation; kept here
    // too because a host or a test can dispatch a synthetic click directly,
    // and that must not bypass the same busy-assistant guard.
    if (this.disabled) return;
    const detail: SuggestedActionPressedDetail =
      item.alternativeFor === undefined
        ? { key: item.key, prompt: item.prompt }
        : { key: item.key, prompt: item.prompt, alternativeFor: item.alternativeFor };
    this.dispatchEvent(
      new CustomEvent('aui-suggested-action-pressed', { bubbles: true, composed: true, detail }),
    );
  }

  private onKeyDown(event: KeyboardEvent, index: number, count: number): void {
    const step = horizontalArrowStep(this, event.key);
    if (step === null || count === 0) return;
    event.preventDefault();
    const next = (index + step + count) % count;
    this.renderRoot.querySelectorAll<HTMLButtonElement>('.chip')[next]?.focus();
  }

  private renderChip(
    item: SuggestedActionItem,
    index: number,
    count: number,
    context: ReturnType<typeof getLocaleContext>,
  ): TemplateResult {
    const isAlternative = item.alternativeFor !== undefined;
    return html`
      <button
        type="button"
        class="chip"
        part=${isAlternative ? 'chip chip-alternative' : 'chip'}
        title=${item.prompt}
        ?disabled=${this.disabled}
        data-alternative=${isAlternative ? '' : nothing}
        @click=${() => this.press(item)}
        @keydown=${(event: KeyboardEvent) => this.onKeyDown(event, index, count)}
      >
        ${isAlternative
          ? html`<span class="alt-prefix" part="alt-prefix">${formatMessage(
              context,
              'suggestedActions.alternativePrefix',
              'Closest available',
            )}</span>`
          : nothing}
        <span class="chip-label">${item.label}</span>
      </button>
    `;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const items = this.validItems;
    return html`
      <div
        class="root"
        part="root"
        role="group"
        aria-label=${formatMessage(context, 'suggestedActions.groupLabel', 'Suggested next steps')}
      >
        <div class="row" part="row">
          ${items.length > 0
            ? repeat(
                items,
                (item) => item.key,
                (item, index) => this.renderChip(item, index, items.length, context),
              )
            : html`<span class="invite" part="invite">${formatMessage(
                context,
                'suggestedActions.invite',
                'Ask your own next question — nothing here is required',
              )}</span>`}
        </div>
      </div>
    `;
  }

  /** Translations for this element were published under `suggestedActions`, not its tag. */
  protected override get stateMessageKey(): string {
    return 'suggestedActions';
  }
}

export const SuggestedActionsEntry = defineComponent({
  name: 'SuggestedActions',
  tagName: 'aui-suggested-actions',
  description:
    'Offer up to four pressable next-message suggestions under a reply. Pressing one only REPORTS its ' +
    'prompt for the host to send as the person\'s own next message — this element never sends, executes, ' +
    'or completes anything itself. A suggestion whose "alternativeFor" is set is the honest nearest-shipped ' +
    'alternative to a request the host just declined, and renders with a distinguishing "closest available" ' +
    'prefix rather than looking identical to an ordinary suggestion. Reserves its box while streaming, so the ' +
    'strip never pops into existence at full height, and draws a real invitation rather than nothing when ' +
    'there is nothing to suggest.',
  whenToUse:
    'Offer a short list of things the person could naturally do or ask next, right after a reply. Include ' +
    'an "alternativeFor" suggestion whenever the reply just declined a request, so the refusal hands back a ' +
    'real next step instead of only a signpost out of the product.',
  doNotUse:
    'Do not suggest anything the host cannot genuinely do or answer — this element has no way to check that ' +
    'itself, so the caller composing "suggestions" owns the false-promise rule. Do not use it to execute or ' +
    'confirm an action: it only ever reports a prompt for the ordinary send path, never a decision or a ' +
    'completed operation.',
  alternatives: ['ChoiceRow', 'ActionCard'],
  props: z.object({
    suggestions: z
      .array(
        z.object({
          key: z.string().describe('Opaque host-owned identity, carried on the pressed event. Never an index.'),
          label: z.string().describe('What the chip reads, at most 60 characters.'),
          prompt: z.string().describe('The full message to send, in the person\'s own voice, if this chip is pressed.'),
          alternativeFor: z
            .string()
            .optional()
            .describe(
              'Present only when this is the honest nearest alternative to a declined request, named in ' +
                'plain words. Renders with a "closest available" prefix.',
            ),
        }),
      )
      .max(MAX_SUGGESTED_ACTIONS)
      .describe('Up to four pressable next-message suggestions. Empty or absent renders an invitation.'),
    disabled: z
      .boolean()
      .optional()
      .describe('Disable every chip while an exchange is in flight, exactly as the composer is.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'suggestions', kind: 'json' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Pressed: {
      browserName: 'aui-suggested-action-pressed',
      description:
        'Report which suggestion was pressed and its prompt, so the host can send it as the person\'s own ' +
        'next message. Never a decision, never a completed send.',
      detail: z.object({
        key: z.string().describe('The opaque key of the pressed suggestion.'),
        prompt: z.string().describe('The full message to send on the person\'s behalf.'),
        alternativeFor: z
          .string()
          .optional()
          .describe('Present when the pressed suggestion was a nearest-alternative to a declined request.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'row', 'chip', 'chip-alternative', 'alt-prefix', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      suggestions: [
        { key: 's-1', label: 'Summarize this thread', prompt: 'Summarize this thread for me.' },
        {
          key: 's-2',
          label: 'Schedule a new meeting',
          prompt: 'Schedule a new meeting with them instead.',
          alternativeFor: 'move or reschedule a meeting',
        },
      ],
      disabled: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-suggested-actions
      .suggestions=${(props.suggestions as SuggestedActionItem[]) ?? []}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-suggested-action-pressed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-suggested-actions>
  `,
});

registerComponent(SuggestedActionsEntry);
