import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { RovingTabindexController } from '../../controllers/roving-tabindex-controller.js';
import { ScrollRegionController, scrollRegionStyles } from '../../controllers/scroll-region-controller.js';
import styles from './tabs.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading these views' },
  streaming: {
    title: 'The views are still arriving',
    detail: 'More ways to look at this are on the way.',
  },
  empty: {
    title: 'No views to switch between',
    detail: 'There is only one way to look at this surface.',
    action: 'Ask for a breakdown',
  },
  error: {
    title: 'Could not show these views',
    detail: 'The set arrived with nothing in it to switch between.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before the view could change',
    detail: 'What is on screen is the last view received.',
    action: 'Reconnect',
  },
  ready: { title: 'Views' },
} as const satisfies SurfaceStateCopy;

/** The two strip idioms measured in the installer, as one recipe axis. */
export const TAB_VARIANTS = ['line', 'pill'] as const;

export type TabVariant = (typeof TAB_VARIANTS)[number];

/** One view a person can switch to: the id reported, the words they read. */
export type Tab = {
  readonly id: string;
  readonly label: string;
  /** A short count or word carried beside the label, e.g. "12" or "New". */
  readonly badge?: string;
};

const MAX_TABS = 100;
const MAX_TAB_ID_LENGTH = 128;
const MAX_TAB_LABEL_LENGTH = 300;
const MAX_TAB_BADGE_LENGTH = 100;

function isTab(tab: unknown): tab is Tab {
  return (
    tab !== null &&
    typeof tab === 'object' &&
    'id' in tab &&
    typeof tab.id === 'string' &&
    tab.id.trim().length > 0 &&
    tab.id.length <= MAX_TAB_ID_LENGTH &&
    'label' in tab &&
    typeof tab.label === 'string' &&
    tab.label.trim().length > 0 &&
    tab.label.length <= MAX_TAB_LABEL_LENGTH &&
    (!('badge' in tab) ||
      tab.badge === undefined ||
      (typeof tab.badge === 'string' && tab.badge.length <= MAX_TAB_BADGE_LENGTH))
  );
}

/**
 * One set of views over the same surface, and the strip that switches between
 * them.
 *
 * ### Why one component rather than four hand-rolled strips
 *
 * Measured 2026-08-18 in `wagonworks-installer`: four files, two unrelated
 * idioms — an underlined nav list and a segmented pill group — and neither
 * carried a `tablist` role, an `aria-selected`, or arrow-key movement. The two
 * idioms differ only in where the selected marker is drawn, so they are the
 * `variant` recipe here (`:host([variant='...'])`) rather than two components
 * whose keyboard handling would drift apart.
 *
 * ### The keyboard contract
 *
 * A tablist is ONE tab stop, not one per tab (WAI-ARIA composite widget
 * pattern). Tab enters the strip, Left/Right move within it, Home/End jump to
 * the ends, and the selected tab is the one member left at `tabindex="0"` —
 * see `tabStopIndex`. Up/Down are deliberately unbound: this strip has the
 * default horizontal orientation, and in a horizontal tablist the vertical
 * arrows belong to whatever the panel contains.
 *
 * Movement ACTIVATES (the APG's automatic-activation form). Switching a view
 * is not an answer to a question — nothing is recorded by arrowing past it —
 * so making a person press Space on arrival costs a keystroke and buys
 * nothing. That is the opposite of `aui-choice-row`, where every move would
 * be a separate answer and activation is therefore explicit.
 *
 * The panel is a `<slot>`: the host owns what is inside it, and this element
 * never learns what the views contain. Takes data and tokens only — no
 * transport, no host handle, no protocol vocabulary (P1). It reports the
 * switch; it is not a decision, and nothing a person must approve belongs on
 * a tab (this repo's issue #18). `current` is host-controlled: interaction
 * requests another view but never advances the public property optimistically.
 */
@customElement('aui-tabs')
export class Tabs extends SurfaceElement {
  static override styles = [stateStyles, scrollRegionStyles, css`${unsafeCSS(styles)}`];

  private readonly scrollRegion = new ScrollRegionController(this, '.list');

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The views to offer, in the order they should be read. */
  @property({ type: Array }) accessor tabs: readonly Tab[] = [];

  /** The id of the view currently on screen. */
  @property({ type: String }) accessor current = '';

  /** What the views are of, for assistive technology. */
  @property({ type: String }) accessor label = '';

  /** Which idiom the strip is drawn in: an underlined nav list or a pill group. */
  @property({ type: String, reflect: true }) accessor variant: TabVariant = 'line';

  /**
   * Horizontal: this strip owns Left and Right, resolved through the element's
   * own text direction, and the vertical arrows belong to whatever the panel
   * contains. The controller stores no index — `tabStopIndex` below derives it
   * from the host-controlled `current`, which is the whole reason a shared
   * controller must not own it.
   */
  private readonly roving = new RovingTabindexController(this, { orientation: 'horizontal' });

  private get validatedTabs(): readonly Tab[] | null {
    if (!Array.isArray(this.tabs) || this.tabs.length > MAX_TABS) return null;
    const ids = new Set<string>();
    for (const tab of this.tabs) {
      if (!isTab(tab) || ids.has(tab.id)) return null;
      ids.add(tab.id);
    }
    return this.tabs;
  }

  /**
   * Coerces an unrecognised variant to `line` BEFORE the attribute reflects.
   *
   * Both idioms hang off `:host([variant='...'])`, and the selected marker is
   * drawn only by those rules — so an unknown value leaves a usable strip with
   * NO indication of which view is on screen. That is worse than an ugly one:
   * `aria-selected` would still be right while the picture said nothing. Lit
   * allows a reactive property to be changed in `willUpdate` without
   * scheduling a further update.
   */
  protected override willUpdate(): void {
    if (!TAB_VARIANTS.includes(this.variant)) this.variant = 'line';
    // shadowRoot.activeElement, not querySelector(':focus'): the pseudo-class
    // walk crashes jsdom's selector engine during teardown (it reaches a
    // removed host), and activeElement is the standard focus probe the rest
    // of this library already uses.
    const active = this.shadowRoot?.activeElement ?? null;
    if (!(active instanceof HTMLButtonElement)) return;
    const activeId = active.dataset['tabId'];
    if (
      this.stateKind !== 'ready' ||
      !activeId ||
      !this.validatedTabs?.some((tab) => tab.id === activeId)
    ) {
      active.blur();
    }
  }

  /**
   * A strip with nothing in it is the `empty` state, not a `ready` one.
   *
   * Model-generated props will eventually arrive with no tabs, and an empty
   * `role="tablist"` is worse than nothing: it promises a composite widget to
   * a screen reader and then holds no members of it. The empty state says what
   * is missing and offers a way on.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    const tabs = this.validatedTabs;
    if (tabs === null || typeof this.current !== 'string' || this.current.length > MAX_TAB_ID_LENGTH) {
      return 'error';
    }
    return kind === 'ready' && tabs.length === 0 ? 'empty' : kind;
  }

  /**
   * The index of the selected view, falling back to the first.
   *
   * `current` and `tabs` can disagree — a host swapping the set and leaving
   * the old id behind is the ordinary case — and this is the single rule that
   * settles it. Falling back rather than selecting nothing is what keeps the
   * roving tab index honest: a strip with zero members at `tabindex="0"` is
   * one that Tab cannot enter at all.
   */
  private get tabStopIndex(): number {
    const index = (this.validatedTabs ?? []).findIndex((tab) => tab.id === this.current);
    return index >= 0 ? index : 0;
  }

  /** Moves focus to the selected tab, the strip's one Tab stop, so a host can send focus here by reference. */
  override focus(options?: FocusOptions): void {
    // Null until first connected, where native focus() does nothing either.
    this.shadowRoot?.querySelectorAll<HTMLButtonElement>('.tab')[this.tabStopIndex]?.focus(options);
  }

  private select(index: number): void {
    const tab = this.validatedTabs?.[index];
    if (!tab) return;

    // Focus before notifying the host. A synchronous listener may replace the
    // collection, and focus must follow the control the person actually used
    // rather than racing that controlled update.
    this.renderRoot.querySelectorAll<HTMLButtonElement>('.tab')[index]?.focus();

    if (tab.id === this.current) return;
    this.dispatchEvent(
      new CustomEvent('aui-tab-selected', {
        detail: { id: tab.id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Movement ACTIVATES, which stays here rather than in the controller.
   *
   * That is the APG's automatic-activation form and the opposite of
   * `aui-menu`, where arrowing past an item must never run it. The controller
   * resolves WHERE to go — wrapping at both ends, reversing Left/Right in RTL,
   * and calling preventDefault only for a key this strip answered — and the
   * component decides what arriving there means.
   */
  private onKeyDown(event: KeyboardEvent, index: number): void {
    const next = this.roving.targetFor(event, index, this.validatedTabs?.length ?? 0);
    if (next === null) return;
    this.select(next);
  }

  private renderTab(tab: Tab, index: number, selected: boolean): TemplateResult {
    // The DOM id is built from the INDEX, never from `tab.id`. Ids arrive
    // model-generated, and one containing a space would make the panel's
    // `aria-labelledby` two IDREFs that resolve to nothing — a name that
    // silently disappears rather than a name that is visibly wrong.
    return html`
      <button
        type="button"
        class="tab"
        part="tab"
        role="tab"
        id=${`tab-${index}`}
        data-tab-id=${tab.id}
        aria-selected=${selected ? 'true' : 'false'}
        aria-controls="tab-panel"
        tabindex=${selected ? 0 : -1}
        @click=${() => this.select(index)}
        @keydown=${(event: KeyboardEvent) => this.onKeyDown(event, index)}
      >
        <span class="tab-label">${tab.label}</span>
        ${tab.badge ? html`<span class="badge">${tab.badge}</span>` : nothing}
      </button>
    `;
  }

  /**
   * The tab strip, then the panel it switches.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span><span class="sk-line"></span></span><span class="sk-block"></span>`;
  }

  /**
   * A stale strip beats a blank one: the set of views and the panel already
   * projected rarely change between the drop and the reconnect, so both stay
   * on screen with the warning beside them.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /**
   * The strip and the panel already known stay on screen, with the live
   * indicator beside them, rather than disappearing while more views arrive.
   */
  protected override renderStreaming(): TemplateResult {
    return html`<div class="surface-streaming-root" style="display: contents">
      ${this.renderReady()}${this.renderStateBlock('streaming')}
    </div>`;
  }

  protected override renderReady(): TemplateResult {
    const tabs = this.validatedTabs ?? [];
    const selectedIndex = this.tabStopIndex;

    // The panel carries no `tabindex`. The APG makes a tab stop on the panel
    // conditional on it holding no focusable content, and this panel is a
    // slot: what the host projects into it is exactly what this element cannot
    // know. A stop that is redundant half the time is worse than none, since
    // the panel's own name lives in `aria-labelledby` and a focusable region
    // would announce as an extra stop on the way to the content itself.
    return html`
      <div class="root" part="root">
        <div class="list" part="list" role="tablist" aria-label=${this.label.trim() || 'Views'}>
          ${repeat(
            tabs,
            (tab) => tab.id,
            (tab, index) => this.renderTab(tab, index, index === selectedIndex),
          )}
        </div>
        <div
          class="panel"
          part="panel"
          id="tab-panel"
          role="tabpanel"
          aria-labelledby=${`tab-${selectedIndex}`}
        >
          <slot></slot>
        </div>
      </div>
    `;
  }
}

const tabSchema = z.object({
  id: limitedText()
    .trim()
    .min(1)
    .max(MAX_TAB_ID_LENGTH)
    .describe('A stable id for this view, matched against current.'),
  label: limitedText()
    .trim()
    .min(1)
    .max(MAX_TAB_LABEL_LENGTH)
    .describe('The words on the tab, naming the view it shows.'),
  badge: limitedText()
    .max(MAX_TAB_BADGE_LENGTH)
    .optional()
    .describe('A short count or word carried beside the label, e.g. "12" or "New".'),
});

/** One entry of the `tabs` prop. */
export type TabsTab = z.infer<typeof tabSchema>;

export const TabsEntry = defineComponent({
  name: 'Tabs',
  tagName: 'aui-tabs',
  description:
    'Offer several views of the SAME thing and let a person switch between them without ' +
    'losing their place. Put the content of the selected view in the default slot and ' +
    'change it when a switch is reported; the strip owns the switching, never the content. ' +
    'Use variant "line" for a page-level nav strip and "pill" for a compact segmented ' +
    'group inside a card. Do not use it to walk someone through a sequence — that is a ' +
    'Stepper — and never put a step a person must agree to on a tab.',
  props: z.object({
    tabs: z
      .array(tabSchema)
      .max(MAX_TABS)
      .superRefine((tabs, context) => {
        const ids = new Set<string>();
        for (const [index, tab] of tabs.entries()) {
          if (ids.has(tab.id)) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: [index, 'id'],
              message: 'Tab ids must be unique.',
            });
          }
          ids.add(tab.id);
        }
      })
      .describe('At most 100 views, in reading order. ids must be unique.'),
    current: limitedText()
      .max(MAX_TAB_ID_LENGTH)
      .describe('The id of the view currently on screen. An unknown id falls back to the first.'),
    label: limitedText()
      .max(MAX_TAB_LABEL_LENGTH)
      .optional()
      .describe(
        'What the views are of, e.g. "Run details", announced as the name of the strip and not drawn. ' +
          'Set it whenever a page has more than one strip. Defaults to "Views".',
      ),
    variant: z
      .enum(TAB_VARIANTS)
      .optional()
      .describe(
        'Which idiom the strip is drawn in: "line" for an underlined page-level nav strip, ' +
          '"pill" for a compact segmented group inside a card. Defaults to "line".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the views can be shown.'),
  }),
  elementProperties: [
    { name: 'tabs', kind: 'json' },
    { name: 'current', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'variant', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    TabSelected: {
      browserName: 'aui-tab-selected',
      description: 'Request a different view without mutating host-controlled current.',
      detail: z.object({
        id: z.string().describe('The id of the view now on screen.'),
      }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'list', 'tab', 'panel', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      tabs: [
        { id: 'overview', label: 'Overview' },
        { id: 'documents', label: 'Documents', badge: '12' },
        { id: 'people', label: 'People' },
        { id: 'history', label: 'History' },
      ],
      current: 'documents',
      variant: 'line',
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-tabs
      .tabs=${(props.tabs as Tab[]) ?? []}
      current=${String(props.current ?? '')}
      label=${String(props.label ?? '')}
      variant=${String(props.variant ?? 'line')}
      state=${String(props.state ?? 'ready')}
      @aui-tab-selected=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-tabs>
  `,
});

registerComponent(TabsEntry);
