import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import styles from './source-chips.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading what this drew on' },
  streaming: {
    title: 'The sources are still arriving',
    detail: 'More may appear before the answer finishes.',
  },
  empty: {
    title: 'No sources behind this answer',
    detail: 'Nothing was read to produce it, so there is nothing to check it against.',
    action: 'Ask where this came from',
  },
  error: {
    title: 'Could not show these sources',
    detail: 'The list arrived without anything to identify them by.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before the sources loaded',
    detail: 'What this answer read is unknown until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Sources' },
} as const satisfies SurfaceStateCopy;

const URL_BASE = 'https://source.invalid/';

/** Accept only host-routable relative targets and credential-free web URLs. */
function isSafeSourceTarget(target: string): boolean {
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

const sourceSchema = z.object({
  id: z.string().describe('What the host is handed back when this chip is activated.'),
  label: z.string().describe('The words a person reads on the chip, e.g. the file name.'),
  kind: z
    .string()
    .describe('What sort of source this is, in a person\'s words: file, folder, email, trail.'),
  url: z
    .string()
    .refine(isSafeSourceTarget, {
      message: 'Must be a relative target or a credential-free http/https URL.',
    })
    .optional()
    .describe(
      'Where the source lives, when it has a safe relative or credential-free web address. ' +
        'The host opens it, never the chip.',
    ),
  note: z
    .string()
    .optional()
    .describe('A short qualifier after the label, e.g. the account name or a count.'),
});

/** One thing an answer actually read. */
export type SourceRef = z.infer<typeof sourceSchema>;

/**
 * The files and trails an answer actually read, as a row of chips.
 *
 * A grounded claim nobody can check is just a confident claim. Today a person
 * reading an answer in the home chat cannot tell what the assistant looked at,
 * so every sentence has to be taken on faith; this row is what turns that into
 * something verifiable in one glance.
 *
 * ### The component never navigates
 *
 * Activating a chip emits `aui-source-activated` with the source's id and
 * stops there. Opening a file is the host application's decision — it knows
 * whether that means a SharePoint tab, an in-app preview, or a permission
 * check first — and a custom element that opened windows itself would be a
 * navigation surface hiding inside a citation. The `url` a source carries is
 * data for the host, never something this element follows (P1: no transport,
 * no host handle, no protocol vocabulary).
 *
 * The overflow control is the one exception to "reports, never acts", and it
 * acts only on itself: it reveals the chips already in hand. It exists because
 * a "+3 more" that does nothing is a dead click, which is the same defect
 * measured in the transcript that `aui-callout`'s superseded tone answers.
 */
@customElement('aui-source-chips')
export class SourceChips extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What this answer read, in the order it should be offered. */
  @property({ type: Array }) accessor sources: readonly SourceRef[] = [];

  /** What the row is, in a person's words. Names the group for a screen reader. */
  @property({ type: String }) accessor label = '';

  /** How many chips to show before the rest collapse into "+N more". 0 shows all. */
  @property({ type: Number }) accessor max = 0;

  /** Whether the collapsed chips have been revealed. Display-only, never reported. */
  @state() private accessor expanded = false;

  /** How many chips are shown before the overflow control takes over. */
  private get limit(): number {
    return this.max > 0 ? this.max : this.sources.length;
  }

  private get hiddenCount(): number {
    return Math.max(this.sources.length - this.limit, 0);
  }

  private activate(source: SourceRef): void {
    this.dispatchEvent(
      new CustomEvent('aui-source-activated', {
        detail: { id: source.id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderChip(source: SourceRef): TemplateResult {
    const linked = source.url !== undefined && isSafeSourceTarget(source.url);
    // A SOURCE NOBODY CAN FOLLOW IS NOT A CONTROL. `url` is optional, and an
    // unsafe or malformed one is treated as absent, so an unfollowable source
    // is an ordinary input rather than a misuse -- it is worth showing,
    // because what an answer read is a fact even when the reader cannot go
    // there. Rendering it as a button spent a tab stop and promised an action
    // the host has nothing to do with: `activate` reports an id so the host
    // can OPEN the source, and there is nothing to open.
    //
    // So the unfollowable case is a plain span: not focusable, not clickable,
    // and it raises no `aui-source-activated`. `part="chip"` and
    // `data-linked` stay on both branches so a consumer's `::part(chip)`
    // styling and its linked/unlinked rules keep working either way.
    // The body is written out in both branches rather than hoisted into a
    // shared TemplateResult: one `html` value reused across two different
    // containing templates does not re-bind its own expressions per call
    // site, which silently dropped `.chip-note`.
    if (!linked) {
      return html`
        <span class="chip" part="chip" data-linked="false">
          <span class="chip-label">${source.label}</span>
          <span class="chip-kind">${source.kind}</span>
          ${source.note ? html`<span class="chip-note">${source.note}</span>` : nothing}
        </span>
      `;
    }

    return html`
      <button
        type="button"
        class="chip"
        part="chip"
        data-linked="true"
        @click=${() => this.activate(source)}
      >
        <span class="chip-label">${source.label}</span>
        <span class="chip-kind">${source.kind}</span>
        ${source.note ? html`<span class="chip-note">${source.note}</span>` : nothing}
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
        aria-controls="source-chips"
        @click=${() => {
          this.expanded = !this.expanded;
        }}
      >
        ${this.expanded
          ? formatMessage(context, 'sourceChips.showFewer', 'Show fewer')
          : formatMessage(context, 'sourceChips.more', '+{count} more', { count: hidden })}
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
   * The chips already in hand, with the live indicator beside them.
   *
   * A row of sources is a list that GROWS: each chip that has arrived is
   * complete and checkable on its own, so hiding the ones already read while
   * the rest are still being gathered withholds an answer the reader could
   * already act on. The arrival states keep the row's own box rather than
   * adding a block's height beneath it (`docs/components/states.md`,
   * "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * What an answer read does not stop being true when the connection drops —
   * the list may be short, which is what the warning beside it says.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const visible = this.expanded ? this.sources : this.sources.slice(0, this.limit);

    return html`
      <div class="root" part="root">
        <span class="label" part="label" id="source-label" ?hidden=${!this.label}>${this.label}</span>
        <div
          class="chips"
          part="chips"
          id="source-chips"
          role="group"
          aria-labelledby=${this.label ? 'source-label' : nothing}
        >
          ${visible.map((source) => this.renderChip(source))}${this.renderOverflow()}
        </div>
      </div>
    `;
  }
}

export const SourceChipsEntry = defineComponent({
  name: 'SourceChips',
  tagName: 'aui-source-chips',
  description:
    'Show the files and trails an answer actually read, so a person can check a grounded ' +
    'claim instead of taking it on faith. Put it directly under the answer it belongs to, ' +
    'and list only what was really used. Set max to keep a long list to one line; the rest ' +
    'collapse into "+N more". Activating a chip reports the source id and nothing else — ' +
    'the host application decides what opening a source means.',
  props: z.object({
    sources: z
      .array(sourceSchema)
      .describe('What this answer read, in the order it should be offered.'),
    label: z
      .string()
      .optional()
      .describe('What the row is, in a person\'s words, e.g. "Read from". Names it for a screen reader.'),
    max: wholeNumber()
      .nonnegative()
      .optional()
      .describe('How many chips to show before the rest collapse into "+N more". Omit to show all.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the sources can be shown.'),
  }),
  elementProperties: [
    { name: 'sources', kind: 'json' },
    { name: 'label', kind: 'string' },
    { name: 'max', kind: 'number' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    SourceActivated: {
      browserName: 'aui-source-activated',
      description:
        'Report which source a person asked to see. The host opens it; the chip never does.',
      detail: z.object({
        id: z.string().describe('The id of the source whose chip was activated.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'chips', 'chip', 'overflow', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Read from',
      max: 3,
      sources: [
        { id: 'intake-folder', label: 'Intake folder', kind: 'folder', note: '12 documents' },
        { id: 'q3-board-pack', label: 'Q3 board pack.docx', kind: 'file', url: 'https://example.invalid/q3' },
        { id: 'renewal-thread', label: 'Renewal thread', kind: 'email', note: 'Northwind' },
        { id: 'onboarding-trail', label: 'Onboarding trail', kind: 'trail' },
        { id: 'tuesday-notes', label: 'Tuesday meeting notes', kind: 'note' },
      ],
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-source-chips
      .sources=${(props.sources as SourceRef[]) ?? []}
      label=${String(props.label ?? '')}
      max=${Number(props.max ?? 0)}
      state=${String(props.state ?? 'ready')}
      @aui-source-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-source-chips>
  `,
});

registerComponent(SourceChipsEntry);
