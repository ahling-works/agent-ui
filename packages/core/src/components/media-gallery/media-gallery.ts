import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import '@ahling_dev/agent-ui-core/components/dialog';
import type { Dialog } from '@ahling_dev/agent-ui-core/components/dialog';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { IMAGE_URL_LIMIT, imageSource } from '../../image-source.js';
import { formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import { isSafeNavigationTarget } from '../../navigation-target.js';
import { whenPersonMoves } from '../../controllers/person-moved.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { ignoreHeldPress } from '../../keyboard-navigation.js';
import { RequestedFocus, renderSteadyContent } from '../../steady-surface.js';
import styles from './media-gallery.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the images' },
  streaming: {
    title: 'Images are still arriving',
    detail: 'The images already shown are complete.',
  },
  empty: {
    title: 'No images here yet',
    detail: 'Nothing has been added to this gallery.',
    action: 'Add an image',
  },
  error: {
    title: 'Could not show this gallery',
    detail: 'An image is missing its address or description, an address is not accepted, or an id is used twice.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the gallery as last received',
    detail: 'The connection dropped, so some images may not load.',
    action: 'Reconnect',
  },
  ready: { title: 'Image gallery' },
} as const satisfies SurfaceStateCopy;

export const MEDIA_GALLERY_LIMITS = Object.freeze({
  label: 160,
  items: 200,
  id: 128,
  title: 200,
  url: IMAGE_URL_LIMIT,
  alt: 512,
  kindLabel: 64,
  note: 600,
  source: 300,
  dateLabel: 128,
  rights: 1_000,
  facts: 12,
  factLabel: 64,
  factValue: 500,
  /** Longest edge of an image, in pixels. */
  dimension: 32_768,
});

export const MEDIA_GALLERY_ITEM_STATUSES = ['ready', 'pending', 'unavailable'] as const;
export type MediaGalleryItemStatus = (typeof MEDIA_GALLERY_ITEM_STATUSES)[number];

const LIMITS = MEDIA_GALLERY_LIMITS;
const requiredText = (max: number) => limitedText().trim().min(1).max(max);

const itemSchema = z.object({
  id: requiredText(LIMITS.id).describe('Stable identity of the image, unique in the gallery.'),
  title: requiredText(LIMITS.title).describe('What the image is called.'),
  status: z.enum(MEDIA_GALLERY_ITEM_STATUSES).describe(
    'Whether the image can be shown: "ready"; "pending" when it has been asked for and does not exist yet; "unavailable" when it exists on record but its file is missing. Never send a stand-in picture for the last two.',
  ),
  url: limitedText().max(LIMITS.url).optional().describe(
    'Address of the image. Required when status is "ready": a relative same-origin path, a blob: object URL the host made, or a credential-free HTTPS address the host approves.',
  ),
  largeUrl: limitedText().max(LIMITS.url).optional().describe('Address of a larger copy for the larger view, under the same rules. Defaults to url.'),
  alt: limitedText().max(LIMITS.alt).optional().describe('What the image shows, in a sentence. Required when status is "ready".'),
  width: wholeNumber().min(1).max(LIMITS.dimension).optional().describe('Width of the largest copy in pixels. Set it with height.'),
  height: wholeNumber().min(1).max(LIMITS.dimension).optional().describe('Height of the largest copy in pixels. Set it with width.'),
  kindLabel: limitedText().max(LIMITS.kindLabel).optional().describe('What kind of image it is, such as "Photograph", "Illustration" or "Screenshot".'),
  note: limitedText().max(LIMITS.note).optional().describe('One or two sentences: a caption, what a pending image will show, or why a file is missing.'),
  source: limitedText().max(LIMITS.source).optional().describe('Who or what made the image, such as a person, an archive or a tool.'),
  sourceUrl: limitedText().max(LIMITS.url).optional().describe('Address of the source record. Needs source, which is the link text.'),
  dateLabel: limitedText().max(LIMITS.dateLabel).optional().describe('When it was made or retrieved, in words.'),
  rights: limitedText().max(LIMITS.rights).optional().describe('Who may use it and how, in words.'),
  facts: z.array(z.object({
    label: requiredText(LIMITS.factLabel).describe('What the fact is.'),
    value: requiredText(LIMITS.factValue).describe('The fact.'),
  })).max(LIMITS.facts).optional().describe('Other recorded facts, such as a record number.'),
});

/** One image in the gallery, or the record of one that cannot be shown. */
export type MediaGalleryItem = z.infer<typeof itemSchema>;

/** Which image a person asked to see larger, or asked to stop seeing. */
export type MediaGalleryRequestDetail = { readonly id: string };

/**
 * A remote image address the host must answer for. The image stays undrawn
 * until `approve()` is called, which may be later: a host that offers "Load
 * images" keeps the request and answers it on that press. One answer is for one
 * address, and lasts while the address is listed.
 */
export type MediaGalleryImageUrlRequest = Readonly<{ id: string; url: string; approve(): void }>;

function itemIsUsable(item: MediaGalleryItem): boolean {
  if ((item.width === undefined) !== (item.height === undefined)) return false;
  if (item.sourceUrl && (!isSafeNavigationTarget(item.sourceUrl) || !item.source?.trim())) return false;
  if (item.status !== 'ready') return true;
  if (!item.alt?.trim() || !item.url || !imageSource(item.url)) return false;
  return !item.largeUrl || imageSource(item.largeUrl) !== undefined;
}

function validItems(items: unknown): readonly MediaGalleryItem[] | undefined {
  if (!Array.isArray(items) || items.length > LIMITS.items) return undefined;
  const ids = new Set<string>();
  for (const item of items) {
    if (!itemSchema.safeParse(item).success || !itemIsUsable(item as MediaGalleryItem)) return undefined;
    ids.add((item as MediaGalleryItem).id);
  }
  return ids.size === items.length ? (items as MediaGalleryItem[]) : undefined;
}

/**
 * A grid of images that says plainly which ones exist.
 *
 * A pending image and a missing file are drawn as words in the image's place,
 * never as a stand-in picture, and their recorded facts stay readable. The
 * larger view is host-controlled: a press reports which image was asked for,
 * and the view opens, moves and closes only when `openId` changes.
 */
@customElement('aui-media-gallery')
export class MediaGallery extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;

  /** Accessible name of the gallery. */
  @property({ type: String }) accessor label = '';

  /** The images, in the order they are shown. */
  @property({ type: Array }) accessor items: readonly MediaGalleryItem[] = [];

  /** The id of the image in the larger view, or empty when it is closed. */
  @property({ type: String, attribute: 'open-id' }) accessor openId = '';

  @state() private accessor failedUrls: ReadonlySet<string> = new Set();

  private valid: readonly MediaGalleryItem[] | undefined = [];
  /** The host's answer for each address on screen, so an equal new list asks nothing again. */
  private answers = new Map<string, boolean>();
  /** The list `valid` and `answers` were read from. */
  private readFrom: unknown;
  /** The ids as last drawn, and the tile that had focus then, to find the nearest one left. */
  private order: readonly string[] = [];
  private focusedId: string | undefined;
  /** What the larger view shows. Kept while it closes, so it does not blank on the way out. */
  private viewed: MediaGalleryItem | undefined;
  private viewing = false;
  /** Set while the larger view closed under loading, when no tile could take focus, until the person focuses or presses anything. */
  private stopOwing: (() => void) | undefined;
  private readonly focusing = new RequestedFocus(this);

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.label !== 'string' || this.label.trim() === '' || !this.valid) return 'error';
    return supplied === 'ready' && this.valid.length === 0 ? 'empty' : supplied;
  }

  protected override renderStateView(kind: SurfaceState): TemplateResult {
    if (kind === 'empty' || kind === 'error') return super.renderStateView(kind);
    // The larger view sits outside the content, which loading hides and makes inert.
    return html`${renderSteadyContent(kind, this.renderReady(), () => this.renderStateBlock(kind))}${this.renderView(this.valid ?? [], getLocaleContext(this))}`;
  }

  private get openItem(): MediaGalleryItem | undefined {
    const kind = this.stateKind;
    // Loading opens nothing, and does not close what a person is looking at.
    if (!this.openId || kind === 'error' || (kind === 'loading' && !this.viewing)) return undefined;
    return this.valid?.find((item) => item.id === this.openId && item.status === 'ready');
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    // An image that failed without a connection has not been tried with one.
    if (changed.get('state') === 'offline') this.failedUrls = new Set();
    // A listener may answer by replacing what was asked about. The bound is for one that always does.
    for (let turn = 0; turn < 4; turn += 1) {
      const { items, openId } = this;
      if (this.readFrom !== items) this.readItems();
      const open = this.openItem;
      if (open?.largeUrl) this.ask(open.id, open.largeUrl);
      if (this.items !== items || this.openId !== openId) continue;
      if (open) this.viewed = open;
      return;
    }
  }

  private readItems(): void {
    const asked = this.items;
    this.readFrom = asked;
    this.valid = validItems(asked);
    const urls = new Set<string>();
    for (const item of this.valid ?? []) {
      if (item.url) urls.add(item.url.trim());
      if (item.largeUrl) urls.add(item.largeUrl.trim());
    }
    this.answers = new Map([...this.answers].filter(([url]) => urls.has(url)));
    this.failedUrls = new Set([...this.failedUrls].filter((url) => urls.has(url)));
    for (const item of this.valid ?? []) {
      if (item.status === 'ready' && item.url) this.ask(item.id, item.url);
      if (this.items !== asked) return;
    }
  }

  private ask(id: string, raw: string): void {
    const source = imageSource(raw);
    if (!source || this.answers.has(source.url)) return;
    // Nobody hears the question while this is off the page. It is asked on the way back.
    if (source.remote && !this.isConnected) return;
    this.answers.set(source.url, !source.remote);
    if (!source.remote) return;
    const detail: MediaGalleryImageUrlRequest = Object.freeze({
      id,
      url: source.url,
      approve: () => {
        if (this.answers.get(source.url) !== false) return;
        this.answers.set(source.url, true);
        this.requestUpdate();
      },
    });
    this.dispatchEvent(
      new CustomEvent<MediaGalleryImageUrlRequest>('aui-media-gallery-image-url-requested', { detail, bubbles: true, composed: true }),
    );
  }

  /** The first of these addresses that may be drawn and has not failed. */
  private drawable(...raw: readonly (string | undefined)[]): string | undefined {
    return raw
      .map((url) => url?.trim() ?? '')
      .find((url) => url !== '' && this.answers.get(url) === true && !this.failedUrls.has(url));
  }

  protected override update(changed: PropertyValues<this>): void {
    const focused = (this.renderRoot as ShadowRoot).activeElement;
    if (focused instanceof HTMLElement) this.focusedId = focused.dataset.itemId;
    this.focusing.commit(() => super.update(changed));
  }

  protected override updated(): void {
    const { order, viewing: wasViewing } = this;
    this.viewing = this.openItem !== undefined;
    if (wasViewing !== this.viewing) {
      this.stopOwing?.();
      this.stopOwing = wasViewing ? whenPersonMoves(this.ownerDocument, () => { this.stopOwing = undefined; }) : undefined;
    }
    if (this.stopOwing && this.stateKind === 'loading') {
      // The control the person was on closed with the view.
      this.focusing.forget();
      return;
    }
    // Not while loading, when no tile can take focus: the order before it says which one is nearest after it.
    if (this.stateKind !== 'loading') this.order = (this.valid ?? []).map((item) => item.id);
    if (this.stopOwing) {
      this.stopOwing();
      this.stopOwing = undefined;
      void this.returnFocus(order);
    } else if (this.focusing.lost && !this.viewing) this.focusTile(this.focusedId, order);
  }

  /**
   * The dialog gives focus back to the control that opened it. After moving
   * through images, the place to return to is the image last seen.
   */
  private async returnFocus(order: readonly string[]): Promise<void> {
    await this.renderRoot.querySelector<Dialog>('aui-dialog')?.updateComplete;
    if (!this.viewing && this.focusing.free) this.focusTile(this.viewed?.id, order);
  }

  /** Focus this image, or when it can no longer be opened, the nearest one in the order it was drawn in. */
  private focusTile(id: string | undefined, order: readonly string[]): void {
    const place = (item: string | undefined) => order.indexOf(item ?? '');
    const away = (tile: HTMLElement) => (tile.dataset.itemId === id ? -1 : Math.abs(place(tile.dataset.itemId) - place(id)));
    const tiles = [...this.renderRoot.querySelectorAll<HTMLElement>('button.open')].sort((a, b) => away(a) - away(b));
    (tiles[0] ?? this.renderRoot.querySelector<HTMLElement>('.root'))?.focus();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.readFrom = undefined;
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopOwing?.();
    this.stopOwing = undefined;
    this.focusing.forget();
  }

  private request(name: 'open' | 'close', id: string): void {
    this.dispatchEvent(
      new CustomEvent<MediaGalleryRequestDetail>(`aui-media-gallery-${name}-requested`, { detail: { id }, bubbles: true, composed: true }),
    );
  }

  private message(context: LocaleContext, id: string, fallback: string, values?: Record<string, string | number>): string {
    return formatMessage(context, `mediaGallery.${id}`, fallback, values);
  }

  private fail(url: string): void {
    this.failedUrls = new Set([...this.failedUrls, url]);
  }

  private renderImage(url: string, item: MediaGalleryItem, lazy: boolean): TemplateResult {
    return html`<img
      part="image"
      src=${url}
      alt=${item.alt ?? ''}
      width=${item.width ?? nothing}
      height=${item.height ?? nothing}
      loading=${lazy ? 'lazy' : 'eager'}
      decoding="async"
      referrerpolicy="no-referrer"
      draggable="false"
      @error=${() => this.fail(url)}
    />`;
  }

  private statusLabel(context: LocaleContext, item: MediaGalleryItem): string {
    if (item.status === 'pending') return this.message(context, 'status.pending', 'Not made yet');
    if (item.status === 'unavailable') return this.message(context, 'status.unavailable', 'File missing');
    return this.message(context, 'status.notShown', 'Image could not be shown');
  }

  private renderWell(item: MediaGalleryItem, context: LocaleContext): TemplateResult {
    const url = item.status === 'ready' ? this.drawable(item.url) : undefined;
    if (!url) {
      return html`<div class="well absent" part="placeholder" data-status=${item.status}>
        <span class="absent-label">${this.statusLabel(context, item)}</span>
      </div>`;
    }
    return html`<button
      class="well open"
      part="open"
      type="button"
      data-item-id=${item.id}
      @click=${() => this.request('open', item.id)}
    >
      <span class="visually-hidden">${this.message(context, 'open', 'View larger:')} </span>${this.renderImage(url, item, true)}
    </button>`;
  }

  private factsOf(item: MediaGalleryItem, context: LocaleContext): TemplateResult | undefined {
    const rows: Array<{ label: string; value: string | TemplateResult }> = [];
    if (item.source?.trim()) {
      rows.push({
        label: this.message(context, 'fact.source', 'Source'),
        value: item.sourceUrl
          ? html`<a part="source-link" href=${item.sourceUrl} target="_blank" rel="noopener noreferrer">${item.source}</a>`
          : item.source,
      });
    }
    if (item.dateLabel?.trim()) rows.push({ label: this.message(context, 'fact.date', 'Date'), value: item.dateLabel });
    if (item.rights?.trim()) rows.push({ label: this.message(context, 'fact.rights', 'Rights'), value: item.rights });
    rows.push(...(item.facts ?? []));
    if (rows.length === 0) return undefined;
    return html`<dl class="facts" part="facts">
      ${rows.map((row) => html`<div class="fact"><dt dir="auto">${row.label}</dt><dd dir="auto">${row.value}</dd></div>`)}
    </dl>`;
  }

  private renderItem(item: MediaGalleryItem, context: LocaleContext): TemplateResult {
    const facts = this.factsOf(item, context);
    return html`<li class="item" part="item" data-status=${item.status}>
      ${this.renderWell(item, context)}
      <div class="caption">
        ${item.kindLabel?.trim() ? html`<span class="kind" part="kind" dir="auto">${item.kindLabel}</span>` : nothing}
        <strong class="title" part="title" dir="auto">${item.title}</strong>
        ${item.note?.trim() ? html`<p class="note" part="note" dir="auto">${item.note}</p>` : nothing}
        ${facts
          ? html`<details>
              <summary part="facts-toggle">${this.message(context, 'facts', 'Source and rights')}<span class="visually-hidden">: ${item.title}</span></summary>
              ${facts}
            </details>`
          : nothing}
      </div>
    </li>`;
  }

  private renderCounts(items: readonly MediaGalleryItem[], context: LocaleContext): string {
    const count = (status: MediaGalleryItemStatus) => items.filter((item) => item.status === status).length;
    const pending = count('pending');
    const missing = count('unavailable');
    const parts = [
      items.length === 1
        ? this.message(context, 'count.one', '1 image')
        : this.message(context, 'count.many', '{count} images', { count: items.length }),
    ];
    if (pending) parts.push(this.message(context, 'count.pending', '{count} not made yet', { count: pending }));
    if (missing) parts.push(this.message(context, 'count.unavailable', '{count} with a missing file', { count: missing }));
    return parts.join(' · ');
  }

  /** The larger view steps through the images that exist; there is nothing larger to see of the others. */
  private renderView(items: readonly MediaGalleryItem[], context: LocaleContext): TemplateResult | typeof nothing {
    const open = this.openItem;
    const ready = items.filter((candidate) => candidate.status === 'ready');
    const item = open ?? this.viewed ?? ready[0];
    if (!item) return nothing;
    const index = ready.findIndex((candidate) => candidate.id === item.id);
    const url = this.drawable(item.largeUrl, item.url);
    const box = item.width && item.height ? `aspect-ratio: ${item.width} / ${item.height}; max-inline-size: ${item.width}px` : nothing;
    const position = this.message(context, 'position', 'Image {position} of {total}', { position: index + 1, total: ready.length });
    // Marked unavailable rather than disabled: a disabled button drops focus on the page at either end.
    const step = (offset: -1 | 1, label: string) => {
      const next = ready[index + offset];
      return html`<button
        class="step"
        part="step"
        slot="actions"
        type="button"
        data-step=${offset === 1 ? 'next' : 'previous'}
        aria-disabled=${next ? nothing : 'true'}
        @click=${() => {
          if (next && this.openItem) this.request('open', next.id);
        }}
      >${label}</button>`;
    };
    return html`<aui-dialog
      size="lg"
      heading=${item.title}
      description=${item.note?.trim() ?? ''}
      dismissible
      ?open=${open !== undefined}
      @keydown=${ignoreHeldPress}
      @aui-dialog-dismissed=${(event: Event) => {
        event.stopPropagation();
        this.request('close', item.id);
      }}
    >
      <figure class="large" part="view">
        <div class="large-well" style=${box}>
          ${url ? this.renderImage(url, item, false) : html`<span class="absent-label">${this.statusLabel(context, item)}</span>`}
        </div>
        <figcaption>${this.factsOf(item, context) ?? nothing}</figcaption>
      </figure>
      <span class="position" slot="actions" aria-live="polite" aria-atomic="true">${position}</span>
      ${step(-1, this.message(context, 'previous', 'Previous image'))}${step(1, this.message(context, 'next', 'Next image'))}
    </aui-dialog>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const items = this.valid ?? [];
    return html`<section
      class="root"
      part="root"
      tabindex="-1"
      aria-label=${this.label}
      @keydown=${ignoreHeldPress}
    >
      <header>
        <strong class="label" part="label" dir="auto">${this.label}</strong>
        <span class="counts" part="counts">${this.renderCounts(items, context)}</span>
      </header>
      <ul class="items" part="items" role="list" ?data-empty=${items.length === 0}>
        ${repeat(items, (item) => item.id, (item) => this.renderItem(item, context))}
      </ul>
    </section>`;
  }

  /** Three tiles side by side, under the line that names them. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span><span class="sk-row"><span class="sk-block"></span><span class="sk-block"></span><span class="sk-block"></span></span>`;
  }
}

const requestDetail = (description: string) => z.object({ id: z.string().describe(description) });

export const MediaGalleryEntry = defineComponent({
  name: 'MediaGallery',
  tagName: 'aui-media-gallery',
  description:
    'Show a set of images as a grid and be honest about each one: ready to view, asked for but not made ' +
    'yet, or on record with its file missing. Each image can carry its source, date, rights and other facts, ' +
    'which open on demand and stay readable when the image itself cannot be shown. Pressing an image reports ' +
    'OpenRequested; the larger view opens when the host sets openId and closes when it clears it. Write alt ' +
    'as a sentence about what the image shows. Never pass a stand-in picture for an image that does not exist: ' +
    'set status to "pending" or "unavailable" and say why in note.',
  whenToUse:
    'Use it when a person needs to look through several images and know where each came from, such as project photos, illustrations or captured screens.',
  doNotUse:
    'Do not use it for one generated file with a download (use ArtifactPreview), a file attached to a message (use AttachmentChip), the pages of a document (use RenderedPageViewer), or a live screen (use LiveFrame).',
  alternatives: ['ArtifactPreview', 'AttachmentChip', 'RenderedPageViewer', 'LiveFrame'],
  props: z.object({
    label: requiredText(LIMITS.label).describe('Name of the gallery, such as "Site photographs".'),
    items: z.array(itemSchema).max(LIMITS.items).describe('The images in the order to show them. Item ids must be unique.'),
    openId: limitedText().max(LIMITS.id).optional().describe('Id of the ready image shown in the larger view. Leave it empty to keep the view closed.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'items', kind: 'json' },
    { name: 'openId', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    OpenRequested: {
      browserName: 'aui-media-gallery-open-requested',
      description: 'Report that a person asked to see an image larger, from the grid or with Previous and Next. Nothing opens until the host sets openId.',
      detail: requestDetail('The id of the image to show in the larger view.'),
    },
    CloseRequested: {
      browserName: 'aui-media-gallery-close-requested',
      description: 'Report that a person asked to close the larger view. It stays open until the host clears openId.',
      detail: requestDetail('The id of the image that was in view.'),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'label', 'counts', 'items', 'item', 'open', 'image', 'placeholder', 'kind', 'title', 'note',
    'facts-toggle', 'facts', 'source-link', 'view', 'step', 'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Harbour survey images',
      state: 'ready',
      items: [
        {
          id: 'quay', title: 'North quay at first light', status: 'ready', kindLabel: 'Photograph',
          url: './media-gallery-quay.png', alt: 'A low sun over still water, with a crane and a warehouse in silhouette',
          width: 640, height: 480, source: 'Site survey team', sourceUrl: 'https://example.com/surveys/north-quay', dateLabel: '4 March', rights: 'Internal use only.',
        },
        {
          id: 'plan', title: 'Proposed breakwater', status: 'ready', kindLabel: 'Drawing',
          url: './media-gallery-plan.png', alt: 'A plan drawing of a curved breakwater sheltering three berths',
          width: 640, height: 480, source: 'Design office', dateLabel: '11 March', rights: 'May be shared with the planning board.',
          facts: [{ label: 'Drawing number', value: 'BW-014, revision C' }],
        },
        {
          id: 'night', title: 'Quay lighting after dark', status: 'pending', kindLabel: 'Illustration',
          note: 'Will show the new lamps along the north quay. Requested on 12 March.', source: 'Design office',
        },
        {
          id: 'dredge', title: 'Dredging record', status: 'unavailable', kindLabel: 'Scan',
          note: 'The scan is listed in the archive, but its file was not in the last delivery.',
          source: 'Port archive', dateLabel: '1987', rights: 'Copyright unknown.',
        },
      ],
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-media-gallery
      label=${String(props.label ?? '')}
      .items=${(props.items as MediaGalleryItem[]) ?? []}
      open-id=${String(props.openId ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-media-gallery-open-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-media-gallery-close-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-media-gallery>
  `,
});

registerComponent(MediaGalleryEntry);
