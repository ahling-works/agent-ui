import { artifactContextProp, artifactContextDetail, validArtifactContext, type ArtifactContext } from '../../artifact-context.js';
import { html, css, unsafeCSS, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import { builderMotion } from '../../builder-motion.js';
import type { SurfaceState } from '../../states.js';
import '@ahling_dev/agent-ui-core/components/button';
import '@ahling_dev/agent-ui-core/components/select';
import * as z from 'zod';
import { documentSchema, validDocument, SAMPLE_DOCUMENT, type DocumentDraft } from './document-model.js';
import { OFFICE_DOCUMENT_THEMES } from '@ahling_dev/agent-ui-tokens';
import {
  displayModeProp,
  expandableProp,
  expandRequestedEvent,
  renderExpandControl,
  type DisplayMode,
} from '@ahling_dev/agent-ui-core/expandable';
import { expandControlStyles } from '../../expandable-styles.js';
import styles from './document-builder.css?inline';
export { documentSchema } from './document-model.js';
export type { DocumentDraft } from './document-model.js';

const STATE_COPY = {
  loading: { title: 'Preparing your document' }, streaming: { title: 'Receiving your document' },
  empty: { title: 'No document to customize', action: 'Create document' },
  error: { title: 'Could not read this document', detail: 'Check the document content and its revision details.' },
  offline: { title: 'Document editing is paused', detail: 'Reconnect to continue.' }, ready: { title: 'Document builder' },
} satisfies SurfaceStateCopy;
type Panel = 'preview' | 'look' | 'page' | 'details' | 'structure' | 'content' | 'table';
type DetailField = 'title' | 'subtitle' | 'purpose' | 'organization' | 'preparedFor';
type PreviewPage = { kind: 'title' } | { kind: 'section'; index: number; withTitle: boolean } | { kind: 'table' };
@customElement('aui-document-builder')
export class DocumentBuilder extends SurfaceElement {
  static override styles = [stateStyles, builderMotion, expandControlStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;
  protected override get reservesReadyBox() { return true; }
  @property({ attribute: false }) accessor document: DocumentDraft | undefined;
  /** Opaque host revision and selection handles; never reflected into HTML. */
  @property({ attribute: false }) accessor artifactContext: ArtifactContext | undefined;
  @property({ type: Boolean }) accessor disabled = false;

  /** Whether this surface offers a control that asks the host for a full canvas. */
  @property({ type: Boolean }) accessor expandable = false;

  /**
   * How much room the host has given this surface. Reflected: inline the
   * authoring box is bounded by the column it was dropped into, and that
   * bound is exactly what a person is escaping when they ask for the canvas.
   */
  @property({ type: String, attribute: 'display-mode', reflect: true })
  accessor displayMode: DisplayMode = 'inline';
  @state() private accessor panel: Panel = 'preview';
  @state() private accessor sectionIndex = 0;
  @state() private accessor paragraphIndex = 0;
  @state() private accessor previewPage = 0;
  @state() private accessor tablePage = 0;
  @state() private accessor detailField: DetailField = 'title';
  @state() private accessor awaitingHost = false;
  @state() private accessor history: DocumentDraft[] = [];
  @state() private accessor optimistic: DocumentDraft | undefined;
  private confirmed: DocumentDraft | undefined;
  private pending: string[] = [];
  private typingKey = '';
  private renderedContext = '';
  private renderedInput: unknown;
  private awaitingContextContent = false;
  private get blocked() { return this.disabled || this.state !== 'ready' || !validArtifactContext(this.artifactContext) || this.awaitingContextContent; }
  protected override willUpdate(changed: PropertyValues) {
      this.renderedContext = JSON.stringify(this.artifactContext);
      this.renderedInput = this.document;
      if (changed.has('artifactContext')) {
        const previous = changed.get('artifactContext') as ArtifactContext | undefined;
        const changedArtifact = previous?.artifactId !== this.artifactContext?.artifactId;
        const changedRevision = previous?.baseVersion !== this.artifactContext?.baseVersion;
        const acknowledged = this.pending.includes(JSON.stringify(this.document));
        if (changedArtifact) { this.sectionIndex = 0; this.paragraphIndex = 0; this.previewPage = 0; this.tablePage = 0; }
        if ((changedArtifact || changedRevision) && !changed.has('document')) this.awaitingContextContent = true;
        if (changedArtifact || (changedRevision && !acknowledged)) {
          this.history = [];
          this.optimistic = undefined;
          this.pending = [];
          this.awaitingHost = false;
          this.typingKey = '';
        }
      }

    if (changed.has('document')) {
      this.awaitingContextContent = false;
      const accepted = validDocument(this.document);
      this.confirmed = accepted;
      if (!accepted) { this.optimistic = undefined; this.pending = []; this.awaitingHost = false; return; }
      const identity = JSON.stringify(accepted);
      const matched = this.pending.indexOf(identity);
      if (matched < 0 && this.pending.length) { this.optimistic = undefined; this.pending = []; }
      else if (matched >= 0) this.pending.splice(0, matched + 1);
      if (JSON.stringify(this.optimistic) === identity) this.optimistic = undefined;
      this.awaitingHost = this.pending.length > 0;
    }
  }
  protected override get stateKind(): SurfaceState {
    if (!validArtifactContext(this.artifactContext) || this.awaitingContextContent) return 'error';
    return super.stateKind === 'ready' && !this.confirmed ? this.document === undefined ? 'empty' : 'error' : super.stateKind;
  }
  private change(edit: (draft: DocumentDraft) => void, undo = false, typing = '') {
      if (this.renderedContext !== JSON.stringify(this.artifactContext) || this.renderedInput !== this.document) return;
    if (this.blocked || !this.confirmed) return;
    const before = this.optimistic ?? this.confirmed;
    const draft = structuredClone(before);
    edit(draft);
    const valid = validDocument(draft);
    if (!valid) return;
    if (!undo && (!typing || typing !== this.typingKey)) this.history = [...this.history.slice(-19), structuredClone(before)];
    this.typingKey = typing;
    this.optimistic = valid;
    this.awaitingHost = true;
    this.pending.push(JSON.stringify(valid));
    this.dispatchEvent(new CustomEvent('aui-document-builder-change-requested', { detail: { document: valid, ...artifactContextDetail(this.artifactContext) }, bubbles: true, composed: true }));
  }
  private endTyping() { this.typingKey = ''; }
  private button(label: string, click: () => void, disabled = false, primary = false, small = false) {
    return html`<aui-button label=${label} variant=${primary ? 'solid' : 'outline'} tone="neutral" size=${small ? 'sm' : 'md'} ?disabled=${disabled || this.blocked}
      @click=${(event: Event) => { event.stopPropagation(); if (!disabled && !this.blocked) click(); }}>${label}</aui-button>`;
  }
  private select(label: string, value: string, options: { value: string; label: string }[], choose: (value: string) => void) {
    return html`<label>${label}<aui-select label=${label} .value=${value} .options=${options} state="ready" ?disabled=${this.blocked}
      @aui-select-changed=${(event: CustomEvent<{ value: string }>) => { event.stopPropagation(); choose(event.detail.value); }}></aui-select></label>`;
  }
  private undo() {
    const last = this.history.at(-1);
    if (!last) return;
    this.history = this.history.slice(0, -1);
    this.change(d => Object.assign(d, last), true);
  }
  /**
   * The sheet is paged the way the exported file is: a title page (its own
   * page when the cover option is on, otherwise a title block sharing the
   * first page with the first section), one page per section, and the table
   * on a page of its own. The old preview cut every paragraph into 120-char
   * "parts" and showed the title stack above each one, which read as a
   * coloured card, not as the document the customer was about to export.
   */
  private pages(draft: DocumentDraft): PreviewPage[] {
    const sections = draft.sections.map((_, index) => ({ kind: 'section' as const, index, withTitle: false }));
    const pages: PreviewPage[] = draft.design.coverPage || !sections.length
      ? [{ kind: 'title' }, ...sections]
      : [{ ...sections[0]!, withTitle: true }, ...sections.slice(1)];
    if (draft.table) pages.push({ kind: 'table' });
    return pages;
  }
  private officeStyle(draft: DocumentDraft) {
    const theme = OFFICE_DOCUMENT_THEMES[draft.design.theme];
    return `--aui-series-1:${theme.accent};--aui-text:${theme.text};--aui-text-soft:${theme.muted};--aui-surface-soft:${theme.surface};--aui-line-hairline:${theme.line};--aui-surface-raised:${theme.paper}`;
  }
  /** While a section or the table is being edited, the sheet shows that page; the details editor shows the title page. */
  private previewIndex(draft: DocumentDraft, pages: PreviewPage[]) {
    if (this.panel === 'content') {
      const index = Math.min(this.sectionIndex, Math.max(0, draft.sections.length - 1));
      return Math.max(0, pages.findIndex(page => page.kind === 'section' && page.index === index));
    }
    if (this.panel === 'table') return Math.max(0, pages.findIndex(page => page.kind === 'table'));
    if (this.panel === 'details') return 0;
    return Math.min(this.previewPage, Math.max(0, pages.length - 1));
  }
  private titleBlock(draft: DocumentDraft, cover: boolean) {
    const isDeck = draft.format === 'presentation';
    const purpose = draft.design.purpose?.trim() || (isDeck ? 'Presentation' : 'Business document');
    return html`<div class=${cover ? 'title-page' : 'title-block'}>
      <span class="eyebrow">${purpose}</span>
      <strong class="document-title">${draft.design.title}</strong>
      ${draft.design.subtitle ? html`<span class="subtitle">${draft.design.subtitle}</span>` : nothing}
      ${cover ? html`<hr class="rule" />` : nothing}
      ${draft.design.preparedFor ? html`<span class="prepared-for">Prepared for ${draft.design.preparedFor}</span>` : nothing}
      ${draft.design.organization ? html`<span class="organization">${draft.design.organization}</span>` : nothing}
    </div>`;
  }
  private sheetPage(draft: DocumentDraft, page: PreviewPage) {
    const isDeck = draft.format === 'presentation';
    if (page.kind === 'title') return this.titleBlock(draft, true);
    if (page.kind === 'table') {
      const table = draft.table!;
      const shown = table.rows.slice(0, 12);
      return html`<div class="page-body"><strong class="section-title">${isDeck ? 'Data' : 'Supporting data'}</strong>
        <div class="page-content"><table><thead><tr>${table.columns.map(col => html`<th>${col}</th>`)}</tr></thead>
        <tbody>${shown.map(row => html`<tr>${table.columns.map((_, i) => html`<td>${row[i] ?? ''}</td>`)}</tr>`)}</tbody></table>
        ${table.rows.length > shown.length ? html`<p class="more">${table.rows.length - shown.length} more rows in the file</p>` : nothing}</div></div>`;
    }
    const section = draft.sections[page.index]!;
    const lines = section.lines.length ? section.lines : [''];
    return html`<div class="page-body">${page.withTitle ? this.titleBlock(draft, false) : nothing}
      <strong class="section-title">${section.heading || (isDeck ? 'Slide content' : 'Untitled section')}</strong>
      <div class="page-content">${lines.map(line => html`<p>${line}</p>`)}</div></div>`;
  }
  private preview(draft: DocumentDraft) {
    const pages = this.pages(draft), index = this.previewIndex(draft, pages), page = pages[index]!;
    const isDeck = draft.format === 'presentation';
    const unit = isDeck ? 'Slide' : 'Page';
    const followsSelection = ['content', 'table', 'details'].includes(this.panel);
    const runningHead = draft.design.organization || draft.design.purpose?.trim() || draft.design.title;
    return html`<div class="preview">
      <div class="sheet">
        <article class=${`paper ${draft.design.theme} ${draft.format} ${page.kind}`} style=${this.officeStyle(draft)} aria-label=${`${unit} ${index + 1} of ${pages.length}`}>
          ${page.kind === 'title' ? nothing : html`<div class="running-head"><span>${runningHead}</span>${draft.design.pageNumbers ? html`<span>${unit} ${index + 1}</span>` : nothing}</div>`}
          ${this.sheetPage(draft, page)}
        </article>
      </div>
      ${followsSelection ? nothing : html`<div class="pager">${this.button('Previous', () => { this.previewPage = index - 1; }, index === 0, false, true)}
        <span>${unit} ${index + 1} of ${pages.length}</span>
        ${this.button('Next', () => { this.previewPage = index + 1; }, index + 1 >= pages.length, false, true)}</div>`}
    </div>`;
  }
  private customize(draft: DocumentDraft) {
    const page = this.panel;
    const isDeck = draft.format === 'presentation';
    return html`<div class="customize"><nav aria-label=${isDeck ? 'Customize presentation' : 'Customize document'}>
      ${this.button('Look', () => { this.panel = 'look'; }, false, page === 'look', true)}
      ${this.button(isDeck ? 'Slides' : 'Pages', () => { this.panel = 'page'; }, false, page === 'page', true)}
      ${this.button('More', () => { this.panel = 'structure'; }, false, ['structure', 'details'].includes(page), true)}
    </nav><div class="settings">
      ${page === 'look' ? html`<div class="grid">
        ${this.select('Style', draft.design.theme, ['executive', 'modern', 'minimal'].map(v => ({ value: v, label: v[0]!.toUpperCase() + v.slice(1) })), v => this.change(d => { d.design.theme = v as DocumentDraft['design']['theme']; }))}
        ${this.select('Spacing', draft.design.density, [{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }], v => this.change(d => { d.design.density = v as DocumentDraft['design']['density']; }))}
      </div>` : page === 'page' ? html`
        ${draft.format === 'document' ? this.select('Paper', draft.design.paper, [{ value: 'letter', label: 'US Letter' }, { value: 'a4', label: 'A4' }], v => this.change(d => { d.design.paper = v as DocumentDraft['design']['paper']; })) : html`<p>Widescreen slides · 16:9</p>`}
        <div class="checks"><label><input type="checkbox" ?disabled=${this.blocked} .checked=${draft.design.pageNumbers} @change=${(e: Event) => this.change(d => { d.design.pageNumbers = (e.target as HTMLInputElement).checked; })}/> ${draft.format === 'document' ? 'Page numbers' : 'Slide numbers'}</label>
        <label><input type="checkbox" ?disabled=${this.blocked} .checked=${draft.design.coverPage} @change=${(e: Event) => this.change(d => { d.design.coverPage = (e.target as HTMLInputElement).checked; })}/> Cover ${draft.format === 'document' ? 'page' : 'slide'}</label></div>
      ` : page === 'details' ? this.details(draft)
      : html`<div class="grid">
        ${this.button(isDeck ? 'Slide details' : 'Document details', () => { this.panel = 'details'; }, false, false, true)}
        ${this.button('Add section', () => this.change(d => { d.sections.push({ heading: 'New section', lines: [''] }); this.sectionIndex = d.sections.length - 1; this.paragraphIndex = 0; this.panel = 'content'; }), draft.sections.length >= 64, false, true)}
        ${this.button('Edit table', () => { this.panel = 'table'; }, !draft.table, false, true)}
        ${this.button('Edit sections', () => { this.panel = 'content'; }, !draft.sections.length, false, true)}
      </div>`}
    </div></div>`;
  }
  private details(draft: DocumentDraft) {
    const labels: Record<DetailField, string> = { title: 'Title', subtitle: 'Subtitle', purpose: 'Purpose', organization: 'Organization', preparedFor: 'Prepared for' };
    const field = this.detailField;
    return html`<div class="details-editor">
      ${this.select('Detail', field, (Object.keys(labels) as DetailField[]).map(value => ({ value, label: labels[value] })), value => { this.detailField = value as DetailField; this.endTyping(); })}
      <label>${labels[field]}<input aria-label=${labels[field]} maxlength="512" .value=${draft.design[field] ?? ''} ?disabled=${this.blocked}
        @input=${(event: Event) => this.change(next => { next.design[field] = (event.target as HTMLInputElement).value; }, false, `document-detail-${field}`)} @blur=${() => this.endTyping()}/></label>
    </div>`;
  }
  private addParagraph(sectionIndex: number, after: number) {
    this.change(draft => {
      const section = draft.sections.at(sectionIndex);
      if (!section) return;
      const lines = section.lines;
      const next = Math.min(after + 1, lines.length);
      lines.splice(next, 0, '');
      this.paragraphIndex = next;
    });
  }

  private removeParagraph(sectionIndex: number, index: number) {
    this.change(draft => {
      const section = draft.sections.at(sectionIndex);
      if (!section) return;
      const lines = section.lines;
      lines.splice(index, 1);
      this.paragraphIndex = Math.min(index, lines.length - 1);
    });
  }

  private content(draft: DocumentDraft) {
    const index = Math.min(this.sectionIndex, Math.max(0, draft.sections.length - 1)), section = draft.sections[index];
    if (!section) return html`<p>Add a section from Customize → More, or edit the table.</p>`;
    const line = Math.min(this.paragraphIndex, Math.max(0, section.lines.length - 1));
    return html`<div class="content-editor">
      <aui-select label="Section" .value=${String(index)} .options=${draft.sections.map((s, i) => ({ value: String(i), label: s.heading || `Section ${i + 1}` }))} state="ready" ?disabled=${this.blocked}
        @aui-select-changed=${(e: CustomEvent<{ value: string }>) => { e.stopPropagation(); this.sectionIndex = Number(e.detail.value); this.paragraphIndex = 0; }}></aui-select>
      <input aria-label="Section heading" maxlength="512" .value=${section.heading} ?disabled=${this.blocked} @input=${(e: Event) => this.change(d => { d.sections[index]!.heading = (e.target as HTMLInputElement).value; }, false, `section-${index}-heading`)} @blur=${()=>this.endTyping()}/>
      <textarea aria-label="Paragraph text" maxlength="512" rows="2" .value=${section.lines[line] ?? ''} ?disabled=${this.blocked}
        @input=${(e: Event) => this.change(d => { if (!d.sections[index]!.lines.length) d.sections[index]!.lines.push(''); d.sections[index]!.lines[line] = (e.target as HTMLTextAreaElement).value; }, false, `section-${index}-paragraph-${line}`)} @blur=${()=>this.endTyping()}></textarea>
      <div class="pager">${this.button('Previous', () => { this.paragraphIndex = line - 1; }, line === 0, false, true)}
        <span>Paragraph ${line + 1}/${Math.max(1, section.lines.length)}</span>
        ${this.button('Next', () => { this.paragraphIndex = line + 1; }, line + 1 >= section.lines.length, false, true)}</div>
      <div class="actions">
        ${this.button('Add paragraph', () => { this.addParagraph(index, line); }, section.lines.length >= 32, false, true)}
        ${this.button('Remove paragraph', () => { this.removeParagraph(index, line); }, section.lines.length <= 1, false, true)}
      </div>
    </div>`;
  }
  private table(draft: DocumentDraft) {
    const table = draft.table;
    if (!table) return html`<p>This document has no table.</p>`;
    const first = this.tablePage * 25;
    return html`<div class="table-editor"><div class="table-scroll"><table><thead><tr>${table.columns.map(col => html`<th>${col}</th>`)}</tr></thead><tbody>
      ${table.rows.slice(first, first + 25).map((row, offset) => html`<tr>
        ${table.columns.map((column, index) => this.tableCell(first + offset, index, column, row.at(index) ?? ''))}
      </tr>`)}</tbody></table></div>
      <div class="pager">${this.button('Previous rows', () => { this.tablePage--; }, first === 0, false, true)}<span>${Math.min(first + 1, table.rows.length)}–${Math.min(first + 25, table.rows.length)} / ${table.rows.length}</span>${this.button('Next rows', () => { this.tablePage++; }, first + 25 >= table.rows.length, false, true)}</div></div>`;
  }

  private tableCell(rowIndex: number, columnIndex: number, column: string, value: string) {
    return html`<td><input aria-label=${`Row ${rowIndex + 1}, ${column}`} maxlength="512"
      .value=${value} ?disabled=${this.blocked}
      @input=${this.editTableCell.bind(this, rowIndex, columnIndex, column)}
      @blur=${() => { this.endTyping(); }}/></td>`;
  }

  private editTableCell(rowIndex: number, columnIndex: number, column: string, event: Event) {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const value = input.value;
    const table = (this.optimistic ?? this.confirmed)?.table;
    if (table?.columns.at(columnIndex) !== column || !table.rows.at(rowIndex)) return;
    this.change(draft => {
      const cells = draft.table?.rows.at(rowIndex);
      if (!cells) return;
      while (cells.length <= columnIndex) cells.push('');
      cells.splice(columnIndex, 1, value);
    }, false, `table-${rowIndex}-${columnIndex}`);
  }
  private renderFooter(draft: DocumentDraft) {
    const editing = ['content', 'table'].includes(this.panel), customizing = !editing && this.panel !== 'preview';
    const isPresentation = draft.format === 'presentation';
    const designLabel = isPresentation ? 'Design slides' : 'Design Word';
    const editLabel = isPresentation ? 'Edit slides' : 'Edit sections';
    const editPanel = draft.sections.length ? 'content' : 'table';
    return html`<footer><div class="actions">
      ${this.button(customizing ? 'Preview' : designLabel, () => { this.panel = customizing ? 'preview' : 'look'; }, false, true)}
      ${this.button(editing ? 'Preview' : editLabel, () => { this.panel = editing ? 'preview' : editPanel; })}
      </div>${this.button('Undo', () => { this.undo(); }, !this.history.length)}</footer>`;
  }

  protected override renderReady() {
    const draft = this.optimistic ?? this.confirmed;
    if (!draft) return html`<div class="root placeholder" part="root"></div>`;
    return html`<section class="root" part="root">
      <header><div><strong title=${draft.design.title}>${draft.design.title || 'Untitled document'}</strong><p>${draft.sections.length} sections${draft.table ? ` · ${draft.table.rows.length} table rows` : ''}</p></div><span>${draft.format === 'document' ? 'DOCX' : 'PPTX'}</span>${renderExpandControl(this, { expandable: this.expandable, displayMode: this.displayMode, surface: draft.design.title, localeKey: 'documentBuilder', tagBase: 'document-builder' })}</header>
      <div class=${`body ${this.panel === 'preview' ? 'preview-only' : 'editing'}`} part="canvas">
        ${this.panel === 'preview' ? this.preview(draft) : html`<div class=${`live-preview ${this.panel === 'content' ? 'content-focus' : ''}`} aria-label="Live document preview">${this.preview(draft)}</div><div class="inspector" data-builder-motion="inspector">${this.panel === 'content' ? this.content(draft) : this.panel === 'table' ? this.table(draft) : this.customize(draft)}</div>`}
      </div>
      ${this.renderFooter(draft)}
    </section>`;
  }
}

export const DocumentBuilderEntry = defineComponent({
  name: 'DocumentBuilder', tagName: 'aui-document-builder',
  description: 'Preview and customize a purpose-specific Word document or PowerPoint deck inside chat. Show its title, subtitle, purpose, organization and intended audience in a live preview; keep those details progressively disclosed beside simple style, page, section and table editing. Emit the complete draft for host validation; never generate, save, upload or confirm a file directly. Use the controlled adapter or wire the generated MCP Apps resource to host tools.',
  props: z.object({ artifactContext: artifactContextProp, document: documentSchema.describe('Complete document content and portable style choices. The host keeps file identity and destination.'), disabled: z.boolean().optional().describe('Disable changes during generation or after confirmation.'), state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('The host-provided surface state.'), expandable: expandableProp, displayMode: displayModeProp }),
  elementProperties: [{ name: 'artifactContext', kind: 'json' }, { name: 'document', kind: 'json' }, { name: 'disabled', kind: 'boolean' }, { name: 'state', kind: 'string' }, { name: 'expandable', kind: 'boolean' }, { name: 'displayMode', kind: 'string' }],
  events: { ChangeRequested: { browserName: 'aui-document-builder-change-requested', description: 'Propose a complete edited document for the host to validate and return as the document property.', detail: z.object({ artifactContext: artifactContextProp, document: documentSchema.describe('The bounded proposed document; this request never writes a file.') }) }, Expanded: expandRequestedEvent('document-builder') },
  acceptsChildren: false, personalization: null, states: STATE_COPY, parts: ['root', 'canvas', 'expand', 'state', 'state-glyph', 'state-action'],
  preview: { props: { document: SAMPLE_DOCUMENT, state: 'ready', expandable: true } },
  render: ({ props, dispatch }) => html`<aui-document-builder .artifactContext=${props.artifactContext} .document=${props.document} ?disabled=${props.disabled === true} state=${String(props.state)} ?expandable=${props.expandable === true} display-mode=${String(props.displayMode ?? 'inline')} @aui-document-builder-change-requested=${(e: Event) => dispatch?.((e as CustomEvent).detail)} @aui-document-builder-expand-requested=${(e: Event) => dispatch?.((e as CustomEvent).detail)}></aui-document-builder>`,
});
registerComponent(DocumentBuilderEntry);
