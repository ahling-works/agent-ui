import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './attachment-chip.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this attachment' },
  streaming: { title: 'Attachment details are still arriving' },
  empty: { title: 'No attachment to show', detail: 'Nothing was offered for this slot.', action: 'Attach a file' },
  error: { title: 'Could not show this attachment', detail: 'A name is required to identify it.' },
  offline: { title: 'Showing the last known attachment state', detail: 'Reconnect to refresh it.' },
  ready: { title: 'Attachment' },
} as const satisfies SurfaceStateCopy;

/**
 * The closed vocabulary this chip draws a fallback glyph from. `unknown` is a
 * real, distinct member — not the absence of a value — because a file whose
 * type could not be determined must never be drawn identically to a file
 * whose type the host simply forgot to pass. See `sizeBytes` for the same
 * rule applied to a number instead of an enum.
 */
export const ATTACHMENT_KINDS = [
  'text',
  'markup',
  'spreadsheet',
  'document',
  'presentation',
  'image',
  'media',
  'archive',
  'unknown',
] as const;
export type AttachmentKind = (typeof ATTACHMENT_KINDS)[number];

const KIND_GLYPH: Record<AttachmentKind, string> = {
  text: 'TXT',
  markup: '<>',
  spreadsheet: 'XLS',
  document: 'DOC',
  presentation: 'PPT',
  image: 'IMG',
  media: '▶',
  archive: 'ZIP',
  unknown: '?',
};

const KIND_NOUN: Record<AttachmentKind, string> = {
  text: 'Text file',
  markup: 'Markup file',
  spreadsheet: 'Spreadsheet',
  document: 'Document',
  presentation: 'Presentation',
  image: 'Image',
  media: 'Media file',
  archive: 'Archive',
  unknown: 'Unknown file type',
};

const UNITS = ['B', 'KB', 'MB', 'GB'] as const;

/**
 * Formats a known byte count for display. Never called for a `null`
 * `sizeBytes` — that case has its own copy, "Size unknown", so a zero-byte
 * file and an unmeasured one never share a rendering.
 */
function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Size unknown';
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const precision = unitIndex === 0 || value >= 10 ? 0 : 1;
  return `${value.toFixed(precision)} ${UNITS[unitIndex]}`;
}

const MAX_NAME_LENGTH = 255;
const MAX_STATUS_LENGTH = 512;
const MAX_LABEL_LENGTH = 100;
const MAX_KEY_LENGTH = 256;

function boundedText(value: string, limit: number): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1)}…`;
}

/**
 * A receipt for one file riding along with a message — never a decision.
 *
 * Extracted from `ChatAttachmentChip.razor` (WagonWorks desktop, 2026-08-14):
 * a chip is not asked what to do with a file the customer already told the
 * app what to do with by dropping it here. This component stays a SHELL in
 * the same sense — it never learns what a file IS. The host owns intake
 * policy, storage, and grounding; this element owns the shape and forwards
 * whichever labelled remedies the host hands it, opaque to their meaning.
 *
 * ### Unknown is not none
 *
 * `kind: 'unknown'` and `sizeBytes: null` are each a real, distinct value —
 * not a fallback for an omitted prop. A file the host has not finished
 * inspecting must never render identically to a file the host has inspected
 * and found to be a zero-byte file of no determinable type. See
 * `WorkspaceIntakeInspectionCounts` (WagonWorks desktop) for the same rule
 * applied to bounded inspection counts: null means "not measured", zero
 * means "measured none".
 *
 * ### Opaque identity, host-owned removal
 *
 * `itemKey` is an opaque host-owned identifier carried on every request
 * event, never a displayed index. Removing, recovering, or storing a copy
 * are all requests the host decides how to honor; this element never removes
 * itself, never retries a store, and never renders a preview from raw
 * content — `previewSlotted` reflects only whether the host projected
 * something into the `preview` slot, which is where an already-sanitized
 * thumbnail belongs. This element never fetches or decodes image bytes.
 */
@customElement('aui-attachment-chip')
export class AttachmentChip extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override get reservesReadyBox(): boolean { return true; }

  /**
   * A stale chip beats a blank one. `offline`'s own copy claims to show "the
   * last known attachment state" -- that promise is empty unless the ready
   * content actually stays on screen underneath the warning.
   */
  protected override get keepsContentWhenOffline(): boolean { return true; }

  /** Opaque host-owned identifier for this attachment. Never a displayed index. */
  @property({ type: String, attribute: 'item-key' }) accessor itemKey = '';

  /** The file's display name. */
  @property({ type: String }) accessor name = '';

  /**
   * The closed vocabulary this chip draws its fallback glyph from.
   * `'unknown'` when the host has not determined the file's type — never
   * omitted, and never silently redrawn as one of the known kinds.
   */
  @property({ type: String }) accessor kind: AttachmentKind = 'unknown';

  /**
   * The file's size in bytes, or `null` when the host has not measured it
   * yet. `null` and `0` render distinct copy — "Size unknown" is not the
   * same claim as "0 B".
   */
  @property({ type: Number, attribute: 'size-bytes' }) accessor sizeBytes: number | null = null;

  /**
   * What became of this file, when anything has. Empty while it is simply
   * queued — a chip that announces "waiting" about a file the customer can
   * see sitting there is noise.
   */
  @property({ type: String, attribute: 'status-text' }) accessor statusText = '';

  /** Whether this chip describes a refusal. Drives styling only; words are the host's. */
  @property({ type: Boolean }) accessor failed = false;

  /** Whether the file's upload or store is in flight. */
  @property({ type: Boolean }) accessor busy = false;

  /**
   * Whether this file is still the customer's to withdraw. Omitted (false)
   * once an upload is in flight with no clean stop, or the file is already
   * stored — a × there would be a delete button wearing a cancel button's
   * clothes.
   */
  @property({ type: Boolean }) accessor removable = false;

  /**
   * Words on the recovery control, or empty for none. The host owns them so
   * the button and any copy naming it read from one constant.
   */
  @property({ type: String, attribute: 'recovery-label' }) accessor recoveryLabel = '';

  /** Whether the recovery request is already running for this chip. */
  @property({ type: Boolean, attribute: 'recovery-busy' }) accessor recoveryBusy = false;

  /**
   * Words on the second-copy control, or empty for none. Offered only where
   * storing a second copy actually answers the refusal, and never alongside
   * recovery — looking again cannot change a name the workspace already
   * proved is taken.
   */
  @property({ type: String, attribute: 'copy-label' }) accessor copyLabel = '';

  /** Whether the store-copy request is already running for this chip. */
  @property({ type: Boolean, attribute: 'copy-busy' }) accessor copyBusy = false;

  protected override get stateKind(): SurfaceState {
    return this.requireNonBlank(super.stateKind, this.name);
  }

  private get validKind(): AttachmentKind {
    return ATTACHMENT_KINDS.includes(this.kind) ? this.kind : 'unknown';
  }

  private get interactive(): boolean {
    return this.stateKind === 'ready';
  }

  private request(name: string): void {
    if (!this.interactive) return;
    this.dispatchEvent(new CustomEvent(name, {
      detail: { itemKey: boundedText(this.itemKey, MAX_KEY_LENGTH) },
      bubbles: true,
      composed: true,
    }));
  }

  protected override renderReady(): TemplateResult {
    const kind = this.validKind;
    const name = boundedText(this.name, MAX_NAME_LENGTH);
    const status = boundedText(this.statusText, MAX_STATUS_LENGTH);
    const recoveryLabel = boundedText(this.recoveryLabel, MAX_LABEL_LENGTH);
    const copyLabel = boundedText(this.copyLabel, MAX_LABEL_LENGTH);
    const sizeCopy = this.sizeBytes === null ? 'Size unknown' : formatSize(this.sizeBytes);
    const busyOrFailed = this.failed ? 'is-failed' : this.busy ? 'is-busy' : '';

    return html`
      <span class="root ${busyOrFailed}" part="root" data-testid=${this.itemKey || nothing}>
        <span class="preview" part="preview" aria-hidden="true">
          <slot name="preview"><span class="glyph">${kind === 'unknown' ? '?' : KIND_GLYPH[kind]}</span></slot>
        </span>
        <span class="copy" part="copy">
          <span class="name" part="name" title=${name}>${name}</span>
          <span class="meta" part="meta">${KIND_NOUN[kind]} · ${sizeCopy}</span>
          ${status ? html`<span class="status" part="status" role="status">${status}</span>` : nothing}
        </span>
        <span class="actions" part="actions">
          ${recoveryLabel ? html`
            <button type="button" part="recovery-button" ?disabled=${!this.interactive || this.recoveryBusy}
              aria-label=${`${recoveryLabel} for ${name}`}
              @click=${() => this.request('aui-attachment-recover-requested')}
            >${recoveryLabel}</button>
          ` : nothing}
          ${copyLabel ? html`
            <button type="button" part="copy-button" ?disabled=${!this.interactive || this.copyBusy}
              aria-label=${`${copyLabel} of ${name}`}
              @click=${() => this.request('aui-attachment-store-copy-requested')}
            >${copyLabel}</button>
          ` : nothing}
          ${this.removable ? html`
            <button type="button" part="remove-button" ?disabled=${!this.interactive} aria-label=${`Remove ${name}`}
              @click=${() => this.request('aui-attachment-remove-requested')}
            ><span aria-hidden="true">×</span></button>
          ` : nothing}
        </span>
      </span>
    `;
  }
}

const keySchema = limitedText().max(MAX_KEY_LENGTH).describe('Opaque host-owned identifier for this attachment. Never a displayed index.');

export const AttachmentChipEntry = defineComponent({
  name: 'AttachmentChip',
  tagName: 'aui-attachment-chip',
  description: 'A receipt for one file riding along with a message: its name, kind, size, and whatever became of it, plus zero or more host-labelled remedies (remove, recover, store a second copy). Never decides what a file is or what should happen to it — every remedy is a request the host honors. Kind "unknown" and a null size are distinct, real values for a file the host has not finished inspecting, never a fallback for an omitted prop. Never fetches, decodes, or navigates; a preview thumbnail is host-projected into the preview slot, already sanitized.',
  props: z.object({
    itemKey: keySchema,
    name: limitedText().trim().min(1).max(MAX_NAME_LENGTH).describe('The file\'s display name.'),
    kind: z.enum(ATTACHMENT_KINDS).describe('The file\'s kind, for the fallback glyph and description. "unknown" when the host has not determined it — a real value, not an omission.'),
    sizeBytes: wholeNumber().min(0).nullable().describe('The file\'s size in bytes, or null when the host has not measured it yet. null and 0 render different copy.'),
    statusText: limitedText().max(MAX_STATUS_LENGTH).optional().describe('What became of this file, in the host\'s words. Empty while it is simply queued.'),
    failed: z.boolean().optional().describe('Whether this chip describes a refusal. Styling only; the words are the host\'s.'),
    busy: z.boolean().optional().describe('Whether the file\'s upload or store is in flight.'),
    removable: z.boolean().optional().describe('Whether this file is still the customer\'s to withdraw. False once an upload is in flight or the file is already stored.'),
    recoveryLabel: limitedText().max(MAX_LABEL_LENGTH).optional().describe('Words on the recovery control, or empty for none.'),
    recoveryBusy: z.boolean().optional().describe('Whether the recovery request is already running for this chip.'),
    copyLabel: limitedText().max(MAX_LABEL_LENGTH).optional().describe('Words on the second-copy control, or empty for none.'),
    copyBusy: z.boolean().optional().describe('Whether the store-copy request is already running for this chip.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'itemKey', kind: 'string' }, { name: 'name', kind: 'string' }, { name: 'kind', kind: 'string' },
    { name: 'sizeBytes', kind: 'number' }, { name: 'statusText', kind: 'string' }, { name: 'failed', kind: 'boolean' },
    { name: 'busy', kind: 'boolean' }, { name: 'removable', kind: 'boolean' }, { name: 'recoveryLabel', kind: 'string' },
    { name: 'recoveryBusy', kind: 'boolean' }, { name: 'copyLabel', kind: 'string' }, { name: 'copyBusy', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    RemoveRequested: { browserName: 'aui-attachment-remove-requested', description: 'Ask the host to take this file back off the message.', detail: z.object({ itemKey: keySchema }) },
    RecoverRequested: { browserName: 'aui-attachment-recover-requested', description: 'Ask the host to refresh the workspace and finish the store only if the file is genuinely absent.', detail: z.object({ itemKey: keySchema }) },
    StoreCopyRequested: { browserName: 'aui-attachment-store-copy-requested', description: 'Ask the host to store the file beside whatever already owns its name, under the next free slot.', detail: z.object({ itemKey: keySchema }) },
  },
  acceptsChildren: true,
  personalization: null,
  states: STATE_COPY,
  parts: ['root', 'preview', 'copy', 'name', 'meta', 'status', 'actions', 'recovery-button', 'copy-button', 'remove-button', 'state', 'state-glyph', 'state-action'],
  preview: { props: {
    itemKey: 'draft-1', name: 'account-brief.pdf', kind: 'document', sizeBytes: 184_320,
    statusText: 'A file already has this name', failed: true, busy: false, removable: true,
    recoveryLabel: 'Check again', recoveryBusy: false, copyLabel: 'Keep both', copyBusy: false, state: 'ready',
  } },
  render: ({ props, children, dispatch }) => html`<aui-attachment-chip
      item-key=${String(props.itemKey ?? '')} name=${String(props.name ?? '')} kind=${String(props.kind ?? 'unknown')}
      .sizeBytes=${(props.sizeBytes as number | null) ?? null} status-text=${String(props.statusText ?? '')}
      ?failed=${props.failed === true} ?busy=${props.busy === true} ?removable=${props.removable === true}
      recovery-label=${String(props.recoveryLabel ?? '')} ?recovery-busy=${props.recoveryBusy === true}
      copy-label=${String(props.copyLabel ?? '')} ?copy-busy=${props.copyBusy === true} state=${String(props.state ?? 'ready')}
      @aui-attachment-remove-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-attachment-recover-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-attachment-store-copy-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-attachment-chip>`,
});

registerComponent(AttachmentChipEntry);
