import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, formatNumber, getLocaleContext } from '../../localization.js';
import { FocusReturnController } from '../../controllers/focus-return-controller.js';
import { ignoreHeldPress } from '../../keyboard-navigation.js';
// Bare specifiers: each component bundles on its own, and a relative path would define these twice.
import '@ahling_dev/agent-ui-core/components/avatar';
import '@ahling_dev/agent-ui-core/components/popover';
import type { Popover } from '@ahling_dev/agent-ui-core/components/popover';
import styles from './presence-stack.css?inline';

const STATE_COPY = {
  loading: { title: 'Checking who is here' },
  streaming: { title: 'Still finding out who is here' },
  empty: { title: 'Nobody is here right now', detail: 'People appear when they open this.', action: 'Invite someone' },
  error: { title: 'Could not show who is here', detail: 'A person has no name, an id is used twice, or there are too many.', action: 'Retry' },
  offline: { title: 'Showing who was here before the connection dropped', action: 'Reconnect' },
  ready: { title: 'Here now' },
} as const satisfies SurfaceStateCopy;

export const PRESENCE_STACK_LIMITS = Object.freeze({ id: 128, name: 120, detail: 160, imageUrl: 2_048, people: 200, visible: 8 });
export const PRESENCE_STACK_SIZES = ['sm', 'md', 'lg'] as const;
export type PresenceStackSize = (typeof PRESENCE_STACK_SIZES)[number];
const DEFAULT_VISIBLE = 3;

const personSchema = z.object({
  id: limitedText().trim().min(1).max(PRESENCE_STACK_LIMITS.id).describe('Stable identity, unique in the list. One entry per person, not per open tab.'),
  name: limitedText().trim().min(1).max(PRESENCE_STACK_LIMITS.name).describe('The person\'s display name.'),
  detail: limitedText().max(PRESENCE_STACK_LIMITS.detail).optional().describe('What they are doing or their part in it, such as "Editing the budget". Shown in the list only.'),
  imageUrl: limitedText().max(PRESENCE_STACK_LIMITS.imageUrl).optional().describe('Picture of the person. Initials show until the host lets a remote picture load, as in Avatar.'),
});
const peopleSchema = z.array(personSchema).max(PRESENCE_STACK_LIMITS.people);

/** One person who is here now. */
export type PresenceStackPerson = z.infer<typeof personSchema>;

function readPeople(people: unknown): readonly PresenceStackPerson[] | undefined {
  const parsed = peopleSchema.safeParse(people);
  if (!parsed.success || new Set(parsed.data.map(({ id }) => id)).size !== parsed.data.length) return undefined;
  return parsed.data;
}

/**
 * Who is here now, as overlapping avatars that open a list of names.
 *
 * The whole stack is ONE button. Avatars come and go inside it, so nobody
 * leaving can take the keyboard position with them, and the list in the
 * popover holds no controls for the same reason.
 *
 * Arrivals and departures are never announced. In a busy room that would talk
 * over everything else; the count is in the button's name for whoever asks.
 *
 * With nobody here a `ready` stack draws nothing, except while the person is
 * on it: then the button stays, saying so, until focus moves away.
 *
 * Pictures go through `aui-avatar`, so a remote one is loaded only after the
 * host approves the `aui-avatar-image-url-requested` event, which passes out
 * through this element.
 */
@customElement('aui-presence-stack')
export class PresenceStack extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The people here now, in the order to show them. */
  @property({ type: Array }) accessor people: readonly PresenceStackPerson[] = [];

  /** How many avatars show before "+N". */
  @property({ type: Number, attribute: 'visible-count' }) accessor visibleCount = DEFAULT_VISIBLE;

  /** Avatar size. */
  @property({ type: String, reflect: true }) accessor size: PresenceStackSize = 'md';

  @state() private accessor open = false;
  /**
   * True for the moment the list closes because focus went elsewhere.
   * `aui-popover` hands focus back to its opener whenever it closes, which
   * here would pull it from where the person just went. A disabled button
   * cannot take it.
   */
  @state() private accessor leaving = false;

  private model: readonly PresenceStackPerson[] | undefined;
  private readonly focusReturn = new FocusReturnController(this, {
    available: () => this.drawsPeople,
    fallback: () => [],
  });

  override disconnectedCallback(): void {
    this.open = false;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has('people') || !this.model) this.model = readPeople(this.people);
    if (!PRESENCE_STACK_SIZES.includes(this.size)) this.size = 'md';
    if (!this.drawsPeople) this.open = false;
  }

  protected override updated(): void {
    if (!this.leaving) return;
    void Promise.resolve(this.list?.updateComplete).then(() => { this.leaving = false; });
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    return (supplied === 'ready' || supplied === 'offline') && !this.model ? 'error' : supplied;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  private get drawsPeople(): boolean {
    const kind = this.stateKind;
    return kind === 'ready' || kind === 'offline' || kind === 'streaming';
  }

  private get list(): Popover | null {
    return this.shadowRoot?.querySelector<Popover>('aui-popover') ?? null;
  }

  private get limit(): number {
    const count = this.visibleCount;
    return Number.isInteger(count) && count >= 1 && count <= PRESENCE_STACK_LIMITS.visible ? count : DEFAULT_VISIBLE;
  }

  override focus(): void {
    this.focusReturn.focus('trigger');
  }

  private countWords(count: number): string {
    const context = getLocaleContext(this);
    if (this.stateKind === 'offline') {
      return count === 1
        ? formatMessage(context, 'presenceStack.was.one', '1 person was here')
        : formatMessage(context, 'presenceStack.was.other', '{count} people were here', { count: formatNumber(count, context) });
    }
    if (count === 0) return formatMessage(context, 'presenceStack.none', 'Nobody is here now');
    return count === 1
      ? formatMessage(context, 'presenceStack.here.one', '1 person here now')
      : formatMessage(context, 'presenceStack.here.other', '{count} people here now', { count: formatNumber(count, context) });
  }

  private onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    // No target means the window lost focus or a press landed on nothing; the popover answers that press itself.
    if (this.open && next instanceof Node && !(event.currentTarget as Element).contains(next) && !this.list?.shadowRoot?.contains(next)) {
      this.leaving = true;
      this.open = false;
    }
    if (this.model?.length === 0) this.requestUpdate();
  }

  /** The popover answers Escape inside its panel. This is for the button beside it. */
  private onTriggerKey(event: KeyboardEvent): void {
    ignoreHeldPress(event);
    if (event.key !== 'Escape' || !this.open) return;
    event.preventDefault();
    event.stopPropagation();
    this.open = false;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span><span class="sk-circle"></span><span class="sk-circle"></span></span>`;
  }

  protected override renderStreaming(): TemplateResult {
    return html`<div class="arriving">${this.renderReady()}${this.renderStateBlock('streaming')}</div>`;
  }

  private renderAvatar(person: PresenceStackPerson, size: PresenceStackSize): TemplateResult {
    return html`<aui-avatar class="avatar" part="avatar" aria-hidden="true" live-region-mode="delegated"
      name=${person.name} image-url=${person.imageUrl ?? ''} size=${size}></aui-avatar>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const people = this.model ?? [];
    const held = this.open || this.leaving || (this.shadowRoot?.activeElement ?? null) !== null;
    if (people.length === 0 && !held) return html`<div class="root" part="root"></div>`;

    // One hidden person takes the same room as "+1", so show the person.
    const shown = people.length <= this.limit + 1 ? people : people.slice(0, this.limit);
    const rest = people.length - shown.length;
    const words = this.countWords(people.length);
    return html`<div class="root" part="root" @focusout=${(event: FocusEvent) => this.onFocusOut(event)}>
      <button class="trigger" part="trigger" type="button" data-focus-key="trigger"
        aria-label=${words} aria-haspopup="dialog" aria-expanded=${this.open ? 'true' : 'false'} ?disabled=${this.leaving}
        @keydown=${(event: KeyboardEvent) => this.onTriggerKey(event)} @click=${() => { this.open = !this.open; }}>
        ${people.length === 0 ? html`<span class="nobody">${words}</span>` : nothing}
        ${repeat(shown, ({ id }) => id, (person) => this.renderAvatar(person, this.size))}
        ${rest > 0
          ? html`<span class="more" part="more" dir="ltr" aria-hidden="true">${formatMessage(context, 'presenceStack.more', '+{count}', { count: formatNumber(rest, context) })}</span>`
          : nothing}
      </button>
      <aui-popover data-focus-key="trigger" dismissible live-region-mode="delegated" .open=${this.open} heading=${words}
        @aui-popover-dismissed=${(event: Event) => { event.stopPropagation(); this.open = false; }}>
        ${this.open ? html`<ul class="people" role="list">
          ${repeat(people, ({ id }) => id, (person) => html`<li class="person">
            ${this.renderAvatar(person, 'md')}
            <span class="words">
              <span class="name" dir="auto">${person.name}</span>
              ${person.detail?.trim() ? html`<span class="detail" dir="auto">${person.detail}</span>` : nothing}
            </span>
          </li>`)}
        </ul>` : nothing}
      </aui-popover>
    </div>`;
  }
}

export const PresenceStackEntry = defineComponent({
  name: 'PresenceStack',
  tagName: 'aui-presence-stack',
  description:
    'Show who is here right now, such as the people with this page or document open, as a small stack of overlapping ' +
    'avatars. After the first few it says "+N". Pressing it opens a list with every name and, if given, what each person ' +
    'is doing. Send a new people list whenever someone joins or leaves; changes are not announced. With nobody here it ' +
    'draws nothing. A remote picture loads only after the host approves it, exactly as in Avatar.',
  whenToUse:
    'Use it in the header of something several people can have open at once.',
  doNotUse:
    'Do not use it for one person; use Avatar or UserCard. Do not use it for everyone who has access or to change roles; ' +
    'use MembersTable. Do not use it to choose people; use PeoplePicker.',
  alternatives: ['Avatar', 'UserCard', 'MembersTable', 'PeoplePicker'],
  props: z.object({
    people: peopleSchema.describe('The people here now, in the order to show them. Ids must be unique. An empty list draws nothing.'),
    visibleCount: wholeNumber().min(1).max(PRESENCE_STACK_LIMITS.visible).optional().describe('How many avatars show before "+N". Defaults to 3.'),
    size: z.enum(PRESENCE_STACK_SIZES).optional().describe('Avatar size in the stack. Defaults to "md".'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'people', kind: 'json' },
    { name: 'visibleCount', kind: 'number' },
    { name: 'size', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: [
    'root', 'trigger', 'avatar', 'more', 'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      state: 'ready',
      people: [
        { id: 'amara', name: 'Amara Okafor', detail: 'Editing the budget' },
        { id: 'jonas', name: 'Jonas Lindqvist', detail: 'Reading' },
        { id: 'mei', name: 'Mei Tanaka', detail: 'Commenting on the timeline' },
        { id: 'rafael', name: 'Rafael Souza', detail: 'Reading' },
        { id: 'priya', name: 'Priya Nair' },
      ],
    },
  },
  render: ({ props }) => html`
    <aui-presence-stack
      .people=${(props.people as PresenceStackPerson[]) ?? []}
      .visibleCount=${(props.visibleCount as number | undefined) ?? DEFAULT_VISIBLE}
      size=${String(props.size ?? 'md')}
      state=${String(props.state ?? 'ready')}
    ></aui-presence-stack>
  `,
});

registerComponent(PresenceStackEntry);
