import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
// Bare specifier, never '../avatar/avatar.js': a relative path inlines the
// avatar into this bundle and @customElement('aui-avatar') runs twice.
import '@ahling_dev/agent-ui-core/components/avatar';
import styles from './person-profile.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this person' },
  streaming: {
    title: 'Still loading details for this person',
    detail: 'Their team and recent items may appear shortly.',
  },
  empty: {
    title: 'No person selected',
    detail: 'Choose someone to see who they are and how to reach them.',
    action: 'Find someone',
  },
  error: {
    title: 'Could not show this person',
    detail: 'They arrived without a name or an id.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the details received so far',
    detail: 'The connection dropped, so presence and contact options are paused.',
    action: 'Reconnect',
  },
  ready: { title: 'Person' },
} as const satisfies SurfaceStateCopy;

export const PERSON_PRESENCES = ['available', 'busy', 'do-not-disturb', 'away', 'offline', 'unknown'] as const;
export type PersonPresence = (typeof PERSON_PRESENCES)[number];

export const PERSON_PROFILE_VARIANTS = ['compact', 'expanded'] as const;
export type PersonProfileVariant = (typeof PERSON_PROFILE_VARIANTS)[number];

export const PERSON_PROFILE_TEXT_LIMITS = Object.freeze({
  id: 200,
  name: 160,
  jobTitle: 160,
  department: 160,
  email: 320,
  imageUrl: 2_048,
  label: 128,
  itemTitle: 512,
  source: 64,
});

/** Bounds on how many rows one card materialises. */
export const PERSON_PROFILE_LIST_LIMITS = Object.freeze({ managers: 12, memberships: 100, recentItems: 20, contactActions: 6 });

const DEFAULT_MAX_MEMBERSHIPS = 4;

const PRESENCE_LABEL: Record<PersonPresence, string> = {
  available: 'Available',
  busy: 'Busy',
  'do-not-disturb': 'Do not disturb',
  away: 'Away',
  offline: 'Offline',
  unknown: 'Presence unknown',
};

const idSchema = limitedText().trim().min(1).max(PERSON_PROFILE_TEXT_LIMITS.id);

const managerSchema = z.object({
  id: idSchema.describe('Opaque person id, returned when this manager is opened.'),
  name: limitedText().trim().min(1).max(PERSON_PROFILE_TEXT_LIMITS.name).describe('The manager\'s display name.'),
  jobTitle: limitedText().max(PERSON_PROFILE_TEXT_LIMITS.jobTitle).optional().describe('The manager\'s job title, when known.'),
});

const membershipSchema = z.object({
  id: idSchema.describe('Opaque group or team id.'),
  name: limitedText().trim().min(1).max(PERSON_PROFILE_TEXT_LIMITS.label).describe('The group or team name.'),
});

const recentItemSchema = z.object({
  id: idSchema.describe('Opaque item id, returned when the item is opened.'),
  title: limitedText().trim().min(1).max(PERSON_PROFILE_TEXT_LIMITS.itemTitle).describe('The item\'s title.'),
  source: limitedText().max(PERSON_PROFILE_TEXT_LIMITS.source).optional().describe('Where the item lives, as a short chip, e.g. "Mail" or "Files".'),
});

const contactActionSchema = z.object({
  action: limitedText().trim().min(1).max(PERSON_PROFILE_TEXT_LIMITS.id).describe('Opaque host-owned contact channel, e.g. "chat" or "email". Never a URL.'),
  label: limitedText().trim().min(1).max(PERSON_PROFILE_TEXT_LIMITS.label).describe('The button text, e.g. "Send a message".'),
});

export type PersonManager = z.infer<typeof managerSchema>;
export type PersonMembership = z.infer<typeof membershipSchema>;
export type PersonRecentItem = z.infer<typeof recentItemSchema>;
export type PersonContactAction = z.infer<typeof contactActionSchema>;

function boundedText(value: unknown, limit: number): string {
  if (typeof value !== 'string') return '';
  if (value.length <= limit) return value;
  let end = limit - 1;
  const previous = value.charCodeAt(end - 1);
  const current = value.charCodeAt(end);
  if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff) end -= 1;
  return `${value.slice(0, end)}…`;
}

function nonBlank(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function listOf<T>(value: unknown, keep: (item: Record<string, unknown>) => boolean, limit: number): T[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object' && keep(item))
    .slice(0, limit) as T[];
}

/**
 * One person: who they are, whether they are around, how to reach them, and
 * where they sit.
 *
 * ### Two sizes of the same facts
 *
 * `compact` is a row in a result list — portrait with presence, name, title,
 * and the contact actions; its name is a control that asks the host to open
 * the full profile. `expanded` adds the department, the manager chain as a
 * breadcrumb up the organization, group and team membership with a "+N"
 * overflow, and the items this person recently shared. Both are driven by the
 * same props, so a host swaps the variant without reshaping its data.
 *
 * ### Presence is words first
 *
 * The dot on the portrait is colour AND shape, and the presence is always
 * written beside the name. A colour-only dot tells nothing to a screen reader
 * or anyone who cannot tell green from red.
 *
 * ### It composes the avatar, not the user card
 *
 * `aui-user-card` is the signed-in account at a sidebar's floor, with an
 * account menu; a directory profile is someone else. The part both share —
 * initials that survive a failed picture — is `aui-avatar`, composed here.
 *
 * ### It never contacts anyone
 *
 * Contact, open-person, and open-item controls report opaque ids through
 * `aui-contact`, `aui-open-person`, and `aui-open-item`. There is no
 * `mailto:`, no link, and no directory lookup in this element.
 */
@customElement('aui-person-profile')
export class PersonProfile extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Opaque person id, returned in every event. */
  @property({ type: String, attribute: 'person-id' }) accessor personId = '';

  /** The person's display name. */
  @property({ type: String }) accessor name = '';

  /** Their job title. */
  @property({ type: String, attribute: 'job-title' }) accessor jobTitle = '';

  /** Their department. Shown in the expanded variant. */
  @property({ type: String }) accessor department = '';

  /** Their email address, shown as text only. */
  @property({ type: String }) accessor email = '';

  /** Where their picture lives, if there is one. */
  @property({ type: String, attribute: 'image-url' }) accessor imageUrl = '';

  /** Whether they are around right now. */
  @property({ type: String }) accessor presence: PersonPresence = 'unknown';

  /** compact for a list row; expanded for a detail panel. */
  @property({ type: String, reflect: true }) accessor variant: PersonProfileVariant = 'expanded';

  /** Contact buttons, in order. */
  @property({ type: Array, attribute: false }) accessor contactActions: readonly PersonContactAction[] = [];

  /** Their management chain, nearest manager first. */
  @property({ type: Array, attribute: false }) accessor managers: readonly PersonManager[] = [];

  /** Groups and teams they belong to. */
  @property({ type: Array, attribute: false }) accessor memberships: readonly PersonMembership[] = [];

  /** How many memberships show before the rest collapse into "+N". */
  @property({ type: Number, attribute: 'max-memberships' }) accessor maxMemberships = DEFAULT_MAX_MEMBERSHIPS;

  /** Items this person recently shared. */
  @property({ type: Array, attribute: false }) accessor recentItems: readonly PersonRecentItem[] = [];

  /** Whether the collapsed memberships are revealed. Display-only. */
  @state() private accessor membershipsExpanded = false;

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    const hasId = nonBlank(this.personId);
    const hasName = nonBlank(this.name);
    if (!hasId && !hasName) return 'empty';
    return hasId && hasName ? supplied : 'error';
  }

  /**
   * A profile panel that jumps from a three-line silhouette to its full
   * height pushes everything below it. The arrival states keep the ready box
   * (`docs/components/states.md`, "Reserved size"); `renderReady` draws from
   * blank props and disables every control until `ready`.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /** A stale presence or contact list is still worth reading, marked stale. */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /** Portrait beside the name and title lines. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span
      ><span class="sk-line"></span><span class="sk-line"></span>`;
  }

  private emit(name: 'aui-contact' | 'aui-open-person' | 'aui-open-item', detail: Record<string, string>): void {
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private get presenceKind(): PersonPresence {
    return PERSON_PRESENCES.includes(this.presence) ? this.presence : 'unknown';
  }

  private get variantKind(): PersonProfileVariant {
    return PERSON_PROFILE_VARIANTS.includes(this.variant) ? this.variant : 'expanded';
  }

  private renderContacts(personId: string, disabled: boolean): TemplateResult | typeof nothing {
    const actions = listOf<PersonContactAction>(
      this.contactActions,
      (a) => nonBlank(a.action) && nonBlank(a.label),
      PERSON_PROFILE_LIST_LIMITS.contactActions,
    );
    if (actions.length === 0) return nothing;
    return html`<div class="contacts" part="contacts">
      ${actions.map((a) => html`<button
        type="button"
        class="contact"
        part="contact"
        ?disabled=${disabled}
        @click=${() => this.emit('aui-contact', { personId, action: boundedText(a.action, PERSON_PROFILE_TEXT_LIMITS.id) })}
      >${boundedText(a.label, PERSON_PROFILE_TEXT_LIMITS.label)}</button>`)}
    </div>`;
  }

  private renderManagers(disabled: boolean): TemplateResult | typeof nothing {
    const context = getLocaleContext(this);
    const managers = listOf<PersonManager>(
      this.managers,
      (m) => nonBlank(m.id) && nonBlank(m.name),
      PERSON_PROFILE_LIST_LIMITS.managers,
    );
    if (managers.length === 0) return nothing;
    // Supplied nearest-first; read as a breadcrumb from the top of the org down.
    const chain = [...managers].reverse();
    return html`<nav class="managers" part="managers" aria-label=${formatMessage(context, 'personProfile.reportsTo', 'Reports to')}>
      <span class="section-label" aria-hidden="true">${formatMessage(context, 'personProfile.reportsTo', 'Reports to')}</span>
      <ol class="chain">
        ${chain.map((m) => html`<li class="crumb">
          <button
            type="button"
            class="manager"
            part="manager"
            ?disabled=${disabled}
            title=${boundedText(m.jobTitle, PERSON_PROFILE_TEXT_LIMITS.jobTitle) || nothing}
            @click=${() => this.emit('aui-open-person', { personId: boundedText(m.id, PERSON_PROFILE_TEXT_LIMITS.id) })}
          >${boundedText(m.name, PERSON_PROFILE_TEXT_LIMITS.name)}</button>
        </li>`)}
      </ol>
    </nav>`;
  }

  private renderMemberships(): TemplateResult | typeof nothing {
    const context = getLocaleContext(this);
    const all = listOf<PersonMembership>(
      this.memberships,
      (m) => nonBlank(m.id) && nonBlank(m.name),
      PERSON_PROFILE_LIST_LIMITS.memberships,
    );
    if (all.length === 0) return nothing;
    const max = Number.isFinite(this.maxMemberships) && this.maxMemberships > 0 ? Math.floor(this.maxMemberships) : all.length;
    const hidden = Math.max(all.length - max, 0);
    const visible = this.membershipsExpanded ? all : all.slice(0, max);
    return html`<div class="section" part="memberships">
      <span class="section-label" id="memberships-label">${formatMessage(context, 'personProfile.memberships', 'Groups and teams')}</span>
      <ul class="tags" id="memberships-list" aria-labelledby="memberships-label">
        ${visible.map((m) => html`<li class="tag" part="membership" dir="auto">${boundedText(m.name, PERSON_PROFILE_TEXT_LIMITS.label)}</li>`)}
      </ul>
      ${hidden === 0
        ? nothing
        : html`<button
            type="button"
            class="overflow"
            part="overflow"
            aria-expanded=${String(this.membershipsExpanded)}
            aria-controls="memberships-list"
            aria-label=${this.membershipsExpanded
              ? formatMessage(context, 'personProfile.showFewer', 'Show fewer groups')
              : formatMessage(context, 'personProfile.showMore', 'Show {count} more groups', { count: hidden })}
            @click=${() => { this.membershipsExpanded = !this.membershipsExpanded; }}
          >${this.membershipsExpanded
            ? formatMessage(context, 'personProfile.fewer', 'Fewer')
            : formatMessage(context, 'personProfile.more', '+{count}', { count: hidden })}</button>`}
    </div>`;
  }

  private renderRecent(disabled: boolean): TemplateResult | typeof nothing {
    const context = getLocaleContext(this);
    const items = listOf<PersonRecentItem>(
      this.recentItems,
      (i) => nonBlank(i.id) && nonBlank(i.title),
      PERSON_PROFILE_LIST_LIMITS.recentItems,
    );
    if (items.length === 0) return nothing;
    return html`<div class="section" part="recent">
      <span class="section-label" id="recent-label">${formatMessage(context, 'personProfile.recent', 'Recently shared')}</span>
      <ul class="recent-list" aria-labelledby="recent-label">
        ${items.map((item) => {
          const source = boundedText(item.source, PERSON_PROFILE_TEXT_LIMITS.source).trim();
          return html`<li>
            <button
              type="button"
              class="item"
              part="item"
              ?disabled=${disabled}
              @click=${() => this.emit('aui-open-item', { itemId: boundedText(item.id, PERSON_PROFILE_TEXT_LIMITS.id) })}
            >${source ? html`<span class="source" part="source">${source}</span>` : nothing}<span class="item-title" dir="auto">${boundedText(item.title, PERSON_PROFILE_TEXT_LIMITS.itemTitle)}</span></button>
          </li>`;
        })}
      </ul>
    </div>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const variant = this.variantKind;
    const presence = this.presenceKind;
    const disabled = this.stateKind !== 'ready';
    const personId = boundedText(this.personId, PERSON_PROFILE_TEXT_LIMITS.id);
    const name = boundedText(this.name, PERSON_PROFILE_TEXT_LIMITS.name);
    const jobTitle = boundedText(this.jobTitle, PERSON_PROFILE_TEXT_LIMITS.jobTitle).trim();
    const department = boundedText(this.department, PERSON_PROFILE_TEXT_LIMITS.department).trim();
    const email = boundedText(this.email, PERSON_PROFILE_TEXT_LIMITS.email).trim();
    const imageUrl = boundedText(this.imageUrl, PERSON_PROFILE_TEXT_LIMITS.imageUrl);
    const presenceLabel = formatMessage(context, `personProfile.presence.${presence}`, PRESENCE_LABEL[presence]);
    const expanded = variant === 'expanded';

    return html`<article class="root" part="root" data-variant=${variant} aria-labelledby="person-name">
      <div class="identity">
        <span class="portrait">
          <aui-avatar class="avatar" part="avatar" name=${name} image-url=${imageUrl} size=${expanded ? 'lg' : 'md'} shape="circle" state="ready" aria-hidden="true"></aui-avatar>
          <span class="presence-dot" part="presence-dot" data-presence=${presence} aria-hidden="true"></span>
        </span>
        <div class="copy">
          ${expanded
            ? html`<span class="name" part="name" id="person-name" dir="auto">${name}</span>`
            : html`<button
                type="button"
                class="name name-button"
                part="name"
                id="person-name"
                dir="auto"
                ?disabled=${disabled}
                @click=${() => this.emit('aui-open-person', { personId })}
              >${name}</button>`}
          ${jobTitle ? html`<span class="title" part="title" dir="auto">${jobTitle}</span>` : nothing}
          <span class="presence" part="presence" data-presence=${presence}>${presenceLabel}</span>
          ${expanded && department ? html`<span class="department" part="department" dir="auto">${department}</span>` : nothing}
          ${expanded && email ? html`<span class="email" part="email">${email}</span>` : nothing}
        </div>
      </div>
      ${this.renderContacts(personId, disabled)}
      ${expanded ? html`<div class="details" part="details">${this.renderManagers(disabled)}${this.renderMemberships()}${this.renderRecent(disabled)}</div>` : nothing}
    </article>`;
  }
}

export const PersonProfileEntry = defineComponent({
  name: 'PersonProfile',
  tagName: 'aui-person-profile',
  description:
    'Show one person from a directory: portrait with presence, name, job title, department, and ' +
    'the ways to reach them. Use variant "compact" for a row in a people list (its name opens the ' +
    'full profile) and "expanded" for a detail panel, which adds the manager chain as a breadcrumb ' +
    'up the organization, group and team membership with a "+N" overflow, and recently shared ' +
    'items with their source. Give managers nearest-first. Every control reports opaque ids only — ' +
    'the host opens people and items and starts a chat, call, or email.',
  props: z.object({
    personId: idSchema.describe('Opaque id of this person, returned in every event.'),
    name: limitedText().trim().min(1).max(PERSON_PROFILE_TEXT_LIMITS.name).describe('The person\'s display name.'),
    jobTitle: limitedText().max(PERSON_PROFILE_TEXT_LIMITS.jobTitle).optional().describe('Their job title.'),
    department: limitedText().max(PERSON_PROFILE_TEXT_LIMITS.department).optional().describe('Their department. Shown when expanded.'),
    email: limitedText().max(PERSON_PROFILE_TEXT_LIMITS.email).optional().describe('Their email address, shown as plain text when expanded.'),
    imageUrl: limitedText().max(PERSON_PROFILE_TEXT_LIMITS.imageUrl).optional().describe('Where their picture lives. Initials show when absent or broken.'),
    presence: z.enum(PERSON_PRESENCES).optional().describe('Whether they are around: available, busy, do-not-disturb, away, offline, or unknown.'),
    variant: z.enum(PERSON_PROFILE_VARIANTS).optional().describe('compact for a list row; expanded (default) for a detail panel.'),
    contactActions: z.array(contactActionSchema).max(PERSON_PROFILE_LIST_LIMITS.contactActions).optional().describe('Contact buttons in order, each an opaque action and a label.'),
    managers: z.array(managerSchema).max(PERSON_PROFILE_LIST_LIMITS.managers).optional().describe('Management chain, nearest manager first.'),
    memberships: z.array(membershipSchema).max(PERSON_PROFILE_LIST_LIMITS.memberships).optional().describe('Groups and teams they belong to.'),
    maxMemberships: wholeNumber().positive().optional().describe('How many memberships show before "+N". Defaults to 4.'),
    recentItems: z.array(recentItemSchema).max(PERSON_PROFILE_LIST_LIMITS.recentItems).optional().describe('Items this person recently shared, newest first.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the person is known.'),
  }),
  elementProperties: [
    { name: 'personId', kind: 'string' },
    { name: 'name', kind: 'string' },
    { name: 'jobTitle', kind: 'string' },
    { name: 'department', kind: 'string' },
    { name: 'email', kind: 'string' },
    { name: 'imageUrl', kind: 'string' },
    { name: 'presence', kind: 'string' },
    { name: 'variant', kind: 'string' },
    { name: 'contactActions', kind: 'json' },
    { name: 'managers', kind: 'json' },
    { name: 'memberships', kind: 'json' },
    { name: 'maxMemberships', kind: 'number' },
    { name: 'recentItems', kind: 'json' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    OpenPerson: {
      browserName: 'aui-open-person',
      description: 'Ask the host to open a person: this one from the compact name, or a manager from the chain.',
      detail: z.object({ personId: z.string().describe('The opaque id of the person to open.') }),
    },
    Contact: {
      browserName: 'aui-contact',
      description: 'Ask the host to reach this person through one contact channel.',
      detail: z.object({
        personId: z.string().describe('The opaque id of the person to contact.'),
        action: z.string().describe('The opaque contact action that was chosen.'),
      }),
    },
    OpenItem: {
      browserName: 'aui-open-item',
      description: 'Ask the host to open one recently shared item.',
      detail: z.object({ itemId: z.string().describe('The opaque id of the item to open.') }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'avatar', 'presence-dot', 'name', 'title', 'presence', 'department', 'email', 'contacts', 'contact',
    'details', 'managers', 'manager', 'memberships', 'membership', 'overflow', 'recent', 'item', 'source',
    'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      personId: 'person-1',
      name: 'Dana Whitfield',
      jobTitle: 'Operations Lead',
      department: 'Client Services',
      email: 'dana@example.com',
      imageUrl: './avatar-preview.png#aui-catalog-preview',
      presence: 'available',
      variant: 'expanded',
      contactActions: [
        { action: 'chat', label: 'Message' },
        { action: 'email', label: 'Email' },
        { action: 'call', label: 'Call' },
      ],
      managers: [
        { id: 'person-2', name: 'Ravi Menon', jobTitle: 'Director of Operations' },
        { id: 'person-3', name: 'Alex Moreno', jobTitle: 'Chief Operating Officer' },
      ],
      memberships: [
        { id: 'g1', name: 'Client Services' },
        { id: 'g2', name: 'Onboarding' },
        { id: 'g3', name: 'Renewals' },
        { id: 'g4', name: 'All staff' },
        { id: 'g5', name: 'Office – Denver' },
        { id: 'g6', name: 'Safety committee' },
      ],
      maxMemberships: 3,
      recentItems: [
        { id: 'i1', title: 'Renewal checklist', source: 'Files' },
        { id: 'i2', title: 'Onboarding schedule', source: 'Mail' },
      ],
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-person-profile
      person-id=${String(props.personId ?? '')}
      name=${String(props.name ?? '')}
      job-title=${String(props.jobTitle ?? '')}
      department=${String(props.department ?? '')}
      email=${String(props.email ?? '')}
      image-url=${String(props.imageUrl ?? '')}
      presence=${String(props.presence ?? 'unknown')}
      variant=${String(props.variant ?? 'expanded')}
      .contactActions=${(props.contactActions as PersonContactAction[]) ?? []}
      .managers=${(props.managers as PersonManager[]) ?? []}
      .memberships=${(props.memberships as PersonMembership[]) ?? []}
      max-memberships=${Number(props.maxMemberships ?? DEFAULT_MAX_MEMBERSHIPS)}
      .recentItems=${(props.recentItems as PersonRecentItem[]) ?? []}
      state=${String(props.state ?? 'ready')}
      @aui-open-person=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-contact=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-open-item=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-person-profile>
  `,
});

registerComponent(PersonProfileEntry);
