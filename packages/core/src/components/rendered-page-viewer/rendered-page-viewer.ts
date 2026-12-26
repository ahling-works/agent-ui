import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { renderedPagesSchema, validRenderedPages, type RenderedPage } from './rendered-page-model.js';
import {
  displayModeProp,
  expandableProp,
  expandRequestedEvent,
  renderExpandControl,
  type DisplayMode,
} from '@ahling_dev/agent-ui-core/expandable';
import { expandControlStyles } from '../../expandable-styles.js';
import styles from './rendered-page-viewer.css?inline';
export { renderedPagesSchema } from './rendered-page-model.js';
export type { RenderedPage } from './rendered-page-model.js';

const STATE_COPY = {
  loading: { title: 'Preparing the pages' },
  streaming: { title: 'Rendering the latest pages', detail: 'The preview may still change.' },
  empty: { title: 'No pages to preview', detail: 'The host has not supplied rendered pages.', action: 'Choose a file' },
  error: { title: 'Could not show these pages', detail: 'Check the page list and accepted page.' },
  offline: { title: 'Showing the last received pages', detail: 'Reconnect to receive newer renders.' },
  ready: { title: 'Rendered pages' },
} as const satisfies SurfaceStateCopy;

export const RENDERED_PAGE_UPDATE_STATUSES = ['accepted', 'updating', 'failed'] as const;
export type RenderedPageUpdateStatus = (typeof RENDERED_PAGE_UPDATE_STATUSES)[number];
export type RenderedPageView = 'overview' | 'inspect';
export type RenderedPageImageUrlRequest = Readonly<{ id: string; url: string; approve(): void }>;
export type RenderedPageRequestDetail = Readonly<{ page: number; id: string; view: 'inspect'; acceptedRevision: string }>;
export type RenderedPageViewRequestDetail = Readonly<{ view: 'overview'; acceptedRevision: string }>;

const RELATIVE_IMAGE_BASE = new URL('https://aui.invalid/');
const OVERVIEW_PAGE_SIZE = 6;
const SAFE_PLAIN_TEXT = /^[^\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]*$/;

function imageSource(raw: string): { url: string; remote: boolean } | undefined {
  const url = raw.trim();
  if (url === '' || url.length > 2_048) return undefined;
  if (/^[a-z][a-z\d+.-]*:/iu.test(url)) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? { url, remote: true } : undefined;
    } catch { return undefined; }
  }
  try {
    const parsed = new URL(url, RELATIVE_IMAGE_BASE);
    return parsed.origin === RELATIVE_IMAGE_BASE.origin && !parsed.username && !parsed.password
      ? { url, remote: false }
      : undefined;
  } catch { return undefined; }
}

@customElement('aui-rendered-page-viewer')
export class RenderedPageViewer extends SurfaceElement {
  static override styles = [stateStyles, expandControlStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
  protected override get reservesReadyBox(): boolean { return true; }
  protected override get keepsContentWhenOffline(): boolean { return true; }

  /** Bounded host-rendered pages. Remote images require synchronous host approval. */
  @property({ attribute: false }) accessor pages: readonly RenderedPage[] | undefined;
  /** One-based page currently accepted by the host. */
  @property({ type: Number }) accessor page = 1;
  /** View currently accepted by the host. */
  @property({ type: String }) accessor view: RenderedPageView = 'overview';
  /** Plain-text revision identifier currently accepted by the host. */
  @property({ type: String, attribute: 'accepted-revision' }) accessor acceptedRevision = '';
  /** Whether this accepted revision is current, updating, or failed. */
  @property({ type: String, attribute: 'update-status' }) accessor updateStatus: RenderedPageUpdateStatus = 'accepted';
  /** Disable paging and inspect requests. */
  @property({ type: Boolean }) accessor disabled = false;

  /** Whether this surface offers a control that asks the host for a full canvas. */
  @property({ type: Boolean }) accessor expandable = false;

  /** How much room the host has given this surface. Reflected; the reflow is CSS. */
  @property({ type: String, attribute: 'display-mode', reflect: true })
  accessor displayMode: DisplayMode = 'inline';

  @state() private accessor overviewPage = 0;
  @state() private accessor failedImages = new Set<string>();
  private approvedUrls = new Map<string, string>();
  private validPages: readonly RenderedPage[] | undefined;

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('pages')) {
      this.validPages = validRenderedPages(this.pages);
      this.approvedUrls = new Map();
      this.failedImages = new Set();
      this.approveImages(this.validPages ?? []);
      const lastOverview = Math.max(0, Math.ceil((this.validPages?.length ?? 0) / OVERVIEW_PAGE_SIZE) - 1);
      this.overviewPage = Math.min(this.overviewPage, lastOverview);
    }
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    if (!this.validPages) return this.pages === undefined ? 'empty' : 'error';
    if (this.validPages.length === 0) return 'empty';
    if (!Number.isInteger(this.page) || this.page < 1 || this.page > this.validPages.length) return 'error';
    if (!['overview', 'inspect'].includes(this.view)) return 'error';
    if (!RENDERED_PAGE_UPDATE_STATUSES.includes(this.updateStatus)) return 'error';
    if (this.acceptedRevision.length > 128 || !SAFE_PLAIN_TEXT.test(this.acceptedRevision)) return 'error';
    return 'ready';
  }

  private approveImages(pages: readonly RenderedPage[]): void {
    for (const page of pages) {
      const source = imageSource(page.imageUrl ?? '');
      if (!source) continue;
      if (!source.remote) {
        this.approvedUrls.set(page.id, source.url);
        continue;
      }
      let approved = false;
      const detail: RenderedPageImageUrlRequest = Object.freeze({
        id: page.id,
        url: source.url,
        approve: () => { approved = true; },
      });
      this.dispatchEvent(new CustomEvent<RenderedPageImageUrlRequest>('aui-rendered-page-image-url-requested', {
        detail, bubbles: true, composed: true,
      }));
      if (approved) this.approvedUrls.set(page.id, source.url);
    }
  }

  private get interactive(): boolean { return this.stateKind === 'ready' && !this.disabled && this.updateStatus !== 'updating'; }

  private requestPage(target: number): void {
    const pages = this.validPages;
    const selected = pages?.[target - 1];
    if (!this.interactive || !pages || !selected || target === this.page && this.view === 'inspect') return;
    this.dispatchEvent(new CustomEvent<RenderedPageRequestDetail>('aui-rendered-page-requested', {
      detail: { page: target, id: selected.id, view: 'inspect', acceptedRevision: this.acceptedRevision },
      bubbles: true, composed: true,
    }));
  }

  private requestOverview(): void {
    if (!this.interactive || this.view === 'overview') return;
    this.dispatchEvent(new CustomEvent<RenderedPageViewRequestDetail>('aui-rendered-page-view-requested', {
      detail: { view: 'overview', acceptedRevision: this.acceptedRevision },
      bubbles: true, composed: true,
    }));
  }

  private onInspectKeydown(event: KeyboardEvent): void {
    if (!this.interactive || event.altKey || event.ctrlKey || event.metaKey) return;
    let target: number | undefined;
    if (event.key === 'ArrowLeft' || event.key === 'PageUp') target = this.page - 1;
    else if (event.key === 'ArrowRight' || event.key === 'PageDown') target = this.page + 1;
    else if (event.key === 'Home') target = 1;
    else if (event.key === 'End') target = this.validPages?.length;
    if (target === undefined || target < 1 || target > (this.validPages?.length ?? 0) || target === this.page) return;
    event.preventDefault();
    this.requestPage(target);
  }

  private failImage(id: string): void {
    this.failedImages = new Set([...this.failedImages, id]);
  }

  private image(page: RenderedPage): TemplateResult {
    const url = this.approvedUrls.get(page.id);
    if (!url || this.failedImages.has(page.id)) {
      return html`<span class="placeholder" aria-hidden="true">${page.kind === 'slide' ? 'SLIDE' : page.kind === 'image' ? 'IMAGE' : 'PAGE'}</span>`;
    }
    return html`<img src=${url} referrerpolicy="no-referrer" alt="" aria-hidden="true" @error=${() => this.failImage(page.id)} />`;
  }

  private renderOverview(pages: readonly RenderedPage[]): TemplateResult {
    const pageCount = Math.max(1, Math.ceil(pages.length / OVERVIEW_PAGE_SIZE));
    const start = this.overviewPage * OVERVIEW_PAGE_SIZE;
    return html`<div class="overview">
      <div class="grid">${pages.slice(start, start + OVERVIEW_PAGE_SIZE).map((item, offset) => html`
        <button class="thumbnail" part="thumbnail" type="button" ?disabled=${!this.interactive}
          aria-label=${`Inspect ${item.label}`} @click=${() => this.requestPage(start + offset + 1)}>
          <span class="thumb-frame">${this.image(item)}</span><span class="thumb-label">${item.label}</span>
        </button>`)}</div>
      <div class="pager">
        <button type="button" ?disabled=${!this.interactive || this.overviewPage === 0} @click=${() => { this.overviewPage -= 1; }}>Previous</button>
        <span>Set ${this.overviewPage + 1} of ${pageCount}</span>
        <button type="button" ?disabled=${!this.interactive || this.overviewPage + 1 >= pageCount} @click=${() => { this.overviewPage += 1; }}>Next</button>
      </div>
    </div>`;
  }

  private renderInspect(pages: readonly RenderedPage[]): TemplateResult {
    const item = pages[this.page - 1]!;
    const kind = item.kind === 'image' ? 'Image' : 'Page';
    return html`<div class="inspect" part="inspect" tabindex=${this.interactive ? '0' : '-1'}
      aria-label=${`${item.label}. ${kind} ${this.page} of ${pages.length}. Use arrow keys to navigate.`}
      @keydown=${(event: KeyboardEvent) => this.onInspectKeydown(event)}>
      <div class="page-frame" part="page">${this.image(item)}</div>
      <div class="page-copy"><strong>${item.label}</strong>${item.description ? html`<span>${item.description}</span>` : nothing}</div>
    </div>`;
  }

  protected override renderReady(): TemplateResult {
    const pages = this.validPages;
    if (!pages?.length) return html`<div class="state-slot"></div>`;
    const overviewLabel = pages.every(item => item.kind === 'image') ? 'Image gallery' : 'Dashboard overview';
    const heading = this.view === 'overview' ? overviewLabel : pages[this.page - 1]!.label;
    const statusCopy = this.updateStatus === 'accepted' ? 'Accepted' : this.updateStatus === 'updating' ? 'Updating' : 'Update failed';
    return html`<section class="root" part="root" aria-busy=${this.updateStatus === 'updating' ? 'true' : nothing}>
      <header><div class="heading"><strong>${heading}</strong><span class="meta">${pages.length} ${pages.length === 1 ? 'item' : 'items'}${this.acceptedRevision ? ` · Revision ${this.acceptedRevision}` : ''}</span></div><span class="status" part="status" data-status=${this.updateStatus}>${statusCopy}</span>${renderExpandControl(this, { expandable: this.expandable, displayMode: this.displayMode, surface: heading, localeKey: 'renderedPageViewer', tagBase: 'rendered-page-viewer' })}</header>
      <div class="canvas" part="canvas">${this.view === 'overview' ? this.renderOverview(pages) : this.renderInspect(pages)}</div>
      <footer>${this.view === 'inspect' ? html`<button type="button" ?disabled=${!this.interactive} @click=${() => this.requestOverview()}>Overview</button><div class="pager"><button type="button" ?disabled=${!this.interactive || this.page <= 1} @click=${() => this.requestPage(this.page - 1)}>Previous</button><span>${this.page} of ${pages.length}</span><button type="button" ?disabled=${!this.interactive || this.page >= pages.length} @click=${() => this.requestPage(this.page + 1)}>Next</button></div>` : html`<span class="meta">Select a preview to inspect it</span><span class="meta">${pages.length} total</span>`}</footer>
    </section>`;
  }
}

export const RenderedPageViewerEntry = defineComponent({
  name: 'RenderedPageViewer',
  tagName: 'aui-rendered-page-viewer',
  description: 'Review bounded host-rendered document pages, slides, or images in a compact chat surface. Start with an overview, inspect one readable render, and request another accepted page by button or keyboard. The host owns rendering, revision acceptance, and every image URL; the component never fetches data or edits an artifact.',
  props: z.object({
    pages: renderedPagesSchema.describe('Up to 128 host-rendered page, slide, or image previews with unique ids.'),
    page: wholeNumber().min(1).describe('One-based page currently accepted by the host.'),
    view: z.enum(['overview', 'inspect']).describe('Overview or readable inspect view currently accepted by the host.'),
    acceptedRevision: limitedText().max(128).optional().describe('Plain-text revision identifier currently accepted by the host.'),
    updateStatus: z.enum(RENDERED_PAGE_UPDATE_STATUSES).describe('Whether the accepted revision is current, updating, or failed.'),
    disabled: z.boolean().optional().describe('Disable page and view requests.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Host-provided surface state.'),
    expandable: expandableProp,
    displayMode: displayModeProp,
  }),
  elementProperties: [{ name: 'pages', kind: 'json' }, { name: 'page', kind: 'number' }, { name: 'view', kind: 'string' }, { name: 'acceptedRevision', kind: 'string' }, { name: 'updateStatus', kind: 'string' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' }, { name: 'expandable', kind: 'boolean' }, { name: 'displayMode', kind: 'string' }],
  events: {
    PageRequested: { browserName: 'aui-rendered-page-requested', description: 'Ask the host to accept and show one rendered item in inspect view.', detail: z.object({ page: wholeNumber().min(1).describe('One-based rendered item requested.'), id: limitedText().max(128).describe('Stable id of the requested item.'), view: z.literal('inspect').describe('Requested readable inspection view.'), acceptedRevision: limitedText().max(128).describe('Revision on which the request was made.') }) },
    ViewRequested: { browserName: 'aui-rendered-page-view-requested', description: 'Ask the host to return to the overview without changing the accepted page.', detail: z.object({ view: z.literal('overview').describe('Requested overview view.'), acceptedRevision: limitedText().max(128).describe('Revision on which the request was made.') }) },
    Expanded: expandRequestedEvent('rendered-page-viewer'),
  },
  acceptsChildren: false,
  personalization: null,
  states: STATE_COPY,
  parts: ['root', 'canvas', 'thumbnail', 'inspect', 'page', 'status', 'expand', 'state', 'state-glyph', 'state-action'],
  preview: { props: { pages: [{ id: 'one', kind: 'page', label: 'Executive summary', description: 'Quarterly results and outlook.' }, { id: 'two', kind: 'page', label: 'Key performance indicators' }, { id: 'three', kind: 'slide', label: 'Regional performance' }], page: 1, view: 'overview', acceptedRevision: '12', updateStatus: 'accepted', state: 'ready', expandable: true } },
  render: ({ props, dispatch }) => html`<aui-rendered-page-viewer .pages=${props.pages} .page=${Number(props.page ?? 1)} view=${String(props.view ?? 'overview')} accepted-revision=${String(props.acceptedRevision ?? '')} update-status=${String(props.updateStatus ?? 'accepted')} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')} ?expandable=${props.expandable === true} display-mode=${String(props.displayMode ?? 'inline')} @aui-rendered-page-viewer-expand-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-rendered-page-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-rendered-page-view-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-rendered-page-viewer>`,
});

registerComponent(RenderedPageViewerEntry);
