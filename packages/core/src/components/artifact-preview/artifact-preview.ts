import { artifactContextProp, artifactContextDetail, validArtifactContext, type ArtifactContext } from '../../artifact-context.js';
import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import {
  displayModeProp,
  expandableProp,
  expandRequestedEvent,
  renderExpandControl,
  type DisplayMode,
} from '@ahling_dev/agent-ui-core/expandable';
import { expandControlStyles } from '../../expandable-styles.js';
import styles from './artifact-preview.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this artifact' },
  streaming: { title: 'Artifact in progress', detail: 'The preview may still change.' },
  empty: { title: 'No artifact to show', detail: 'The agent did not provide an artifact.', action: 'Ask again' },
  error: { title: 'Could not show this artifact', detail: 'Its title or type is missing.', action: 'Retry' },
  offline: { title: 'Showing the artifact received so far', detail: 'The connection dropped, so it may be incomplete.' },
  ready: { title: 'Artifact' },
} as const satisfies SurfaceStateCopy;

export const ARTIFACT_STATUSES = ['draft', 'generating', 'ready', 'failed'] as const;
export type ArtifactStatus = (typeof ARTIFACT_STATUSES)[number];

const STATUS_COPY: Record<ArtifactStatus, string> = {
  draft: 'Draft',
  generating: 'Generating',
  ready: 'Ready',
  failed: 'Failed',
};

export const ARTIFACT_PREVIEW_TEXT_LIMITS = Object.freeze({
  title: 512,
  description: 4_096,
  artifactType: 128,
  sizeLabel: 128,
});

function boundedText(value: string, limit: number): string {
  if (value.length <= limit) return value;
  let end = limit - 1;
  const previous = value.charCodeAt(end - 1);
  const current = value.charCodeAt(end);
  if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff) end -= 1;
  return `${value.slice(0, end)}…`;
}

/**
 * Host-safe metadata and preview chrome for an artifact created by an agent.
 * Projected preview content remains host-owned and is inert decorative chrome,
 * never a second interaction or navigation surface. Open and download controls
 * only emit requests; this element accepts no URL and never navigates, fetches,
 * or saves a file.
 */
@customElement('aui-artifact-preview')
export class ArtifactPreview extends SurfaceElement {
  static override styles = [stateStyles, expandControlStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Opaque host revision handles; never reflected into HTML. */
  @property({ attribute: false }) accessor artifactContext: ArtifactContext | undefined;

  /** Plain-text artifact title and accessible name. */
  @property({ type: String }) accessor title = '';

  /** Optional plain-text explanation of the artifact. */
  @property({ type: String }) accessor description = '';

  /** Plain-text file or artifact type, such as PDF or Spreadsheet. */
  @property({ type: String, attribute: 'artifact-type' }) accessor artifactType = '';

  /** Optional preformatted plain-text size, such as 2.4 MB. */
  @property({ type: String, attribute: 'size-label' }) accessor sizeLabel = '';

  /** Artifact lifecycle status. */
  @property({ type: String }) accessor status: ArtifactStatus = 'ready';

  /** Whether the host offers a download action for this artifact. */
  @property({ type: Boolean }) accessor downloadable = false;

  /** Whether this surface offers a control that asks the host for a full canvas. */
  @property({ type: Boolean }) accessor expandable = false;

  /** How much room the host has given this surface. Reflected; the reflow is CSS. */
  @property({ type: String, attribute: 'display-mode', reflect: true })
  accessor displayMode: DisplayMode = 'inline';
  private renderedRequestIdentity = '';

  private get requestIdentity(): string {
    return JSON.stringify([this.title, this.artifactType, this.artifactContext]);
  }
  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (this.title.trim() === '' && this.artifactType.trim() === '' && supplied === 'ready') return 'empty';
    if (this.title.trim() === '' || this.artifactType.trim() === '') return 'error';
    return supplied;
  }

  private request(action: 'open' | 'download'): void {
    if (
      this.renderedRequestIdentity !== this.requestIdentity ||
      !validArtifactContext(this.artifactContext) ||
      this.stateKind !== 'ready' ||
      this.status !== 'ready' ||
      (action === 'download' && !this.downloadable)
    ) return;
    this.dispatchEvent(new CustomEvent(`aui-artifact-${action}-requested`, {
      detail: { title: boundedText(this.title, ARTIFACT_PREVIEW_TEXT_LIMITS.title), ...artifactContextDetail(this.artifactContext) },
      bubbles: true,
      composed: true,
    }));
  }

  private localizedStateCopy(kind: SurfaceState) {
    const copy = ArtifactPreview.stateCopy[kind];
    const context = getLocaleContext(this);
    return {
      title: formatMessage(context, `artifactPreview.state.${kind}.title`, copy.title),
      ...(copy.detail !== undefined
        ? { detail: formatMessage(context, `artifactPreview.state.${kind}.detail`, copy.detail) }
        : {}),
      ...(copy.action !== undefined
        ? { action: formatMessage(context, `artifactPreview.state.${kind}.action`, copy.action) }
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

  private renderArtifact(kind: SurfaceState = 'ready'): TemplateResult {
    this.renderedRequestIdentity = this.requestIdentity;
    const status = ARTIFACT_STATUSES.includes(this.status) ? this.status : 'failed';
    const interactive = kind === 'ready' && status === 'ready' && validArtifactContext(this.artifactContext);
    const notice = kind === 'loading' || kind === 'streaming' || kind === 'offline'
      ? this.localizedStateCopy(kind)
      : undefined;
    const context = getLocaleContext(this);
    const title = boundedText(this.title, ARTIFACT_PREVIEW_TEXT_LIMITS.title);
    const description = boundedText(this.description, ARTIFACT_PREVIEW_TEXT_LIMITS.description);
    const artifactType = boundedText(this.artifactType, ARTIFACT_PREVIEW_TEXT_LIMITS.artifactType);
    const sizeLabel = boundedText(this.sizeLabel, ARTIFACT_PREVIEW_TEXT_LIMITS.sizeLabel);

    return html`
      <article class="root" part="root" aria-labelledby="artifact-title" aria-busy=${kind === 'loading' || kind === 'streaming' ? 'true' : nothing}>
        <div class="preview" part="preview" inert>
          <slot name="preview"><span class="placeholder" aria-hidden="true">${artifactType.slice(0, 3).toUpperCase()}</span></slot>
        </div>
        <div class="content" part="content">
          <div class="heading">
            <div class="copy">
              <span id="artifact-title" class="title" part="title">${title}</span>
              ${description.trim() ? html`<p class="description" part="description">${description}</p>` : nothing}
            </div>
            <span class="status" part="status" data-status=${status}>${formatMessage(context, `artifactPreview.status.${status}`, STATUS_COPY[status])}</span>
          </div>
          <div class="metadata" part="metadata" aria-label=${formatMessage(context, 'artifactPreview.details', 'Artifact details')}>
            <span>${artifactType}</span>${sizeLabel ? html`<span aria-hidden="true">·</span><span>${sizeLabel}</span>` : nothing}
          </div>
          ${notice ? html`<div class="state notice" part="state" data-kind=${kind}>${this.renderStateBody(
          kind,
          notice.title,
          notice.detail ? notice.detail : undefined,
        )}</div>` : nothing}
          <div class="actions" part="actions">
            <button type="button" part="open-button" ?disabled=${!interactive} @click=${() => this.request('open')}>${formatMessage(context, 'artifactPreview.open', 'Open')}</button>
            ${this.downloadable ? html`<button type="button" part="download-button" ?disabled=${!interactive} @click=${() => this.request('download')}>${formatMessage(context, 'artifactPreview.download', 'Download')}</button>` : nothing}
            ${renderExpandControl(this, { expandable: this.expandable, displayMode: this.displayMode, surface: title, localeKey: 'artifactPreview', tagBase: 'artifact-preview' })}
          </div>
        </div>
      </article>
    `;
  }

  /**
   * The preview panel, then its title.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span><span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult { return this.renderArtifact(); }

  override render(): TemplateResult {
    const kind = this.stateKind;
    const hasKnownArtifact = this.title.trim() !== '' && this.artifactType.trim() !== '';
    const content = hasKnownArtifact && (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')
      ? this.renderArtifact(kind)
      : this.renderStateBlock(kind);
    return this.renderSurface(content);
  }
}

export const ArtifactPreviewEntry = defineComponent({
  name: 'ArtifactPreview',
  tagName: 'aui-artifact-preview',
  description: 'Show safe metadata and a host-projected preview for an artifact an agent created. Open and download are request events only; the host decides whether and how to navigate, fetch, or save. All metadata renders as inert plain text.',
  props: z.object({
    artifactContext: artifactContextProp,
    title: z.string().describe('Plain-text artifact title and accessible name.'),
    description: z.string().optional().describe('Optional plain-text explanation of the artifact.'),
    artifactType: z.string().describe('Plain-text file or artifact type, such as PDF or Spreadsheet.'),
    sizeLabel: z.string().optional().describe('Optional host-formatted plain-text size, such as 2.4 MB.'),
    status: z.enum(ARTIFACT_STATUSES).describe('Artifact lifecycle status: draft, generating, ready, or failed.'),
    downloadable: z.boolean().optional().describe('Whether to offer a host-handled download request.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed surface state to render. Known metadata remains visible while streaming or offline.'),
    expandable: expandableProp,
    displayMode: displayModeProp,
  }),
  elementProperties: [
    { name: 'artifactContext', kind: 'json' },
    { name: 'title', kind: 'string' }, { name: 'description', kind: 'string' },
    { name: 'artifactType', kind: 'string' }, { name: 'sizeLabel', kind: 'string' },
    { name: 'status', kind: 'string' }, { name: 'downloadable', kind: 'boolean' }, { name: 'state', kind: 'string' },
    { name: 'expandable', kind: 'boolean' }, { name: 'displayMode', kind: 'string' },
  ],
  events: {
    OpenRequested: { browserName: 'aui-artifact-open-requested', description: 'Ask the host to open the artifact without performing navigation.', detail: z.object({ artifactContext: artifactContextProp, title: z.string().describe('Title of the artifact requested.') }) },
    DownloadRequested: { browserName: 'aui-artifact-download-requested', description: 'Ask the host to download the artifact without fetching or saving it.', detail: z.object({ artifactContext: artifactContextProp, title: z.string().describe('Title of the artifact requested.') }) },
    Expanded: expandRequestedEvent('artifact-preview'),
  },
  acceptsChildren: true,
  parts: ['root', 'preview', 'content', 'title', 'description', 'status', 'metadata', 'actions', 'open-button', 'download-button', 'expand', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { title: 'Quarterly account review', description: 'Presentation prepared from the latest account activity.', artifactType: 'Presentation', sizeLabel: '2.4 MB', status: 'ready', downloadable: true, state: 'ready', expandable: true } },
  render: ({ props, children, dispatch }) => html`
    <aui-artifact-preview .artifactContext=${props.artifactContext} title=${String(props.title ?? '')} description=${String(props.description ?? '')} artifact-type=${String(props.artifactType ?? '')} size-label=${String(props.sizeLabel ?? '')} status=${String(props.status ?? 'ready')} .downloadable=${props.downloadable === true} state=${String(props.state ?? 'ready')} ?expandable=${props.expandable === true} display-mode=${String(props.displayMode ?? 'inline')} @aui-artifact-preview-expand-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-artifact-open-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-artifact-download-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}>${children('children')}</aui-artifact-preview>
  `,
});

registerComponent(ArtifactPreviewEntry);
