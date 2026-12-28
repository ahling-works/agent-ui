import { html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { ScrollRegionController } from '../controllers/scroll-region-controller.js';
import { SurfaceElement, renderArrivingLayout, type SurfaceStateCopy } from '../surface-element.js';
import { readText, workflowRows, type WorkflowItem, type WorkflowRow } from './items.js';
import { renderMetric } from './metric.js';
import { renderDate, renderList } from './view.js';

/**
 * The state copy of one workflow component.
 *
 * @param name What the component is called when the host gives no title.
 * @param subject What it shows, as it reads in the middle of a sentence.
 */
export function workflowStateCopy(name: string, subject: string): SurfaceStateCopy {
  return {
    ready: { title: name },
    loading: { title: `Loading ${subject}` },
    streaming: { title: `Receiving ${subject}`, detail: 'More may still arrive.' },
    empty: { title: `No ${subject} to show`, action: 'Refresh' },
    error: { title: `Could not show ${subject}`, action: 'Retry' },
    offline: {
      title: `Showing the last ${subject} received`,
      detail: 'The connection dropped, so this may be out of date.',
      action: 'Reconnect',
    },
  };
}

/**
 * What every workflow component shares: a heading block, an optional measure
 * against a target, and the host's items.
 *
 * It shows what the host sent, in the host's order. A subclass that is more
 * than a list overrides `renderItems`.
 */
export abstract class WorkflowSurface extends SurfaceElement {
  /** The heading. Without one the surface shows no heading. */
  @property({ type: String }) override accessor title = '';

  /** A line under the heading. */
  @property({ type: String }) accessor subtitle = '';

  /** The status of the whole surface, in the host's words. */
  @property({ type: String }) accessor status = '';

  /** Who is responsible for the whole surface. */
  @property({ type: String }) accessor owner = '';

  /** The date of the whole surface, shown as sent. */
  @property({ type: String }) accessor date = '';

  /** A short paragraph above the items. */
  @property({ type: String }) accessor detail = '';

  /** A number to show, alone or against `target`. */
  @property({ type: Number }) accessor value: number | undefined;

  /** What `value` is measured against. */
  @property({ type: Number }) accessor target: number | undefined;

  /** The entries, in the order to show them. */
  @property({ type: Array }) accessor items: readonly WorkflowItem[] = [];

  /** Says in words that a board or a table is wider than its room. Its item buttons let the keyboard scroll it. */
  private readonly scrollRegion = new ScrollRegionController(this, '.board, .table-scroll');

  /** The accessible name of the surface. */
  protected get surfaceName(): string {
    return readText(this.title) || (this.constructor as typeof WorkflowSurface).stateCopy!.ready.title;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /**
   * Items that are already here decide the size, so loading keeps their box.
   * Without items there is no size to keep, and the default silhouette shows.
   */
  protected override get reservesReadyBox(): boolean {
    return workflowRows(this.items).length > 0;
  }

  protected override renderStreaming(): TemplateResult {
    return renderArrivingLayout('streaming', this.renderReady(), this.renderStateBlock('streaming'));
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span><span class="sk-block"></span>`;
  }

  protected renderStatus(): TemplateResult | typeof nothing {
    const status = readText(this.status);
    return status ? html`<span class="status" part="status" dir="auto">${status}</span>` : nothing;
  }

  protected renderHeading(): TemplateResult | typeof nothing {
    const title = readText(this.title);
    const subtitle = readText(this.subtitle);
    if (!title && !subtitle) return nothing;
    return html`<div class="heading">
      ${title ? html`<h2 class="title" part="title" dir="auto">${title}</h2>` : nothing}
      ${subtitle ? html`<p class="subtitle" part="subtitle" dir="auto">${subtitle}</p>` : nothing}
    </div>`;
  }

  protected renderHeader(): TemplateResult | typeof nothing {
    const heading = this.renderHeading();
    const status = this.renderStatus();
    if (heading === nothing && status === nothing) return nothing;
    // The empty heading keeps a status on its own at the far end.
    return html`<div class="header">${heading === nothing ? html`<div class="heading"></div>` : heading}${status}</div>`;
  }

  protected renderContext(): TemplateResult {
    const owner = readText(this.owner);
    const date = readText(this.date);
    const detail = readText(this.detail);
    return html`${owner || date
      ? html`<div class="meta">
          ${owner ? html`<span dir="auto">Owner: ${owner}</span>` : nothing}${date ? renderDate(date) : nothing}
        </div>`
      : nothing}${detail ? html`<p class="detail" part="detail" dir="auto">${detail}</p>` : nothing}${renderMetric(
      this.value,
      this.target,
    )}`;
  }

  /** The items in this component's own form. Never called without rows. */
  protected renderItems(rows: readonly WorkflowRow[]): TemplateResult {
    return renderList(this, rows);
  }

  protected renderBody(): TemplateResult {
    const rows = workflowRows(this.items);
    return html`${this.renderContext()}${rows.length > 0 ? this.renderItems(rows) : nothing}<slot></slot>`;
  }

  protected override renderReady(): TemplateResult {
    return html`<section class="root" part="root" aria-label=${this.surfaceName}>
      ${this.renderHeader()}${this.renderBody()}
    </section>`;
  }
}
