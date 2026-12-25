import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './breadcrumb.css?inline';

const STATE_COPY = {
  loading: { title: 'Working out where this sits' },
  streaming: {
    title: 'The trail back is still arriving',
    detail: 'Where this sits is not settled yet.',
  },
  empty: {
    title: 'Nothing above this',
    detail: 'This is the top of the workspace, so there is no trail back.',
    action: 'Open the workspace',
  },
  error: {
    title: 'Could not show the trail back',
    detail: 'It arrived with no readable place names in it.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact — showing the last trail received',
    detail: 'Somewhere further up may have been renamed or moved since.',
    action: 'Reconnect',
  },
  ready: { title: 'Trail' },
} as const satisfies SurfaceStateCopy;

const URL_BASE = 'https://breadcrumb.invalid/';

/** Accept only host-routable relative targets and credential-free web URLs. */
export function isSafeBreadcrumbTarget(target: string): boolean {
  if (
    target === '' ||
    target !== target.trim() ||
    /[\u0000-\u001f\u007f\\]/.test(target) ||
    target.startsWith('//')
  ) {
    return false;
  }
  if (/%(?![0-9a-f]{2})/i.test(target)) return false;

  try {
    const parsed = new URL(target, URL_BASE);
    const isAbsolute = /^[a-z][a-z\d+.-]*:/i.test(target);
    if (isAbsolute) {
      return (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.username === '' &&
        parsed.password === ''
      );
    }
    return parsed.origin === new URL(URL_BASE).origin;
  } catch {
    return false;
  }
}

/** The mark drawn between crumbs. Decoration; never announced. */
const SEPARATOR_GLYPH = '/';

const crumbSchema = z.object({
  id: z.string().describe('A stable id for this place, reported when it is activated.'),
  label: z.string().describe('The name of this place, in the words a person reads.'),
  href: z
    .string()
    .refine(isSafeBreadcrumbTarget, {
      message: 'Must be a relative target or a credential-free http/https URL.',
    })
    .optional()
    .describe(
      'Where this place lives, when it has a real address. The crumb becomes a real ' +
        'link: plain primary activation is reported to the host, while modified and ' +
        'middle activation keeps the browser\'s standard link behavior.',
    ),
});

/** One place in the trail: the id reported, the words a person reads. */
export type Crumb = z.infer<typeof crumbSchema>;

/**
 * The trail back: where this surface sits, and every place above it.
 *
 * ### It reports; it never navigates
 *
 * Measured 2026-08-18 in `wagonworks-installer`: three files each drawing
 * their own trail. A breadcrumb that performed its own navigation would be a
 * second driver of a flow the host already owns, so this one reports an
 * activation and stops — the host decides what that means, exactly as
 * `aui-tabs` reports a switch and never swaps the panel itself.
 *
 * A safe `href` remains a real `<a>` for link semantics. Plain primary
 * activation is prevented and reported so the host remains the in-app routing
 * authority. Modified and middle activation stays browser-native, preserving
 * open-in-new-tab/window and other standard link affordances without also
 * dispatching a competing host-navigation request.
 *
 * ### What a reader hears
 *
 * The last crumb is where the person already IS. It carries `aria-current`
 * and is deliberately not a control: a link back to the page you are on is a
 * tab stop that does nothing. The `/` between crumbs is `aria-hidden`, so the
 * trail reads as "Workspace, Documents, Contracts" rather than a slash spoken
 * between every word — the single most common defect in a hand-rolled
 * breadcrumb, and the reason this exists once rather than three times.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). Nothing here is a decision a person must agree to; that
 * belongs in `aui-action-card` (this repo's issue #18).
 */
@customElement('aui-breadcrumb')
export class Breadcrumb extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The trail, from the outermost place down to where the person is now. */
  @property({ type: Array }) accessor items: readonly Crumb[] = [];

  /**
   * The crumbs that can actually be drawn.
   *
   * A crumb with no words is not a place anybody can be told about, and
   * rendering it would put a link with no accessible name in the tab order —
   * a stop a keyboard user lands on and a reader cannot name. Dropping it is
   * what keeps "the last crumb is the current page" true: the last READABLE
   * crumb is where the person is, whatever arrived after it.
   */
  private get readable(): readonly Crumb[] {
    return this.items.filter((item) => item.label.trim() !== '');
  }

  /**
   * An unreadable trail is a designed state, not a thin `ready` one.
   *
   * Nothing at all is `empty` — the honest reading of a surface at the top of
   * the workspace. Crumbs that all arrived wordless is `error`: something WAS
   * sent, and silently drawing an empty `<nav>` would promise a landmark and
   * then hold nothing inside it.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    if (this.items.length === 0) return 'empty';
    return this.readable.length === 0 ? 'error' : kind;
  }

  /**
   * The trail as it will lay out once it can be shown: a row of crumb-shaped
   * bars rather than the generic stacked lines, since this is a single row
   * of short items and never a column of text. Its size is not stated
   * anywhere: `reservesReadyBox` lays it over the real trail, so the row
   * fills the trail's own height at every size and every `--aui-density`.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span><span class="sk-line"></span></span>`;
  }

  /**
   * A stale trail beats a blank one: where this surface sits rarely changes
   * between the drop and the reconnect, so the last trail received stays on
   * screen with the warning beside it.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /**
   * The two arrival states keep the trail's box (the reserved-size contract,
   * `docs/components/states.md`): crumbs already known stay on screen, with
   * the live indicator over them rather than pushing them down, while
   * `loading` fills the same box with the silhouette.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  private activate(event: MouseEvent, item: Crumb): void {
    event.preventDefault();
    this.dispatchEvent(
      new CustomEvent('aui-breadcrumb-item-activated', {
        detail: { id: item.id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private activateLink(event: MouseEvent, item: Crumb): void {
    if (
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }
    this.activate(event, item);
  }

  private renderCrumb(item: Crumb, isLast: boolean): TemplateResult {
    if (isLast) {
      // `aria-current="page"` on plain text, not on a link. This is where the
      // person already is; a control that goes nowhere is a tab stop that
      // costs a keystroke and buys nothing.
      return html`<span class="current" aria-current="page">${item.label}</span>`;
    }
    const href = item.href !== undefined && isSafeBreadcrumbTarget(item.href) ? item.href : undefined;
    return href === undefined
      ? html`<button class="crumb" type="button" @click=${(event: MouseEvent) => this.activate(event, item)}>
          ${item.label}
        </button>`
      : html`<a
          class="crumb"
          href=${href}
          @click=${(event: MouseEvent) => this.activateLink(event, item)}
        >
          ${item.label}
        </a>`;
  }

  protected override renderReady(): TemplateResult {
    const crumbs = this.readable;
    const label = formatMessage(getLocaleContext(this), 'breadcrumb.label', 'Breadcrumb');
    // The separator lives INSIDE the preceding item rather than as a sibling
    // of it: an <ol> may only hold <li> children, and a loose <span> between
    // them is a list a browser and a reader parse differently.
    return html`
      <nav class="root" part="root" aria-label=${label}>
        <ol class="list" part="list">
          ${crumbs.map((item, index) => {
            const isLast = index === crumbs.length - 1;
            return html`
              <li class="item" part="item">
                ${this.renderCrumb(item, isLast)}
                ${isLast
                  ? nothing
                  : html`<span class="separator" part="separator" aria-hidden="true"
                      >${SEPARATOR_GLYPH}</span
                    >`}
              </li>
            `;
          })}
        </ol>
      </nav>
    `;
  }
}

export const BreadcrumbEntry = defineComponent({
  name: 'Breadcrumb',
  tagName: 'aui-breadcrumb',
  description:
    'Show where this surface sits and every place above it, from the outermost place down ' +
    'to where the person is now. Put the current place LAST — it is drawn as plain text, ' +
    'not a link, because it is where they already are. Give a crumb an href when the place ' +
    'has a real address, so it can be opened in a new tab; leave it off otherwise. The ' +
    'element reports plain primary activation so the host decides what in-app navigation ' +
    'means; modified and middle activation remains browser-native. Use it for position in ' +
    'a hierarchy, never for progress through a sequence — that is a Stepper.',
  props: z.object({
    items: z
      .array(crumbSchema)
      .describe(
        'The trail, from the outermost place down to where the person is now. The last ' +
          'entry is the current place.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the trail can be shown.'),
  }),
  elementProperties: [
    { name: 'items', kind: 'json' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ItemActivated: {
      browserName: 'aui-breadcrumb-item-activated',
      description:
        'Report that a person used plain primary activation to go back to one of the places in the trail.',
      detail: z.object({
        id: z.string().describe('The id of the place they asked to go back to.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'list', 'item', 'separator', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      items: [
        { id: 'workspace', label: 'Workspace', href: '/workspace' },
        { id: 'documents', label: 'Documents', href: '/workspace/documents' },
        { id: 'contracts', label: 'Contracts' },
      ],
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-breadcrumb
      .items=${(props.items as Crumb[]) ?? []}
      state=${String(props.state ?? 'ready')}
      @aui-breadcrumb-item-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-breadcrumb>
  `,
});

registerComponent(BreadcrumbEntry);
