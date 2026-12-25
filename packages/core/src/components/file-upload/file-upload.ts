import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state as internalState } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { FormAssociation, formDataOf } from '../../form-association.js';
import styles from './file-upload.css?inline';

/** What a form says when a file is required and none has been chosen. */
const REQUIRED_MESSAGE = 'A file is needed here before the form can be sent.';

const STATE_COPY = {
  loading: { title: 'Preparing file selection' },
  streaming: { title: 'File requirements are still arriving', detail: 'Selection stays unavailable until they settle.' },
  empty: { title: 'No files requested', detail: 'This step does not currently accept a file.', action: 'Continue without attaching a file' },
  error: { title: 'Could not show file selection', detail: 'A readable label and valid file metadata are required.', action: 'Review the file request' },
  offline: { title: 'File selection is unavailable offline', detail: 'Previously selected file details remain visible.' },
  ready: { title: 'Choose files' },
} as const satisfies SurfaceStateCopy;

export const FILE_UPLOAD_STATUSES = ['selected', 'uploading', 'complete', 'error'] as const;
export type FileUploadStatus = (typeof FILE_UPLOAD_STATUSES)[number];

const MAX_SELECTED_FILES = 100;
const MAX_FILE_ID_LENGTH = 256;
const MAX_FILE_NAME_LENGTH = 255;
const MAX_FILE_METADATA_LENGTH = 256;
const MAX_ERROR_LENGTH = 1_024;
const MAX_ACCEPT_LENGTH = 1_024;

function boundedText(value: string, limit: number): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1)}…`;
}

const uploadItemSchema = z.object({
  id: limitedText().trim().min(1).max(MAX_FILE_ID_LENGTH).describe('Stable host-owned identifier for this selected file.'),
  name: limitedText().trim().min(1).max(MAX_FILE_NAME_LENGTH).describe('Plain-text file name.'),
  sizeLabel: limitedText().max(MAX_FILE_METADATA_LENGTH).optional().describe('Optional host-formatted plain-text size.'),
  mediaType: limitedText().max(MAX_FILE_METADATA_LENGTH).optional().describe('Optional plain-text media type.'),
  status: z.enum(FILE_UPLOAD_STATUSES).optional().describe('Host-controlled file lifecycle status.'),
  error: limitedText().max(MAX_ERROR_LENGTH).optional().describe('Optional human-readable file-specific error.'),
});

/** Serializable metadata owned by the host. File and Blob objects never belong here. */
export type FileUploadItem = z.infer<typeof uploadItemSchema>;

interface RequestedFileMetadata {
  readonly name: string;
  readonly size: number;
  readonly type: string;
  readonly lastModified: number;
}

const requestedFileSchema = z.object({
  name: limitedText().max(MAX_FILE_NAME_LENGTH).describe('File name reported by the browser.'),
  size: z.number().nonnegative().describe('File size in bytes reported by the browser.'),
  type: limitedText().max(MAX_FILE_METADATA_LENGTH).describe('Media type reported by the browser, or an empty string when unknown.'),
  lastModified: z.number().nonnegative().describe('Last-modified timestamp reported by the browser.'),
});

function validItems(items: readonly FileUploadItem[]): boolean {
  return Array.isArray(items) && items.length <= MAX_SELECTED_FILES && items.every((item) =>
    item !== null &&
    typeof item === 'object' &&
    typeof item.id === 'string' && item.id.trim() !== '' && item.id.length <= MAX_FILE_ID_LENGTH &&
    typeof item.name === 'string' && item.name.trim() !== '' && item.name.length <= MAX_FILE_NAME_LENGTH &&
    (item.sizeLabel === undefined || typeof item.sizeLabel === 'string' && item.sizeLabel.length <= MAX_FILE_METADATA_LENGTH) &&
    (item.mediaType === undefined || typeof item.mediaType === 'string' && item.mediaType.length <= MAX_FILE_METADATA_LENGTH) &&
    (item.status === undefined || FILE_UPLOAD_STATUSES.includes(item.status)) &&
    (item.error === undefined || typeof item.error === 'string' && item.error.length <= MAX_ERROR_LENGTH),
  ) && new Set(items.map((item) => item.id)).size === items.length;
}

function fileMetadata(files: FileList | readonly File[], limit: number): RequestedFileMetadata[] {
  const metadata: RequestedFileMetadata[] = [];
  for (let index = 0; index < limit; index += 1) {
    const file = files[index];
    if (!file) continue;
    metadata.push({
      name: boundedText(file.name, MAX_FILE_NAME_LENGTH),
      size: file.size,
      type: boundedText(file.type, MAX_FILE_METADATA_LENGTH),
      lastModified: file.lastModified,
    });
  }
  return metadata;
}

/**
 * Host-controlled native file picker and drop target.
 *
 * Browser File objects are inspected only for their inert metadata, are never
 * stored, read, uploaded, or included in catalog data, and the native input is
 * cleared immediately. The host receives request metadata and decides whether
 * to accept files, then supplies serializable `selectedFiles` for display.
 *
 * ### In a form, and what it can honestly submit
 *
 * Form-associated, with one deliberate difference from `<input type="file">`:
 * the entry it puts in the form is a `FormData` of the accepted file NAMES,
 * one entry per file under the host's `name` attribute — never the bytes.
 * This element does not hold a `File` (see the paragraph above; the contract
 * is pinned by `file-upload.test.ts`), so a form value carrying one would be a
 * claim it cannot make. `required` on the host makes an empty selection
 * `valueMissing`, which is the part a form genuinely needs. The bytes belong
 * to the host that accepted the request. See
 * `docs/components/using-components.md`.
 */
@customElement('aui-file-upload')
export class FileUpload extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** This element carries its own value in a form. See `form-association.ts`. */
  static readonly formAssociated = true;

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  private readonly form = new FormAssociation(this, {
    formValue: () => formDataOf(this, this.selectedFiles.map((file) => file.name)),
    empty: () => this.selectedFiles.length === 0,
    message: () => this.errorMessage.trim() || REQUIRED_MESSAGE,
    snapshot: () => this.selectedFiles,
    // Only the host's own item shape is adopted. A browser-restored value is a
    // list of names, which cannot be turned back into identified files, so a
    // restore clears the selection rather than inventing ids for it.
    adopt: (value) => {
      this.selectedFiles = Array.isArray(value) && validItems(value as readonly FileUploadItem[])
        ? (value as readonly FileUploadItem[])
        : [];
    },
  });

  /** Visible label and accessible name for file selection. */
  @property({ type: String }) accessor label = '';

  /** Supporting copy such as file type or size requirements. */
  @property({ type: String }) accessor help = '';

  /** Human-readable host validation error. */
  @property({ type: String, attribute: 'error-message' }) accessor errorMessage = '';

  /** Native accept hint, such as image/* or .pdf,.docx. The host still validates drops. */
  @property({ type: String }) accessor accept = '';

  /** Whether the native picker permits more than one file. */
  @property({ type: Boolean }) accessor multiple = false;

  /** Whether selection, dropping, and clear requests are unavailable. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Serializable selected-file metadata supplied and controlled by the host. */
  @property({ type: Array, attribute: 'selected-files' }) accessor selectedFiles: readonly FileUploadItem[] = [];

  @internalState() private accessor dragActive = false;
  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (this.label.trim() === '' || !validItems(this.selectedFiles)) return 'error';
    return supplied;
  }

  /** The browser resets this picker to the files it was first rendered with. */
  formResetCallback(): void {
    this.form.reset();
  }

  /** A disabled fieldset or form disables the picker with it. */
  formDisabledCallback(disabled: boolean): void {
    this.form.disabledChanged(disabled);
  }

  /** Session restore and back/forward hand the last submitted names back. */
  formStateRestoreCallback(state: string | File | FormData): void {
    this.form.restore(state);
  }

  private get interactive(): boolean {
    return this.stateKind === 'ready' && !this.disabled;
  }

  private requestFiles(source: 'selection' | 'drop', incoming: FileList | readonly File[]): void {
    if (!this.interactive) return;
    const requestedCount = incoming.length;
    const acceptedCount = Math.min(requestedCount, this.multiple ? MAX_SELECTED_FILES : 1);
    if (acceptedCount === 0) return;
    // Apply the count boundary before reading File metadata or allocating event data.
    const files = fileMetadata(incoming, acceptedCount);
    if (files.length === 0) return;
    this.dispatchEvent(new CustomEvent(`aui-file-${source}-requested`, {
      detail: { files, rejectedCount: requestedCount - files.length, accept: boundedText(this.accept, MAX_ACCEPT_LENGTH) },
      bubbles: true,
      composed: true,
    }));
  }

  private onSelection(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    if (input.files) this.requestFiles('selection', input.files);
    // Do not retain browser-owned File objects, and allow choosing the same file again.
    input.value = '';
  }

  private onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (this.interactive) this.dragActive = true;
  }

  private onDragLeave(event: DragEvent): void {
    const dropzone = event.currentTarget as HTMLElement;
    const related = event.relatedTarget;
    if (!(related instanceof Node) || !dropzone.contains(related)) this.dragActive = false;
  }

  private onDrop(event: DragEvent): void {
    // Prevent the browser's default file-navigation behavior even when disabled.
    event.preventDefault();
    this.dragActive = false;
    const files = event.dataTransfer?.files;
    if (files) this.requestFiles('drop', files);
  }

  private requestClear(item: FileUploadItem): void {
    if (!this.interactive) return;
    this.dispatchEvent(new CustomEvent('aui-file-clear-requested', {
      detail: { id: item.id, name: boundedText(item.name, MAX_FILE_NAME_LENGTH) },
      bubbles: true,
      composed: true,
    }));
  }

  private localizedStateCopy(kind: SurfaceState) {
    const copy = FileUpload.stateCopy[kind];
    const context = getLocaleContext(this);
    return {
      title: formatMessage(context, `fileUpload.state.${kind}.title`, copy.title),
      ...(copy.detail !== undefined
        ? { detail: formatMessage(context, `fileUpload.state.${kind}.detail`, copy.detail) }
        : {}),
      ...(copy.action !== undefined
        ? { action: formatMessage(context, `fileUpload.state.${kind}.action`, copy.action) }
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

  private renderNotice(kind: SurfaceState): TemplateResult | typeof nothing {
    if (kind !== 'loading' && kind !== 'streaming' && kind !== 'offline') return nothing;
    const copy = this.localizedStateCopy(kind);
    const context = getLocaleContext(this);
    return html`<div
      class="state notice state-notice"
      part="state"
      data-kind=${kind}
      aria-label=${copy.detail
        ? formatMessage(context, 'fileUpload.noticeLabel', '{title}. {detail}', { title: copy.title, detail: copy.detail })
        : copy.title}
    >
      ${this.renderStateBody(
          kind,
          copy.title,
          copy.detail ? copy.detail : undefined,
        )}
    </div>`;
  }

  private renderUpload(kind: SurfaceState = 'ready'): TemplateResult {
    const inactive = kind !== 'ready' || this.disabled;
    const helpId = this.help.trim() ? 'file-upload-help' : '';
    const errorId = this.errorMessage.trim() ? 'file-upload-error' : '';
    const describedBy = [helpId, errorId].filter(Boolean).join(' ');
    const errorMessage = boundedText(this.errorMessage, MAX_ERROR_LENGTH);
    const selectedFiles = this.selectedFiles.slice(0, MAX_SELECTED_FILES);
    const context = getLocaleContext(this);

    return html`
      <section class="root" part="root" aria-labelledby="file-upload-label" aria-busy=${kind === 'loading' || kind === 'streaming' ? 'true' : nothing}>
        <div class="heading" part="heading">
          <h2 id="file-upload-label" class="label" part="label">${this.label}</h2>
          ${this.renderNotice(kind)}
        </div>
        ${this.help.trim() ? html`<p id=${helpId} class="help" part="help">${this.help}</p>` : nothing}
        <label
          class="dropzone"
          part="dropzone"
          data-drag-active=${this.dragActive ? 'true' : 'false'}
          data-disabled=${inactive ? 'true' : 'false'}
          for="file-upload-input"
          @dragover=${this.onDragOver}
          @dragleave=${this.onDragLeave}
          @drop=${this.onDrop}
        >
          <input
            id="file-upload-input"
            class="input"
            part="input"
            type="file"
            accept=${boundedText(this.accept, MAX_ACCEPT_LENGTH) || nothing}
            ?multiple=${this.multiple}
            ?disabled=${inactive}
            aria-label=${this.label}
            aria-describedby=${describedBy || nothing}
            aria-invalid=${errorId ? 'true' : nothing}
            @change=${this.onSelection}
          />
          <span class="prompt" part="prompt">${this.multiple
            ? formatMessage(context, 'fileUpload.dropFiles', 'Drop files here')
            : formatMessage(context, 'fileUpload.dropFile', 'Drop a file here')}</span>
          <span class="browse" part="browse">${this.multiple
            ? formatMessage(context, 'fileUpload.browseFiles', 'Browse files')
            : formatMessage(context, 'fileUpload.browseFile', 'Browse file')}</span>
        </label>
        <p id="file-upload-error" class="error" part="error" role="alert" ?hidden=${!errorId}>${errorMessage}</p>
        ${selectedFiles.length > 0 ? html`
          <ul class="files" part="files" aria-label=${formatMessage(context, 'fileUpload.selectedFiles', 'Selected files')}>
            ${selectedFiles.map((item) => {
              const status = item.status ?? 'selected';
              const name = boundedText(item.name, MAX_FILE_NAME_LENGTH);
              const sizeLabel = item.sizeLabel ? boundedText(item.sizeLabel, MAX_FILE_METADATA_LENGTH) : '';
              const mediaType = item.mediaType ? boundedText(item.mediaType, MAX_FILE_METADATA_LENGTH) : '';
              const itemError = item.error ? boundedText(item.error, MAX_ERROR_LENGTH) : '';
              return html`<li class="file" part="file" data-status=${status}>
                <span class="file-copy">
                  <span class="file-name" part="file-name">${name}</span>
                  ${sizeLabel || mediaType ? html`<span class="file-meta" part="file-meta">${[sizeLabel, mediaType].filter(Boolean).join(' · ')}</span>` : nothing}
                  <span class="file-error" part="file-error" role="alert" ?hidden=${!itemError}>${itemError}</span>
                </span>
                <span class="file-actions">
                  <span class="file-status" part="file-status" role="status">${status === 'complete'
                    ? formatMessage(context, 'fileUpload.status.complete', 'Complete')
                    : status === 'uploading'
                      ? formatMessage(context, 'fileUpload.status.uploading', 'Uploading')
                      : status === 'error'
                        ? formatMessage(context, 'fileUpload.status.error', 'Needs attention')
                        : formatMessage(context, 'fileUpload.status.selected', 'Selected')}</span>
                  <button type="button" part="clear" ?disabled=${inactive} aria-label=${formatMessage(context, 'fileUpload.removeLabel', 'Remove {name}', { name })} @click=${() => this.requestClear(item)}>${formatMessage(context, 'fileUpload.remove', 'Remove')}</button>
                </span>
              </li>`;
            })}
          </ul>
        ` : nothing}
      </section>
    `;
  }

  /**
   * One bar, because the only place this silhouette is ever drawn is the chip
   * beside the heading: the dropzone and the chosen files stay on screen while
   * loading, so there is no layout to stand in for — only a mark that says the
   * chip is the loading one. A three-line column there would be a silhouette
   * of content that is already visible underneath it.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult { return this.renderUpload(); }

  override render(): TemplateResult {
    const kind = this.stateKind;
    const content = kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline'
      ? this.renderUpload(kind)
      : this.renderStateBlock(kind);
    return this.renderSurface(content);
  }
}

const requestDetailSchema = z.object({
  files: z.array(requestedFileSchema).max(MAX_SELECTED_FILES).describe('Serializable file metadata only; never File or Blob objects.'),
  rejectedCount: wholeNumber().nonnegative().describe('Files omitted by the single-file or request-size boundary.'),
  accept: limitedText().max(MAX_ACCEPT_LENGTH).describe('The current native accept hint. The host remains responsible for validation.'),
});

export const FileUploadEntry = defineComponent({
  name: 'FileUpload',
  tagName: 'aui-file-upload',
  description: 'Offer accessible native file selection and dropping while keeping the host in control. Selection and drop events contain serializable browser-reported metadata only; this component never retains, reads, uploads, fetches, navigates, or serializes File objects. The host validates each request and supplies selectedFiles for display. Form-associated: inside a form it submits the chosen file names under the element name attribute, one entry per file, and never their bytes, because it holds no File object to submit.',
  props: z.object({
    label: z.string().trim().min(1).describe('Visible label and accessible name for the file request.'),
    help: z.string().optional().describe('Supporting plain text such as permitted type or size requirements.'),
    errorMessage: z.string().optional().describe('Host validation error announced beside the picker.'),
    accept: z.string().optional().describe('Native accept hint, such as image/* or .pdf,.docx. The host must still validate dropped files.'),
    multiple: z.boolean().optional().describe('Whether more than one file may be requested at once.'),
    disabled: z.boolean().optional().describe('Whether selection, dropping, and clear requests are unavailable.'),
    selectedFiles: z.array(uploadItemSchema).max(MAX_SELECTED_FILES).optional().describe('Serializable selected-file metadata supplied and controlled by the host. File and Blob objects are forbidden.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Known selected-file metadata remains visible while loading, streaming, or offline.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'help', kind: 'string' },
    { name: 'errorMessage', kind: 'string' }, { name: 'accept', kind: 'string' },
    { name: 'multiple', kind: 'boolean' }, { name: 'disabled', kind: 'boolean' },
    { name: 'selectedFiles', kind: 'json' }, { name: 'state', kind: 'string' },
  ],
  events: {
    SelectionRequested: { browserName: 'aui-file-selection-requested', description: 'Report metadata for native-picker files without retaining or exposing File objects.', detail: requestDetailSchema },
    DropRequested: { browserName: 'aui-file-drop-requested', description: 'Report metadata for dropped files after preventing browser navigation.', detail: requestDetailSchema },
    ClearRequested: { browserName: 'aui-file-clear-requested', description: 'Ask the host to remove one selected-file record.', detail: z.object({ id: limitedText().max(MAX_FILE_ID_LENGTH).describe('Stable host-owned file identifier.'), name: limitedText().max(MAX_FILE_NAME_LENGTH).describe('Plain-text file name for request context.') }) },
  },
  acceptsChildren: false,
  parts: ['root', 'heading', 'label', 'help', 'dropzone', 'input', 'prompt', 'browse', 'error', 'files', 'file', 'file-name', 'file-meta', 'file-status', 'file-error', 'clear', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { label: 'Attach supporting files', help: 'PDF, DOCX, or PNG up to 10 MB each.', errorMessage: '', accept: '.pdf,.docx,image/png', multiple: true, disabled: false, selectedFiles: [{ id: 'brief', name: 'account-brief.pdf', sizeLabel: '1.8 MB', mediaType: 'PDF', status: 'complete' }, { id: 'notes', name: 'handoff-notes.docx', sizeLabel: '640 KB', mediaType: 'DOCX', status: 'selected' }], state: 'ready' } },
  render: ({ props, dispatch }) => html`
    <aui-file-upload
      label=${String(props.label ?? '')} help=${String(props.help ?? '')} error-message=${String(props.errorMessage ?? '')}
      accept=${String(props.accept ?? '')} .multiple=${props.multiple === true} .disabled=${props.disabled === true}
      .selectedFiles=${(props.selectedFiles as FileUploadItem[]) ?? []} state=${String(props.state ?? 'ready')}
      @aui-file-selection-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-file-drop-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-file-clear-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-file-upload>
  `,
});

registerComponent(FileUploadEntry);
