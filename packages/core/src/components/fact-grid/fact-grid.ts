import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './fact-grid.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading these details' },
  streaming: {
    title: 'These details are still arriving',
    detail: 'Values may change as more come in.',
  },
  empty: {
    title: 'Nothing to show',
    detail: 'There are no details to show yet.',
    action: 'Check back later',
  },
  error: {
    title: 'Could not show these details',
    detail: 'The detail data is incomplete or inconsistent.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last known details',
    detail: 'The connection dropped, so this may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Details' },
} as const satisfies SurfaceStateCopy;

const MAX_LABEL_LENGTH = 160;
const MAX_FACTS = 100;
const MAX_ID_LENGTH = 128;
const MAX_TERM_LENGTH = 160;
const MAX_VALUE_LENGTH = 512;
const MAX_NOTE_LENGTH = 240;

const factSchema = z.object({
  id: limitedText().trim().min(1).max(MAX_ID_LENGTH).describe('Stable fact identity. ids must be unique within the set.'),
  term: limitedText().trim().min(1).max(MAX_TERM_LENGTH).describe('The label: what this fact is, e.g. "Plan" or "Seats purchased".'),
  value: limitedText().trim().min(1).max(MAX_VALUE_LENGTH).describe('The value: what it currently is, e.g. "Pro" or "12".'),
  note: limitedText()
    .trim()
    .min(1)
    .max(MAX_NOTE_LENGTH)
    .nullable()
    .optional()
    .describe('A short supplementary note shown beside the value. Omit or pass null for none.'),
});

/** One label/value fact, in the shape passed through `facts`. */
export type FactGridItem = z.infer<typeof factSchema>;

/**
 * `note` accepts `null` as well as `undefined` — hosts serializing "no note"
 * from a nullable JSON field (the common shape for a .NET-backed caller)
 * must not have that rejected as malformed, the same reasoning
 * `progress.ts`'s `value: z.number().nullable().optional()` already
 * follows. A present-but-blank note is still rejected: unlike a genuinely
 * absent note, a note that is only whitespace is exactly the kind of
 * silent, un-signalled data problem `id`/`term`/`value`'s own
 * `.trim() !== ''` checks exist to catch instead of quietly render nothing.
 */
function isFact(fact: unknown): fact is FactGridItem {
  return (
    fact !== null &&
    typeof fact === 'object' &&
    'id' in fact &&
    typeof fact.id === 'string' &&
    fact.id.trim() !== '' &&
    fact.id.length <= MAX_ID_LENGTH &&
    'term' in fact &&
    typeof fact.term === 'string' &&
    fact.term.trim() !== '' &&
    fact.term.length <= MAX_TERM_LENGTH &&
    'value' in fact &&
    typeof fact.value === 'string' &&
    fact.value.trim() !== '' &&
    fact.value.length <= MAX_VALUE_LENGTH &&
    (!('note' in fact) ||
      fact.note === undefined ||
      fact.note === null ||
      (typeof fact.note === 'string' && fact.note.trim() !== '' && fact.note.length <= MAX_NOTE_LENGTH))
  );
}

/**
 * A read-only set of label/value facts: Plan → Pro, Seats purchased → 12,
 * Billing interval → Monthly. Not a form — nothing here is editable, reach
 * for `aui-field` for that — and not a list of things you open (that
 * shape is tracked separately, agent-ui-kit#20). A plain,
 * scannable `<dl>`.
 *
 * ### Why this exists
 *
 * Measured 2026-08-21 in `wagonworksai-site`: FOUR files
 * (`ProfileDetails.tsx`, `SubscriptionCard.tsx`, `OrgCard.tsx`,
 * `DownloadCard.tsx`) each hand-built the same label-above-bold-value pair
 * against the same shared CSS classes (`console.module.css`'s `.dataGrid`/
 * `.label`) instead of a shared component — one shape, reimplemented four
 * times.
 */
@customElement('aui-fact-grid')
export class FactGrid extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name for this set of facts. */
  @property({ type: String }) accessor label = '';

  /** Facts in the host's intended reading order. ids must be unique. */
  @property({ type: Array }) accessor facts: readonly FactGridItem[] = [];

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (
      typeof this.label !== 'string' ||
      this.label.trim() === '' ||
      this.label.length > MAX_LABEL_LENGTH ||
      !Array.isArray(this.facts) ||
      this.facts.length > MAX_FACTS
    ) {
      return 'error';
    }
    const ids = new Set<string>();
    for (const fact of this.facts) {
      if (!isFact(fact)) return 'error';
      // Trimmed, not raw: `factSchema.id` trims during Zod parsing, but the
      // a2ui runtime forwards the ORIGINAL untrimmed props to `render` (the
      // parse is a pass/fail gate only) — so 'a' and ' a ' must collide here
      // too, or the schema's own duplicate-id rule is unenforced for every
      // caller that goes through the declarative pipeline instead of
      // setting `.facts` by hand already-trimmed.
      const id = fact.id.trim();
      if (ids.has(id)) return 'error';
      ids.add(id);
    }
    if (supplied === 'ready' && this.facts.length === 0) return 'empty';
    return supplied;
  }

  private renderFact(fact: FactGridItem): TemplateResult {
    return html`
      <div class="fact" part="fact">
        <dt class="term" part="term" dir="auto">${fact.term}</dt>
        <dd class="value" part="value">
          <span class="value-text" dir="auto">${fact.value}</span>
          ${fact.note ? html`<span class="note" part="note" dir="auto">${fact.note}</span>` : nothing}
        </dd>
      </div>
    `;
  }

  /**
   * Three term-and-value pairs, side by side as the grid lays them out.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span><span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span>`;
  }

  /**
   * The facts already settled stay readable while the rest arrive, and the
   * grid's own box does not move to make room for the notice
   * (`reservesReadyBox` below composes this through the base class's
   * reserved-size contract, `docs/components/states.md`, "Reserved size") —
   * the live indicator that used to sit under the facts now sits over their
   * corner instead, out of flow.
   */

  /**
   * Its box is the `<dl>` of facts, unchanged in shape once they arrive, so
   * both arrival states keep that box instead of one of their own.
   * `renderReady()` is already honest with blank props: an empty `facts`
   * renders an empty, still-labelled `<dl>`.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * These are read-only facts, so the last set received is still the best
   * answer available — with the stale marker saying it may have moved on. An
   * empty grid would read as "this thing has no plan, no seats and no renewal
   * date", which is a different and false statement.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const ownsAnnouncements = this.announcesStateTransitions;
    return html`
      <section class="root" part="root" aria-label=${this.label}>
        <dl
          class="facts"
          part="facts"
          aria-live=${ownsAnnouncements ? 'polite' : nothing}
          aria-atomic=${ownsAnnouncements ? 'false' : nothing}
        >
          ${this.facts.map((fact) => this.renderFact(fact))}
        </dl>
      </section>
    `;
  }
}

export const FactGridEntry = defineComponent({
  name: 'FactGrid',
  tagName: 'aui-fact-grid',
  description:
    'Show a read-only set of label/value facts — plan, billing interval, seats purchased. Give every ' +
    'fact an id, term and value; add note for a short supplementary detail. Not editable: reach for ' +
    'aui-field for that. Not a list of things you open — that is a different component.',
  props: z.object({
    label: limitedText().trim().min(1).max(MAX_LABEL_LENGTH).describe('Accessible name for this set of facts.'),
    facts: z.array(factSchema).max(MAX_FACTS).describe('Facts in the exact order the host wants them read. ids must be unique.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the facts can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'facts', kind: 'json' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'facts', 'fact', 'term', 'value', 'note', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Subscription details',
      facts: [
        { id: 'plan', term: 'Plan', value: 'Pro' },
        { id: 'seats', term: 'Seats purchased', value: '12' },
        { id: 'interval', term: 'Billing interval', value: 'Monthly', note: 'Renews Sep 1' },
      ],
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-fact-grid
      label=${String(props.label ?? '')}
      .facts=${(props.facts as FactGridItem[]) ?? []}
      state=${String(props.state ?? 'ready')}
    ></aui-fact-grid>
  `,
});

registerComponent(FactGridEntry);
