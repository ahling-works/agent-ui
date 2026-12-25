import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { isSafeNavigationTarget } from '../../navigation-target.js';
import { createNavItemIcon } from './nav-item-icon.js';
import styles from './nav-item.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this destination' },
  streaming: {
    title: 'This destination is still arriving',
    detail: 'Where it goes is not settled yet.',
  },
  empty: {
    title: 'Nowhere to go from here',
    detail: 'This part of the navigation has nothing in it.',
    action: 'Ask what is available',
  },
  error: {
    title: 'Could not show this destination',
    detail: 'It arrived with no words on it, so where it goes is unknown.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this destination was reached',
    detail: 'It works again once the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Destination' },
} as const satisfies SurfaceStateCopy;

/** Which level of a sidebar hierarchy this row belongs to. */
export type NavLevel = 'rail' | 'panel';

/**
 * One row in a sidebar: a place to go, and whether you are already there.
 *
 * ### Two levels, two DIFFERENT active treatments
 *
 * A sidebar is usually two columns at once — a narrow icon rail and, beside
 * it, a wider titled panel listing what is inside the rail's selection. Both
 * hold a selected row, and if both drew that selection the same way a reader
 * has to work out from position alone which one is the outer choice.
 *
 * So the active treatment is a recipe on `level`, and the two recipes differ
 * in DEPTH rather than in colour:
 *
 *  - `rail` — a **filled rounded square**. The row's own box, painted in. The
 *    selection reads as sitting *inside* the rail.
 *  - `panel` — an **elevated card**: raised ground, a visible hairline, a
 *    shadow. The selection reads as sitting *above* its list.
 *
 * That depth cue is what tells a reader which level of the hierarchy they are
 * looking at when both columns are on screen, and it is why this is one
 * component with two recipes rather than two components that would drift.
 *
 * ### Ink, not geometry
 *
 * Underneath both, active differs from inactive by **ink alone**: same size,
 * same weight, no underline, no pill, and deliberately no accent bar. The
 * border is present at full width in transparent on every row, so the panel's
 * card can appear without the row growing by a pixel. Nothing in this
 * component moves when its state changes — which is what makes a live sidebar
 * calm rather than twitchy.
 *
 * ### Why one component rather than five
 *
 * Measured 2026-08-18: five of the 37 Chakra Pro sidebar blocks torn down for
 * this catalog need exactly this row, and WagonWorks' own
 * `Desktop/Home/HomeSidebar.razor` and `SidebarRail.razor` hand-roll it twice
 * in the same app — once per level, which is precisely how the two treatments
 * drift apart.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). A safe `href` keeps native link semantics, but clicks and
 * middle-clicks are prevented and reported: the host remains the sole
 * navigation authority.
 */
@customElement('aui-nav-item')
export class NavItem extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The words on the row. They ARE the accessible name of the control. */
  @property({ type: String }) accessor label = '';

  /**
   * A short decorative glyph for the row, e.g. an arrow or a symbol.
   *
   * Decorative on purpose: it is hidden from assistive technology, because
   * the label already says where the row goes and a glyph announced beside it
   * is noise. A row with only an icon and no label is the error state.
   */
  @property({ type: String }) accessor icon = '';

  /** Controlled static SVG geometry. Invalid or unsupported markup uses the icon glyph. */
  @property({ attribute: false }) accessor iconSvg = '';

  private parsedIconSource: unknown;
  private parsedIcon: SVGSVGElement | null = null;

  private renderIcon(): TemplateResult | typeof nothing {
    if (this.iconSvg !== this.parsedIconSource) {
      this.parsedIconSource = this.iconSvg;
      this.parsedIcon = createNavItemIcon(this.iconSvg);
    }
    return this.parsedIcon || this.icon !== ''
      ? html`<span class=${this.parsedIcon ? 'icon rich-icon' : 'icon'} part="icon" aria-hidden="true">${this.parsedIcon ?? this.icon}</span>`
      : nothing;
  }

  /** Whether this row is the place the reader is already looking at. */
  @property({ type: Boolean, reflect: true }) accessor active = false;

  /** How many things are behind this row. `null` shows no count at all. */
  @property({ type: Number }) accessor count: number | null = null;

  /** Whether the row shows that it opens something further. */
  @property({ type: Boolean, reflect: true }) accessor chevron = false;

  /** A safe address for native link semantics. The host still owns navigation. */
  @property({ type: String }) accessor href = '';

  /** Which level of the sidebar this row belongs to. */
  @property({ type: String, reflect: true }) accessor level: NavLevel = 'panel';

  /**
   * A row with no words is a row nobody can name.
   *
   * Model-generated props will eventually arrive with an empty label, and a
   * bare glyph is invisible to a screen reader and ambiguous to everyone else.
   * The honest answer is the error state, which says what is missing — the
   * same rule `aui-button` and `aui-badge` apply.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.label.trim() === '' ? 'error' : kind;
  }

  /**
   * A single row's worth of shape: one bar, not a stack of them — this is
   * one line in a sidebar, and three lines of shimmer would be taller than
   * the row it is standing in for.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /** The count as it is drawn, or `null` when there is nothing to draw. */
  private get countText(): string | null {
    const count = this.count;
    if (count === null || !Number.isFinite(count) || count < 0) return null;
    return String(Math.trunc(count));
  }

  /**
   * The row's own box is kept while it arrives (`reservesReadyBox`), which
   * puts the real control on screen under `streaming` — and a press on a
   * destination "not settled yet" (the streaming copy's own words) is
   * dropped here the same way `aui-button` drops one under `busy`.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  private activate(event: MouseEvent): void {
    // `preventDefault` runs BEFORE the ready check: the row's own box is kept
    // while it arrives (`reservesReadyBox`), which puts a real, live `<a
    // href>` on screen under `streaming` (loading's copy is `inert`, but
    // streaming's is not). An href-backed row left in `streaming` must not
    // let the browser navigate natively or open a new tab on middle-click —
    // only the dispatch of the activation event is gated on `ready`.
    if (this.href !== '' && isSafeNavigationTarget(this.href)) event.preventDefault();
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-nav-item-activated', {
        detail: { label: this.label },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected override renderReady(): TemplateResult {
    const countText = this.countText;
    const href = isSafeNavigationTarget(this.href) ? this.href : undefined;
    // The row's box is kept while it arrives (`reservesReadyBox`), so this
    // same live control is on screen under `streaming` with its press
    // dropped (`activate`, above). `aria-busy` says so -- the same signal
    // `aui-record-header`'s and `aui-prompt-composer`'s kept controls
    // give -- rather than leaving a fully normal-reading row that silently
    // swallows the click.
    const busy = this.stateKind === 'streaming' ? 'true' : nothing;

    // Native controls own their keyboard behavior. A button fires click for
    // Space and Enter; an anchor fires click for Enter. Adding key handlers
    // here would duplicate activation and make the two controls drift apart.
    //
    // `aria-current="page"` is what carries `active` to a screen reader. The
    // ink change alone is a colour difference and nothing else, so without
    // this the selected row would be selected only for people who can see it.
    return href === undefined
      ? html`<button
          class="root"
          part="root"
          type="button"
          aria-label=${this.label}
          aria-describedby=${countText === null ? nothing : 'nav-item-count'}
          aria-current=${this.active ? 'page' : nothing}
          aria-busy=${busy}
          @click=${(event: MouseEvent) => this.activate(event)}
        >
          ${this.renderIcon()}
          <span class="label" part="label">${this.label}</span>
          ${countText === null
            ? nothing
            : html`<span id="nav-item-count" class="count" part="count">${countText}</span>`}
          ${this.chevron
            ? html`<span class="chevron" part="chevron" aria-hidden="true">&rsaquo;</span>`
            : nothing}
        </button>`
      : html`<a
          class="root"
          part="root"
          href=${href}
          rel="noopener noreferrer"
          referrerpolicy="no-referrer"
          aria-label=${this.label}
          aria-describedby=${countText === null ? nothing : 'nav-item-count'}
          aria-current=${this.active ? 'page' : nothing}
          aria-busy=${busy}
          @click=${(event: MouseEvent) => this.activate(event)}
          @auxclick=${(event: MouseEvent) => this.activate(event)}
        >
          ${this.renderIcon()}
          <span class="label" part="label">${this.label}</span>
          ${countText === null
            ? nothing
            : html`<span id="nav-item-count" class="count" part="count">${countText}</span>`}
          ${this.chevron
            ? html`<span class="chevron" part="chevron" aria-hidden="true">&rsaquo;</span>`
            : nothing}
        </a>`;
  }
}

export const NavItemEntry = defineComponent({
  name: 'NavItem',
  tagName: 'aui-nav-item',
  description:
    'Offer one place to go in a sidebar, and show whether the reader is already there. Set ' +
    'level "rail" for the narrow icon column and "panel" for the wider titled list beside it — ' +
    'the two draw their active row differently on purpose, so a reader can tell the levels ' +
    'apart. Set active on the one row that matches what is on screen, never on more than one. ' +
    'Use count for how many things are behind the row; it is drawn as a plain number, so if ' +
    'the number needs a noun to make sense ("3 unread") reach for an UnreadDot instead. It ' +
    'reports that a row was chosen and nothing more — the host application decides what ' +
    'choosing it does. Set href only when native link semantics are useful; the component ' +
    'still prevents navigation and reports the activation to the host. Controlled web and Blazor ' +
    'hosts may provide bounded monochrome static SVG through iconSvg; declarative surfaces use ' +
    'the decorative icon string. Both keep the label as the accessible name.',
  props: z.object({
    label: z
      .string()
      .describe('The words on the row, naming where it goes, e.g. "Inbox". It is the accessible name.'),
    icon: z
      .string()
      .optional()
      .describe(
        'A short decorative glyph shown before the label. It is hidden from screen readers, ' +
          'so never put meaning here that is not already in the label.',
      ),
    active: z
      .boolean()
      .optional()
      .describe(
        'Whether this row is the place the reader is already looking at. Exactly one row in a ' +
          'list should carry it. Defaults to false.',
      ),
    count: z
      .number()
      .optional()
      .describe(
        'How many things are behind this row, drawn as a plain number. Omit it when there is ' +
          'nothing to count; a negative number shows nothing.',
      ),
    chevron: z
      .boolean()
      .optional()
      .describe(
        'Whether the row shows that it opens something further. Decorative — it does not say ' +
          'whether anything is currently expanded. Defaults to false.',
      ),
    href: z
      .string()
      .refine((value) => value === '' || isSafeNavigationTarget(value), {
        message: 'Must be empty, a relative target, or a credential-free http/https URL.',
      })
      .optional()
      .describe(
        'A safe address for native link semantics. Every activation is still reported to the host, ' +
          'which remains the sole navigation authority.',
      ),
    level: z
      .enum(['rail', 'panel'])
      .optional()
      .describe(
        'Which level of the sidebar this row belongs to: "rail" for the narrow icon column, ' +
          '"panel" for the wider titled list. Defaults to "panel".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the row can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'icon', kind: 'string' },
    { name: 'iconSvg', kind: 'string', description: 'Controlled-only static SVG icon (Blazor IconSvg). Accepts at most 8192 characters and 64 SVG shape elements with a positive viewBox, numeric geometry, none/currentColor paint and round/butt/square strokes. No scripts, links, nested controls, styles, external resources, text, transforms or event attributes. Invalid markup falls back to icon. Not accepted or forwarded by A2UI.' },
    { name: 'active', kind: 'boolean' },
    { name: 'count', kind: 'number' },
    { name: 'chevron', kind: 'boolean' },
    { name: 'href', kind: 'string' },
    { name: 'level', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Activated: {
      browserName: 'aui-nav-item-activated',
      description: 'Report that a person chose this row.',
      detail: z.object({
        label: z.string().describe('The label of the row that was chosen.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'icon', 'label', 'count', 'chevron', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Inbox',
      icon: '✉',
      active: true,
      // Carries a count AND a chevron, which one real row rarely does. That is
      // deliberate: this payload is what every catalog-wide sweep mounts, and
      // a part gated on an optional prop is invisible to those sweeps unless
      // the preview turns it on. A part nobody can observe is a styling
      // contract nobody can verify.
      count: 3,
      chevron: true,
      level: 'panel',
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-nav-item
      label=${String(props.label ?? '')}
      icon=${String(props.icon ?? '')}
      ?active=${props.active === true}
      ?chevron=${props.chevron === true}
      href=${String(props.href ?? '')}
      level=${String(props.level ?? 'panel')}
      state=${String(props.state ?? 'ready')}
      .count=${typeof props.count === 'number' ? props.count : null}
      @aui-nav-item-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-nav-item>
  `,
});

registerComponent(NavItemEntry);
