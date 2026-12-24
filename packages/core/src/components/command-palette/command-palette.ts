import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { OverlayController, deepActiveElement } from '../../controllers/overlay-controller.js';
import { fuzzyMatch, type MatchRange } from './fuzzy-match.js';
import styles from './command-palette.css?inline';

export { fuzzyMatch, type FuzzyMatch, type MatchRange } from './fuzzy-match.js';

const STATE_COPY = {
  loading: { title: 'Finding matches' },
  streaming: {
    title: 'More matches are arriving',
    detail: 'The results shown are ready to choose; others may join them.',
  },
  empty: {
    title: 'Nothing matches that search',
    detail: 'Try fewer or different words.',
    action: 'Clear the search',
  },
  error: {
    title: 'Could not search right now',
    detail: 'The results did not arrive. Your words are still in the box.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last results received',
    detail: 'The connection dropped, so newer matches may be missing.',
    action: 'Reconnect',
  },
  ready: { title: 'Results' },
} as const satisfies SurfaceStateCopy;

/** How the list is narrowed: here, by the in-house matcher, or already by the host. */
export const COMMAND_PALETTE_FILTERING = ['local', 'host'] as const;
export type CommandPaletteFiltering = (typeof COMMAND_PALETTE_FILTERING)[number];

/** Why the palette is asking to close. Reported; never acted on here. */
export const COMMAND_PALETTE_DISMISS_REASONS = ['escape', 'backdrop'] as const;
export type CommandPaletteDismissReason = (typeof COMMAND_PALETTE_DISMISS_REASONS)[number];

export const COMMAND_PALETTE_LIMITS = Object.freeze({
  text: 256,
  id: 128,
  groups: 20,
  itemsPerGroup: 200,
  shownPerGroup: 50,
  recent: 20,
  keywords: 20,
});

const itemSchema = z.object({
  id: limitedText().min(1).max(COMMAND_PALETTE_LIMITS.id).describe('Stable identity reported when the item is chosen.'),
  label: limitedText().min(1).max(COMMAND_PALETTE_LIMITS.text).describe('What a person reads and what the search matches.'),
  description: limitedText().max(COMMAND_PALETTE_LIMITS.text).optional().describe('One quiet line of context, such as where the item lives.'),
  keywords: z
    .array(limitedText().max(COMMAND_PALETTE_LIMITS.text))
    .max(COMMAND_PALETTE_LIMITS.keywords)
    .optional()
    .describe('Other words that should find this item without being shown.'),
  shortcut: limitedText().max(64).optional().describe('A keyboard shortcut that runs this item directly, shown as a hint.'),
  disabled: z.boolean().optional().describe('Shown but not choosable, for an action that does not apply right now.'),
});

const groupSchema = z.object({
  id: limitedText().min(1).max(COMMAND_PALETTE_LIMITS.id).describe('Stable identity reported with a chosen item.'),
  label: limitedText().min(1).max(COMMAND_PALETTE_LIMITS.text).describe('The group heading, such as Projects or People.'),
  items: z.array(itemSchema).max(COMMAND_PALETTE_LIMITS.itemsPerGroup).describe('The items in this group, in the host order.'),
});

/** One choosable result. */
export type CommandPaletteItem = z.infer<typeof itemSchema>;
/** One labelled group of results. */
export type CommandPaletteGroup = z.infer<typeof groupSchema>;

/** The group id reported when a recent item is chosen. */
export const RECENT_GROUP_ID = 'recent';

type ShownItem = {
  readonly item: CommandPaletteItem;
  readonly group: string;
  readonly ranges: readonly MatchRange[];
  readonly optionId: string;
};

type ShownGroup = {
  readonly id: string;
  readonly label: string;
  readonly items: readonly ShownItem[];
};

function isItem(value: unknown): value is CommandPaletteItem {
  return itemSchema.safeParse(value).success;
}

function isGroup(value: unknown): value is CommandPaletteGroup {
  return groupSchema.safeParse(value).success;
}

/** Renders `text` with each matched span in a `<mark>`. One root element, whatever the span count. */
function highlighted(text: string, ranges: readonly MatchRange[]): TemplateResult {
  const pieces: Array<string | TemplateResult> = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) pieces.push(text.slice(cursor, start));
    pieces.push(html`<mark part="match">${text.slice(start, end)}</mark>`);
    cursor = end;
  }
  if (cursor < text.length) pieces.push(text.slice(cursor));
  return html`<span class="label" part="option-label">${pieces}</span>`;
}

/**
 * A dialog-hosted search box over host-supplied groups of results and actions.
 *
 * The WAI-ARIA combobox pattern with a listbox popup: focus stays in the text
 * box the whole time, the arrows move `aria-activedescendant` through the
 * options, Enter chooses, and Escape first clears the words and then asks to
 * close. It holds no data source of its own — every keystroke is reported as
 * `aui-command-palette-query-changed` so a host can supply results (setting `state` to `loading`
 * while it does), and a choice is reported as `aui-command-palette-command-selected`. Nothing is run,
 * navigated or fetched here.
 *
 * Like `aui-dialog` it is CONTROLLED: `open` is the host's, and Escape or
 * the backdrop only report `aui-command-palette-dismissed`.
 */
@customElement('aui-command-palette')
export class CommandPalette extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Whether the palette is on screen. The host owns this; the element never flips it. */
  @property({ type: Boolean, reflect: true }) accessor open = false;

  /** The accessible name of the dialog and its list, such as "Search and commands". */
  @property({ type: String }) accessor label = '';

  /** Hint text in the empty search box. */
  @property({ type: String }) accessor placeholder = '';

  /** The words in the search box. Typing updates it and reports `aui-command-palette-query-changed`; a host may set it. */
  @property({ type: String }) accessor query = '';

  /** Groups of results, in the order they should appear. */
  @property({ type: Array }) accessor groups: readonly CommandPaletteGroup[] = [];

  /** Recently chosen items, shown first while the search box is empty. */
  @property({ type: Array }) accessor recent: readonly CommandPaletteItem[] = [];

  /** Heading for the recent items. */
  @property({ type: String, attribute: 'recent-label' }) accessor recentLabel = '';

  /** The shortcut that opens the palette, such as "Ctrl+K", shown as a hint. */
  @property({ type: String }) accessor shortcut = '';

  /** `local` narrows and ranks the groups here; `host` shows them as supplied and only highlights. */
  @property({ type: String }) accessor filtering: CommandPaletteFiltering = 'local';

  @state() private accessor activeOptionId = '';

  private readonly overlay = new OverlayController(this, { isOpen: () => this.open, probe: deepActiveElement });

  protected override firstUpdated(): void {
    this.overlay.seed();
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    const valid =
      typeof this.label === 'string' && this.label.trim() !== '' && this.label.length <= COMMAND_PALETTE_LIMITS.text &&
      typeof this.query === 'string' && this.query.length <= COMMAND_PALETTE_LIMITS.text &&
      Array.isArray(this.groups) && this.groups.length <= COMMAND_PALETTE_LIMITS.groups && this.groups.every(isGroup) &&
      Array.isArray(this.recent) && this.recent.length <= COMMAND_PALETTE_LIMITS.recent && this.recent.every(isItem) &&
      (COMMAND_PALETTE_FILTERING as readonly string[]).includes(this.filtering);
    if (!valid) return 'error';
    if (supplied === 'ready' && this.shownGroups().length === 0) return 'empty';
    return supplied;
  }

  /** The groups as drawn: recent first while the box is empty, then each group narrowed and ranked. */
  private shownGroups(): readonly ShownGroup[] {
    return this.shownGroupsFrom(this.groups, this.recent, this.query);
  }

  private shownItemsFrom(
    groups: readonly CommandPaletteGroup[],
    recent: readonly CommandPaletteItem[],
    rawQuery: string,
  ): readonly ShownItem[] {
    return this.choosable(this.shownGroupsFrom(groups, recent, rawQuery));
  }

  private shownGroupsFrom(
    groups: readonly CommandPaletteGroup[],
    recent: readonly CommandPaletteItem[],
    rawQuery: string,
  ): readonly ShownGroup[] {
    const query = rawQuery.trim();
    const shown: ShownGroup[] = [];
    const recentLabel = this.recentLabel.trim() || formatMessage(getLocaleContext(this), 'commandPalette.recent', 'Recent');
    const sources: ReadonlyArray<{ id: string; label: string; items: readonly CommandPaletteItem[] }> = query === ''
      ? [{ id: RECENT_GROUP_ID, label: recentLabel, items: recent }, ...groups]
      : groups;

    sources.forEach((group, groupIndex) => {
      const ranked: Array<{ item: CommandPaletteItem; ranges: readonly MatchRange[]; score: number; order: number }> = [];
      group.items.forEach((item, order) => {
        const onLabel = fuzzyMatch(query, item.label);
        if (onLabel) {
          ranked.push({ item, ranges: onLabel.ranges, score: onLabel.score, order });
          return;
        }
        const onKeyword = (item.keywords ?? []).map((keyword) => fuzzyMatch(query, keyword)).find((match) => match !== null);
        if (onKeyword) ranked.push({ item, ranges: [], score: onKeyword.score - 500, order });
        else if (this.filtering === 'host') ranked.push({ item, ranges: [], score: 0, order });
      });
      if (this.filtering === 'local' && query !== '') ranked.sort((a, b) => b.score - a.score || a.order - b.order);
      const items = ranked.slice(0, COMMAND_PALETTE_LIMITS.shownPerGroup).map(({ item, ranges }, itemIndex) => ({
        item,
        group: group.id,
        ranges,
        optionId: `option-${groupIndex}-${itemIndex}`,
      }));
      if (items.length > 0) shown.push({ id: group.id, label: group.label, items });
    });
    return shown;
  }

  private choosable(groups: readonly ShownGroup[]): readonly ShownItem[] {
    return groups.flatMap((group) => group.items).filter(({ item }) => item.disabled !== true);
  }

  /**
   * The empty state means two different things: the words matched nothing
   * (clear them), or the host offered nothing at all while the box is blank
   * (there is nothing to clear, so no action is shown).
   */
  protected override stateCopyFor(kind: SurfaceState): {
    readonly title: string;
    readonly detail: string | undefined;
    readonly action: string | undefined;
  } {
    if (kind !== 'empty' || this.query.trim() !== '') return super.stateCopyFor(kind);
    const context = getLocaleContext(this);
    return {
      title: formatMessage(context, 'commandPalette.state.empty.blank.title', 'Nothing to show'),
      detail: formatMessage(context, 'commandPalette.state.empty.blank.detail', 'No commands are available here right now.'),
      action: undefined,
    };
  }

  /**
   * The active option is a position (`option-<group>-<item>`), and the list it
   * indexes can be replaced under it while the host answers a query. Re-derive
   * the position from the item that was active so Enter still runs that item,
   * or drop it when the item is gone.
   */
  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    super.willUpdate(changed);
    if (!this.activeOptionId || !(changed.has('groups') || changed.has('recent') || changed.has('query'))) return;
    const before = this.shownItemsFrom(
      (changed.has('groups') ? (changed.get('groups') as readonly CommandPaletteGroup[] | undefined) : this.groups) ?? [],
      (changed.has('recent') ? (changed.get('recent') as readonly CommandPaletteItem[] | undefined) : this.recent) ?? [],
      changed.has('query') ? String(changed.get('query') ?? '') : this.query,
    ).find((option) => option.optionId === this.activeOptionId);
    if (!before) return;
    const after = this.choosable(this.shownGroups()).find(
      (option) => option.item.id === before.item.id && option.group === before.group,
    );
    this.activeOptionId = after?.optionId ?? '';
  }

  protected override updated(): void {
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog');
    const edge = this.overlay.settle();
    if (!dialog) return;
    const native = typeof dialog.showModal === 'function' && typeof dialog.close === 'function';
    if (this.open && !dialog.open) {
      this.overlay.capture();
      if (native) dialog.showModal();
      else dialog.setAttribute('open', '');
    } else if (!this.open && dialog.hasAttribute('open')) {
      if (native) dialog.close();
      else dialog.removeAttribute('open');
      if (!native) this.overlay.restore({ preventScroll: true });
      else this.overlay.release();
    }
    if (edge === 'opening') this.input()?.focus({ preventScroll: true });
  }

  private input(): HTMLInputElement | null {
    return this.renderRoot.querySelector<HTMLInputElement>('input');
  }

  private setQuery(query: string): void {
    this.query = query;
    this.activeOptionId = '';
    this.dispatchEvent(new CustomEvent('aui-command-palette-query-changed', { detail: { query }, bubbles: true, composed: true }));
  }

  private choose(shown: ShownItem): void {
    if (shown.item.disabled === true) return;
    const kind = this.stateKind;
    if (kind !== 'ready' && kind !== 'streaming' && kind !== 'offline') return;
    this.dispatchEvent(new CustomEvent('aui-command-palette-command-selected', {
      detail: { id: shown.item.id, group: shown.group, query: this.query },
      bubbles: true,
      composed: true,
    }));
  }

  private dismiss(reason: CommandPaletteDismissReason): void {
    this.dispatchEvent(new CustomEvent('aui-command-palette-dismissed', {
      detail: { reason },
      bubbles: true,
      composed: true,
    }));
  }

  /** The empty state's action clears the words, which is the action it names. */
  protected override emitStateAction(kind: SurfaceState, action: string): void {
    super.emitStateAction(kind, action);
    if (kind === 'empty' && this.query !== '') {
      this.setQuery('');
      this.input()?.focus({ preventScroll: true });
    }
  }

  private onKeyDown(event: KeyboardEvent, options: readonly ShownItem[]): void {
    if (event.isComposing) return;
    const index = options.findIndex((option) => option.optionId === this.activeOptionId);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (options.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = index < 0 ? (step === 1 ? 0 : options.length - 1) : (index + step + options.length) % options.length;
      this.activeOptionId = options[next]!.optionId;
      return;
    }
    if (event.key === 'Enter') {
      const active = index >= 0 ? options[index] : options[0];
      if (!active) return;
      event.preventDefault();
      this.choose(active);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (this.query !== '') this.setQuery('');
      else this.dismiss('escape');
    }
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span
      ><span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span>`;
  }

  private renderOption(shown: ShownItem): TemplateResult {
    const { item } = shown;
    const active = shown.optionId === this.activeOptionId;
    return html`<div
      class="option"
      part="option"
      id=${shown.optionId}
      role="option"
      aria-selected=${active ? 'true' : 'false'}
      aria-disabled=${item.disabled === true ? 'true' : nothing}
      @mousedown=${(event: MouseEvent) => event.preventDefault()}
      @mousemove=${() => { if (item.disabled !== true && !active) this.activeOptionId = shown.optionId; }}
      @click=${() => this.choose(shown)}
    >
      <span class="option-text">
        ${highlighted(item.label, shown.ranges)}
        ${item.description ? html`<span class="description" part="option-description">${item.description}</span>` : nothing}
      </span>
      ${item.shortcut ? html`<kbd class="kbd" part="option-shortcut">${item.shortcut}</kbd>` : nothing}
    </div>`;
  }

  protected override renderReady(): TemplateResult {
    const groups = this.shownGroups();
    return html`<div class="groups" part="groups">
      ${groups.map((group, groupIndex) => html`<div class="group" part="group" role="group" aria-labelledby=${`group-${groupIndex}`}>
        <div class="group-label" part="group-label" id=${`group-${groupIndex}`} role="presentation">${group.label}</div>
        ${group.items.map((shown) => this.renderOption(shown))}
      </div>`)}
    </div>`;
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    const context = getLocaleContext(this);
    const label = this.label.trim() || formatMessage(context, 'commandPalette.label', 'Search');
    const listable = kind === 'ready' || kind === 'streaming' || kind === 'offline';
    const groups = listable ? this.shownGroups() : [];
    const options = this.choosable(groups);
    const activeId = options.some((option) => option.optionId === this.activeOptionId) ? this.activeOptionId : '';
    const count = groups.reduce((total, group) => total + group.items.length, 0);

    const panel = html`<dialog
      class="root"
      part="root"
      aria-label=${label}
      @cancel=${(event: Event) => { event.preventDefault(); this.dismiss('escape'); }}
    >
      <div class="backdrop" part="backdrop" @click=${() => this.dismiss('backdrop')}></div>
      <div class="panel" part="panel">
        <div class="search" part="search">
          <input
            class="input"
            part="input"
            type="text"
            role="combobox"
            autocomplete="off"
            spellcheck="false"
            aria-label=${label}
            aria-autocomplete="list"
            aria-controls="results"
            aria-expanded=${listable && count > 0 ? 'true' : 'false'}
            aria-activedescendant=${activeId || nothing}
            aria-describedby="keys"
            placeholder=${this.placeholder}
            .value=${this.query}
            @input=${(event: InputEvent) => this.setQuery((event.target as HTMLInputElement).value)}
            @keydown=${(event: KeyboardEvent) => this.onKeyDown(event, options)}
          />
          ${this.shortcut ? html`<kbd class="kbd shortcut" part="shortcut">${this.shortcut}</kbd>` : nothing}
        </div>
        <div class="results" part="results">
          <div
            class="listbox"
            id="results"
            role="listbox"
            aria-label=${label}
            ?hidden=${count === 0}
          >${listable ? this.renderReady() : nothing}</div>
          ${kind === 'ready' ? nothing : this.renderStateBlock(kind)}
        </div>
        <p class="keys" part="keys" id="keys">${formatMessage(
          context,
          'commandPalette.keys',
          'Up and down arrows move, Enter chooses, Escape clears or closes.',
        )}</p>
        <p class="count visually-hidden" aria-live="polite" aria-atomic="true">${listable && this.query.trim() !== ''
          ? formatMessage(context, count === 1 ? 'commandPalette.count.one' : 'commandPalette.count.other', count === 1 ? '{count} result' : '{count} results', { count })
          : ''}</p>
      </div>
    </dialog>`;
    return this.renderSurface(panel);
  }
}

export const CommandPaletteEntry = defineComponent({
  name: 'CommandPalette',
  tagName: 'aui-command-palette',
  description:
    'Open a keyboard-first search box over host-supplied groups of results and actions, such as ' +
    'projects, people, files and commands. Typing reports Query so the host can supply results ' +
    '(set state to loading meanwhile); choosing reports Select with the item id and group. It is ' +
    'controlled: open is the host\'s, and Escape or the backdrop only report Dismissed.',
  whenToUse:
    'Use it for a global jump-to or run-a-command surface a person opens with a shortcut and drives from the keyboard.',
  doNotUse:
    'Do not use it for a form field choosing one value — use Select — or for a short fixed menu of actions — use Menu.',
  alternatives: ['Select', 'Menu', 'Dialog'],
  props: z.object({
    open: z.boolean().describe('Whether the palette is on screen. The host owns this; the palette never closes itself.'),
    label: limitedText().min(1).max(COMMAND_PALETTE_LIMITS.text).describe('Accessible name of the palette and its list, such as "Search and commands".'),
    placeholder: limitedText().max(COMMAND_PALETTE_LIMITS.text).optional().describe('Hint text in the empty search box, such as "Search or run a command".'),
    query: limitedText().max(COMMAND_PALETTE_LIMITS.text).optional().describe('The words in the search box. Typing replaces it and reports Query.'),
    groups: z.array(groupSchema).max(COMMAND_PALETTE_LIMITS.groups).describe('Labelled groups of results in display order. Empty groups are not shown.'),
    recent: z.array(itemSchema).max(COMMAND_PALETTE_LIMITS.recent).optional().describe('Recently chosen items, shown first while the search box is empty. The host stores them.'),
    recentLabel: limitedText().max(COMMAND_PALETTE_LIMITS.text).optional().describe('Heading for the recent items. Defaults to "Recent".'),
    shortcut: limitedText().max(64).optional().describe('The shortcut that opens the palette, such as "Ctrl+K", shown as a hint.'),
    filtering: z.enum(COMMAND_PALETTE_FILTERING).optional().describe('"local" narrows and ranks groups with the built-in fuzzy matcher; "host" shows groups exactly as supplied and only highlights matches. Defaults to "local".'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state the results area shows. Use loading while the host fetches results for the current query.'),
  }),
  elementProperties: [
    { name: 'open', kind: 'boolean' }, { name: 'label', kind: 'string' }, { name: 'placeholder', kind: 'string' },
    { name: 'query', kind: 'string' }, { name: 'groups', kind: 'json' }, { name: 'recent', kind: 'json' },
    { name: 'recentLabel', kind: 'string' }, { name: 'shortcut', kind: 'string' }, { name: 'filtering', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Query: {
      browserName: 'aui-command-palette-query-changed',
      description: 'Report the words in the search box after each change, so the host can supply results.',
      detail: z.object({ query: z.string().describe('The full text now in the search box.') }),
    },
    Select: {
      browserName: 'aui-command-palette-command-selected',
      description: 'Report that a person chose a result. Nothing is run or opened here.',
      detail: z.object({
        id: z.string().describe('The chosen item id.'),
        group: z.string().describe('The id of the group it was chosen from, or "recent".'),
        query: z.string().describe('The words in the search box when it was chosen.'),
      }),
    },
    Dismissed: {
      browserName: 'aui-command-palette-dismissed',
      description: 'Report that a person asked to close the palette. It stays open until the host sets open to false.',
      detail: z.object({ reason: z.enum(COMMAND_PALETTE_DISMISS_REASONS).describe('How closing was asked for: "escape" or "backdrop".') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'backdrop', 'panel', 'search', 'input', 'shortcut', 'results', 'groups', 'group', 'group-label', 'option', 'option-label', 'option-description', 'option-shortcut', 'match', 'keys', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      open: true,
      label: 'Search and commands',
      placeholder: 'Search or run a command',
      query: 'lau',
      shortcut: 'Ctrl+K',
      groups: [
        { id: 'projects', label: 'Projects', items: [
          { id: 'p-launch', label: 'Launch readiness', description: 'Project' },
          { id: 'p-audit', label: 'Quarterly audit', description: 'Project', keywords: ['launch review'] },
        ] },
        { id: 'actions', label: 'Actions', items: [
          { id: 'a-new', label: 'Create a launch task', shortcut: 'Ctrl+N' },
        ] },
      ],
      recent: [{ id: 'p-launch', label: 'Launch readiness', description: 'Project' }],
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-command-palette
      ?open=${props.open === true}
      label=${String(props.label ?? '')}
      placeholder=${String(props.placeholder ?? '')}
      query=${String(props.query ?? '')}
      .groups=${(props.groups as CommandPaletteGroup[]) ?? []}
      .recent=${(props.recent as CommandPaletteItem[]) ?? []}
      recent-label=${String(props.recentLabel ?? '')}
      shortcut=${String(props.shortcut ?? '')}
      filtering=${String(props.filtering ?? 'local')}
      state=${String(props.state ?? 'ready')}
      @aui-command-palette-query-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-command-palette-command-selected=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-command-palette-dismissed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-command-palette>
  `,
});

registerComponent(CommandPaletteEntry);
