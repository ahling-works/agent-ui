import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { ScrollRegionController, scrollRegionStyles } from '../../controllers/scroll-region-controller.js';
import styles from './pagination.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the pages' },
  streaming: {
    title: 'The page count is still arriving',
    detail: 'More results may be added to this set.',
  },
  empty: {
    title: 'No pages to show',
    detail: 'This result set is empty.',
    action: 'Change the filters',
  },
  error: {
    title: 'Could not show these pages',
    detail: 'The current page or page count is not valid.',
    action: 'Retry',
  },
  offline: {
    title: 'Page navigation is unavailable offline',
    detail: 'Reconnect before requesting another page.',
    action: 'Reconnect',
  },
  ready: { title: 'Pagination' },
} as const satisfies SurfaceStateCopy;

type PageItem = number | 'ellipsis-start' | 'ellipsis-end';

/**
 * Compact, host-controlled navigation across a known set of pages.
 *
 * This element never loads content and never changes `page`. Every usable
 * control reports the requested page to the host, which remains the sole
 * owner of data fetching, URL state, and the accepted current page. The
 * sequence always exposes the first and last page, the current page and its
 * requested siblings; gaps are represented by inert ellipses rather than
 * hundreds of hidden controls.
 */
@customElement('aui-pagination')
export class Pagination extends SurfaceElement {
  static override styles = [stateStyles, scrollRegionStyles, css`${unsafeCSS(styles)}`];

  private readonly scrollRegion = new ScrollRegionController(this, '.list');

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The one-based page currently accepted and shown by the host. */
  @property({ type: Number }) accessor page = 1;

  /** The total number of pages available; zero renders the empty state. */
  @property({ type: Number, attribute: 'page-count' }) accessor pageCount = 0;

  /** How many page numbers to retain on each side of the current page. */
  @property({ type: Number, attribute: 'sibling-count' }) accessor siblingCount = 1;
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    if (!Number.isInteger(this.pageCount) || this.pageCount < 0) return 'error';
    if (this.pageCount === 0) return 'empty';
    if (!Number.isInteger(this.page) || this.page < 1 || this.page > this.pageCount) return 'error';
    if (!Number.isInteger(this.siblingCount) || this.siblingCount < 0) return 'error';
    return 'ready';
  }

  private get hasValidPageSet(): boolean {
    return (
      Number.isInteger(this.pageCount) &&
      this.pageCount > 0 &&
      Number.isInteger(this.page) &&
      this.page >= 1 &&
      this.page <= this.pageCount &&
      Number.isInteger(this.siblingCount) &&
      this.siblingCount >= 0
    );
  }

  private get items(): readonly PageItem[] {
    if (this.pageCount <= 0) return [];

    const retained = new Set<number>([1, this.pageCount]);
    const start = Math.max(1, this.page - this.siblingCount);
    const end = Math.min(this.pageCount, this.page + this.siblingCount);
    for (let candidate = start; candidate <= end; candidate += 1) retained.add(candidate);

    const pages = [...retained].sort((left, right) => left - right);
    const items: PageItem[] = [];
    for (const candidate of pages) {
      const previous = items.at(-1);
      const previousPage = typeof previous === 'number' ? previous : undefined;
      if (previousPage !== undefined && candidate - previousPage === 2) {
        items.push(previousPage + 1);
      } else if (previousPage !== undefined && candidate - previousPage > 2) {
        items.push(items.includes('ellipsis-start') ? 'ellipsis-end' : 'ellipsis-start');
      }
      items.push(candidate);
    }
    return items;
  }

  private request(target: number): void {
    if (
      this.stateKind !== 'ready' ||
      !Number.isInteger(target) ||
      target < 1 ||
      target > this.pageCount ||
      target === this.page
    ) return;
    this.dispatchEvent(
      new CustomEvent('aui-page-requested', {
        detail: { page: target },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private localizedStateCopy(kind: SurfaceState) {
    const copy = Pagination.stateCopy[kind];
    const context = getLocaleContext(this);
    return {
      title: formatMessage(context, `pagination.state.${kind}.title`, copy.title),
      ...(copy.detail !== undefined
        ? { detail: formatMessage(context, `pagination.state.${kind}.detail`, copy.detail) }
        : {}),
      ...(copy.action !== undefined
        ? { action: formatMessage(context, `pagination.state.${kind}.action`, copy.action) }
        : {}),
    };
  }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const copy = this.localizedStateCopy(kind);
    return html`<div class="state" part="state" data-kind=${kind}>
      ${this.renderStateBody(
          kind,
          copy.title,
          copy.detail !== undefined ? copy.detail : undefined,
          copy.action !== undefined ? copy.action : undefined,
        )}
    </div>`;
  }

  private renderPage(page: number, interactive: boolean): TemplateResult {
    const current = page === this.page;
    const context = getLocaleContext(this);
    return html`
      <li class="item">
        <button
          type="button"
          class="page"
          part="page"
          aria-current=${current ? 'page' : nothing}
          aria-label=${current
            ? formatMessage(context, 'pagination.currentPage', 'Page {page}, current page', { page })
            : formatMessage(context, 'pagination.goToPage', 'Go to page {page}', { page })}
          ?disabled=${!interactive}
          @click=${() => this.request(page)}
        >${page}</button>
      </li>
    `;
  }

  private renderPagination(kind: SurfaceState = 'ready'): TemplateResult {
    const interactive = kind === 'ready';
    const transient = kind === 'loading' || kind === 'streaming' || kind === 'offline';
    const copy = this.localizedStateCopy(kind);
    const context = getLocaleContext(this);
    return html`
      <nav
        class="root"
        part="root"
        aria-label=${formatMessage(context, 'pagination.label', 'Pagination')}
        aria-busy=${kind === 'streaming' ? 'true' : nothing}
      >
        ${transient
          ? html`
              <span class="state state-notice" part="state" data-kind=${kind}>${stateMark(kind)}
                <span class="notice-title">${copy.title}</span>
                ${copy.detail ? html`<span class="notice-detail">${copy.detail}</span>` : nothing}
              </span>
            `
          : nothing}
        <ul class="list" part="list">
          <li class="item">
            <button
              type="button"
              class="control"
              part="control"
              aria-label=${formatMessage(context, 'pagination.previousPage', 'Go to previous page')}
              ?disabled=${!interactive || this.page === 1}
              @click=${() => this.request(this.page - 1)}
            ><span aria-hidden="true">‹</span></button>
          </li>
          ${repeat(
            this.items,
            (item) => item,
            (item) =>
              typeof item === 'number'
                ? this.renderPage(item, interactive)
                : html`<li class="ellipsis" part="ellipsis" aria-hidden="true">…</li>`,
          )}
          <li class="item">
            <button
              type="button"
              class="control"
              part="control"
              aria-label=${formatMessage(context, 'pagination.nextPage', 'Go to next page')}
              ?disabled=${!interactive || this.page === this.pageCount}
              @click=${() => this.request(this.page + 1)}
            ><span aria-hidden="true">›</span></button>
          </li>
        </ul>
      </nav>
    `;
  }

  protected override renderReady(): TemplateResult {
    return this.renderPagination();
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (
      this.hasValidPageSet &&
      (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')
    ) {
      return this.renderSurface(this.renderPagination(kind));
    }
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

export const PaginationEntry = defineComponent({
  name: 'Pagination',
  tagName: 'aui-pagination',
  description:
    'Request another page from a host-controlled result set without owning its URL, data, or ' +
    'accepted page. The compact sequence keeps the first, last, current, and nearby pages visible ' +
    'and replaces larger gaps with inert ellipses. Use this only when the total page count is known; ' +
    'use a continuation control when results are cursor-based.',
  props: z.object({
    page: wholeNumber()
      .min(1)
      .describe('The one-based page currently accepted and shown by the host.'),
    pageCount: wholeNumber()
      .min(0)
      .describe('The total number of available pages. Zero renders the empty state.'),
    siblingCount: wholeNumber()
      .min(0)
      .optional()
      .describe('How many page numbers to retain on each side of the current page. Defaults to one.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Loading, streaming, and offline retain known pages without enabling requests.'),
  }),
  elementProperties: [
    { name: 'page', kind: 'number' },
    { name: 'pageCount', kind: 'number' },
    { name: 'siblingCount', kind: 'number' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    PageRequested: {
      browserName: 'aui-page-requested',
      description: 'Report the one-based page a person wants the host to load and accept.',
      detail: z.object({
        page: wholeNumber().min(1).describe('The one-based page requested by the person.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'list', 'control', 'page', 'ellipsis', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      page: 7,
      pageCount: 24,
      siblingCount: 1,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-pagination
      .page=${Number(props.page ?? 1)}
      .pageCount=${Number(props.pageCount ?? 0)}
      .siblingCount=${Number(props.siblingCount ?? 1)}
      state=${String(props.state ?? 'ready')}
      @aui-page-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-pagination>
  `,
});

registerComponent(PaginationEntry);
