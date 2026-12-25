import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { RovingTabindexController } from '../../controllers/roving-tabindex-controller.js';
import styles from './quick-prompt-chips.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading quick prompts' },
  streaming: {
    title: 'More quick prompts are still arriving',
    detail: 'Chips already shown can be pressed now.',
  },
  empty: {
    title: 'No quick prompts available',
    detail: 'No pack has offered a starting prompt for this workspace yet.',
    action: 'Ask what I can help with',
  },
  error: {
    title: 'Could not show quick prompts',
    detail: 'The chip list arrived without any usable prompts in it.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before these prompts loaded',
    detail: 'These are the last prompts received; pressing one is disabled until reconnected.',
    action: 'Reconnect',
  },
  ready: { title: 'Quick prompts' },
} as const satisfies SurfaceStateCopy;

const MAX_CHIPS = 24;
const MAX_STEPS_PER_CHIP = 12;
const MAX_CHIP_LABEL_LENGTH = 80;
const MAX_STEP_LABEL_LENGTH = 128;
const MAX_STEP_PROMPT_LENGTH = 2048;

/**
 * One turn of a chip's conversation: what a person would call it, and the
 * exact words sent on its behalf. Kept as a pair — never a bare string —
 * because collapsing them was the shipped defect (#2130, "Sort my intake"):
 * a chip's short label is not always a good thing to send verbatim, and a
 * side-channel override map keyed by label text broke the moment two chips
 * shared a label. Carrying the sent text beside its own step removes the
 * lookup entirely.
 */
const quickPromptStepSchema = z.object({
  label: limitedText()
    .trim()
    .min(1)
    .max(MAX_STEP_LABEL_LENGTH)
    .describe('What this step is called, for the host to show as the recipe advances. Never rendered on the chip itself.'),
  prompt: limitedText()
    .trim()
    .min(1)
    .max(MAX_STEP_PROMPT_LENGTH)
    .describe('The exact text sent to start or continue this step.'),
});

export type QuickPromptStep = z.infer<typeof quickPromptStepSchema>;

/**
 * One pressable chip. A single-prompt chip is exactly one step; a recipe
 * chip is its ordered steps, first-to-run first. The component draws no
 * distinction beyond that in its own markup — `steps.length > 1` is the
 * only fact that changes what is drawn (a step-count badge) — because
 * "chip" and "recipe entry point" are the same affordance from a person's
 * chair: press one thing, a conversation starts.
 */
const quickPromptChipSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .describe('Opaque host-owned identity for this chip, carried on the activated event. Never a displayed index.'),
  label: limitedText()
    .trim()
    .min(1)
    .max(MAX_CHIP_LABEL_LENGTH)
    .describe('The words a person reads on the chip, e.g. "Schedule a meeting".'),
  steps: z
    .array(quickPromptStepSchema)
    .min(1)
    .max(MAX_STEPS_PER_CHIP)
    .describe(
      'The ordered turns this chip starts. One step is a single prompt; more than one is a ' +
        'recipe the host drives step by step, sending the next prompt once the previous turn settles.',
    ),
});

export type QuickPromptChip = z.infer<typeof quickPromptChipSchema>;

function isQuickPromptStep(value: unknown): value is QuickPromptStep {
  if (typeof value !== 'object' || value === null) return false;
  const step = value as Partial<QuickPromptStep>;
  return (
    typeof step.label === 'string' &&
    step.label.trim() !== '' &&
    step.label.length <= MAX_STEP_LABEL_LENGTH &&
    typeof step.prompt === 'string' &&
    step.prompt.trim() !== '' &&
    step.prompt.length <= MAX_STEP_PROMPT_LENGTH
  );
}

function isQuickPromptChip(value: unknown): value is QuickPromptChip {
  if (typeof value !== 'object' || value === null) return false;
  const chip = value as Partial<QuickPromptChip>;
  return (
    typeof chip.key === 'string' &&
    chip.key.trim() !== '' &&
    typeof chip.label === 'string' &&
    chip.label.trim() !== '' &&
    chip.label.length <= MAX_CHIP_LABEL_LENGTH &&
    Array.isArray(chip.steps) &&
    chip.steps.length > 0 &&
    chip.steps.length <= MAX_STEPS_PER_CHIP &&
    chip.steps.every(isQuickPromptStep)
  );
}

/**
 * One-tap starting points for a conversation, drawn as a roving-focus toolbar
 * of pill chips with a self-contained "+N more" disclosure — the same
 * overflow idiom `aui-source-chips` already uses, rather than a second,
 * heavier menu composite: a chip a person can press right now needs no
 * open/dismiss lifecycle of its own.
 *
 * ### Why a toolbar, not a group
 *
 * `aui-source-chips` draws `role="group"`: its chips are references, each
 * independently reachable, and there is no meaningful "next" or "previous"
 * command among them. This row draws `role="toolbar"` with a single roving
 * tab stop instead, because its chips ARE commands — the WAI-ARIA toolbar
 * pattern for a row of buttons a person operates together. Tab enters the
 * row once; the arrow keys, Home and End move within it. Space and Enter
 * activate through the native `<button>`, never the roving move itself —
 * arrowing across four chips must not start four conversations, the same
 * rule `aui-choice-row` and `aui-menu` already keep for their own
 * composites.
 *
 * ### What pressing a chip does, and does not, do
 *
 * This element calls no provider, no Graph endpoint, no transport of any
 * kind (P1). Pressing a chip only reports which one and the ordered steps it
 * names; the host decides whether and how to start that conversation, one
 * prompt at a time for a recipe. Nothing here tracks which step a running
 * recipe has reached — once a chip is pressed, the conversation it started
 * lives in the transcript, not in this row.
 */
@customElement('aui-quick-prompt-chips')
export class QuickPromptChips extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The chips to offer, in the order they should be read. */
  @property({ type: Array }) accessor chips: readonly QuickPromptChip[] = [];

  /** What the row is, in a person's words. Names the toolbar for a screen reader. */
  @property({ type: String }) accessor label = '';

  /** How many chips to show before the rest collapse into "+N more". 0 shows all. */
  @property({ type: Number }) accessor max = 0;

  /** Makes every chip inert while the host is mediating an already-pressed chip. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Whether the collapsed chips have been revealed. Display-only, never reported. */
  @state() private accessor expanded = false;

  /** Where the single tab stop currently sits. Never set from outside. */
  @state() private accessor activeIndex = 0;

  /** Horizontal: this row owns Left/Right, and Up/Down belong to whatever contains it. */
  private readonly roving = new RovingTabindexController(this, { orientation: 'horizontal' });

  private get validatedChips(): readonly QuickPromptChip[] | null {
    if (!Array.isArray(this.chips) || this.chips.length > MAX_CHIPS) return null;
    const keys = new Set<string>();
    for (const chip of this.chips) {
      if (!isQuickPromptChip(chip) || keys.has(chip.key)) return null;
      keys.add(chip.key);
    }
    return this.chips;
  }

  /** How many chips are shown before the overflow control takes over. */
  private get limit(): number {
    const chips = this.validatedChips ?? [];
    return this.max > 0 ? this.max : chips.length;
  }

  private get hiddenCount(): number {
    const chips = this.validatedChips ?? [];
    return Math.max(chips.length - this.limit, 0);
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    const chips = this.validatedChips;
    if (chips === null) return 'error';
    if (typeof this.disabled !== 'boolean') return 'error';
    if (typeof this.max !== 'number' || !Number.isInteger(this.max) || this.max < 0) return 'error';
    return supplied === 'ready' && chips.length === 0 ? 'empty' : supplied;
  }

  /**
   * A chip that has already arrived is complete and pressable on its own —
   * the same reasoning `aui-source-chips` gives for keeping earlier chips
   * live while later ones are still streaming in. `loading`'s chips are last
   * render's spacer content (inert by the reserved-size wrapper); `offline`
   * disables presses because starting a fresh conversation the host cannot
   * currently relay is the one thing this row must not invite.
   */
  private get available(): boolean {
    const kind = this.stateKind;
    return (kind === 'ready' || kind === 'streaming') && !this.disabled;
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /** Every string this row owns — the five designed states and its own chrome — shares one camelCase namespace, not the kebab tag name. */
  protected override get stateMessageKey(): string {
    return 'quickPromptChips';
  }

  /** The one bar per placeholder chip, the same idiom `aui-source-chips` uses. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"
      ><span class="sk-line"></span
      ><span class="sk-line"></span
      ><span class="sk-line"></span
    ></span>`;
  }

  private activate(chip: QuickPromptChip): void {
    if (!this.available) return;
    this.dispatchEvent(
      new CustomEvent('aui-quick-prompt-activated', {
        detail: {
          key: chip.key,
          label: chip.label,
          steps: chip.steps.map((step) => ({ label: step.label, prompt: step.prompt })),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private focusMember(index: number): void {
    this.renderRoot.querySelectorAll<HTMLButtonElement>('.chip, .overflow')[index]?.focus();
  }

  private moveTo(index: number): void {
    this.focusMember(index);
    this.activeIndex = index;
  }

  private onKeyDown(event: KeyboardEvent, memberCount: number): void {
    const from = this.roving.clamp(this.activeIndex, memberCount);
    const next = this.roving.targetFor(event, from, memberCount);
    if (next === null) return;
    this.moveTo(next);
  }

  private renderChip(chip: QuickPromptChip, isTabStop: boolean, context: ReturnType<typeof getLocaleContext>): TemplateResult {
    const available = this.available;
    return html`
      <button
        type="button"
        class="chip"
        part="chip"
        tabindex=${isTabStop ? 0 : -1}
        aria-disabled=${available ? nothing : 'true'}
        @click=${() => this.activate(chip)}
      >
        <span class="chip-label">${chip.label}</span>
        ${chip.steps.length > 1
          ? html`<span class="chip-steps" part="chip-steps"
              >${formatMessage(context, 'quickPromptChips.steps', '{count} steps', { count: chip.steps.length })}</span
            >`
          : nothing}
      </button>
    `;
  }

  private renderOverflow(hidden: number, isTabStop: boolean, context: ReturnType<typeof getLocaleContext>): TemplateResult | typeof nothing {
    if (hidden === 0) return nothing;
    return html`
      <button
        type="button"
        class="overflow"
        part="overflow"
        tabindex=${isTabStop ? 0 : -1}
        aria-expanded=${String(this.expanded)}
        aria-controls="quick-prompt-chips"
        @click=${() => {
          this.expanded = !this.expanded;
        }}
      >
        ${this.expanded
          ? formatMessage(context, 'quickPromptChips.showFewer', 'Show fewer')
          : formatMessage(context, 'quickPromptChips.more', '+{count} more', { count: hidden })}
      </button>
    `;
  }

  protected override renderReady(): TemplateResult {
    const chips = this.validatedChips ?? [];
    const hidden = this.hiddenCount;
    const visible = this.expanded ? chips : chips.slice(0, this.limit);
    const memberCount = visible.length + (hidden > 0 ? 1 : 0);
    const tabStop = this.roving.clamp(this.activeIndex, memberCount);
    const context = getLocaleContext(this);
    const defaultLabel = formatMessage(context, 'quickPromptChips.label', 'Quick prompts');

    return html`
      <div class="root" part="root">
        <span class="label" part="label" id="quick-prompt-label" ?hidden=${!this.label}>${this.label}</span>
        <div
          class="chips"
          part="chips"
          id="quick-prompt-chips"
          role="toolbar"
          aria-orientation="horizontal"
          aria-labelledby=${this.label ? 'quick-prompt-label' : nothing}
          aria-label=${this.label ? nothing : defaultLabel}
          @keydown=${(event: KeyboardEvent) => this.onKeyDown(event, memberCount)}
        >
          ${visible.map((chip, index) => this.renderChip(chip, index === tabStop, context))}
          ${this.renderOverflow(hidden, visible.length === tabStop, context)}
        </div>
      </div>
    `;
  }
}

export const QuickPromptChipsEntry = defineComponent({
  name: 'QuickPromptChips',
  tagName: 'aui-quick-prompt-chips',
  description:
    'Offer one-tap starting points for a conversation as a row of pill chips. Each chip names ' +
    'either a single prompt or the entry point to an ordered recipe of several — set "steps" to ' +
    'one entry for a plain chip, or several for a recipe the host drives one prompt at a time. ' +
    'Set max to keep a long row to one line; the rest collapse into "+N more". Activating a chip ' +
    'reports its key, label and ordered steps and starts nothing itself — the host decides ' +
    'whether, and how, to begin that conversation.',
  props: z.object({
    chips: z
      .array(quickPromptChipSchema)
      .max(MAX_CHIPS)
      .superRefine((chips, context) => {
        const keys = new Set<string>();
        for (const [index, chip] of chips.entries()) {
          if (keys.has(chip.key)) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: [index, 'key'],
              message: 'Chip keys must be unique.',
            });
          }
          keys.add(chip.key);
        }
      })
      .describe('The chips to offer, in the order they should be read. At most 24, with unique keys.'),
    label: z
      .string()
      .optional()
      .describe('What the row is, in a person\'s words, e.g. "Quick prompts". Names it for a screen reader.'),
    max: wholeNumber()
      .nonnegative()
      .optional()
      .describe('How many chips to show before the rest collapse into "+N more". Omit to show all.'),
    disabled: z
      .boolean()
      .optional()
      .describe('Make every chip inert while the host is mediating an already-pressed chip.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the chips can be shown.'),
  }),
  elementProperties: [
    { name: 'chips', kind: 'json' },
    { name: 'label', kind: 'string' },
    { name: 'max', kind: 'number' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Activated: {
      browserName: 'aui-quick-prompt-activated',
      description:
        'Report which chip was pressed and its ordered steps. This is a request, never an ' +
        'action: no prompt is sent and no conversation starts until the host does so.',
      detail: z.object({
        key: z.string().describe('The opaque host-owned key of the chip that was pressed.'),
        label: z.string().describe('The label shown on the chip that was pressed.'),
        steps: z
          .array(quickPromptStepSchema)
          .describe('The ordered steps to run, first to last. A single-prompt chip reports exactly one.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'chips', 'chip', 'chip-steps', 'overflow', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Quick prompts',
      max: 3,
      chips: [
        {
          key: 'create-a-project',
          label: 'Create a project',
          steps: [{ label: 'Set up the project', prompt: 'Create a project with milestones, owners and a target date.' }],
        },
        {
          key: 'schedule-a-meeting',
          label: 'Schedule a meeting',
          steps: [{ label: 'Schedule the meeting', prompt: 'Schedule a meeting with the right people and an agenda.' }],
        },
        {
          key: 'complete-client-month-end',
          label: 'Complete a client month-end',
          steps: [
            { label: 'Set up the close', prompt: 'Create a project for the client month-end close with owners, source deadlines, review gates, and a final delivery date.' },
            { label: 'Prepare the workpapers', prompt: 'Prepare a spreadsheet that reconciles the client\'s accounts and identifies exceptions needing reviewer attention.' },
            { label: 'Draft the client summary', prompt: 'Draft an email summarizing completed work, open questions, and the client\'s next required actions.' },
          ],
        },
        {
          key: 'prepare-a-list',
          label: 'Prepare a list',
          steps: [{ label: 'Prepare the list', prompt: 'Prepare a list of open items that need a decision this week.' }],
        },
      ],
      disabled: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-quick-prompt-chips
      .chips=${(props.chips as QuickPromptChip[]) ?? []}
      label=${String(props.label ?? '')}
      max=${Number(props.max ?? 0)}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-quick-prompt-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-quick-prompt-chips>
  `,
});

registerComponent(QuickPromptChipsEntry);
