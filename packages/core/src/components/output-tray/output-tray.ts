import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import styles from './output-tray.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading files created this conversation' },
  streaming: {
    title: 'More files may still be arriving',
    detail: 'The assistant is still building this run’s output.',
  },
  empty: {
    title: 'Nothing created yet',
    detail: 'Ask the assistant to build a file and it will appear here.',
    action: 'Ask for a file',
  },
  error: {
    title: 'Could not show these files',
    detail: 'A file arrived without a name, a type, or a unique key.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the files already created',
    detail: 'The connection dropped, so newer files may be missing.',
    action: 'Reconnect',
  },
  ready: { title: 'Files created' },
} as const satisfies SurfaceStateCopy;

/** Keeps one tray from materialising an unbounded number of chips. */
export const MAX_RENDERED_ITEMS = 100;

/** Bounds host-owned text retained by the DOM and copied into open-request events. */
export const OUTPUT_TRAY_TEXT_LIMITS = Object.freeze({
  key: 200,
  title: 512,
  artifactType: 128,
  createdLabel: 128,
  note: 4_096,
});

const outputArtifactSchema = z.object({
  key: limitedText()
    .trim()
    .min(1)
    .max(OUTPUT_TRAY_TEXT_LIMITS.key)
    .describe(
      'Opaque host-owned identity for this file. keys must be unique within the tray. ' +
        'Handed back verbatim on open — never a displayed position, and never a URL this ' +
        'element resolves itself.',
    ),
  title: limitedText()
    .trim()
    .min(1)
    .max(OUTPUT_TRAY_TEXT_LIMITS.title)
    .describe('The file’s display name.'),
  artifactType: limitedText()
    .trim()
    .min(1)
    .max(OUTPUT_TRAY_TEXT_LIMITS.artifactType)
    .describe('Plain-text file or artifact type, such as PPTX, Workbook, or Document.'),
  createdLabel: limitedText()
    .max(OUTPUT_TRAY_TEXT_LIMITS.createdLabel)
    .optional()
    .describe('Optional host-formatted plain-text creation time, such as "Created 3:45 PM".'),
  note: limitedText()
    .max(OUTPUT_TRAY_TEXT_LIMITS.note)
    .optional()
    .describe(
      'Optional short qualifier about the file, e.g. a caution that it was built from prose ' +
        'and should be reviewed before sharing.',
    ),
});

/** One file this run has created. */
export type OutputArtifact = z.infer<typeof outputArtifactSchema>;

function boundedText(value: string, limit: number): string {
  if (value.length <= limit) return value;
  let end = limit - 1;
  const previous = value.charCodeAt(end - 1);
  const current = value.charCodeAt(end);
  if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff) end -= 1;
  return `${value.slice(0, end)}…`;
}

function isOutputArtifact(item: unknown): item is OutputArtifact {
  return (
    item !== null &&
    typeof item === 'object' &&
    'key' in item &&
    typeof item.key === 'string' &&
    item.key.trim() !== '' &&
    item.key.length <= OUTPUT_TRAY_TEXT_LIMITS.key &&
    'title' in item &&
    typeof item.title === 'string' &&
    item.title.trim() !== '' &&
    'artifactType' in item &&
    typeof item.artifactType === 'string' &&
    item.artifactType.trim() !== '' &&
    (!('createdLabel' in item) || item.createdLabel === undefined || typeof item.createdLabel === 'string') &&
    (!('note' in item) || item.note === undefined || typeof item.note === 'string')
  );
}

/**
 * The run-scoped accumulation of files one conversation has produced, as a
 * row of chips a person opens.
 *
 * ### Why this exists, and why it is not a composition
 *
 * `aui-artifact-preview` renders ONE artifact's rich metadata and its own
 * open/download actions; it has no notion of a growing set. `aui-record-list`
 * renders a generic array of READ results that a person opens or selects; it
 * carries no artifact-type chrome and no sense that the set it holds was
 * itself produced during the current run. Neither shipped entry models "every
 * file this conversation has made so far", so this component is the tier-1
 * accumulation shape those two do not cover.
 *
 * `aui-source-chips` is this component's mirror: it renders what an answer
 * READ, this one renders what a run WROTE. The idioms match on purpose — a
 * label, a row of chips, an overflow control, a live set that only grows —
 * because a host places both side by side and a person should recognise the
 * shape instantly.
 *
 * ### What this component deliberately does NOT carry
 *
 * The originating consumer
 * (`wagonworks-installer/src/gui/WagonWorks.Ui/Desktop/Home/SidePanel/HomeOutputsSection.razor`,
 * backed by `HomeGeneratedFile` in `IHomeFileGenerator.cs`) has no field
 * linking a file back to the specific turn that produced it — only a creation
 * timestamp and a structured-vs-prose fidelity flag. This component therefore
 * carries no turn or message id: `createdLabel` is a timestamp, and `note` is
 * free host-owned qualifying text (the fidelity caution, when the host wants
 * to show one), never a link to a turn. There is likewise no `downloadable`
 * (the consumer offers open only) and no distinct destination field (the
 * consumer never surfaces a folder or destination label — only an opaque
 * open target).
 *
 * ### The component never navigates
 *
 * Opening a chip emits `aui-output-item-open-requested` with the file's
 * opaque `key` and stops there. The host decides what opening a file means —
 * a SharePoint tab, an in-app preview, a permission check first — and a
 * custom element that opened windows itself would be a navigation surface
 * hiding inside a file tray.
 */
@customElement('aui-output-tray')
export class OutputTray extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What this tray is, in a person's words. Names the group for a screen reader. */
  @property({ type: String }) accessor label = '';

  /** The files this run has produced, in the order they should be offered. */
  @property({ type: Array }) accessor items: readonly OutputArtifact[] = [];

  /** How many chips to show before the rest collapse into "+N more". 0 shows all. */
  @property({ type: Number }) accessor max = 0;

  /** Whether the collapsed chips have been revealed. Display-only, never reported. */
  @state() private accessor expanded = false;

  protected override get stateKind() {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (!Array.isArray(this.items)) return 'error';
    const keys = new Set<string>();
    for (const item of this.items) {
      if (!isOutputArtifact(item) || keys.has(item.key)) return 'error';
      keys.add(item.key);
    }
    if (supplied === 'ready' && this.items.length === 0) return 'empty';
    return supplied;
  }

  private get limit(): number {
    return this.max > 0 ? this.max : this.items.length;
  }

  private get hiddenCount(): number {
    return Math.max(this.items.length - this.limit, 0);
  }

  private request(item: OutputArtifact): void {
    this.dispatchEvent(
      new CustomEvent('aui-output-item-open-requested', {
        detail: { key: boundedText(item.key, OUTPUT_TRAY_TEXT_LIMITS.key) },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderChip(item: OutputArtifact): TemplateResult {
    const title = boundedText(item.title, OUTPUT_TRAY_TEXT_LIMITS.title);
    const artifactType = boundedText(item.artifactType, OUTPUT_TRAY_TEXT_LIMITS.artifactType);
    const createdLabel = item.createdLabel ? boundedText(item.createdLabel, OUTPUT_TRAY_TEXT_LIMITS.createdLabel) : '';
    const note = item.note ? boundedText(item.note, OUTPUT_TRAY_TEXT_LIMITS.note) : '';
    return html`
      <button type="button" class="chip" part="chip" @click=${() => this.request(item)}>
        <span class="chip-type" part="chip-type">${artifactType}</span>
        <span class="chip-title" part="chip-title">${title}</span>
        ${createdLabel ? html`<span class="chip-meta" part="chip-meta">${createdLabel}</span>` : nothing}
        ${note ? html`<span class="chip-note" part="chip-note">${note}</span>` : nothing}
      </button>
    `;
  }

  private renderOverflow(): TemplateResult | typeof nothing {
    const hidden = this.hiddenCount;
    if (hidden === 0) return nothing;
    const context = this.locale.context;
    return html`
      <button
        type="button"
        class="overflow"
        part="overflow"
        aria-expanded=${String(this.expanded)}
        aria-controls="output-tray-chips"
        @click=${() => {
          this.expanded = !this.expanded;
        }}
      >
        ${this.expanded
          ? formatMessage(context, 'outputTray.showFewer', 'Show fewer')
          : formatMessage(context, 'outputTray.more', '+{count} more', { count: hidden })}
      </button>
    `;
  }

  /**
   * A label, then a row of chips.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span><span class="sk-line"></span></span>`;
  }

  /**
   * The files already made stay on screen while the run keeps going.
   *
   * A tray of produced files is a list that GROWS: each file that has landed
   * is already real and openable, so hiding what has arrived while the rest
   * of the run finishes withholds work the reader could already act on. The
   * arrival states keep the tray's own box rather than adding a block's
   * height beneath it (`docs/components/states.md`, "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * A file this run wrote does not stop existing when the connection drops —
   * the list may simply be behind, which is what the warning beside it says.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const visible = this.expanded ? this.items : this.items.slice(0, this.limit);

    return html`
      <div class="root" part="root">
        <span class="label" part="label" id="output-tray-label" ?hidden=${!this.label}>${this.label}</span>
        <div
          class="chips"
          part="chips"
          id="output-tray-chips"
          role="group"
          aria-labelledby=${this.label ? 'output-tray-label' : nothing}
        >
          ${visible.slice(0, MAX_RENDERED_ITEMS).map((item) => this.renderChip(item))}${this.renderOverflow()}
        </div>
      </div>
    `;
  }
}

export const OutputTrayEntry = defineComponent({
  name: 'OutputTray',
  tagName: 'aui-output-tray',
  description:
    'Show every file the current run has created so far, as a row of chips a person opens. ' +
    'Give every item a unique opaque key, a title, and an artifactType; add createdLabel and ' +
    'note (e.g. a caution that a file was built from prose) to make each chip more useful. ' +
    'The set only grows across a run — items already shown stay visible while more arrive. ' +
    'Opening a chip reports the item’s key and nothing else; the host application decides ' +
    'what opening a file means. This is the accumulation counterpart to aui-source-chips, ' +
    'which shows what an answer read rather than what it produced.',
  props: z.object({
    label: z
      .string()
      .optional()
      .describe('What this tray is, in a person’s words, e.g. "Files created". Names it for a screen reader when supplied.'),
    items: z
      .array(outputArtifactSchema)
      .describe('The files this run has produced, in the order they should be offered. keys must be unique.'),
    max: wholeNumber()
      .nonnegative()
      .optional()
      .describe('How many chips to show before the rest collapse into "+N more". Omit to show all.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the tray can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'items', kind: 'json' },
    { name: 'max', kind: 'number' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ItemOpenRequested: {
      browserName: 'aui-output-item-open-requested',
      description: 'Ask the host to open one produced file. The host navigates; the chip never does.',
      detail: z.object({
        key: limitedText().max(OUTPUT_TRAY_TEXT_LIMITS.key).describe('The opaque key of the file whose chip was activated.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'chips', 'chip', 'chip-type', 'chip-title', 'chip-meta', 'chip-note', 'overflow', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Files created',
      max: 2,
      items: [
        { key: 'file-1', title: 'Quarterly account review.pptx', artifactType: 'PPTX', createdLabel: 'Created 3:45 PM' },
        { key: 'file-2', title: 'Renewal terms summary.docx', artifactType: 'DOCX', createdLabel: 'Created 3:47 PM', note: 'Built from the answer — review before sharing' },
        { key: 'file-3', title: 'Pipeline export.xlsx', artifactType: 'XLSX', createdLabel: 'Created 3:52 PM' },
      ],
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-output-tray
      label=${String(props.label ?? '')}
      .items=${(props.items as OutputArtifact[]) ?? []}
      max=${Number(props.max ?? 0)}
      state=${String(props.state ?? 'ready')}
      @aui-output-item-open-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-output-tray>
  `,
});

registerComponent(OutputTrayEntry);
