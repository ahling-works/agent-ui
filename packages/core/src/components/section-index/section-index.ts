import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { FocusKeeperController } from '../../controllers/focus-keeper-controller.js';
import { formatNumber, getLocaleContext, type LocaleContext } from '../../localization.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './section-index.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the sections' },
  streaming: { title: 'More sections are still arriving', detail: 'The sections listed so far can be opened once the list settles.' },
  empty: {
    title: 'No sections on this page',
    detail: 'There is nothing to jump to yet.',
    action: 'Add the first section',
  },
  error: {
    title: 'Could not list the sections',
    detail: 'Each section needs its own id and a label, and the list needs a name.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last known sections',
    detail: 'The connection dropped, so the counts may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Sections' },
} as const satisfies SurfaceStateCopy;

export const SECTION_INDEX_LIMITS = Object.freeze({
  label: 160,
  id: 128,
  sectionLabel: 160,
  count: 9_999_999,
  groups: 20,
  /** In one group, and across the whole index. */
  sections: 100,
});

const LIMITS = SECTION_INDEX_LIMITS;

const sectionSchema = z.object({
  id: limitedText().trim().min(1).max(LIMITS.id).describe('Host-owned identity of the section, unique in the index.'),
  label: limitedText().trim().min(1).max(LIMITS.sectionLabel).describe('The section heading, in the same words the page uses.'),
  count: wholeNumber().min(0).max(LIMITS.count).optional().describe('How many things the section holds, drawn at the end of the row.'),
});

const groupSchema = z.object({
  label: limitedText().trim().max(LIMITS.label).optional().describe('A heading over these sections. Leave it out when there is only one group.'),
  sections: z.array(sectionSchema).max(LIMITS.sections).describe('The sections of this group in page order.'),
});

/** One section of the page. */
export type SectionIndexSection = z.infer<typeof sectionSchema>;
/** Sections that belong together, under an optional heading. */
export type SectionIndexGroup = z.infer<typeof groupSchema>;
/** What a request carries: the section the person asked for. */
export type SectionIndexRequestDetail = { readonly id: string };

const propsSchema = z.object({
  label: limitedText().trim().min(1).max(LIMITS.label).describe('Accessible name of the navigation, such as "On this page".'),
  groups: z
    .array(groupSchema)
    .max(LIMITS.groups)
    .superRefine((groups, context) => {
      const ids = groups.flatMap((group) => group.sections.map((section) => section.id));
      if (new Set(ids).size !== ids.length) context.addIssue({ code: 'custom', message: 'Section ids must be unique across the index.' });
      if (ids.length > LIMITS.sections) context.addIssue({ code: 'custom', message: `An index holds at most ${LIMITS.sections} sections.` });
    })
    .describe('Groups in page order, with at most 100 sections between them. Section ids are unique across the index.'),
  currentId: limitedText().max(LIMITS.id).optional().describe('The section being read now, set by the host as the page scrolls. Empty when none is.'),
  state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Use "ready" once the sections are known.'),
});

/**
 * The sections of one long page, grouped, with the one being read marked.
 *
 * The host knows where the page is scrolled and does the scrolling. This
 * element reports which section was asked for and marks the one it is told.
 */
@customElement('aui-section-index')
export class SectionIndex extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name of the navigation landmark. */
  @property({ type: String }) accessor label = '';
  @property({ type: Array }) accessor groups: readonly SectionIndexGroup[] = [];
  /** The section being read now. Only the host changes it. */
  @property({ type: String, attribute: 'current-id' }) accessor currentId = '';

  private readonly keeper = new FocusKeeperController(this, {
    find: (key) => this.rows().find((row) => row.dataset.key === key),
    // The row that took the removed one's place, else the one before it.
    fallback: (key, order) => {
      const left = new Set(this.rows().map((row) => row.dataset.key));
      const at = order.indexOf(key);
      return order.slice(at + 1).find((id) => left.has(id)) ?? order.slice(0, Math.max(at, 0)).reverse().find((id) => left.has(id)) ?? this.firstId;
    },
  });

  /** Checked once per update, because every row's render reads the state. */
  private valid = false;

  protected override willUpdate(): void {
    const { label, groups, currentId } = this;
    this.valid = propsSchema.safeParse({ label, groups, currentId, state: 'ready' }).success;
  }

  private get drawnGroups(): readonly SectionIndexGroup[] {
    return this.valid ? this.groups.filter((group) => group.sections.length > 0) : [];
  }

  private get firstId(): string | undefined {
    return this.drawnGroups[0]?.sections[0]?.id;
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready' && supplied !== 'streaming' && supplied !== 'offline') return supplied;
    if (!this.valid) return 'error';
    return supplied === 'ready' && this.firstId === undefined ? 'empty' : supplied;
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /** Focus the current section's row, or the first one. */
  override focus(options?: FocusOptions): void {
    const current = this.rows().some((row) => row.dataset.key === this.currentId) ? this.currentId : this.firstId;
    this.keeper.focus(current, options);
  }

  private rows(): HTMLElement[] {
    return [...(this.shadowRoot?.querySelectorAll<HTMLElement>('.section') ?? [])];
  }

  /** The sections are already on the page, so a dropped connection does not stop a jump. */
  private get interactive(): boolean {
    return this.stateKind === 'ready' || this.stateKind === 'offline';
  }

  private request(id: string): void {
    if (!this.interactive) return;
    this.dispatchEvent(
      new CustomEvent<SectionIndexRequestDetail>('aui-section-index-section-requested', { detail: { id }, bubbles: true, composed: true }),
    );
  }

  private renderSection(section: SectionIndexSection, context: LocaleContext): TemplateResult {
    return html`<li>
      <button
        class="section"
        part="section"
        type="button"
        data-key=${section.id}
        aria-current=${section.id === this.currentId ? 'location' : nothing}
        aria-disabled=${this.interactive ? nothing : 'true'}
        @click=${() => this.request(section.id)}
        @keydown=${(event: KeyboardEvent) => {
          // A held Enter presses a button over and over. One press is one request.
          if (event.key === 'Enter' && event.repeat) event.preventDefault();
        }}
      ><span class="label" part="label" dir="auto">${section.label}</span
        >${section.count === undefined
          ? nothing
          : html` <span class="count" part="count">${formatNumber(section.count, context)}</span>`}</button>
    </li>`;
  }

  private renderGroup(group: SectionIndexGroup, index: number, context: LocaleContext): TemplateResult {
    const heading = group.label?.trim();
    return html`<div class="group" part="group">
      ${heading ? html`<p class="group-label" part="group-label" id=${`group-${index}`} dir="auto">${heading}</p>` : nothing}
      <ul aria-labelledby=${heading ? `group-${index}` : nothing}>
        ${repeat(group.sections, (section) => section.id, (section) => this.renderSection(section, context))}
      </ul>
    </div>`;
  }

  protected override renderReady(): TemplateResult {
    const groups = this.drawnGroups;
    const context = getLocaleContext(this);
    if (groups.length === 0) return html`<div class="root" part="root" data-empty></div>`;
    return html`<nav class="root" part="root" aria-label=${this.label}>
      ${groups.map((group, index) => this.renderGroup(group, index, context))}
    </nav>`;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-line"></span><span class="sk-line"></span><span class="sk-line"></span>`;
  }
}

export const SectionIndexEntry = defineComponent({
  name: 'SectionIndex',
  tagName: 'aui-section-index',
  description:
    'List the sections of one long page, such as a settings page or a report, grouped under short headings, with ' +
    'an optional count on each and a marker on the section being read. The host watches the scroll position ' +
    'and passes currentId, and scrolls the page when a section is asked for. The element never scrolls, ' +
    'navigates or changes its marker by itself.',
  whenToUse: 'Use it beside content long enough that a person needs to see what is on the page and jump within it.',
  doNotUse:
    'Do not use it for places in the application (NavItem), to swap one view for another (Tabs), for the steps of ' +
    'a sequence (Stepper), for nested files or folders (TreeView), or for turns of a conversation (ConversationMap).',
  alternatives: ['NavItem', 'Tabs', 'Stepper', 'TreeView', 'ConversationMap'],
  props: propsSchema,
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'groups', kind: 'json' },
    { name: 'currentId', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    SectionRequested: {
      browserName: 'aui-section-index-section-requested',
      description: 'Report that a person asked to go to a section. The host scrolls to it and sets currentId.',
      detail: z.object({ id: z.string().describe('The id of the section that was asked for.') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'group', 'group-label', 'section', 'label', 'count', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'On this page',
      groups: [
        {
          label: 'Overview',
          sections: [
            { id: 'summary', label: 'Summary' },
            { id: 'findings', label: 'Key findings', count: 6 },
          ],
        },
        {
          label: 'Detail',
          sections: [
            { id: 'risks', label: 'Open risks', count: 3 },
            { id: 'sources', label: 'Sources and method', count: 28 },
            { id: 'next', label: 'Next steps' },
          ],
        },
      ],
      currentId: 'findings',
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-section-index
      label=${String(props.label ?? '')}
      .groups=${(props.groups as SectionIndexGroup[]) ?? []}
      current-id=${String(props.currentId ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-section-index-section-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-section-index>
  `,
});

registerComponent(SectionIndexEntry);
