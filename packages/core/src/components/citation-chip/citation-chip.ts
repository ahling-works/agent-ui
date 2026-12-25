import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { ref, createRef, type Ref } from 'lit/directives/ref.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage } from '../../localization.js';
import { LocaleController } from '../../locale-controller.js';
import { isSafeNavigationTarget } from '../../navigation-target.js';
import styles from './citation-chip.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading what this claim stands on' },
  streaming: {
    title: 'This citation is still arriving',
    detail: 'The source it names may not be settled yet.',
  },
  empty: {
    title: 'No citation to show',
    detail: 'This marker arrived with no ordinal and no source, so there is nothing to mark.',
    action: 'Ask the host for the complete citation',
  },
  error: {
    title: 'Could not show this citation',
    detail: 'It arrived without a valid ordinal, so it cannot be numbered.',
    action: 'Ask the host to refresh it',
  },
  offline: {
    title: 'Lost contact before this citation settled',
    detail: 'What it points to may have changed since.',
    action: 'Reconnect',
  },
  ready: { title: 'Citation' },
} as const satisfies SurfaceStateCopy;

/** How much of an excerpt reaches the DOM. See {@link boundExcerpt}. */
const EXCERPT_CHARACTER_BUDGET = 240;

export const CITATION_SOURCE_KINDS = ['attachment', 'stored', 'generated', 'cited'] as const;

/** What kind of source this is, in the vocabulary a person reads it in. */
export type CitationSourceKind = (typeof CITATION_SOURCE_KINDS)[number];

const citationEvidenceSchema = z.object({
  supportLabel: z
    .string()
    .optional()
    .describe('How strongly this source backs the claim, in a person\'s words, e.g. "Directly quoted".'),
  excerpt: z
    .string()
    .optional()
    .describe(
      'The exact words this source supplied, when any were kept. Never invented when absent — ' +
        'the panel says so instead.',
    ),
});

const citationDescriptorSchema = z.object({
  provider: z.string().optional().describe('Where this source lives, e.g. "SharePoint".'),
  itemType: z.string().optional().describe('What kind of item it is, e.g. "Spreadsheet".'),
  workspaceLocation: z.string().optional().describe('Its path or location inside the workspace.'),
  modifiedAt: z
    .string()
    .optional()
    .describe('When it last changed, as an ISO 8601 timestamp. Rendered on the reader\'s own clock.'),
  modifiedBy: z.string().optional().describe('Who last changed it.'),
  owner: z.string().optional().describe('Who owns it.'),
  sizeBytes: wholeNumber().nonnegative().optional().describe('Its size in bytes.'),
});

const citationSourceSchema = z.object({
  title: z.string().describe('The source\'s own name, e.g. a file name or a page title.'),
  kind: z
    .enum(CITATION_SOURCE_KINDS)
    .describe(
      'How this source reached the answer: "attachment" (the person attached it), "stored" ' +
        '(already in their workspace), "generated" (this app created it), or "cited" (referenced, ' +
        'not supplied by the person).',
    ),
  url: z
    .string()
    .refine(isSafeNavigationTarget, {
      message: 'Must be a relative target or a credential-free http/https URL.',
    })
    .optional()
    .describe(
      'Where the source lives, when it has a safe relative or credential-free web address. ' +
        'The host opens it, never the chip.',
    ),
  evidence: citationEvidenceSchema
    .optional()
    .describe('What was actually read from this source, when anything was recorded.'),
  descriptor: citationDescriptorSchema
    .optional()
    .describe('Provenance metadata about the source itself, when any was recorded.'),
});

/** The one source a single inline citation marker stands for. */
export type CitationSource = z.infer<typeof citationSourceSchema>;

/**
 * The excerpt as it reaches the DOM: whitespace normalised so a blob of
 * newlines cannot stretch the panel, and cut to {@link EXCERPT_CHARACTER_BUDGET}
 * at a word boundary.
 *
 * Ported from `ChatCitationChip.BoundExcerpt` (wagonworks-installer) — the
 * budget and the word-boundary back-off are unchanged; only the language is
 * TypeScript's.
 */
export function boundExcerpt(excerpt: string | undefined): { text: string; shortened: boolean } | null {
  if (excerpt === undefined || excerpt.trim() === '') return null;

  let flattened = '';
  let pendingSpace = false;
  for (const character of excerpt) {
    if (/\s/u.test(character)) {
      pendingSpace = flattened.length > 0;
      continue;
    }
    if (pendingSpace) {
      flattened += ' ';
      pendingSpace = false;
    }
    flattened += character;
    // One character past the budget is all that is needed to know a cut is
    // coming, and stopping here keeps a pathological excerpt from being
    // copied in full only to be thrown away.
    if (flattened.length > EXCERPT_CHARACTER_BUDGET) break;
  }

  if (flattened.length <= EXCERPT_CHARACTER_BUDGET) return { text: flattened, shortened: false };

  const cut = flattened.slice(0, EXCERPT_CHARACTER_BUDGET);
  const lastSpace = cut.lastIndexOf(' ');
  // Back off to a word boundary only when one is close enough that the
  // result is still an excerpt; a single 240-character token would otherwise
  // render as an ellipsis and nothing else.
  const bounded = lastSpace > EXCERPT_CHARACTER_BUDGET / 2 ? cut.slice(0, lastSpace) : cut;
  return { text: `${bounded.trimEnd()}…`, shortened: true };
}

const KIND_COPY: Record<CitationSourceKind, string> = {
  attachment: 'You attached this',
  stored: 'Stored in your workspace',
  generated: 'Created by this app',
  cited: 'Cited source',
};

/**
 * One inline claim marker, and the context it is standing for.
 *
 * ### It is not `aui-source-chips`
 *
 * `aui-source-chips` is the per-ANSWER index: a row of everything an answer
 * read, shown once, below the reply. This is the per-CLAIM receipt: a single
 * numbered marker embedded inline inside the answer's own prose, immediately
 * after the sentence it backs, that opens a panel naming exactly which source
 * that sentence stands on. `SourceRef` (five fields: id, label, kind, url,
 * note) cannot express what this needs — a claim/excerpt distinction, an
 * evidence record that may or may not exist, or per-source provenance
 * (provider, location, owner, size, last modified) — because none of that is
 * what a summary row is for. Extracted from the hand-written
 * `ChatCitationChip.razor` (wagonworks-installer, 577 lines, #1706):
 * hover AND focus both reveal the panel, Escape dismisses it and returns
 * focus to the marker, and a marker with nothing to open still explains why.
 *
 * ### The panel never claims grounding the binding does not carry
 *
 * `source` and `source.evidence` are both optional, and a panel that quietly
 * rendered nothing where an excerpt should be would read as "there was no
 * relevant text" rather than "nobody recorded it". Each missing half says so
 * in words — see {@link excerptUnknownCopy}, whose three shapes are kept
 * apart on purpose.
 *
 * ### It never navigates
 *
 * Activating the marker emits `aui-citation-activated` with the ordinal and
 * the source's `url`, and stops there. Opening a file is the host's decision;
 * `url` is data for the host, never something this element follows (P1: no
 * transport, no host handle, no protocol vocabulary).
 *
 * ### Reachable by keyboard, and the panel stays mounted
 *
 * Unlike the Blazor original — which mounted the panel only while shown, and
 * so needed a hand-rolled Tab-transfer flag to keep focus moving into it —
 * this panel is always in the DOM (`visibility`, never conditional rendering,
 * the same technique `aui-tooltip` already uses). That means native Tab
 * order already reaches it once it is visible, `aria-describedby` never
 * dangles, and the interaction state collapses to what `aui-tooltip`
 * already tracks: a pointer flag, a focus flag (covering the marker AND the
 * panel, because both live under one wrapper), and an Escape suppression that
 * restores focus to the marker.
 */
@customElement('aui-citation-chip')
export class CitationChip extends SurfaceElement {
  private readonly locale = new LocaleController(this);
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The marker's ordinal, as the reply numbered it (1, 2, 3, ...). */
  @property({ type: Number }) accessor ordinal = 0;

  /** The source this marker stands for, or `null` when none was named. */
  @property({ type: Object }) accessor source: CitationSource | null = null;

  /**
   * The exact visible answer text this marker is attached to. Shown in the
   * panel as what the citation is attached to; never described as a quote
   * from the source itself.
   */
  @property({ type: String }) accessor claim = '';

  /** Whether the pointer is over the marker or the panel right now. */
  private pointerInside = false;

  /** Whether the marker or the panel holds keyboard focus right now. */
  private focusInside = false;

  /** Whether Escape has dismissed the panel for this visit. */
  @state() private accessor suppressed = false;

  private listeningForEscape = false;

  /**
   * Set just before this element moves focus onto the marker itself (the
   * Escape-restores-focus contract, `razor:493-576`). Consumed by the very
   * next `focusin`, so that programmatic refocus does not immediately clear
   * the suppression it was restoring focus FROM.
   */
  private restoringOwnFocus = false;

  private readonly markerRef: Ref<HTMLElement> = createRef();

  /** A marker with no ordinal is not numbered — a rendering defect, not content. */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (kind !== 'ready') return kind;
    if (!Number.isInteger(this.ordinal) || this.ordinal < 1) return 'error';
    return kind;
  }

  /**
   * Capture is intentional: dismiss this marker's panel before an enclosing
   * dialog sees the same Escape. Ported from `aui-tooltip`.
   */
  private readonly onDocumentKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.isPanelVisible) return;
    event.stopPropagation();
    this.suppressed = true;
    this.syncEscapeListener();
    // Calling `.focus()` on an already-focused element dispatches no
    // `focusin` at all, so the guard is only worth arming when focus is
    // genuinely moving — from the panel back to the marker. Arming it
    // unconditionally would leave it `true` with nothing left to consume it
    // when Escape fires while focus was already on the marker.
    if (this.shadowRoot?.activeElement !== this.markerRef.value) this.restoringOwnFocus = true;
    this.markerRef.value?.focus();
  };

  private get hasActiveTrigger(): boolean {
    return this.pointerInside || this.focusInside;
  }

  private get isPanelVisible(): boolean {
    return this.isConnected && this.stateKind === 'ready' && this.hasActiveTrigger && !this.suppressed;
  }

  private syncEscapeListener(): void {
    if (this.isPanelVisible === this.listeningForEscape) return;
    if (this.isPanelVisible) {
      this.ownerDocument.addEventListener('keydown', this.onDocumentKeyDown, true);
      this.listeningForEscape = true;
      return;
    }
    this.ownerDocument.removeEventListener('keydown', this.onDocumentKeyDown, true);
    this.listeningForEscape = false;
  }

  private onPointerEnter = (): void => {
    const wasActive = this.hasActiveTrigger;
    this.pointerInside = true;
    if (!wasActive) this.suppressed = false;
    this.syncEscapeListener();
  };

  private onPointerLeave = (): void => {
    this.pointerInside = false;
    if (!this.hasActiveTrigger) this.suppressed = false;
    this.syncEscapeListener();
  };

  private onFocusIn = (): void => {
    if (this.restoringOwnFocus) {
      this.restoringOwnFocus = false;
      this.focusInside = true;
      this.syncEscapeListener();
      return;
    }
    const wasActive = this.hasActiveTrigger;
    this.focusInside = true;
    if (!wasActive) this.suppressed = false;
    this.syncEscapeListener();
  };

  private onFocusOut = (event: FocusEvent): void => {
    // The marker and the panel are the only two focusable elements this
    // component ever renders, both inside this shadow root — so "focus moved
    // from one to the other" and "focus is still inside this component" are
    // the same test. `relatedTarget` is `null` for a blur with nowhere new to
    // go (e.g. the tab closes), which correctly falls through to "left".
    const next = event.relatedTarget as Node | null;
    if (next !== null && this.shadowRoot?.contains(next) === true) return;
    this.focusInside = false;
    if (!this.hasActiveTrigger) this.suppressed = false;
    this.syncEscapeListener();
  };

  private resetInteraction(): void {
    this.pointerInside = false;
    this.focusInside = false;
    this.suppressed = false;
    this.syncEscapeListener();
  }

  protected override willUpdate(): void {
    // `streaming` keeps the marker live and hoverable — the reserved box
    // shows real, current content then (unlike `loading`, which shows an
    // inert placeholder). Every other non-ready kind replaces the marker
    // with a state block, so any stale interaction flags are cleared.
    const kind = this.stateKind;
    if (kind !== 'ready' && kind !== 'streaming') this.resetInteraction();
  }

  override disconnectedCallback(): void {
    this.resetInteraction();
    super.disconnectedCallback();
  }

  /**
   * The source when it can actually be opened: it exists and it carries a
   * safe address. Any other shape is the unavailable marker.
   *
   * Unlike the Blazor original, there is no way for a custom element to ask
   * whether a listener is attached to an event it dispatches — `OnOpened.
   * HasDelegate` has no DOM equivalent — so this drops that half of the
   * three-way gate. The host that never listens for `aui-citation-
   * activated` simply never hears the report; that is no different from any
   * other reported-not-acted-on event in this catalog.
   */
  private get openable(): CitationSource | null {
    return this.source !== null && this.source.url !== undefined && isSafeNavigationTarget(this.source.url)
      ? this.source
      : null;
  }

  private get triggerLabel(): string {
    const context = this.locale.context;
    return this.source !== null
      ? formatMessage(context, 'citationChip.trigger.open', 'Open source: {title}', {
          title: this.source.title,
        })
      : formatMessage(context, 'citationChip.trigger.unavailable', 'Source {ordinal} unavailable', {
          ordinal: this.ordinal,
        });
  }

  /**
   * Why there is nothing to open, or `null` when there is.
   *
   * Two shapes reach here, kept apart because they are not the same fact: no
   * source was named at all (the read-receipt case — nothing was read to
   * back this claim, so there is nothing to check it against), or a source
   * was named but carries no address this app can follow.
   */
  private get unavailableReason(): string | null {
    if (this.openable !== null) return null;
    const context = this.locale.context;
    if (this.source === null) {
      return formatMessage(
        context,
        'citationChip.reason.noSource',
        "Your assistant marked this claim but didn't name a source for it, so there's nothing " +
          "to open, and nothing to check it against.",
      );
    }
    return formatMessage(
      context,
      'citationChip.reason.noAddress',
      'This source has no address this app can open.',
    );
  }

  private get supportLabel(): string | null {
    const label = this.source?.evidence?.supportLabel;
    return label !== undefined && label.trim() !== '' ? label.trim() : null;
  }

  private get boundedClaim(): { text: string; shortened: boolean } | null {
    return boundExcerpt(this.claim);
  }

  private get excerpt(): { text: string; shortened: boolean } | null {
    return boundExcerpt(this.source?.evidence?.excerpt);
  }

  /**
   * The three ways an excerpt can be absent, said apart — ported from
   * `ChatCitationChip.ExcerptUnknownCopy`. Collapsing any of these would
   * state grounding this binding does not carry: a cited-not-quoted source,
   * a source with no evidence record at all, and a source WITH a record that
   * simply kept no wording are three different facts.
   */
  private get excerptUnknownCopy(): string {
    const context = this.locale.context;
    const openInvite = (absence: string): string =>
      this.openable !== null
        ? formatMessage(context, 'citationChip.excerpt.openInvite', '{absence} Open the file to read it.', {
            absence,
          })
        : absence;

    if (this.source?.kind === 'cited') {
      return openInvite(
        formatMessage(
          context,
          'citationChip.excerpt.citedNotQuoted',
          "This file was cited, not quoted, so there's no wording to show.",
        ),
      );
    }
    if (this.source?.evidence === undefined) {
      return openInvite(
        formatMessage(
          context,
          'citationChip.excerpt.noEvidence',
          "There's no record of which part of this file was used.",
        ),
      );
    }
    return openInvite(
      formatMessage(
        context,
        'citationChip.excerpt.noWordingKept',
        'This file was used, but no wording from it was kept.',
      ),
    );
  }

  private get sourceSummary(): string | null {
    const descriptor = this.source?.descriptor;
    if (descriptor === undefined) return null;
    const parts = [descriptor.provider, descriptor.itemType].filter(
      (value): value is string => value !== undefined && value.trim() !== '',
    );
    return parts.length === 0 ? null : parts.join(' · ');
  }

  private get lastUpdated(): string | null {
    const modifiedAt = this.source?.descriptor?.modifiedAt;
    if (modifiedAt === undefined) return null;
    const date = new Date(modifiedAt);
    if (Number.isNaN(date.valueOf())) return null;
    // No `timeZone` override: the runtime's own local zone, and no offset
    // printed at all. `ChatCitationChip.razor:344-356` documents the bug this
    // avoids — a value already converted to local time and then labelled
    // UTC, which answers the one question ("is this my time?") wrongly.
    return new Intl.DateTimeFormat(this.locale.context.locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  }

  private get fileSize(): string | null {
    const size = this.source?.descriptor?.sizeBytes;
    if (size === undefined || size < 0) return null;
    const unit = size === 1 ? 'byte' : 'bytes';
    return `${new Intl.NumberFormat(this.locale.context.locale).format(size)} ${unit}`;
  }

  private get hasSourceMetadata(): boolean {
    return (
      this.sourceSummary !== null ||
      this.source?.descriptor?.workspaceLocation !== undefined ||
      this.lastUpdated !== null ||
      this.source?.descriptor?.modifiedBy !== undefined ||
      this.source?.descriptor?.owner !== undefined ||
      this.fileSize !== null
    );
  }

  private activate(source: CitationSource): void {
    // The panel has said what it had to say; leaving it open while the host
    // navigates away from it is noise. Ported from `OpenSourceAsync`.
    this.suppressed = true;
    this.syncEscapeListener();
    this.dispatchEvent(
      new CustomEvent('aui-citation-activated', {
        detail: { ordinal: this.ordinal, url: source.url },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-circle"></span>`;
  }

  /**
   * A marker lives inline inside a wrapping sentence; one that grew while
   * loading would reflow the paragraph around it (`docs/components/states.md`,
   * "Reserved size"). The task's own telemetry note makes this concrete: 87
   * of 163 sourced answers in 60 days carried eight or more citations, so a
   * paragraph with several markers arriving is the ordinary case, not the
   * edge one.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * What a claim cited does not stop being true when the connection drops —
   * `aui-source-chips` keeps the same reasoning (`source-chips.ts`,
   * `keepsContentWhenOffline`), and `aui-tag` keeps it for the same reason
   * on a comparably small inline atom. The marker and its panel stay exactly
   * as they last resolved, with the stale warning shown beside them rather
   * than in place of them.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /**
   * The panel's inside, as a flat array of nodes rather than a chain of
   * inline ternaries.
   *
   * Not a style preference: a long run of sibling `${cond ? html\`...\` :
   * nothing}` expressions, separated only by template whitespace and no
   * literal element, is the same lit-html child-position hazard
   * `surface-element.ts` already documents for a template that OPENS with a
   * binding — happy-dom's parser does not reliably keep that many adjacent
   * marker comments aligned with lit's part list, and everything after the
   * first one or two silently stopped rendering here under vitest (proven by
   * mounting with every optional field populated: the getters returned the
   * right values, the DOM had none of them). `aui-source-chips` sidesteps
   * this the same way — `${visible.map(...)}${this.renderOverflow()}` is
   * array-valued, so the child position holds ONE binding regardless of how
   * many rows it produces. This method is that pattern applied to a fixed
   * set of optional lines instead of a mapped list.
   */
  private renderSourceDetails(source: CitationSource): TemplateResult[] {
    const parts: TemplateResult[] = [
      html`<span class="panel-title" part="panel-title">${source.title}</span>`,
      html`<span class="panel-kind" part="panel-kind">${KIND_COPY[source.kind]}</span>`,
    ];

    const support = this.supportLabel;
    if (support !== null) {
      parts.push(html`<span class="panel-support" part="panel-support">${support}</span>`);
    }

    const claim = this.boundedClaim;
    if (claim !== null) {
      parts.push(html`<span class="panel-claim" part="panel-claim">Cited for: ${claim.text}</span>`);
      if (claim.shortened) {
        parts.push(html`<span class="panel-note" part="panel-note">Shortened to fit</span>`);
      }
    }

    const excerpt = this.excerpt;
    if (excerpt !== null) {
      parts.push(html`<span class="panel-excerpt" part="panel-excerpt">${excerpt.text}</span>`);
      if (excerpt.shortened) {
        parts.push(html`<span class="panel-note" part="panel-note">Shortened to fit</span>`);
      }
    } else if (claim === null) {
      // A CITED SOURCE IS THE STRUCTURAL FALLBACK WHEN NO INLINE CLAIM WAS
      // RETAINED (`ChatCitationChip.ExcerptUnknownCopy`). Only reached when
      // there is no claim to show instead.
      parts.push(html`<span class="panel-note" part="panel-note">${this.excerptUnknownCopy}</span>`);
    }

    const summary = this.sourceSummary;
    if (summary !== null) {
      parts.push(html`<span class="panel-provenance" part="panel-provenance">${summary}</span>`);
    }

    const descriptor = source.descriptor;
    if (descriptor?.workspaceLocation !== undefined) {
      parts.push(
        html`<span class="panel-metadata" part="panel-metadata"
          >Location in workspace: ${descriptor.workspaceLocation}</span
        >`,
      );
    }

    const lastUpdated = this.lastUpdated;
    if (lastUpdated !== null) {
      parts.push(html`<span class="panel-metadata" part="panel-metadata">Last updated: ${lastUpdated}</span>`);
    }

    if (descriptor?.modifiedBy !== undefined) {
      parts.push(
        html`<span class="panel-metadata" part="panel-metadata">Last modified by: ${descriptor.modifiedBy}</span>`,
      );
    }

    if (descriptor?.owner !== undefined) {
      parts.push(html`<span class="panel-metadata" part="panel-metadata">Owner: ${descriptor.owner}</span>`);
    }

    const fileSize = this.fileSize;
    if (fileSize !== null) {
      parts.push(html`<span class="panel-metadata" part="panel-metadata">Size: ${fileSize}</span>`);
    }

    if (!this.hasSourceMetadata) {
      parts.push(
        html`<span class="panel-note" part="panel-note">Where this came from wasn't recorded.</span>`,
      );
    }

    return parts;
  }

  protected override renderReady(): TemplateResult {
    const openable = this.openable;
    const reason = this.unavailableReason;
    const source = this.source;

    return html`
      <span
        class="root"
        part="root"
        ?data-suppressed=${this.suppressed}
        @mouseenter=${this.onPointerEnter}
        @mouseleave=${this.onPointerLeave}
      >
        ${openable !== null
          ? html`<button
              type="button"
              class="marker"
              part="marker"
              ${ref(this.markerRef)}
              aria-label=${this.triggerLabel}
              aria-describedby="citation-panel"
              @focusin=${this.onFocusIn}
              @focusout=${this.onFocusOut}
              @click=${() => this.activate(openable)}
            >${this.ordinal}</button>`
          : html`<span
              class="marker marker--unavailable"
              part="marker"
              role="note"
              tabindex="0"
              ${ref(this.markerRef)}
              aria-label=${this.triggerLabel}
              aria-describedby="citation-panel"
              @focusin=${this.onFocusIn}
              @focusout=${this.onFocusOut}
            >${this.ordinal}</span>`}
        <span
          class="panel"
          part="panel"
          id="citation-panel"
          role="region"
          aria-label="Source details"
          tabindex="0"
          @focusin=${this.onFocusIn}
          @focusout=${this.onFocusOut}
        >
          ${source !== null ? this.renderSourceDetails(source) : nothing}
          ${reason !== null ? html`<span class="panel-reason" part="panel-reason">${reason}</span>` : nothing}
        </span>
      </span>
    `;
  }
}

export const CitationChipEntry = defineComponent({
  name: 'CitationChip',
  tagName: 'aui-citation-chip',
  description:
    'One inline claim marker — a numbered superscript — placed immediately after the ' +
    'sentence it backs, that names the exact source that sentence stands on. Not the same ' +
    'job as SourceChips: SourceChips is the per-answer index of everything read, shown once ' +
    'below the reply; this is the per-claim receipt, one marker per citation, embedded inline ' +
    'in the answer text. Hovering or focusing the marker opens a panel with the source\'s ' +
    'title, kind, the exact answer statement it backs, any excerpt actually kept from it, and ' +
    'its provenance. Leave source unset when the assistant marked a claim but named no source ' +
    '— the marker still renders and explains why there is nothing to open. Activating an ' +
    'openable marker reports the ordinal and the source url; the host decides what opening it ' +
    'means, this element never navigates.',
  props: z.object({
    ordinal: wholeNumber().positive().describe('The marker\'s ordinal, as the reply numbered it (1, 2, 3, ...).'),
    source: citationSourceSchema
      .nullable()
      .describe('The source this marker stands for, or null when the reply named none.'),
    claim: z
      .string()
      .optional()
      .describe(
        'The exact visible answer text this marker is attached to — never described as a ' +
          'quote from the source.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the citation can be shown.'),
  }),
  elementProperties: [
    { name: 'ordinal', kind: 'number' },
    { name: 'source', kind: 'json' },
    { name: 'claim', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    CitationActivated: {
      browserName: 'aui-citation-activated',
      description:
        'Report that a person asked to open this citation\'s source. The host opens it; the ' +
        'marker never does.',
      detail: z.object({
        ordinal: wholeNumber().describe('The ordinal of the marker that was activated.'),
        url: z.string().optional().describe('The source\'s url, when it had one.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root',
    'marker',
    'panel',
    'panel-title',
    'panel-kind',
    'panel-support',
    'panel-claim',
    'panel-excerpt',
    'panel-note',
    'panel-provenance',
    'panel-metadata',
    'panel-reason',
    'state',
    'state-glyph',
    'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    // Every optional line this panel can show, in one payload: `url` is
    // deliberately OMITTED (not merely absent by oversight) so the
    // "no address to open" reason renders alongside everything else, and
    // `claim` deliberately runs past the 240-character excerpt budget so the
    // "Shortened to fit" note renders too. `entryVariants` (tools/guards/
    // parts-contract.test.ts) only combines top-level ENUM props — `source`
    // is a nullable object, not an enum, so it never varies across the
    // sweep, and this single payload is the only chance every declared part
    // gets to prove it is reachable at all.
    props: {
      ordinal: 1,
      source: {
        title: 'Q3 board pack.docx',
        kind: 'stored',
        evidence: {
          supportLabel: 'Directly quoted',
          excerpt: 'Revenue grew 12% quarter over quarter, driven by the enterprise segment.',
        },
        descriptor: {
          provider: 'SharePoint',
          itemType: 'Document',
          owner: 'Finance',
        },
      },
      claim:
        'Revenue grew 12% this quarter, driven mainly by the enterprise segment renewing at a ' +
        'higher tier than last year and by two new regional accounts that closed ahead of ' +
        'schedule in the final two weeks of the period, with the services attach rate also ' +
        'climbing across every existing cohort the board pack broke out by region.',
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-citation-chip
      ordinal=${Number(props.ordinal ?? 0)}
      .source=${(props.source as CitationSource | null) ?? null}
      claim=${String(props.claim ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-citation-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-citation-chip>
  `,
});

registerComponent(CitationChipEntry);
