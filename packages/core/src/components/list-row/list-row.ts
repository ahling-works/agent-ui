import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { isSafeNavigationTarget } from '../../navigation-target.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import styles from './list-row.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this row' },
  streaming: {
    title: 'This row is still arriving',
    detail: 'What it holds is not settled yet.',
  },
  empty: {
    title: 'Nothing to show in this row',
    detail: 'The list handed this position no item.',
    action: 'Ask for something',
  },
  error: {
    title: 'Could not show this row',
    detail: 'It arrived with no title, so there is nothing here to open.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this row was listed',
    detail: 'What it shows is the last thing received.',
    action: 'Reconnect',
  },
  ready: { title: 'Row' },
} as const satisfies SurfaceStateCopy;

/**
 * The colourways a row can carry — roles, never hues, exactly as the palette
 * names are. `neutral` is first and is the default: most rows in a list are
 * not an alarm, and a queue where every row is coloured says nothing.
 */
export const LIST_ROW_TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const;

export type ListRowTone = (typeof LIST_ROW_TONES)[number];

const actionSchema = z.object({
  id: z.string().describe('The id reported when this action is pressed.'),
  label: z.string().describe('The words a person reads on the action.'),
  icon: z
    .string()
    .optional()
    .describe('A short glyph drawn before the label. Never read aloud, so the label stays required.'),
  ariaLabel: z
    .string()
    .optional()
    .describe('A fuller accessible name for the action, such as "Rename Northwind agreement".'),
  description: z
    .string()
    .optional()
    .describe('Extra plain-text context announced after the action name but not drawn in the row.'),
  pressed: z
    .boolean()
    .optional()
    .describe('Expose the action as a two-state toggle and announce whether it is currently pressed.'),
});

const menuItemSchema = z.object({
  id: z.string().describe('The id the host reports when this menu action is picked.'),
  label: z.string().describe('The words a person reads on the menu action.'),
});

/** One quick action offered on the row itself: the id reported, the words read. */
export type ListRowAction = z.infer<typeof actionSchema>;

/**
 * One action the HOST's menu will offer.
 *
 * Structurally the front half of `aui-menu`'s own item, so a host passes one
 * array to both this row and the menu it opens. Deliberately not imported from
 * there: importing that module would pull a second component's registration
 * into this one's bundle and spend its budget on a menu this row never draws.
 */
export type ListRowMenuItem = z.infer<typeof menuItemSchema>;

export const LIST_ROW_INVOCATION_INTENTS = ['menu', 'rename'] as const;
export type ListRowInvocationIntent = (typeof LIST_ROW_INVOCATION_INTENTS)[number];

export const LIST_ROW_INVOCATION_REASONS = [
  'action-affordance',
  'keyboard-context-menu',
  'pointer-context-menu',
  'f2',
] as const;
export type ListRowInvocationReason = (typeof LIST_ROW_INVOCATION_REASONS)[number];

/**
 * One selectable row in a list of things you act on — a conversation, a trail,
 * a file waiting to be reviewed, a message waiting to be triaged.
 *
 * ### Why this exists
 *
 * Measured 2026-08-18 in `wagonworks-installer`: FIVE independent
 * implementations of this same row — `HomeSidebar`, `TrailsListView`,
 * `IntakeReviewView`, `IntakeWorkbenchRow` and `ConnectorsTriageInbox` — about
 * 700 lines of markup between them, each re-deriving the same handful of hard
 * accessibility rules and getting a different subset of them right. The rules
 * below are that survey's findings, resolved: where the five disagreed, the
 * most accessible reading won, and the comment beside each says which one lost.
 *
 * Deliberately NOT `aui-data-grid`. A grid is a spreadsheet of comparable
 * cells you scan across and sort by column; this is one thing with a title you
 * open. The two look similar and behave nothing alike, and merging them
 * produces a component that is a bad grid and a worse row.
 *
 * ### The row does not own its list, and it does not own its menu
 *
 * A host places these inside its own list container (`<ul>`, or any element
 * carrying `role="list"`). Nothing here assumes a parent, because a custom
 * element cannot: rendering an `<li>` into a shadow root whose host may sit
 * anywhere produces a list item with no list, which is worse than no list
 * semantics at all.
 *
 * Likewise the ⋯ menu is REQUESTED, never drawn: `menu-requested` reports
 * where, and the host opens its own `aui-menu` there. A row menu is where
 * "Delete" lives, and a destructive action drawn inside a shadow root
 * disappears with the element if it is blocked or fails to upgrade — the same
 * argument that keeps ActionCard's confirm and decline in the host's light DOM
 * (this repo's issue #18).
 *
 * A safe `href` makes the primary row control a real anchor, but clicks and
 * middle-clicks are prevented and reported. The address preserves native link
 * semantics while the host remains the sole navigation authority.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-list-row')
export class ListRow extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /**
   * What this row is, in a person's words. The row's accessible name starts
   * here.
   *
   * Bound to `row-title` rather than the `title` attribute the property name
   * would otherwise claim: `title` on the host is the browser's own tooltip,
   * and a tooltip repeating the visible title over the whole row is noise that
   * follows the cursor. The truncation tooltip a long title genuinely wants is
   * set on the title text itself instead, where it belongs.
   */
  @property({ type: String, attribute: 'row-title' }) accessor title = '';

  /** When this row last changed, in a person's words: "7:41 AM", "Tuesday". */
  @property({ type: String }) accessor time = '';

  /** The machine-readable instant behind `time`, as an ISO 8601 string. */
  @property({ type: String }) accessor datetime = '';

  /** A line of what the row holds — the first words of the message, the summary. */
  @property({ type: String }) accessor snippet = '';

  /** A short qualifier: who it is from, how many sources, where it came from. */
  @property({ type: String }) accessor meta = '';

  /** The short mark drawn in the leading tile: a kind code, initials, a glyph. */
  @property({ type: String }) accessor leading = '';

  /** The full words the leading mark abbreviates, e.g. "Spreadsheet" for a code. */
  @property({ type: String, attribute: 'leading-label' }) accessor leadingLabel = '';

  /** Which colourway the row speaks in: neutral, info, success, warning, danger. */
  @property({ type: String, reflect: true }) accessor tone: ListRowTone = 'neutral';

  /** Where this row's own work has got to, in a word or two: "Ready to file". */
  @property({ type: String, attribute: 'row-state' }) accessor rowState = '';

  /** Whether this row is the one currently open in the surface beside the list. */
  @property({ type: Boolean, reflect: true }) accessor selected = false;

  /** A safe address for native link semantics. The host still owns navigation. */
  @property({ type: String }) accessor href = '';

  /** Quick actions offered on the row itself, in the order they should be read. */
  @property({ type: Array }) accessor actions: readonly ListRowAction[] = [];

  /**
   * What the host's menu will offer for this row.
   *
   * Read for its LENGTH, not its contents: the ⋯ trigger renders only when the
   * menu has something in it, because a menu button that opens an empty menu is
   * worse than no button (`TrailsListView`'s own rule). The labels ride along so
   * one array serves both this row and the `aui-menu` the host opens.
   */
  @property({ type: Array, attribute: 'menu-items' }) accessor menuItems:
    readonly ListRowMenuItem[] = [];

  /**
   * Whether the host's menu for this row is open right now.
   *
   * The row cannot know — it does not draw the menu — so the host reflects it
   * back, and `aria-expanded` on the trigger stays honest. Left unset, the
   * trigger would permanently announce a closed menu while one was open.
   */
  @property({ type: Boolean, attribute: 'menu-open' }) accessor menuOpen = false;

  /** The tone actually rendered. A tone nobody defined falls back to neutral. */
  private get toneKind(): ListRowTone {
    return LIST_ROW_TONES.includes(this.tone) ? this.tone : 'neutral';
  }

  /**
   * A row with no title is a row nobody can name, and its whole purpose is to
   * be opened. Model-generated props will eventually arrive without one, and
   * the honest answer is the error state — which says what is missing — rather
   * than a pressable blank strip.
   */
  protected override get stateKind(): SurfaceState {
    return this.requireNonBlank(super.stateKind, this.title);
  }

  /**
   * Reflects the tone to the HOST as `data-palette`.
   *
   * It has to be the host: the palette blocks live in the token layer's global
   * stylesheet, whose selectors only ever match elements in the document tree.
   * Set on a shadow node the attribute would match nothing and every row would
   * silently stay neutral. Set here, the eight palette roles resolve on the
   * host and inherit inwards through the shadow boundary, which custom
   * properties do.
   *
   * `neutral` REMOVES the attribute rather than setting `data-palette="neutral"`
   * — there is no neutral palette block, because the neutral values ARE the
   * base rule, so the attribute would match nothing and the row would inherit
   * whatever palette an ancestor had set instead of being neutral.
   */
  protected override willUpdate(): void {
    const tone = this.toneKind;
    if (tone === 'neutral') this.removeAttribute('data-palette');
    else this.setAttribute('data-palette', tone);
  }

  private activate(event: MouseEvent): void {
    if (this.href !== '' && isSafeNavigationTarget(this.href)) event.preventDefault();
    // Not while the row is still arriving: `reservesReadyBox` keeps the real
    // control in the tree and focusable under `streaming`, and "open this
    // row" made of what "is not settled yet" is dropped the same way a busy
    // control's press is.
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-list-row-activated', {
        detail: { title: this.title },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private activateAction(action: ListRowAction): void {
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-list-row-action', {
        detail: { id: action.id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** Every route to a host-owned row action shares this dispatcher. `x` and
   * `y` remain the always-present anchor from the original contract, while
   * the pointer coordinates identify only a real pointer context-menu. */
  private requestIntent(
    intent: ListRowInvocationIntent,
    reason: ListRowInvocationReason,
    x: number,
    y: number,
    pointer?: { x: number; y: number },
  ): void {
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-list-row-menu', {
        detail: {
          x,
          y,
          intent,
          reason,
          ...(pointer ? { pointerX: pointer.x, pointerY: pointer.y } : {}),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Where a keyboard-opened menu should appear.
   *
   * The trigger's own box when there is one, so the menu lands under the ⋯ a
   * sighted keyboard user can see; the row's box otherwise. Read through
   * `renderRoot`, never `document` — this element may be inside another shadow
   * root, or inside an embedded widget document that is not this one at all.
   */
  private menuAnchor(): { x: number; y: number } {
    const trigger = this.renderRoot.querySelector<HTMLElement>('.menu');
    const box = (trigger ?? this).getBoundingClientRect();
    return { x: box.left, y: box.bottom };
  }

  /**
   * Right-click on ANY part of the row, not just the title — the gap, the
   * revealed actions and the ⋯ all answer it, which is what makes the gesture
   * feel like it belongs to the row rather than to one control inside it.
   *
   * `preventDefault` only when there is actually a menu to open. All five
   * installer rows suppress the platform menu unconditionally; that takes away
   * the browser's own menu (Copy, Inspect) in exchange for nothing whenever the
   * host wired no items, so this one lets it through instead.
   */
  private onContextMenu(event: MouseEvent): void {
    if (this.menuItems.length === 0) return;
    event.preventDefault();
    this.requestIntent('menu', 'pointer-context-menu', event.clientX, event.clientY, {
      x: event.clientX,
      y: event.clientY,
    });
  }

  /** The keyboard's routes to a menu (Shift+F10/ContextMenu) or direct rename
   * (F2). The host owns both results; the discriminator keeps F2 out of the
   * menu path without asking this presentation component to edit anything. */
  private onKeyDown(event: KeyboardEvent): void {
    const asksForRename = event.key === 'F2';
    const asksForMenu = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
    if ((!asksForRename && !asksForMenu) || this.menuItems.length === 0) return;
    event.preventDefault();
    const anchor = this.menuAnchor();
    this.requestIntent(
      asksForRename ? 'rename' : 'menu',
      asksForRename ? 'f2' : 'keyboard-context-menu',
      anchor.x,
      anchor.y,
    );
  }

  private onMenuClick(event: MouseEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.requestIntent('menu', 'action-affordance', box.left, box.bottom);
  }

  /**
   * The leading tile.
   *
   * `IntakeWorkbenchRow`'s shape, which is the most accessible of the five: the
   * short code is what fits the tile and is hidden from the reader, while the
   * full kind name rides along visually hidden, so the type is still ANNOUNCED
   * in full and is never signalled by the tile's colour alone.
   * `IntakeReviewView` and `ConnectorsTriageInbox` both hide the mark with
   * nothing behind it, which drops the fact entirely for a screen reader.
   *
   * With no full label to stand in for it, the mark is left readable rather
   * than hidden: a code read aloud is worse than a word, and far better than
   * silence.
   */
  private renderLeading(): TemplateResult | typeof nothing {
    if (!this.leading) return nothing;
    return html`
      <span class="leading" part="leading">
        <span class="leading-mark" aria-hidden=${this.leadingLabel ? 'true' : nothing}
          >${this.leading}</span
        >
        ${this.leadingLabel
          ? html`<span class="leading-full">${this.leadingLabel}</span>`
          : nothing}
      </span>
    `;
  }

  /**
   * The timestamp, INSIDE the activating control.
   *
   * This is the rule every one of the five had to find for itself: a `<time>`
   * drawn as a sibling of the button is invisible to a screen reader
   * announcing the row, so the row reads "Alpha project" where a sighted
   * person sees "Alpha project, 7:41 AM". Inside, it joins the accessible name
   * and both readers get the same row.
   *
   * `<time>` only when there is a machine-readable instant to carry: without
   * `datetime`, the element is valid only if its own text is a valid datetime
   * string, which "7:41 AM" is not. The words go in a span instead — still
   * inside the control, which is the half that matters.
   */
  private renderTime(): TemplateResult | typeof nothing {
    if (!this.time) return nothing;
    return this.datetime
      ? html`<time class="time" part="time" datetime=${this.datetime}>${this.time}</time>`
      : html`<span class="time" part="time">${this.time}</span>`;
  }

  /**
   * The row's own state: a dot AND a word, never a dot alone.
   *
   * The word is the state; the dot only repeats it faster for the readers who
   * have colour. That ordering is what survives greyscale, colour vision
   * deficiency, forced-colors — where the dot's fill is overridden away — and a
   * screen reader, which sees no colour at all.
   *
   * Inside the activating control, for the same reason the time is:
   * `IntakeWorkbenchRow` and `ConnectorsTriageInbox` draw the state beside the
   * button, so "Ready to file" never reaches the row's accessible name.
   */
  private renderStatus(): TemplateResult | typeof nothing {
    if (!this.rowState) return nothing;
    return html`
      <span class="status" part="status">
        <span class="dot" aria-hidden="true"></span>
        <span class="status-word">${this.rowState}</span>
      </span>
    `;
  }

  /**
   * The quick actions.
   *
   * Revealed on hover AND on focus-within (see the stylesheet) — an action that
   * appears only for a pointer is an action the keyboard does not have. Only
   * `TrailsListView` and `HomeSidebar` got this right; two of the five reveal
   * on hover alone.
   */
  private renderActions(): TemplateResult | typeof nothing {
    if (this.actions.length === 0) return nothing;
    return html`
      <span class="actions" part="actions">
        ${this.actions.map(
          (action, index) => html`
            <button
              type="button"
              class="action"
              part="action"
              aria-label=${action.ariaLabel || nothing}
              aria-describedby=${action.description ? `action-description-${index}` : nothing}
              aria-pressed=${action.pressed === undefined ? nothing : String(action.pressed)}
              @click=${() => this.activateAction(action)}
            >
              ${action.icon
                ? html`<span class="action-icon" aria-hidden="true">${action.icon}</span>`
                : nothing}
              <span class="action-label">${action.label}</span>
              ${action.description
                ? html`<span class="action-description" id=${`action-description-${index}`}
                    >${action.description}</span
                  >`
                : nothing}
            </button>
          `,
        )}
      </span>
    `;
  }

  /**
   * The ⋯ trigger — the one thing on a resting row that says the row has
   * actions at all.
   *
   * Always visible, never hover-revealed. Everything in `.actions` is
   * transparent until hover or focus, which is a fine fast path for someone who
   * already knows and no evidence whatever for someone who does not — and on
   * touch, where there is no hover at all, a hover-only affordance is simply
   * undiscoverable. This is also the one control right-click, Shift+F10, the
   * ContextMenu key land on, so every menu gesture reaches one place.
   */
  private renderMenuTrigger(): TemplateResult | typeof nothing {
    if (this.menuItems.length === 0) return nothing;
    return html`
      <button
        type="button"
        class="menu"
        part="menu"
        aria-haspopup="menu"
        aria-expanded=${this.menuOpen ? 'true' : 'false'}
        aria-label=${formatMessage(
          this.locale.context,
          'listRow.moreActions',
          'More actions for {title}',
          { title: this.title },
        )}
        @click=${(event: MouseEvent) => this.onMenuClick(event)}
      >
        <span aria-hidden="true">⋯</span>
      </button>
    `;
  }

  /**
   * The leading control and the title, on one line, as the row will be.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span>`;
  }

  /**
   * A row whose detail is still arriving keeps the part that has, and keeps
   * the row's own box while it does: the reserved-size contract
   * (`reservesReadyBox` below, `docs/components/states.md`, "Reserved size")
   * lays the live notice over the row rather than under it, so a row that
   * gains a snippet mid-stream does not shift every row below it. The title
   * is already known — `stateKind` refuses `ready` without one — so the row
   * is worth reading before the snippet, the timestamp and the status land.
   */

  /**
   * Its box is the single- or two-line row `renderReady()` lays out, so both
   * arrival states keep that exact box. `renderReady()` is already honest
   * with blank props: a title-less row is caught by `stateKind` before this
   * runs for `ready`, but the spacer under `loading`/`streaming` renders it
   * anyway (with the real content hidden or live, never claimed as `ready`),
   * and an empty `title`/`snippet`/`meta` render as empty text, same as today.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * A row is a thing a person opens, not a value they set: the last version
   * received is still the right one to show, with the stale marker saying it
   * may have moved on since.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const hasSecondLine = Boolean(this.snippet || this.meta);
    const href = isSafeNavigationTarget(this.href) ? this.href : undefined;
    const select = href === undefined
      ? html`<button
          type="button"
          class="select"
          part="select"
          aria-current=${this.selected ? 'true' : nothing}
          aria-busy=${this.stateKind === 'streaming' ? 'true' : nothing}
          @click=${(event: MouseEvent) => this.activate(event)}
        >
          ${this.renderLeading()}
          <span class="body">
            <span class="line">
              <span class="title" part="title" title=${this.title}>${this.title}</span>
              ${this.renderStatus()} ${this.renderTime()}
            </span>
            ${hasSecondLine
              ? html`
                  <span class="line line-secondary">
                    ${this.snippet
                      ? html`<span class="snippet" part="snippet">${this.snippet}</span>`
                      : nothing}
                    ${this.meta ? html`<span class="meta" part="meta">${this.meta}</span>` : nothing}
                  </span>
                `
              : nothing}
          </span>
        </button>`
      : html`<a
          class="select"
          part="select"
          href=${href}
          rel="noopener noreferrer"
          referrerpolicy="no-referrer"
          aria-current=${this.selected ? 'true' : nothing}
          aria-busy=${this.stateKind === 'streaming' ? 'true' : nothing}
          @click=${(event: MouseEvent) => this.activate(event)}
          @auxclick=${(event: MouseEvent) => this.activate(event)}
        >
          ${this.renderLeading()}
          <span class="body">
            <span class="line">
              <span class="title" part="title" title=${this.title}>${this.title}</span>
              ${this.renderStatus()} ${this.renderTime()}
            </span>
            ${hasSecondLine
              ? html`
                  <span class="line line-secondary">
                    ${this.snippet
                      ? html`<span class="snippet" part="snippet">${this.snippet}</span>`
                      : nothing}
                    ${this.meta ? html`<span class="meta" part="meta">${this.meta}</span>` : nothing}
                  </span>
                `
              : nothing}
          </span>
        </a>`;
    return html`
      <div
        class="root"
        part="root"
        @contextmenu=${(event: MouseEvent) => this.onContextMenu(event)}
        @keydown=${(event: KeyboardEvent) => this.onKeyDown(event)}
      >
        ${select}
        ${this.renderActions()} ${this.renderMenuTrigger()}
      </div>
    `;
  }
}

export const ListRowEntry = defineComponent({
  name: 'ListRow',
  tagName: 'aui-list-row',
  a2uiEligibility: 'a2ui-eligible',
  description:
    'Draw one thing in a list a person acts on — a conversation, a document waiting to be ' +
    'reviewed, a message waiting to be triaged. Give it a title and the row is openable; add ' +
    'time, snippet and meta to make the list scannable without opening anything. Use rowState ' +
    'for where that one thing has got to, and tone to colour it — the word is always shown, so ' +
    'the colour only repeats it. Put the two or three actions worth reaching for in actions, ' +
    'and everything else in menuItems: the row draws a menu button and reports WHERE to open ' +
    'it, and the host owns the menu itself. Reach for a DataGrid instead when the point is ' +
    'comparing values down a column rather than opening one thing. Set href only when native ' +
    'link semantics are useful; the component still reports activation to the host.',
  props: z.object({
    title: z
      .string()
      .describe('What this row is, in a person"s words. The row"s accessible name starts here.'),
    time: z
      .string()
      .optional()
      .describe('When this row last changed, in a person"s words, e.g. "7:41 AM" or "Tuesday".'),
    datetime: z
      .string()
      .optional()
      .describe(
        'The machine-readable instant behind time, as an ISO 8601 string. Pass it whenever you ' +
          'have one so the timestamp is a real time element rather than loose words.',
      ),
    snippet: z
      .string()
      .optional()
      .describe('A line of what the row holds — the opening words of the message, the summary.'),
    meta: z
      .string()
      .optional()
      .describe('A short qualifier: who it is from, how many sources, where it came from.'),
    leading: z
      .string()
      .optional()
      .describe('The short mark drawn in the leading tile: a kind code, initials, or a glyph.'),
    leadingLabel: z
      .string()
      .optional()
      .describe(
        'The full words the leading mark abbreviates, e.g. "Spreadsheet" for a three-letter ' +
          'code. Read aloud in place of the mark. Ignored when there is no mark to expand.',
      ),
    tone: z
      .enum(LIST_ROW_TONES)
      .optional()
      .describe(
        'Which colourway the row speaks in: neutral, info, success, warning, or danger. Leave ' +
          'it neutral unless the row genuinely is good, urgent or wrong. Defaults to neutral.',
      ),
    rowState: z
      .string()
      .optional()
      .describe(
        'Where this row"s own work has got to, in a word or two, e.g. "Ready to file". Always ' +
          'shown as words beside its dot, so the state is never carried by colour alone.',
      ),
    selected: z
      .boolean()
      .optional()
      .describe('Whether this row is the one currently open beside the list. Defaults to false.'),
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
    actions: z
      .array(actionSchema)
      .optional()
      .describe(
        'Quick actions offered on the row itself, in the order they should be read. Keep it to ' +
          'the two or three worth reaching for; everything else belongs in menuItems.',
      ),
    menuItems: z
      .array(menuItemSchema)
      .optional()
      .describe(
        'What the host"s menu will offer for this row. The row draws its menu button only when ' +
          'this has something in it, and reports where to open the menu; the host draws it.',
      ),
    menuOpen: z
      .boolean()
      .optional()
      .describe(
        'Whether the host"s menu for this row is open right now. Set it back while the menu is ' +
          'showing so the trigger announces the truth. Defaults to false.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the row can be shown.'),
  }),
  elementProperties: [
    { name: 'title', kind: 'string' },
    { name: 'time', kind: 'string' },
    { name: 'datetime', kind: 'string' },
    { name: 'snippet', kind: 'string' },
    { name: 'meta', kind: 'string' },
    { name: 'leading', kind: 'string' },
    { name: 'leadingLabel', kind: 'string' },
    { name: 'tone', kind: 'string' },
    { name: 'rowState', kind: 'string' },
    { name: 'selected', kind: 'boolean' },
    { name: 'href', kind: 'string' },
    { name: 'actions', kind: 'json' },
    { name: 'menuItems', kind: 'json' },
    { name: 'menuOpen', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Activated: {
      browserName: 'aui-list-row-activated',
      description: 'Report that a person opened this row.',
      detail: z.object({
        title: z.string().describe('The title of the row that was opened.'),
      }),
    },
    ActionActivated: {
      browserName: 'aui-list-row-action',
      description: 'Report that a person pressed one of the row"s quick actions.',
      detail: z.object({
        id: z.string().describe('The id of the action that was pressed.'),
      }),
    },
    MenuRequested: {
      browserName: 'aui-list-row-menu',
      description:
        'Ask the host to handle a row menu or direct rename intent. The stable reason separates ' +
        'the menu affordance, pointer and keyboard context menus, and F2.',
      detail: z.object({
        x: z.number().describe('Viewport x coordinate the menu should be anchored to.'),
        y: z.number().describe('Viewport y coordinate the menu should be anchored to.'),
        intent: z
          .enum(LIST_ROW_INVOCATION_INTENTS)
          .describe('Whether the host should open the menu or begin direct rename.'),
        reason: z
          .enum(LIST_ROW_INVOCATION_REASONS)
          .describe('The stable gesture or affordance that produced this request.'),
        pointerX: z
          .number()
          .optional()
          .describe('Pointer viewport x coordinate, present only for a pointer context-menu.'),
        pointerY: z
          .number()
          .optional()
          .describe('Pointer viewport y coordinate, present only for a pointer context-menu.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'select', 'leading', 'title', 'time', 'snippet', 'meta', 'status', 'actions', 'action', 'menu', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Northwind service agreement',
      time: '7:41 AM',
      datetime: '2026-08-18T07:41:00Z',
      snippet: 'Renewal terms attached, signature still outstanding.',
      meta: 'From Priya Raman',
      leading: 'DOC',
      leadingLabel: 'Document',
      tone: 'warning',
      rowState: 'Ready to file',
      selected: true,
      actions: [
        { id: 'pin', label: 'Pin', icon: '★' },
        { id: 'rename', label: 'Rename' },
      ],
      menuItems: [
        { id: 'pin', label: 'Pin' },
        { id: 'rename', label: 'Rename' },
        { id: 'remove', label: 'Remove' },
      ],
      menuOpen: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-list-row
      row-title=${String(props.title ?? '')}
      time=${String(props.time ?? '')}
      datetime=${String(props.datetime ?? '')}
      snippet=${String(props.snippet ?? '')}
      meta=${String(props.meta ?? '')}
      leading=${String(props.leading ?? '')}
      leading-label=${String(props.leadingLabel ?? '')}
      tone=${String(props.tone ?? 'neutral')}
      row-state=${String(props.rowState ?? '')}
      ?selected=${props.selected === true}
      href=${String(props.href ?? '')}
      .actions=${(props.actions as ListRowAction[]) ?? []}
      .menuItems=${(props.menuItems as ListRowMenuItem[]) ?? []}
      ?menu-open=${props.menuOpen === true}
      state=${String(props.state ?? 'ready')}
      @aui-list-row-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-list-row-action=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-list-row-menu=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-list-row>
  `,
});

registerComponent(ListRowEntry);
