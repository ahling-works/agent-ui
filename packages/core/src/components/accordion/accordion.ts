import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './accordion.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading these sections' },
  streaming: {
    title: 'The sections are still arriving',
    detail: 'More of them are on the way.',
  },
  empty: {
    title: 'No sections to open',
    detail: 'There is no detail behind this summary yet.',
    action: 'Ask for the detail',
  },
  error: {
    title: 'Could not show these sections',
    detail: 'The section data is incomplete or inconsistent.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this section could open',
    detail: 'What is already on screen is the last detail received.',
    action: 'Reconnect',
  },
  ready: { title: 'Sections' },
} as const satisfies SurfaceStateCopy;

const itemSchema = z.object({
  id: z
    .string()
    .describe('A stable id for this section, matched against open. ids must be unique.'),
  heading: z
    .string()
    .describe('What this section covers, in a few words a person scans for.'),
  detail: z
    .string()
    .optional()
    .describe('The prose revealed when this section is open.'),
});

/** One collapsible section: the id reported, its heading, and the detail behind it. */
export type AccordionItem = z.infer<typeof itemSchema>;

/**
 * Detail a person can open one section at a time, instead of a page they have
 * to read in full to find the one paragraph they came for.
 *
 * ### Why one component rather than eight hand-wired ones
 *
 * Measured 2026-08-18 in `wagonworks-installer`: eight files each hand-wiring
 * `aria-expanded` onto their own toggle, and the three ways it was wired
 * disagreed — one set it on the panel rather than the button, one never
 * cleared it, and none wired `aria-controls` at all. The pattern is four lines
 * of ARIA and it is wrong more often than it is right, which is exactly the
 * kind of thing that belongs in one place.
 *
 * The trigger is a real `<button>`, so Enter and Space both work without a
 * keydown handler of this component's own — the handler is how those two keys
 * drift apart. Every header is its own tab stop, which is the accordion
 * pattern (unlike a tablist, which is one stop with arrow-key movement):
 * headers are independent controls, not members of a single-selection group.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). Opening a section reveals prose; it decides nothing, and a
 * step a person must agree to belongs in `aui-action-card`, whose controls
 * the host application owns as projected light-DOM children (this repo's
 * issue #18).
 */
@customElement('aui-accordion')
export class Accordion extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The sections to offer, in the order they should be read. ids must be unique. */
  @property({ type: Array }) accessor items: readonly AccordionItem[] = [];

  /** The ids of the sections currently open. */
  @property({ type: Array }) accessor open: readonly string[] = [];

  /** Lets more than one section stand open at once. */
  @property({ type: Boolean }) accessor multiple = false;

  /**
   * A set with no sections in it is the `empty` state, not a `ready` one — the
   * same reason `aui-tabs` coerces: model-generated props will arrive with
   * an empty array, and an accordion drawn as a bare hairline says nothing
   * about why there is nothing to open.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    const ids = new Set<string>();
    for (const item of this.items) {
      const id = item.id.trim();
      if (ids.has(id)) return 'error';
      ids.add(id);
    }
    return kind === 'ready' && this.items.length === 0 ? 'empty' : kind;
  }

  /**
   * The ids actually rendered as open.
   *
   * Two disagreements are settled here, and both are ordinary rather than
   * exotic. An id in `open` that names no item is dropped — otherwise a host
   * swapping the set leaves a phantom behind that nothing can close. And when
   * `multiple` is false, the FIRST surviving id wins: a single-open accordion
   * handed two ids has to pick one, and picking the first is a rule a caller
   * can predict, where "whichever the loop reaches last" is not.
   */
  private get openIds(): readonly string[] {
    const ids = this.open.filter((id) => this.items.some((item) => item.id === id));
    return this.multiple ? ids : ids.slice(0, 1);
  }

  private toggle(item: AccordionItem): void {
    const wasOpen = this.openIds.includes(item.id);
    const next = wasOpen
      ? this.openIds.filter((id) => id !== item.id)
      : this.multiple
        ? [...this.openIds, item.id]
        : [item.id];

    // Set locally as well as reporting. A host that echoes the event back is
    // the common case, but one that does not should still get a control that
    // opens when pressed rather than one that appears broken until a round
    // trip completes.
    this.open = next;
    this.dispatchEvent(
      new CustomEvent('aui-accordion-toggled', {
        detail: { id: item.id, open: !wasOpen },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private renderItem(item: AccordionItem, index: number, open: boolean): TemplateResult {
    // Index-derived DOM ids, never `item.id`: an id arriving with a space in
    // it would make `aria-controls` and `aria-labelledby` multi-IDREF lists
    // that resolve to nothing at all.
    const triggerId = `trigger-${index}`;
    const panelId = `panel-${index}`;
    return html`
      <div class="item" part="item" data-open=${open ? 'true' : 'false'}>
        <h3 class="heading">
          <button
            type="button"
            class="trigger"
            part="trigger"
            id=${triggerId}
            aria-expanded=${open ? 'true' : 'false'}
            aria-controls=${panelId}
            @click=${() => this.toggle(item)}
          >
            <span class="marker" aria-hidden="true"></span>
            <span class="trigger-text">${item.heading}</span>
          </button>
        </h3>
        <div
          class="panel"
          part="panel"
          id=${panelId}
          role="region"
          aria-labelledby=${triggerId}
          ?hidden=${!open}
        >
          ${item.detail ? html`<p class="detail">${item.detail}</p>` : nothing}
        </div>
      </div>
    `;
  }

  /**
   * Three closed headings, stacked as the sections will be. Its size is not
   * stated anywhere: `reservesReadyBox` lays it over the real list, so the
   * three lines fill the column's own height at every size and every
   * `--aui-density` — the panels have no height of their own to reserve
   * until somebody presses a heading.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-line"></span
      ><span class="sk-line"></span>`;
  }

  /**
   * The two arrival states keep the list's box (the reserved-size contract,
   * `docs/components/states.md`): sections that have already arrived stay on
   * screen, open and readable, while `streaming`'s live indicator sits over
   * them rather than pushing them down, and `loading` fills the same box
   * with the silhouette instead of a whole line taller than the resting list.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * The headings are reference material a person is reading, not a control
   * whose value could mislead: a dropped connection makes the set possibly
   * incomplete, which the stale marker says, and hiding what is already here
   * would answer that by making the whole topic disappear.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const openIds = this.openIds;
    return html`
      <div class="root" part="root">
        ${this.items.map((item, index) => this.renderItem(item, index, openIds.includes(item.id)))}
      </div>
    `;
  }
}

export const AccordionEntry = defineComponent({
  name: 'Accordion',
  tagName: 'aui-accordion',
  description:
    'Put long detail behind headings a person opens only when they want it, so a summary ' +
    'stays readable and the depth is still one press away. Use it for reference material — ' +
    'what a permission covers, where files are kept, how something was decided — never for ' +
    'a step someone has to complete, which must not be hidden behind a heading. Set ' +
    'multiple when sections are worth comparing side by side; leave it off when reading one ' +
    'at a time is the point.',
  props: z.object({
    items: z
      .array(itemSchema)
      .describe('The sections to offer, in the order they should be read. ids must be unique.'),
    open: z
      .array(z.string())
      .describe(
        'The ids of the sections currently open. Ids naming no section are ignored; when ' +
          'multiple is false only the first is used.',
      ),
    multiple: z
      .boolean()
      .optional()
      .describe('Let more than one section stand open at once. Defaults to one at a time.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the sections can be shown.'),
  }),
  elementProperties: [
    { name: 'items', kind: 'json' },
    { name: 'open', kind: 'json' },
    { name: 'multiple', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Toggled: {
      browserName: 'aui-accordion-toggled',
      description: 'Report that a person opened or shut a section.',
      detail: z.object({
        id: z.string().describe('The id of the section that was pressed.'),
        open: z.boolean().describe('Whether that section is now open.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'item', 'trigger', 'panel', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      items: [
        {
          id: 'reach',
          heading: 'What this workspace can see',
          detail:
            'The files and mailboxes you connected, and nothing outside them. Each source is ' +
            'listed on the sources page with the day it was added.',
        },
        {
          id: 'storage',
          heading: 'Where your documents live',
          detail:
            'In your own Microsoft 365 tenant. Documents are read where they sit; no copy is ' +
            'kept anywhere else.',
        },
        {
          id: 'review',
          heading: 'How access is reviewed',
          detail:
            'Every source can be disconnected from the same page it was added on, and doing ' +
            'so takes effect on the next request.',
        },
      ],
      open: ['storage'],
      multiple: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-accordion
      .items=${(props.items as AccordionItem[]) ?? []}
      .open=${(props.open as string[]) ?? []}
      .multiple=${props.multiple === true}
      state=${String(props.state ?? 'ready')}
      @aui-accordion-toggled=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-accordion>
  `,
});

registerComponent(AccordionEntry);
