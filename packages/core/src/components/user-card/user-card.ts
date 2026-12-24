import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
// For its custom-element definition: this card RENDERS a <aui-avatar> rather
// than drawing its own circle. See the class comment — the picture-failure
// handling that makes an avatar correct is a component, not a snippet.
// Bare specifier, NOT '../avatar/avatar.js'. Each component bundles separately
// with '@ahling_dev/agent-ui-core/*' external, so a relative path is INLINED here
// and @customElement('aui-avatar') then runs twice -- "already been used with
// this registry" the moment both modules load.
import '@ahling_dev/agent-ui-core/components/avatar';
import styles from './user-card.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading who is signed in' },
  streaming: {
    title: 'Still working out who is signed in',
    detail: 'The name may change before it settles.',
  },
  empty: {
    title: 'Nobody is signed in',
    detail: 'There is no account attached to this session.',
    action: 'Sign in',
  },
  error: {
    title: 'Could not show who is signed in',
    detail: 'It arrived with no name, so there would be nobody to show.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this account was refreshed',
    detail: 'The name and picture may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Account' },
} as const satisfies SurfaceStateCopy;

const MAX_NAME_LENGTH = 160;
const MAX_EMAIL_LENGTH = 320;
const MAX_MENU_LABEL_LENGTH = 160;
const MAX_IMAGE_URL_LENGTH = 2_048;

function isBoundedNonBlank(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength;
}

function boundedOptionalText(value: unknown, maxLength: number): string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength ? value : '';
}

/**
 * Who is signed in, at the floor of a sidebar.
 *
 * ### Hierarchy by ink, not by size
 *
 * The name is at full ink and the email one rung softer, at the same size and
 * the same weight — the stylesheet declares `font-size` exactly once, on the
 * host. A shrunken second line is the version of this that reviews fine at
 * 100% and becomes unreadable the moment someone raises `--aui-text-scale`
 * to see it better, which is precisely the person the second line is for.
 *
 * ### It does not pin itself
 *
 * A sidebar puts this at its floor with a flex spacer above it. This component
 * does NOT set `margin-block-start: auto` on itself: that would decide the
 * layout for every consumer, and would silently do nothing in the containers
 * that are not flex columns. It works the same in flow order.
 *
 * ### It composes the avatar; it does not redraw one
 *
 * `aui-avatar` already owns the part that is easy to get wrong: initials
 * that survive an astral first character, a picture layered OVER those
 * initials so nothing has to load for the fallback to be right, and a failed
 * picture hidden rather than removed. Re-implementing any of that here would
 * mean a second copy to fix. The avatar element is exposed as `::part(avatar)`
 * so a consumer can size or move it; its internals stay its own contract.
 *
 * ### Why one component rather than three
 *
 * Measured 2026-08-18: three of the 37 Chakra Pro sidebar blocks torn down for
 * this catalog end in exactly this card, and WagonWorks' own
 * `Desktop/Home/HomeSidebar.razor` hand-rolls it.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). It reports that the menu was asked for; it owns no menu.
 */
@customElement('aui-user-card')
export class UserCard extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Who is signed in. It IS the card, and the avatar's accessible name. */
  @property({ type: String }) accessor name = '';

  /** How to reach them. Shown one rung softer than the name. */
  @property({ type: String }) accessor email = '';

  /** Where their picture lives, if there is one. */
  @property({ type: String, attribute: 'image-url' }) accessor imageUrl = '';

  /**
   * What the menu control is called, e.g. "Account options".
   *
   * It is the control's whole accessible name, so an empty one renders NO
   * control at all rather than a nameless glyph a screen-reader user would
   * find and be unable to identify.
   */
  @property({ type: String, attribute: 'menu-label' }) accessor menuLabel = '';

  /** Whether the host-owned account menu is open. This card never changes it. */
  @property({ type: Boolean, attribute: 'menu-open', reflect: true }) accessor menuOpen = false;

  /**
   * A card with nobody in it is a coloured circle and two blank lines.
   *
   * The same rule `aui-avatar` applies to a nameless person, for the same
   * reason: the error state says what is missing, where an empty card looks
   * deliberate and says nothing at all.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && !isBoundedNonBlank(this.name, MAX_NAME_LENGTH) ? 'error' : kind;
  }

  private requestMenu(): void {
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-user-card-menu-requested', {
        detail: { name: this.name },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * The portrait beside the name, then the email under both. Its size is not
   * stated anywhere: the arrival states lay it over the real card
   * (`reservesReadyBox`), so it is the card's own box at every size and every
   * `--aui-density`.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-line"></span>`;
  }

  /**
   * A sidebar floor that grows 54px the moment the account starts loading
   * drags the list above it down the page. The arrival states keep the
   * card's own box (`docs/components/states.md`, "Reserved size");
   * `renderReady` draws the avatar and both lines from whatever props are
   * present, blank or not.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const email = boundedOptionalText(this.email, MAX_EMAIL_LENGTH);
    const imageUrl = boundedOptionalText(this.imageUrl, MAX_IMAGE_URL_LENGTH);
    const menuLabel = boundedOptionalText(this.menuLabel, MAX_MENU_LABEL_LENGTH);
    const arriving = this.stateKind === 'streaming';

    // The avatar is always `state="ready"`. `reservesReadyBox` now calls this
    // method before the card's own name is known too — the honesty this asks
    // of a blank render is already `aui-avatar`'s own job: it resolves an
    // empty name to its OWN error state, a focusable "Retry" button included.
    // That button is real, in-tree markup, and while `loading` it is caught
    // by the ancestor `inert` `renderArrivingLayout` puts on the whole spacer
    // — but `streaming` deliberately leaves that spacer NOT inert, because
    // the identity already on screen there is real and current. A blank name
    // is exactly what `streaming`'s own copy anticipates ("The name may
    // change before it settles"), so the avatar goes decorative rather than
    // interactive whenever this card is not itself `ready`: `aria-hidden`
    // already keeps it out of the accessibility tree unconditionally, and
    // `inert` here keeps its nested button out of the tab order too, exactly
    // while it would otherwise be reachable but unannounced.
    const isSpacer = this.stateKind !== 'ready';
    return html`
      <div class="root" part="root">
        <aui-avatar
          class="avatar"
          part="avatar"
          name=${this.name}
          image-url=${imageUrl}
          size="md"
          shape="circle"
          state="ready"
          aria-hidden="true"
          ?inert=${isSpacer}
        ></aui-avatar>
        <span class="identity">
          <span class="name" part="name" dir="auto">${this.name}</span>
          ${email === '' ? nothing : html`<span class="email" part="email" dir="auto">${email}</span>`}
        </span>
        ${menuLabel === ''
          ? nothing
          : html`<button
              class="menu"
              part="menu"
              type="button"
              aria-label=${menuLabel}
              aria-haspopup="menu"
              aria-expanded=${this.menuOpen ? 'true' : 'false'}
              aria-busy=${arriving ? 'true' : nothing}
              ?disabled=${arriving}
              @click=${() => this.requestMenu()}
            >
              <span aria-hidden="true">&hellip;</span>
            </button>`}
      </div>
    `;
  }
}

export const UserCardEntry = defineComponent({
  name: 'UserCard',
  tagName: 'aui-user-card',
  description:
    'Show who is signed in, usually at the floor of a sidebar. Always give it the full name: ' +
    'it is what the reader sees and what the avatar reduces to initials when there is no ' +
    'picture. Pass email when knowing the account matters — two people with the same name is ' +
    'exactly when it does. Pass menuLabel to offer a control that opens account options, and ' +
    'name that control for what it opens; leave it out and no control is drawn. The card ' +
    'reports that the menu was asked for and reflects menuOpen for assistive technology — ' +
    'the host application owns both that controlled value and the menu itself, and nothing ' +
    'here signs anyone in or out.',
  props: z.object({
    name: limitedText()
      .trim()
      .min(1)
      .max(MAX_NAME_LENGTH)
      .describe('Who is signed in, e.g. "Markus Ahling". It is also the avatar\'s accessible name.'),
    email: limitedText()
      .trim()
      .max(MAX_EMAIL_LENGTH)
      .optional()
      .describe('How to reach them, shown under the name one rung softer. Omit it when unknown.'),
    imageUrl: limitedText()
      .trim()
      .max(MAX_IMAGE_URL_LENGTH)
      .optional()
      .describe(
        'Where their picture lives. Omit it when there is none — the initials are shown ' +
          'instead, and are also what appears if the picture fails to load.',
      ),
    menuLabel: limitedText()
      .trim()
      .min(1)
      .max(MAX_MENU_LABEL_LENGTH)
      .optional()
      .describe(
        'What the account-options control is called, e.g. "Account options". It is the ' +
          'control\'s whole accessible name; omit it and no control is drawn.',
      ),
    menuOpen: z
      .boolean()
      .optional()
      .describe(
        'Whether the host-owned account menu is open. This card reflects the value and never changes it.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the person is known.'),
  }),
  elementProperties: [
    { name: 'name', kind: 'string' },
    { name: 'email', kind: 'string' },
    { name: 'imageUrl', kind: 'string' },
    { name: 'menuLabel', kind: 'string' },
    { name: 'menuOpen', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    MenuRequested: {
      browserName: 'aui-user-card-menu-requested',
      description: 'Report that a person asked for this account\'s options.',
      detail: z.object({
        name: z.string().describe('The name on the card whose options were asked for.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'avatar', 'name', 'email', 'menu', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      name: 'Markus Ahling',
      email: 'markus@example.com',
      // Relative so catalog sweeps never make a cross-origin privacy request.
      // Ships as tools/preview-assets/avatar-preview.png, staged next to
      // every built catalog page — see Avatar's own preview for the fuller
      // note and tools/visual/page.ts's PREVIEW_ASSETS_DIR.
      imageUrl: './avatar-preview.png#aui-catalog-preview',
      // Every optional part turned on, because the catalog sweeps vary enum
      // props only — `email` and `menu` are reachable to them through this
      // payload alone, and a part nobody can observe is a styling contract
      // nobody can verify.
      menuLabel: 'Account options',
      menuOpen: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-user-card
      name=${String(props.name ?? '')}
      email=${String(props.email ?? '')}
      image-url=${String(props.imageUrl ?? '')}
      menu-label=${String(props.menuLabel ?? '')}
      ?menu-open=${props.menuOpen === true}
      state=${String(props.state ?? 'ready')}
      @aui-user-card-menu-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-user-card>
  `,
});

registerComponent(UserCardEntry);
