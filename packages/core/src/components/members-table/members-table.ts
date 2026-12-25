import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { formatMessage, type LocaleContext } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
// Bare specifiers, NOT relative paths. Each component is bundled separately
// with @ahling_dev/agent-ui-core/* external, so a relative import is INLINED and
// @customElement runs a second time — "the name has already been used with
// this registry" — which breaks the build for every component, not just this
// one. split-shell.ts learned this the same way.
import '@ahling_dev/agent-ui-core/components/avatar';
import '@ahling_dev/agent-ui-core/components/tag';
import '@ahling_dev/agent-ui-core/components/status-pill';
import styles from './members-table.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading who has access' },
  streaming: {
    title: 'Still loading the people here',
    detail: 'More may follow the ones already listed.',
  },
  empty: {
    title: 'Nobody has access yet',
    detail: 'Invite someone and they will appear here with the role you give them.',
    action: 'Invite someone',
  },
  error: {
    title: 'Could not load who has access',
    detail: 'The list of people arrived without the roles that say what each of them may do.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while loading access',
    detail: 'What is listed here is the last thing received, and roles may have changed since.',
    action: 'Reconnect',
  },
  ready: { title: 'People with access' },
} as const satisfies SurfaceStateCopy;

/**
 * How a member's standing is drawn.
 *
 * A closed set, and named for the STANDING rather than a colour, for the reason
 * `Box`'s surface roles are: a consumer who writes a colour has put one theme's
 * palette somewhere no theme switch can reach.
 */
export const MEMBER_STANDINGS = ['active', 'invited', 'suspended'] as const;
export type MemberStanding = (typeof MEMBER_STANDINGS)[number];

const memberSchema = z.object({
  id: z.string().describe('Stable identifier for this person. Reported back on every event.'),
  name: z.string().describe('The full name, as the person would write it themselves.'),
  email: z
    .string()
    .optional()
    .describe('Shown under the name. Include it whenever two people could share a name.'),
  role: z
    .string()
    .optional()
    .describe('What this person may do, in the words your product uses — "Owner", "Can edit".'),
  standing: z
    .enum(MEMBER_STANDINGS)
    .optional()
    .describe(
      'How their access stands: "active", "invited" (accepted nothing yet) or "suspended". ' +
        'Defaults to "active".',
    ),
  avatar: z
    .string()
    .optional()
    .describe('Image URL for their picture. Left out, the name is reduced to initials.'),
});

export type Member = z.infer<typeof memberSchema>;

function defaultCopy(context: LocaleContext, value: string, fallback: string, id: string): string {
  return value === fallback ? formatMessage(context, id, fallback) : value;
}

const menuRequestedDetailSchema = z.object({
  id: z.string().describe('The id of the member whose menu was asked for.'),
  name: z.string().describe('That member\'s name, so a host can label its own menu.'),
});

/**
 * Everyone with access to something, what each of them may do, and the way in
 * to change it.
 *
 * ### Why this is a catalog entry and not a copy-paste recipe
 *
 * Blocks in most libraries are snippets: you copy the markup and own it
 * forever. That does not survive contact with this one, because everything
 * here is manifest-driven — `packages/core/src/manifest.ts` is what optional
 * adapters, the A2UI runtime, the docs site and every guard read. A block that
 * is not in the catalog is invisible to all of them, so it would be the one
 * part of the library with no generated consumer binding, no a11y gate, no visual
 * baseline and no contrast check. Being a real entry is what makes it hold the
 * same line as `Button`.
 *
 * ### What it composes, and what that proves
 *
 * `Avatar`, `Tag` and `StatusPill`, through the package's own bare specifiers.
 * This is the first entry in the library assembled mostly out of other entries
 * rather than out of markup, which is the thing 49 components could not
 * previously demonstrate: that they compose at all.
 *
 * ### The three columns, and why the middle one is not a Tag
 *
 * Role is a `Tag` — a static label naming a category, which is exactly what
 * `tag`'s own description says it is for. Standing is a `StatusPill`, because
 * "suspended" is a state worth reading as good, urgent or wrong, and `tag`
 * explicitly says a state belongs in a StatusPill instead. Getting that pair
 * the wrong way round is the commonest way a members list ends up shouting the
 * roles and whispering the suspensions.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-members-table')
export class MembersTable extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The people to list. */
  @property({ type: Array }) accessor members: readonly Member[] = [];

  /** Column heading over the names. */
  @property({ type: String, attribute: 'name-label' }) accessor nameLabel = 'Name';

  /** Column heading over the roles. */
  @property({ type: String, attribute: 'role-label' }) accessor roleLabel = 'Role';

  /** Column heading over the standings. */
  @property({ type: String, attribute: 'standing-label' }) accessor standingLabel = 'Status';

  /** Words on the per-row control that opens what a host can do with a person. */
  @property({ type: String, attribute: 'menu-label' }) accessor menuLabel = '';

  /** What this table is called, for a reader who cannot see the heading above it. */
  @property({ type: String }) accessor label = 'People with access';



  private tone(standing: MemberStanding): string {
    // Standing -> palette role. "invited" is deliberately NOT a warning: an
    // outstanding invitation is the normal middle of a working flow, and
    // colouring it amber teaches people to ignore amber.
    if (standing === 'suspended') return 'danger';
    if (standing === 'invited') return 'info';
    return 'success';
  }

  private renderRow(member: Member): TemplateResult {
    const context = this.locale.context;
    const standing: MemberStanding = MEMBER_STANDINGS.includes(
      member.standing as MemberStanding,
    )
      ? (member.standing as MemberStanding)
      : 'active';
    const roleHtml = member.role
      ? html`<aui-tag part="role" label=${member.role} state="ready"></aui-tag>`
      : '';
    const standingHtml = html`
      <aui-status-pill
        part="standing"
        label=${formatMessage(context, `membersTable.standing.${standing}`, standing)}
        tone=${this.tone(standing)}
        state="ready"
      ></aui-status-pill>
    `;
    const compactRoleHtml = roleHtml
      ? html`<span class="compact-role">
          <span class=${standing === 'active' ? 'visually-hidden' : 'compact-role-label'}>${defaultCopy(context, this.roleLabel, 'Role', 'membersTable.role')}:</span>
          ${roleHtml}
        </span>`
      : '';
    const compactStatusHtml = html`
      <span class="visually-hidden">${defaultCopy(context, this.standingLabel, 'Status', 'membersTable.status')}:</span>
      ${standingHtml}
    `;

    return html`
      <tr class="row" part="row">
        <td class="cell cell-person" part="cell">
          <span class="person-layout">
            <aui-avatar
              part="avatar"
              name=${member.name}
              image-url=${member.avatar ?? nothing}
              size="sm"
              state="ready"
            ></aui-avatar>
            <span class="person">
              <span class="name" part="name">${member.name}</span>
              ${member.email
                ? html`<span class="email" part="email">${member.email}</span>`
                : nothing}
              <span class="compact-details" data-standing=${standing}>
                ${standing === 'active' ? [compactRoleHtml, compactStatusHtml] : [compactStatusHtml, compactRoleHtml]}
              </span>
            </span>
          </span>
        </td>

        <td class="cell cell-role" part="cell">${roleHtml}</td>
        <td class="cell cell-standing" part="cell">${standingHtml}</td>

        <td class="cell cell-actions" part="cell">
          <button
            class="menu-button"
            part="menu-button"
            type="button"
            aria-label=${this.menuLabel || formatMessage(
              context,
              'membersTable.manage',
              'Manage {name}',
              { name: member.name },
            )}
            aria-busy=${this.stateKind === 'streaming' ? 'true' : nothing}
            @click=${() => this.requestMenu(member)}
          >
            <span aria-hidden="true">&#8943;</span>
          </button>
        </td>
      </tr>
    `;
  }

  private requestMenu(member: Member): void {
    // Reports that a person asked; it does not decide what happens. The host
    // owns the menu, exactly as ListRow's does — a block that opened its own
    // menu would be a second, competing menu implementation in a library that
    // already ships one.
    //
    // Not while the table is still arriving: `reservesReadyBox` keeps the
    // real rows in the tree and focusable under `streaming`, and a menu
    // request for a person the list may still be revising is dropped the
    // same way a busy control's press is.
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-members-table-menu-requested', {
        bubbles: true,
        composed: true,
        detail: { id: member.id, name: member.name },
      }),
    );
  }

  /**
   * A header rule, then three member rows with their portraits.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span>`;
  }

  /**
   * The people already listed stay listed while the rest arrive, in the
   * table's own box: the reserved-size contract (`reservesReadyBox` below,
   * `docs/components/states.md`, "Reserved size") lays the live notice over
   * the table rather than under it, so a row landing mid-stream does not
   * push whatever sits below this table down the page. Access lists are read
   * to answer "who can see this", and the half that has arrived already
   * answers part of it.
   */

  /**
   * Its box is the header rule and however many rows `members` holds, so
   * both arrival states keep that exact box instead of a state block of
   * their own. `renderReady()` is already honest with blank props: an empty
   * `members` renders a header with no rows under it, same as today.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * A dropped connection makes the list possibly out of date, not empty. An
   * empty members table reads as "nobody has access", which is the single most
   * misleading thing this component could say; the last list plus the stale
   * marker says the true thing instead.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    // This is a native table, not an ARIA grid. The surface presents tabular
    // information but owns no cell selection, editing, or arrow-key model. A
    // grid role would promise those composite-widget interactions and turn the
    // row buttons into controls inside an incomplete grid. Native semantics
    // give readers table navigation while the browser keeps each host-owned
    // row action on its familiar button keyboard path.
    const context = this.locale.context;
    return html`
      <table class="root" part="root" aria-label=${defaultCopy(context, this.label, 'People with access', 'membersTable.label')}>
        <thead>
          <tr class="row row-head" part="head">
            <th class="cell cell-person" scope="col">${defaultCopy(context, this.nameLabel, 'Name', 'membersTable.name')}</th>
            <th class="cell cell-role" scope="col">${defaultCopy(context, this.roleLabel, 'Role', 'membersTable.role')}</th>
            <th class="cell cell-standing" scope="col">${defaultCopy(context, this.standingLabel, 'Status', 'membersTable.status')}</th>
            <th class="cell cell-actions" scope="col">
              <span class="visually-hidden">${formatMessage(context, 'membersTable.actions', 'Actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          ${this.members.map((member) => this.renderRow(member))}
        </tbody>
      </table>
    `;
  }
}

export const MembersTableEntry = defineComponent({
  name: 'MembersTable',
  tagName: 'aui-members-table',
  description:
    'List everyone with access to something and what each may do -- the block for a members, ' +
    'sharing or permissions screen. Pass members, each with an id and a name; add email where ' +
    'two people could share one, role in your own product words ("Owner", "Can edit"), and ' +
    'standing when access is not simply active. It reports MenuRequested and nothing more: the ' +
    'host owns the menu, because who may remove whom is its decision. Reach for DataGrid when ' +
    'the point is comparing values down a column, and a Stack of ListRows when the things ' +
    'listed are not people.',
  props: z.object({
    members: z
      .array(memberSchema)
      .optional()
      .describe('The people to list, each with at least an id and a name.'),
    nameLabel: z
      .string()
      .optional()
      .describe('Column heading over the names. Defaults to "Name".'),
    roleLabel: z
      .string()
      .optional()
      .describe('Column heading over the roles. Defaults to "Role".'),
    standingLabel: z
      .string()
      .optional()
      .describe('Column heading over the standings. Defaults to "Status".'),
    menuLabel: z
      .string()
      .optional()
      .describe(
        'Words on the per-row control that opens what can be done with a person. Left out, ' +
          'each row names itself — "Manage Ada Lovelace" — which is what a screen reader needs ' +
          'when every row would otherwise be called the same thing.',
      ),
    label: z
      .string()
      .optional()
      .describe(
        'What this table is called, for a reader who cannot see the heading above it. ' +
          'Defaults to "People with access".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to list the people.'),
  }),
  elementProperties: [
    { name: 'members', kind: 'json' },
    { name: 'nameLabel', kind: 'string' },
    { name: 'roleLabel', kind: 'string' },
    { name: 'standingLabel', kind: 'string' },
    { name: 'menuLabel', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    MenuRequested: {
      browserName: 'aui-members-table-menu-requested',
      description: 'Report that a person asked for the menu on one member.',
      detail: menuRequestedDetailSchema,
    },
  },
  acceptsChildren: false,
  parts: ['root', 'head', 'row', 'cell', 'avatar', 'name', 'email', 'role', 'standing', 'menu-button', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      members: [
        { id: 'm1', name: 'Markus Ahling', email: 'markus@markus41.io', role: 'Owner', standing: 'active' },
        { id: 'm2', name: 'Alec Brandt', email: 'alec@markus41.io', role: 'Can edit', standing: 'active' },
        { id: 'm3', name: 'Priya Raman', email: 'priya@northwind.example', role: 'Can view', standing: 'invited' },
        { id: 'm4', name: 'Tom Okafor', email: 'tom@northwind.example', role: 'Can view', standing: 'suspended' },
      ],
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-members-table
      .members=${props.members ?? []}
      name-label=${props.nameLabel ?? 'Name'}
      role-label=${props.roleLabel ?? 'Role'}
      standing-label=${props.standingLabel ?? 'Status'}
      menu-label=${props.menuLabel ?? ''}
      label=${props.label ?? 'People with access'}
      state=${props.state ?? 'ready'}
      @aui-members-table-menu-requested=${(event: Event) =>
        dispatch?.(menuRequestedDetailSchema.parse((event as CustomEvent).detail))}
    ></aui-members-table>
  `,
});

registerComponent(MembersTableEntry);
