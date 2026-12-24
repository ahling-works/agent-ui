import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './record-header.css?inline';

export const RECORD_HEADER_HEADING_LEVELS = ['2', '3'] as const;

export type RecordHeaderHeadingLevel = (typeof RECORD_HEADER_HEADING_LEVELS)[number];

const STATE_COPY = {
  loading: { title: 'Loading this record' },
  streaming: {
    title: 'This record is still arriving',
    detail: 'What it shows may change before this settles.',
  },
  empty: {
    title: 'Nothing selected',
    detail: 'Choose something from the list to see it here.',
    action: 'Select something',
  },
  error: {
    title: 'Could not show this record',
    detail: 'It arrived with no title, so there is nothing here to open.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last known record',
    detail: 'The connection dropped, so this may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Record' },
} as const satisfies SurfaceStateCopy;

/**
 * The header for the one record a list opened into a detail pane — an
 * eyebrow label, a title, and optional leading mark, status word, byline
 * and trailing action. Named to pair with the list-of-records component
 * (tracked separately, agent-ui-kit#20): that component is the
 * list, this is what you see once you open one row of it.
 *
 * ### Why this exists
 *
 * Measured 2026-08-21 in `wagonworks-installer`: three independent
 * implementations of this shape — `IntakeReviewPanel.razor` (eyebrow
 * "Selected file", title, state pill, trailing "Open in SharePoint"
 * button), `IntakeReviewView.razor` (eyebrow "Selected file", name,
 * trailing "Open in source" button), `ConnectorsTriageInbox.razor` (sender
 * mark, eyebrow "Selected message", title, byline/meta row). Not covered by
 * `aui-list-row` — that is the list, not the detail pane once an item is
 * opened — or `aui-page-header` — page-scoped, no leading mark or
 * metadata row.
 *
 * ### What this deliberately does not do
 *
 * No back button: only one of the three evidence sites had one, so it stays
 * host-owned rather than baked in as a feature the shape doesn't actually
 * share. The trailing action button is drawn only when `actionLabel` is
 * set — the same "no button that opens nothing" rule `aui-list-row`'s ⋯
 * trigger already follows for `menuItems`.
 */
@customElement('aui-record-header')
export class RecordHeader extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The eyebrow text: what kind of thing this is, e.g. "Selected file". */
  @property({ type: String }) accessor label = '';

  /**
   * What this record is, in a person's words. The header's accessible name
   * starts here.
   *
   * Bound to `record-title` rather than the `title` attribute: `title` on
   * the host is the browser's own tooltip, exactly the collision
   * `aui-list-row` avoids with its own `row-title` attribute.
   */
  @property({ type: String, attribute: 'record-title' }) accessor title = '';

  /** The short mark drawn in the leading tile: a kind code, initials, or a glyph. */
  @property({ type: String }) accessor leading = '';

  /** The full words the leading mark abbreviates, e.g. "Document" for a code. */
  @property({ type: String, attribute: 'leading-label' }) accessor leadingLabel = '';

  /** A short qualifier: who it is from, where it came from, when. */
  @property({ type: String }) accessor meta = '';

  /** Where this record's own work has got to, in a word or two: "Ready to file". */
  @property({ type: String, attribute: 'status-label' }) accessor statusLabel = '';

  /** The trailing action's visible words, e.g. "Open in SharePoint". Drawn only when set. */
  @property({ type: String, attribute: 'action-label' }) accessor actionLabel = '';

  /** Whether the trailing action is a real disabled native button. */
  @property({ type: Boolean, reflect: true, attribute: 'action-disabled' }) accessor actionDisabled =
    false;

  /**
   * Opt-in document-outline level for the record title. Omitted preserves the
   * original span; "2" and "3" render real h2/h3 elements respectively.
   */
  @property({ type: String, reflect: true, attribute: 'heading-level' })
  accessor headingLevel: RecordHeaderHeadingLevel | '' = '';

  /**
   * A record that claims "ready" with no title is a record nobody can name.
   * The honest answer is the error state, the same rule `aui-list-row`
   * applies to a blank title.
   */
  protected override get stateKind(): SurfaceState {
    return this.requireNonBlank(super.stateKind, this.title);
  }

  /**
   * The leading tile beside the eyebrow/title/meta column it precedes —
   * `.sk-circle` for the tile even though it renders as a rounded square,
   * matching `aui-list-row`'s own silhouette for the identical mark this
   * component deliberately duplicates the markup for (see `renderLeading`).
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span
      ><span class="sk-line"></span></span><span class="sk-line"></span><span class="sk-line"></span>`;
  }

  /**
   * A stale record header beats a blank one: the title, leading mark and
   * meta rarely change between the drop and the reconnect, so they stay on
   * screen with the warning beside them rather than leaving the detail pane
   * empty under whatever list opened it.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /**
   * Partial record data is still the record: keep what has arrived, with the
   * live indicator beside it, rather than blanking the detail pane while the
   * rest of the record settles. The arrival states keep this header's own
   * box (`docs/components/states.md`, "Reserved size") rather than adding a
   * block's height beneath it.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  private activateAction(): void {
    if (this.actionDisabled || this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-record-header-action', {
        detail: { title: this.title },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * Deliberately duplicated from `aui-list-row`'s own `renderLeading()`
   * rather than imported — importing a sibling component pulls its full
   * registration into this bundle for markup this shape doesn't otherwise
   * need, the same bundle-budget reasoning `aui-list-row` itself gives for
   * not importing `aui-menu`. If the `aria-hidden`/expansion-label rule
   * changes there, mirror the change here too.
   */
  private renderLeading(): TemplateResult | typeof nothing {
    if (!this.leading) return nothing;
    return html`
      <span class="leading" part="leading">
        <span class="leading-mark" aria-hidden=${this.leadingLabel ? 'true' : nothing}
          >${this.leading}</span
        >
        ${this.leadingLabel ? html`<span class="leading-full">${this.leadingLabel}</span>` : nothing}
      </span>
    `;
  }

  private renderAction(): TemplateResult | typeof nothing {
    if (!this.actionLabel) return nothing;
    return html`
      <button
        type="button"
        class="action"
        part="action"
        ?disabled=${this.actionDisabled}
        aria-busy=${this.stateKind === 'streaming' ? 'true' : nothing}
        @click=${() => this.activateAction()}
      >
        ${this.actionLabel}
      </button>
    `;
  }

  /** The semantic title target, when the host opted into one. */
  private get heading(): HTMLHeadingElement | null {
    return this.renderRoot.querySelector<HTMLHeadingElement>('.title[tabindex="-1"]');
  }

  /**
   * Delegates the public custom-element focus contract to the real heading.
   * Generated adapters can therefore call the host's standard focus() API
   * without reaching through its shadow root. With no requested heading the
   * original host-focus behavior is preserved.
   */
  override focus(options?: FocusOptions): void {
    const heading = this.heading;
    if (heading) {
      heading.focus(options);
      return;
    }
    super.focus(options);
  }

  private renderTitle(): TemplateResult {
    if (this.headingLevel === '2') {
      return html`<h2 class="title" part="title" tabindex="-1">${this.title}</h2>`;
    }
    if (this.headingLevel === '3') {
      return html`<h3 class="title" part="title" tabindex="-1">${this.title}</h3>`;
    }
    return html`<span class="title" part="title">${this.title}</span>`;
  }

  protected override renderReady(): TemplateResult {
    // `title` anchors the accessible name — it is what distinguishes one
    // record-header from another when several sit on the same page — with
    // `label` prefixed when present, since "Selected file" alone says
    // nothing about which one.
    const accessibleName = this.label ? `${this.label}: ${this.title}` : this.title;
    return html`
      <header class="root" part="root" aria-label=${accessibleName}>
        ${this.renderLeading()}
        <div class="body">
          ${this.label ? html`<span class="label" part="label">${this.label}</span>` : nothing}
          <div class="line">
            ${this.renderTitle()}
            ${this.statusLabel ? html`<span class="status" part="status">${this.statusLabel}</span>` : nothing}
          </div>
          ${this.meta ? html`<span class="meta" part="meta">${this.meta}</span>` : nothing}
        </div>
        ${this.renderAction()}
      </header>
    `;
  }
}

export const RecordHeaderEntry = defineComponent({
  name: 'RecordHeader',
  tagName: 'aui-record-header',
  description:
    'Show the header for the one record a list opened into a detail pane: an eyebrow label, a title, ' +
    'and optional leading mark, status word, byline and trailing action. Give it title; add label for ' +
    'an eyebrow, leading/leadingLabel for a mark, meta for a byline, statusLabel for a short state word, and ' +
    'actionLabel for a trailing button — drawn only when set. Set actionDisabled while that action ' +
    'cannot run. Choose headingLevel "2" or "3" when the title belongs in the document outline; ' +
    'omitting it preserves the original span. Not the list itself — that is a different component.',
  props: z.object({
    label: z
      .string()
      .optional()
      .describe(
        'The eyebrow text: what kind of thing this is, e.g. "Selected file". Optional — omit or ' +
          'pass an empty string for no eyebrow.',
      ),
    title: z.string().trim().min(1).describe("What this record is, in a person's words. The header's accessible name starts here."),
    leading: z.string().optional().describe('The short mark drawn in the leading tile: a kind code, initials, or a glyph.'),
    leadingLabel: z
      .string()
      .optional()
      .describe('The full words the leading mark abbreviates. Read aloud in place of the mark.'),
    meta: z.string().optional().describe('A short qualifier: who it is from, where it came from, when.'),
    statusLabel: z
      .string()
      .optional()
      .describe('Where this record\'s own work has got to, in a word or two, e.g. "Ready to file".'),
    actionLabel: z
      .string()
      .optional()
      .describe('The trailing action\'s visible words, e.g. "Open in SharePoint". The button is drawn only when this is set.'),
    actionDisabled: z
      .boolean()
      .optional()
      .describe(
        'Whether the trailing action is a disabled native button that cannot activate. Defaults to false.',
      ),
    headingLevel: z
      .enum(RECORD_HEADER_HEADING_LEVELS)
      .optional()
      .describe(
        'Which semantic heading to render for the title: "2" for h2 or "3" for h3. Omit it to ' +
          'preserve the original non-heading span.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the record can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'title', kind: 'string' },
    { name: 'leading', kind: 'string' },
    { name: 'leadingLabel', kind: 'string' },
    { name: 'meta', kind: 'string' },
    { name: 'statusLabel', kind: 'string' },
    { name: 'actionLabel', kind: 'string' },
    { name: 'actionDisabled', kind: 'boolean' },
    { name: 'headingLevel', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ActionActivated: {
      browserName: 'aui-record-header-action',
      description: 'Report that a person pressed the trailing action.',
      detail: z.object({
        title: z.string().describe('The title of the record the action was pressed for.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'label', 'leading', 'title', 'status', 'meta', 'action', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Selected file',
      title: 'Northwind service agreement',
      leading: 'DOC',
      leadingLabel: 'Document',
      meta: 'From Priya Raman',
      statusLabel: 'Ready to file',
      actionLabel: 'Open in SharePoint',
      actionDisabled: false,
      headingLevel: '2',
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-record-header
      label=${String(props.label ?? '')}
      record-title=${String(props.title ?? '')}
      leading=${String(props.leading ?? '')}
      leading-label=${String(props.leadingLabel ?? '')}
      meta=${String(props.meta ?? '')}
      status-label=${String(props.statusLabel ?? '')}
      action-label=${String(props.actionLabel ?? '')}
      ?action-disabled=${props.actionDisabled === true}
      heading-level=${String(props.headingLevel ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-record-header-action=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-record-header>
  `,
});

registerComponent(RecordHeaderEntry);
