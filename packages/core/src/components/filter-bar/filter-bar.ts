import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { horizontalArrowStep } from '../../keyboard-navigation.js';
import styles from './filter-bar.css?inline';

const STATE_COPY = {
  loading: { title: 'Working out which filters apply' },
  streaming: {
    title: 'The counts are still settling',
    detail: 'They stop moving once every source has reported.',
  },
  empty: {
    title: 'Nothing to filter by',
    detail: 'This bar arrived with no filters in it.',
    action: 'Name the filters this list offers',
  },
  error: {
    title: 'Could not show these filters',
    detail: 'They arrived in a shape this bar cannot read.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while counting',
    detail: 'The filters still work; their counts may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Filters' },
} as const satisfies SurfaceStateCopy;

/**
 * The tones a filter can carry — the same roles StatusPill uses, named the
 * same way, because a queue coloured "warning" in one screen and "amber" in
 * the next is two vocabularies for one idea.
 */
export const FILTER_TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const;

export type FilterTone = (typeof FILTER_TONES)[number];

export const MAX_FILTER_OPTIONS = 100;

const TEXT_LIMITS = {
  id: 200,
  label: 200,
} as const;

const optionSchema = z.object({
  id: limitedText()
    .trim()
    .min(1)
    .max(TEXT_LIMITS.id)
    .describe('The value reported when this filter is picked.'),
  label: limitedText()
    .trim()
    .min(1)
    .max(TEXT_LIMITS.label)
    .describe('The words a person reads. The label carries the meaning; the tone only tints it.'),
  count: wholeNumber()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
    .optional()
    .describe(
      'How many rows are behind this filter. Pass 0 when the answer is zero — it is drawn as ' +
        '"0". Omit the field only when nothing counted, which is a different fact.',
    ),
  tone: z
    .enum(FILTER_TONES)
    .optional()
    .describe(
      'A colour role for the dot beside the label, e.g. "warning" for a queue needing a look. ' +
        'Omit it and no dot is drawn.',
    ),
});

/** One filter: what it reports, what it says, and how much is behind it. */
export type FilterOption = z.infer<typeof optionSchema>;

function isBoundedNonBlankText(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength;
}

function isFilterOption(value: unknown): value is FilterOption {
  if (value === null || typeof value !== 'object') return false;
  const option = value as Partial<FilterOption>;
  return (
    isBoundedNonBlankText(option.id, TEXT_LIMITS.id) &&
    isBoundedNonBlankText(option.label, TEXT_LIMITS.label) &&
    (option.count === undefined ||
      (Number.isSafeInteger(option.count) && (option.count as number) >= 0)) &&
    (option.tone === undefined || FILTER_TONES.includes(option.tone))
  );
}

/**
 * One choice among a few, narrowing the list beneath it.
 *
 * ### It is a radiogroup, not tabs
 *
 * Measured 2026-08-18 in `wagonworks-installer`: five hand-rolled filter bars,
 * and every one of them had already reached the same conclusion —
 * `TrailsListView`, `IntakeReviewView` and `ConnectorsTriageInbox` each open
 * with `role="radiogroup"`, and `TrailsListView`'s comment says why
 * ("the pills are one choice among several, and that is the role that tells an
 * assistive technology so"). Tabs would promise panels that swap; these pills
 * narrow one list that stays where it is.
 *
 * So it is a WAI-ARIA composite widget: ONE tab stop, not one per filter. Tab
 * enters the bar, arrows move within it, and `tabStopIndex` below is what
 * guarantees exactly one option carries `tabindex="0"` — the shape
 * `tools/guards/a11y-harness.ts#isRovingCompositeMember` requires before it
 * will permit a negative tabindex at all. Zero tab stops would strand the
 * whole bar; more than one is not roving.
 *
 * Arrowing also picks, matching `aui-radio-group` and the APG: this is the
 * native radio behaviour a screen-reader user already has in their fingers,
 * and a bar that moved focus silently would be the odd one out on their own
 * machine.
 *
 * ### A count of zero is drawn
 *
 * `count === 0` renders as `0`. It is the one number a `count &&` test drops,
 * and dropping it makes an empty filter look identical to a filter that never
 * counted — the same lie `aui-honest-state` exists to prevent, one component
 * over. A filter with genuinely no count omits the field; that is a different
 * fact and it draws nothing.
 *
 * **This captures a preference; it is NOT an approval gate** — see
 * `aui-action-card` and this repo's issue #18. Takes data and tokens only —
 * no transport, no host handle, no protocol vocabulary (P1).
 */
@customElement('aui-filter-bar')
export class FilterBar extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The filters to offer, in the order they should be read. */
  @property({ type: Array }) accessor options: readonly FilterOption[] = [];

  /** The id of the filter currently narrowing the list. */
  @property({ type: String }) accessor selected = '';

  /** What this bar filters, read as the group's accessible name. */
  @property({ type: String }) accessor label = 'Filters';

  /** Whether the counts are shown beside the labels. */
  @property({ type: Boolean, attribute: 'show-counts' }) accessor showCounts = true;

  /** Whether every filter is unavailable to interaction. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /**
   * A bar with nothing to filter by is the `empty` state.
   *
   * An empty `role="radiogroup"` is a composite widget owning no radios: a
   * real ARIA violation, and on screen a row of nothing where a control
   * belongs. The designed empty state says so in words instead.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    if (
      !Array.isArray(this.options) ||
      this.options.length > MAX_FILTER_OPTIONS ||
      !this.options.every(isFilterOption) ||
      new Set(this.options.map((option) => option.id)).size !== this.options.length ||
      typeof this.selected !== 'string' ||
      this.selected.length > TEXT_LIMITS.id ||
      !isBoundedNonBlankText(this.label, TEXT_LIMITS.label) ||
      typeof this.showCounts !== 'boolean' ||
      typeof this.disabled !== 'boolean'
    ) return 'error';
    return kind === 'ready' && this.options.length === 0 ? 'empty' : kind;
  }

  /**
   * The one option holding the bar's single tab stop.
   *
   * The selected filter, or the first one when `selected` matches nothing —
   * which happens legitimately before a person has picked, and after a filter
   * is removed from under them. Falling back to 0 is what keeps the count of
   * tab stops at exactly one in every case; a bar Tab could not reach is the
   * defect a roving index introduces, and it is worse than the fifteen tab
   * stops it replaced.
   */
  private get tabStopIndex(): number {
    if (this.disabled) return -1;
    const picked = this.options.findIndex((option) => option.id === this.selected);
    return picked >= 0 ? picked : 0;
  }

  private choose(option: FilterOption): void {
    // Re-picking the current filter reports nothing. The event's whole job is
    // to make a consumer re-query, and re-querying for a filter that did not
    // change is work nobody asked for.
    //
    // Nor while the bar is still arriving: `reservesReadyBox` keeps the real
    // pills in the tree and focusable under `streaming`, and a pick made
    // while the counts are "still settling" is dropped the same way a
    // disabled bar's is.
    if (this.disabled || this.stateKind !== 'ready' || option.id === this.selected) return;
    this.dispatchEvent(
      new CustomEvent('aui-filter-selected', {
        detail: { id: option.id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** The next index in `step`'s direction, wrapping at both ends. */
  private wrap(from: number, step: number): number {
    const count = this.options.length;
    return (from + step + count) % count;
  }

  private moveTo(index: number): void {
    const option = this.options[index];
    if (!option) return;
    this.choose(option);
    // `this.renderRoot`, never `document` — the controls live inside this
    // component's shadow root, and a document-wide query would either find
    // nothing or find another instance's.
    const pills = [...this.renderRoot.querySelectorAll<HTMLButtonElement>('.option')];
    pills[index]?.focus();
  }

  private onKeyDown(event: KeyboardEvent, index: number): void {
    if (this.disabled || this.options.length === 0) return;
    let next: number | null = null;
    const horizontalStep = horizontalArrowStep(this, event.key);
    if (horizontalStep !== null) next = this.wrap(index, horizontalStep);
    else if (event.key === 'ArrowDown') next = this.wrap(index, 1);
    else if (event.key === 'ArrowUp') next = this.wrap(index, -1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = this.options.length - 1;
    if (next === null) return;

    // Prevented so an arrow inside the bar moves between filters rather than
    // also scrolling the list underneath it.
    event.preventDefault();
    this.moveTo(next);
  }

  private renderOption(option: FilterOption, index: number): TemplateResult {
    // `!== undefined`, never a truthiness test: `count && …` drops a count of
    // zero, and a filter that hides its own emptiness is the defect this
    // component was written to stop repeating.
    const showCount = this.showCounts && option.count !== undefined;
    return html`
      <button
        class="option"
        part="option"
        type="button"
        role="radio"
        aria-checked=${option.id === this.selected ? 'true' : 'false'}
        tabindex=${index === this.tabStopIndex ? 0 : -1}
        ?disabled=${this.disabled}
        aria-busy=${this.stateKind === 'streaming' ? 'true' : nothing}
        data-tone=${option.tone ?? nothing}
        @click=${() => this.choose(option)}
        @keydown=${(event: KeyboardEvent) => this.onKeyDown(event, index)}
      >
        ${option.tone !== undefined ? html`<span class="dot" aria-hidden="true"></span>` : nothing}
        <span class="text">${option.label}</span>
        ${showCount ? html`<span class="count" part="count">${option.count}</span>` : nothing}
      </button>
    `;
  }

  /**
   * A row of pills, because that is the whole ready layout: this bar draws no
   * label and no stack of prose, so three text lines would be a silhouette of
   * something it never renders. Three pills, not the host's real count — the
   * filters have not arrived, so the placeholder says "a few" rather than
   * claiming a number it cannot know. This bar's own catalog preview carries
   * four, so loading draws three placeholders where ready draws four pills.
   * The row's height, gap, radius and wrap point are matched to `.option` in
   * the sheet, so what moves when the filters land is how far along the row
   * the placeholders reach — never the height of the bar.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-block"></span
      ><span class="sk-block"></span><span class="sk-block"></span></span>`;
  }

  /**
   * Its box is this row of pills, and a state block replacing it moved the
   * list beneath by the height of a block minus a row — so both arrival
   * states keep this row's exact box instead (`docs/components/states.md`,
   * "Reserved size"). `renderReady()` is honest with blank props already:
   * an empty `options` renders an empty (inert, while `loading`) radiogroup.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    // The radiogroup is the root, so it exists only while the bar has filters
    // to own — every non-ready state renders the shared state block instead,
    // and never an ARIA composite with nothing in it.
    return html`
      <div
        class="root"
        part="root"
        role="radiogroup"
        aria-label=${this.label}
        aria-disabled=${this.disabled ? 'true' : nothing}
      >
        ${repeat(
          this.options,
          (option) => option.id,
          (option, index) => this.renderOption(option, index),
        )}
      </div>
    `;
  }
}

export const FilterBarEntry = defineComponent({
  name: 'FilterBar',
  tagName: 'aui-filter-bar',
  description:
    'Narrow one list to one of a few named subsets. Use it above a list that stays where it ' +
    'is — reach for Tabs when picking swaps a whole panel instead. Give each filter a count ' +
    'when you have one, including zero, so a person can see where the work is before pressing ' +
    'anything. It captures a PREFERENCE, never an approval: anything a person must agree to ' +
    'before it happens belongs in an ActionCard, whose controls the host application owns.',
  props: z.object({
    options: z
      .array(optionSchema)
      .max(MAX_FILTER_OPTIONS)
      .refine(
        (options) => new Set(options.map((option) => option.id)).size === options.length,
        'Filter ids must be unique.',
      )
      .describe('The filters to offer, in the order they should be read.'),
    selected: limitedText()
      .max(TEXT_LIMITS.id)
      .describe(
        'The id of the filter currently narrowing the list. Empty, or an id no option carries, ' +
          'leaves every filter unpicked.',
      ),
    label: limitedText()
      .trim()
      .min(1)
      .max(TEXT_LIMITS.label)
      .optional()
      .describe(
        'What this bar filters, read as the group"s accessible name, e.g. "Filter the intake ' +
          'queue". Defaults to "Filters".',
      ),
    showCounts: z
      .boolean()
      .optional()
      .describe('Whether the counts are shown beside the labels. Defaults to true.'),
    disabled: z
      .boolean()
      .optional()
      .describe('Whether every filter is unavailable to interaction. Defaults to false.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the filters can be shown.'),
  }),
  elementProperties: [
    { name: 'options', kind: 'json' },
    { name: 'selected', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'showCounts', kind: 'boolean' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    FilterSelected: {
      browserName: 'aui-filter-selected',
      description:
        'Request a host-controlled filter selection without mutating selected locally.',
      detail: z.object({
        id: limitedText()
          .max(TEXT_LIMITS.id)
          .describe('The requested filter id.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'option', 'count', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      options: [
        { id: 'all', label: 'Everything', count: 24 },
        { id: 'attention', label: 'Needs a look', count: 3, tone: 'warning' },
        { id: 'filed', label: 'Filed', count: 21, tone: 'success' },
        { id: 'pinned', label: 'Pinned', count: 0 },
      ],
      selected: 'attention',
      label: 'Filter the intake queue',
      showCounts: true,
      disabled: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-filter-bar
      .options=${(props.options as FilterOption[]) ?? []}
      selected=${String(props.selected ?? '')}
      label=${String(props.label ?? 'Filters')}
      .showCounts=${props.showCounts !== false}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-filter-selected=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-filter-bar>
  `,
});

registerComponent(FilterBarEntry);
