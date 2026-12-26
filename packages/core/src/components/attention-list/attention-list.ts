import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent, warnDev } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, formatNumber, getLocaleContext, type LocaleContext } from '../../localization.js';
import { FocusReturnController } from '../../controllers/focus-return-controller.js';
import { DEFAULT_HEADING_LEVEL, HEADING_LEVELS, type HeadingLevel } from '../../heading-level.js';
import { ignoreHeldPress } from '../../keyboard-navigation.js';
import styles from './attention-list.css?inline';

const STATE_COPY = {
  loading: { title: 'Checking what needs attention' },
  streaming: { title: 'Still checking', detail: 'More may be added. Actions work once the check is finished.' },
  empty: { title: 'Nothing needs you right now', detail: 'New conditions appear here when they come up.', action: 'Check again' },
  error: { title: 'Could not show what needs attention', detail: 'An item has no name or next step, an id is used twice, or there are too many.', action: 'Retry' },
  offline: { title: 'Showing what was known before the connection dropped', detail: 'Some of these may be fixed already.', action: 'Reconnect' },
  ready: { title: 'Needs attention' },
} as const satisfies SurfaceStateCopy;

export const ATTENTION_LIST_LIMITS = Object.freeze({
  label: 80, id: 128, title: 160, nextStep: 300, actionLabel: 40, items: 50, visible: 10,
});
const DEFAULT_VISIBLE = 2;

const itemSchema = z.object({
  id: limitedText().trim().min(1).max(ATTENTION_LIST_LIMITS.id).describe('Stable identity, unique in the list.'),
  title: limitedText().trim().min(1).max(ATTENTION_LIST_LIMITS.title).describe('What is wrong, as a plain statement, such as "The backup has not run for two days".'),
  nextStep: limitedText().trim().min(1).max(ATTENTION_LIST_LIMITS.nextStep).describe('What the person can do about it, in one sentence.'),
  actionLabel: limitedText().max(ATTENTION_LIST_LIMITS.actionLabel).optional().describe('Label of one safe action that opens, checks or retries something, such as "Try again". Never an approval, a refusal or anything hard to undo. Omit for no action.'),
  pending: z.boolean().optional().describe('Whether the action was asked for and is still running. Pauses its button.'),
  hideable: z.boolean().optional().describe('Whether the person may hide this notice. Hiding does not fix the condition. Defaults to false.'),
});
const itemsSchema = z.array(itemSchema).max(ATTENTION_LIST_LIMITS.items);

/** One condition that needs a person. */
export type AttentionListItem = z.infer<typeof itemSchema>;
export type AttentionListItemDetail = { readonly id: string };

/**
 * Labels that ask for consent. A gate drawn here would live in a shadow root
 * and vanish with the element, so such an action is left out. See
 * docs/components/consent-boundary.md.
 */
const CONSENT_LABEL = /^\s*(?:approve|accept|agree|decline|deny|reject|refuse|confirm|allow|authori[sz]e|consent|permit|grant|run it|don.t run|do not run|go ahead)\b/i;

function readItems(items: unknown): readonly AttentionListItem[] | undefined {
  const parsed = itemsSchema.safeParse(items);
  if (!parsed.success || new Set(parsed.data.map(({ id }) => id)).size !== parsed.data.length) return undefined;
  return parsed.data;
}

/**
 * The few conditions that need a person, each with its next step.
 *
 * CONTROLLED. Pressing an action or Hide reports the item's id; the item stays
 * until the host sends a list without it. Only the fold is local, because how
 * much of the list is open is not the host's data.
 *
 * A `ready` list with no items draws nothing, so a host can leave it mounted.
 * An explicit `state="empty"` still draws the designed state, for a page where
 * "nothing needs you" is worth saying.
 *
 * New items are not announced: conditions can come and go many times a minute.
 * Only what the person did here is read out.
 */
@customElement('aui-attention-list')
export class AttentionList extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The heading. Blank uses "Needs attention". */
  @property({ type: String }) accessor label = '';

  /** Where the heading sits in the page's outline. */
  @property({ type: String, attribute: 'heading-level' }) accessor headingLevel: HeadingLevel = DEFAULT_HEADING_LEVEL;

  /** The conditions, most important first. */
  @property({ type: Array }) accessor items: readonly AttentionListItem[] = [];

  /** How many show before the rest fold away. */
  @property({ type: Number, attribute: 'visible-count' }) accessor visibleCount = DEFAULT_VISIBLE;

  @state() private accessor expanded = false;
  @state() private accessor announcement = '';

  private model: readonly AttentionListItem[] | undefined;
  /** The ids drawn by the last ready render, to find the neighbour of one that left. */
  private drawnIds: readonly string[] = [];
  private hiding: { readonly id: string; readonly title: string } | undefined;

  private readonly focusReturn = new FocusReturnController(this, {
    available: () => (this.settled && this.rows.length === 0) || undefined,
    fallback: (key) => this.focusAfter(key),
  });

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has('items') || !this.model) this.model = readItems(this.items);
    if (this.rows.length <= this.limit) this.expanded = false;
    const { hiding } = this;
    // A host may pass the same list back any number of times before it accepts, and a refused notice may leave
    // by itself later, so this says only that it went.
    if (hiding && this.settled && !this.rows.some(({ id }) => id === hiding.id)) {
      this.hiding = undefined;
      const words = formatMessage(getLocaleContext(this), 'attentionList.gone', '{title} is no longer listed.', { title: hiding.title });
      // The same words are not read out twice, so a second time they end in a space.
      this.announcement = words === this.announcement ? `${words}\u00a0` : words;
    }
  }

  /** Whether the list is the host's answer, not a stage on the way to one. */
  private get settled(): boolean {
    return this.stateKind === 'ready' || this.stateKind === 'empty';
  }

  protected override updated(): void {
    if (this.stateKind === 'ready') this.drawnIds = this.rows.map(({ id }) => id);
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready' && supplied !== 'offline') return supplied;
    return this.model && typeof this.label === 'string' && this.label.length <= ATTENTION_LIST_LIMITS.label ? supplied : 'error';
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override reportCompositionDefects(): void {
    if (this.rows.some(({ actionLabel }) => actionLabel && CONSENT_LABEL.test(actionLabel))) {
      warnDev(this, 'consent-action', 'has an action label that asks for consent, so the action is not drawn. Put the decision in an aui-action-card the page owns.');
    }
  }

  private get rows(): readonly AttentionListItem[] {
    return this.model ?? [];
  }

  private get limit(): number {
    const count = this.visibleCount;
    return Number.isInteger(count) && count >= 1 && count <= ATTENTION_LIST_LIMITS.visible ? count : DEFAULT_VISIBLE;
  }

  private get ariaLevelOfHeading(): number {
    const at = HEADING_LEVELS.indexOf(this.headingLevel);
    return (at < 0 ? HEADING_LEVELS.indexOf(DEFAULT_HEADING_LEVEL) : at) + 1;
  }

  private get heading(): string {
    return this.label.trim() || formatMessage(getLocaleContext(this), 'attentionList.heading', 'Needs attention');
  }

  /**
   * The nearest item still there, then the fold, then the heading. An item
   * that only folded away hands focus to the fold, never to another item,
   * whose action the next press would run.
   */
  private focusAfter(key: string): readonly string[] {
    const split = key.indexOf(':');
    const control = key.slice(0, split);
    const id = key.slice(split + 1);
    const at = this.drawnIds.indexOf(id);
    const near = split < 0 || at < 0 ? [] : [...this.drawnIds.slice(at), ...this.drawnIds.slice(0, at).reverse()];
    const other = control === 'hide' ? 'act' : 'hide';
    if (this.rows.some((row) => row.id === id)) return [`${other}:${id}`, 'fold', 'heading'];
    return [...near.flatMap((id) => [`${control}:${id}`, `${other}:${id}`]), 'fold', 'heading'];
  }

  override focus(): void {
    this.focusReturn.focus('heading');
  }

  private report(name: 'action-requested' | 'hide-requested', id: string): void {
    this.dispatchEvent(new CustomEvent<AttentionListItemDetail>(`aui-attention-list-${name}`, {
      detail: { id }, bubbles: true, composed: true,
    }));
  }

  private act(item: AttentionListItem): void {
    if (this.stateKind !== 'ready' || item.pending) return;
    if (this.hiding?.id === item.id) this.hiding = undefined;
    this.report('action-requested', item.id);
  }

  private hide(item: AttentionListItem): void {
    if (this.stateKind !== 'ready') return;
    this.hiding = { id: item.id, title: item.title };
    this.report('hide-requested', item.id);
  }

  protected override renderStreaming(): TemplateResult {
    return html`<div class="arriving">${this.rows.length > 0 ? this.renderReady() : nothing}${this.renderStateBlock('streaming')}</div>`;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span><span class="sk-block"></span>`;
  }

  private renderAction(item: AttentionListItem, index: number, context: LocaleContext): TemplateResult | typeof nothing {
    const label = item.actionLabel?.trim();
    if (!label || CONSENT_LABEL.test(label)) return nothing;
    const off = this.stateKind !== 'ready' || item.pending;
    return html`<button class="action" part="action" type="button" id=${`act-${index}`} data-focus-key=${`act:${item.id}`}
      aria-labelledby=${`act-${index} title-${index}`} aria-disabled=${off ? 'true' : nothing}
      @keydown=${ignoreHeldPress} @click=${() => this.act(item)}
    >${label}</button>${item.pending
      ? html`<span class="pending" part="pending">${formatMessage(context, 'attentionList.pending', 'Asked, waiting for an answer')}</span>`
      : nothing}`;
  }

  private renderItem(item: AttentionListItem, index: number, context: LocaleContext): TemplateResult {
    const hideName = formatMessage(context, 'attentionList.hide', 'Hide notice: {title}', { title: item.title });
    return html`<li class="item" part="item">
      <div class="text">
        <span class="title" part="title" id=${`title-${index}`} dir="auto">${item.title}</span>
        <span class="next-step" part="next-step" dir="auto">${item.nextStep}</span>
        <div class="actions">${this.renderAction(item, index, context)}</div>
      </div>
      ${item.hideable
        ? html`<button class="hide" part="hide" type="button" data-focus-key=${`hide:${item.id}`} aria-label=${hideName} title=${hideName}
            aria-describedby="hide-note" aria-disabled=${this.stateKind === 'ready' ? nothing : 'true'}
            @keydown=${ignoreHeldPress} @click=${() => this.hide(item)}
          ><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>`
        : nothing}
    </li>`;
  }

  private renderFold(folded: number, context: LocaleContext): TemplateResult | typeof nothing {
    if (folded <= 0) return nothing;
    const words = this.expanded
      ? formatMessage(context, 'attentionList.fewer', 'Show fewer')
      : formatMessage(context, 'attentionList.more', 'And {count} more', { count: formatNumber(folded, context) });
    return html`<button class="fold" part="fold" type="button" data-focus-key="fold" aria-expanded=${this.expanded ? 'true' : 'false'}
      aria-controls="items" @keydown=${ignoreHeldPress} @click=${() => { this.expanded = !this.expanded; }}>${words}</button>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const { rows } = this;
    const shown = this.expanded ? rows : rows.slice(0, this.limit);
    return html`<div class="root" part="root" ?data-empty=${rows.length === 0}>
      ${rows.length === 0 ? nothing : html`<section aria-labelledby="heading">
        <div class="heading" part="heading" id="heading" role="heading" aria-level=${this.ariaLevelOfHeading} tabindex="-1" data-focus-key="heading">${this.heading}
          <span class="count" part="count">${formatNumber(rows.length, context)}</span></div>
        <ul class="items" part="items" id="items" role="list">
          ${repeat(shown, ({ id }) => id, (item, index) => this.renderItem(item, index, context))}
        </ul>
        <div class="foot">
          ${this.renderFold(rows.length - this.limit, context)}
          ${shown.some(({ hideable }) => hideable)
            ? html`<p class="note" part="note" id="hide-note">${formatMessage(context, 'attentionList.hideNote', 'Hiding a notice does not fix what caused it.')}</p>`
            : nothing}
        </div>
      </section>`}
      <p class="visually-hidden" part="announcer" aria-live="polite" aria-atomic="true">${this.announcement}</p>
    </div>`;
  }
}

export const AttentionListEntry = defineComponent({
  name: 'AttentionList',
  tagName: 'aui-attention-list',
  description:
    'List the few ongoing conditions that need a person, most important first. Each has a plain statement of what is ' +
    'wrong, one sentence saying what to do next, and optionally one safe action such as opening or retrying. The first ' +
    'few show and the rest fold behind "And N more". With no items it draws nothing, so it can stay mounted. It is ' +
    'controlled: ActionRequested and HideRequested carry the item id, and an item leaves only when it leaves items. ' +
    'Hiding a notice does not fix the condition, and the list says so; bring the notice back if it matters again.',
  whenToUse:
    'Use it at the top of a page that watches several things, when a person must act on some of them.',
  doNotUse:
    'Do not use it for one message about the whole page; use Banner. Do not use it for a note beside content; use Callout. ' +
    'Do not use it for something that just happened; use Toast. Never put an approval in an action; use ActionCard.',
  alternatives: ['Banner', 'Callout', 'Toast', 'ActionCard', 'TaskList'],
  props: z.object({
    label: limitedText().max(ATTENTION_LIST_LIMITS.label).optional().describe('Heading of the list. Defaults to "Needs attention".'),
    headingLevel: z.enum(HEADING_LEVELS).optional().describe('Where the heading sits in the page outline. Defaults to h2.'),
    items: itemsSchema.describe('The conditions, most important first. Ids must be unique. An empty list draws nothing.'),
    visibleCount: wholeNumber().min(1).max(ATTENTION_LIST_LIMITS.visible).optional().describe('How many items show before the rest fold away. Defaults to 2.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Use empty only where saying "nothing needs you" is useful.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'headingLevel', kind: 'string' },
    { name: 'items', kind: 'json' },
    { name: 'visibleCount', kind: 'number' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ActionRequested: {
      browserName: 'aui-attention-list-action-requested',
      description: 'Report that a person pressed an item\'s action. Do it, then update or remove the item.',
      detail: z.object({ id: z.string().describe('The id of the item.') }),
    },
    HideRequested: {
      browserName: 'aui-attention-list-hide-requested',
      description: 'Report that a person wants to stop seeing a notice. Remove the item; its condition is still there.',
      detail: z.object({ id: z.string().describe('The id of the item.') }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'heading', 'count', 'items', 'item', 'title', 'next-step', 'action', 'pending', 'hide', 'fold', 'note', 'announcer',
    'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      state: 'ready',
      items: [
        { id: 'backup', title: 'The photo backup has not run for two days', nextStep: 'Plug in the backup drive, then try again.', actionLabel: 'Try again', pending: true },
        { id: 'certificate', title: 'The site certificate ends on Friday', nextStep: 'Renew it before then so visitors do not see a warning.', actionLabel: 'Open certificates', hideable: true },
        { id: 'battery', title: 'The hallway sensor battery is low', nextStep: 'Replace the battery this week.', hideable: true },
        { id: 'storage', title: 'The shared drive is nearly full', nextStep: 'Move or delete old recordings.', actionLabel: 'See the largest files' },
      ],
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-attention-list
      label=${String(props.label ?? '')}
      heading-level=${String(props.headingLevel ?? DEFAULT_HEADING_LEVEL)}
      .items=${(props.items as AttentionListItem[]) ?? []}
      .visibleCount=${(props.visibleCount as number | undefined) ?? DEFAULT_VISIBLE}
      state=${String(props.state ?? 'ready')}
      @aui-attention-list-action-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-attention-list-hide-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-attention-list>
  `,
});

registerComponent(AttentionListEntry);
