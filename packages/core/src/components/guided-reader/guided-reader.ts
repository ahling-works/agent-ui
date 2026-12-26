import { css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { html, type StaticValue } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import '@ahling_dev/agent-ui-core/components/markdown';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { DEFAULT_HEADING_LEVEL, HEADING_LEVELS, headingTag, type HeadingLevel } from '../../heading-level.js';
import { formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { ignoreHeldPress } from '../../keyboard-navigation.js';
import { RequestedFocus, renderSteadyContent } from '../../steady-surface.js';
import styles from './guided-reader.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the stops' },
  streaming: {
    title: 'More of this guide is arriving',
    detail: 'The stops already listed can be read now.',
  },
  empty: {
    title: 'This guide has no stops yet',
    detail: 'Stops appear here in the order they are read.',
    action: 'Add a stop',
  },
  error: {
    title: 'Could not show this guide',
    detail: 'A stop has no id or title, an id is used twice, or the current stop is not in the list.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the guide as last received',
    detail: 'The connection dropped. Another stop may not open until it returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Guide' },
} as const satisfies SurfaceStateCopy;

export const GUIDED_READER_LIMITS = Object.freeze({
  label: 160,
  stops: 60,
  id: 128,
  title: 200,
  eyebrow: 80,
  body: 20_000,
  lockedReason: 200,
});

export const GUIDED_READER_VIAS = ['previous', 'next', 'list'] as const;
export type GuidedReaderVia = (typeof GUIDED_READER_VIAS)[number];

const LIMITS = GUIDED_READER_LIMITS;
const requiredText = (max: number) => limitedText().trim().min(1).max(max);

const stopSchema = z.object({
  id: requiredText(LIMITS.id).describe('Stable identity of the stop, unique in the guide.'),
  title: requiredText(LIMITS.title).describe('Name of the stop, used in the list and as its heading.'),
  eyebrow: limitedText().max(LIMITS.eyebrow).optional().describe('A few words above the heading, such as a place, a time or a part name.'),
  body: limitedText().max(LIMITS.body).optional().describe('What there is to read at this stop, in Markdown. Raw HTML is shown as text and images are not loaded.'),
  read: z.boolean().optional().describe('Set true once the reader has finished this stop.'),
  locked: z.boolean().optional().describe('Set true while the stop cannot be opened yet. It stays in the list.'),
  lockedReason: limitedText().max(LIMITS.lockedReason).optional().describe('Why the stop is locked and what opens it, in one sentence.'),
});

/** One named stop in the guide. */
export type GuidedReaderStop = z.infer<typeof stopSchema>;

/** Which stop a reader asked for, and which control they used. */
export type GuidedReaderStopDetail = { readonly id: string; readonly via: GuidedReaderVia };

const stopsSchema = z.array(stopSchema).max(LIMITS.stops);

function validStops(stops: unknown): readonly GuidedReaderStop[] | undefined {
  if (!stopsSchema.safeParse(stops).success) return undefined;
  const list = stops as readonly GuidedReaderStop[];
  return new Set(list.map((stop) => stop.id)).size === list.length ? list : undefined;
}

/**
 * An ordered set of stops, read one at a time.
 *
 * The stop's words travel as Markdown in the same prop as its name, not in a
 * slot. One prop change then replaces the heading and the text together, so
 * the heading a reader is moved to can never sit above the last stop's text.
 */
@customElement('aui-guided-reader')
export class GuidedReader extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;

  /** Accessible name of the guide. */
  @property({ type: String }) accessor label = '';

  /** The stops, in reading order. */
  @property({ type: Array }) accessor stops: readonly GuidedReaderStop[] = [];

  /** Id of the stop being read. Empty means the first one. */
  @property({ type: String, attribute: 'current-id' }) accessor currentId = '';

  /** The heading level of the stop's title. */
  @property({ type: String, attribute: 'heading-level' }) accessor headingLevel: HeadingLevel = DEFAULT_HEADING_LEVEL;

  @state() private accessor announcement = '';

  private valid: readonly GuidedReaderStop[] | undefined = [];
  private shownId: string | undefined;
  private stopChanged = false;
  private readonly focusing = new RequestedFocus(this);

  private get index(): number {
    const stops = this.valid ?? [];
    return this.currentId === '' ? Math.min(0, stops.length - 1) : stops.findIndex((stop) => stop.id === this.currentId);
  }

  private get current(): GuidedReaderStop | undefined {
    return this.valid?.[this.index];
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.label !== 'string' || this.label.trim() === '' || !this.valid) return 'error';
    if (supplied === 'loading' || supplied === 'empty') return supplied;
    if (this.valid.length === 0) return supplied === 'ready' ? 'empty' : supplied;
    // While the stops arrive, the one being read may not be among them yet.
    return this.current || supplied === 'streaming' ? supplied : 'error';
  }

  protected override renderStateView(kind: SurfaceState): TemplateResult {
    if (kind === 'empty' || kind === 'error') return super.renderStateView(kind);
    return renderSteadyContent(kind, this.renderReady(), () => this.renderStateBlock(kind));
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('stops')) this.valid = validStops(this.stops);
    const stop = this.current;
    this.stopChanged = false;
    if (!stop || stop.id === this.shownId) return;
    // The first stop is what the reader arrived at, not a change to report.
    if (this.shownId !== undefined) {
      this.stopChanged = true;
      this.announcement = `${this.position(getLocaleContext(this))}: ${stop.title}`;
    }
    this.shownId = stop.id;
  }

  protected override update(changed: PropertyValues<this>): void {
    this.focusing.commit(() => super.update(changed));
  }

  protected override updated(): void {
    const changed = this.stopChanged;
    this.stopChanged = false;
    if (changed) this.showInList();
    if (this.focusing.answers(this.shownId)) {
      // The reader is now at the top of new text, so the heading is read out by focus alone.
      this.announcement = '';
      this.goToHeading();
    } else if (this.focusing.lost) {
      this.heading?.focus({ preventScroll: true });
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.focusing.forget();
  }

  private get heading(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('.stop-title, .waiting');
  }

  /** A long stop leaves the reader at its foot, so the next one starts from its heading. */
  private goToHeading(): void {
    const heading = this.heading;
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'nearest' });
  }

  /** Scroll the list alone. `scrollIntoView` would drag the page along with it. */
  private showInList(): void {
    const list = this.renderRoot.querySelector<HTMLElement>('.stops');
    const item = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !item) return;
    const box = list.getBoundingClientRect();
    const row = item.getBoundingClientRect();
    if (row.top < box.top) list.scrollTop -= box.top - row.top;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
  }

  private request(stop: GuidedReaderStop | undefined, via: GuidedReaderVia, event: Event): void {
    if (!stop || stop.locked || stop.id === this.current?.id) return;
    this.focusing.ask(stop.id, event.currentTarget);
    const detail: GuidedReaderStopDetail = { id: stop.id, via };
    this.dispatchEvent(new CustomEvent('aui-guided-reader-stop-requested', { detail, bubbles: true, composed: true }));
  }

  private message(context: LocaleContext, id: string, fallback: string, values?: Record<string, string | number>): string {
    return formatMessage(context, `guidedReader.${id}`, fallback, values);
  }

  private position(context: LocaleContext): string {
    return this.message(context, 'position', 'Stop {position} of {total}', { position: this.index + 1, total: this.valid?.length ?? 0 });
  }

  private lockedReason(stop: GuidedReaderStop, context: LocaleContext): string {
    return stop.lockedReason?.trim() || this.message(context, 'locked', 'Not open yet');
  }

  private renderListItem(stop: GuidedReaderStop, index: number, context: LocaleContext): TemplateResult {
    const isCurrent = stop.id === this.current?.id;
    const note = stop.locked && !isCurrent
      ? this.lockedReason(stop, context)
      : stop.read && !isCurrent
        ? this.message(context, 'read', 'Read')
        : '';
    return html`<li>
      <button
        class="stop"
        part="stop"
        type="button"
        data-stop-id=${stop.id}
        aria-current=${isCurrent ? 'step' : nothing}
        aria-disabled=${stop.locked && !isCurrent ? 'true' : nothing}
        @click=${(event: Event) => this.request(stop, 'list', event)}
      >
        <span class="number">${index + 1}</span>
        <span class="stop-text">
          <span class="stop-name" dir="auto">${stop.title}</span>
          ${note ? html`<span class="stop-note" dir="auto">${note}</span>` : nothing}
        </span>
      </button>
    </li>` as TemplateResult;
  }

  /** Previous and Next keep their place at either end: a disabled button would drop focus on the page. */
  private renderStep(via: 'previous' | 'next', context: LocaleContext): TemplateResult {
    const stop = this.valid?.[this.index + (via === 'next' ? 1 : -1)];
    const label = via === 'next' ? this.message(context, 'next', 'Next') : this.message(context, 'previous', 'Previous');
    return html`<button
      class="step ${via}"
      part="step"
      type="button"
      data-step=${via}
      aria-disabled=${stop && !stop.locked ? nothing : 'true'}
      @click=${(event: Event) => this.request(stop, via, event)}
    >
      <span class="step-label">${label}</span>
      ${stop
        ? html`<span class="step-title" dir="auto">${stop.title}</span>
            ${stop.locked ? html`<span class="step-note" dir="auto">${this.lockedReason(stop, context)}</span>` : nothing}`
        : html`<span class="step-title">${via === 'next'
            ? this.message(context, 'atEnd', 'This is the last stop')
            : this.message(context, 'atStart', 'This is the first stop')}</span>`}
    </button>` as TemplateResult;
  }

  private renderStop(stop: GuidedReaderStop, context: LocaleContext): TemplateResult {
    const tag: StaticValue = headingTag(this.headingLevel);
    const bodyLevel = HEADING_LEVELS[Math.min(HEADING_LEVELS.indexOf(this.headingLevel) + 1 || 2, HEADING_LEVELS.length - 1)];
    return html`<article class="page" part="page" aria-labelledby="stop-title">
      <p class="position" part="position">${this.position(context)}</p>
      ${stop.eyebrow?.trim() ? html`<p class="eyebrow" part="eyebrow" dir="auto">${stop.eyebrow}</p>` : nothing}
      <${tag} class="stop-title" part="stop-title" id="stop-title" tabindex="-1" dir="auto">${stop.title}</${tag}>
      ${stop.body?.trim()
        ? html`<aui-markdown class="body" part="body" .text=${stop.body} heading-level=${bodyLevel}></aui-markdown>`
        : html`<p class="body none">${this.message(context, 'noBody', 'Nothing is written for this stop yet.')}</p>`}
      <div class="steps">${this.renderStep('previous', context)}${this.renderStep('next', context)}</div>
    </article>` as TemplateResult;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const stop = this.current;
    return html`<section class="root" part="root" aria-label=${this.label} @keydown=${ignoreHeldPress} @focusout=${this.focusing.left}>
      <nav class="contents" part="contents" aria-label=${this.message(context, 'contents', 'Stops in {label}', { label: this.label })}>
        <strong class="label" part="label" dir="auto">${this.label}</strong>
        <ol class="stops" part="stops" role="list">
          ${repeat(this.valid ?? [], (entry) => entry.id, (entry, index) => this.renderListItem(entry, index, context))}
        </ol>
      </nav>
      ${stop ? this.renderStop(stop, context) : html`<div class="page waiting" tabindex="-1"></div>`}
      <span class="visually-hidden" aria-live="polite" aria-atomic="true">${this.announcement}</span>
    </section>` as TemplateResult;
  }

  /** The list of stops beside the text of one. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-block"></span><span class="sk-block"></span></span><span class="sk-line"></span>` as TemplateResult;
  }
}

export const GuidedReaderEntry = defineComponent({
  name: 'GuidedReader',
  tagName: 'aui-guided-reader',
  description:
    'Lead a person through an ordered set of named stops, one at a time, with the list of stops, Previous and ' +
    'Next, and "Stop 2 of 5". Pressing a stop reports StopRequested; the page turns when the host sets currentId, ' +
    'and focus then moves to the new heading only if the reader asked for it and has not gone elsewhere. Write ' +
    'each stop\'s text as Markdown in body, starting below its title, which the reader shows as the heading. ' +
    'Set locked with a lockedReason for a stop that cannot be opened yet: it stays listed, and Next does not ' +
    'jump over it. Send the body of at least the current stop; the others may arrive later.',
  whenToUse:
    'Use it when text is meant to be read in order and in parts, such as an onboarding guide, a walk through a report, or a lesson.',
  doNotUse:
    'Do not use it to show how far a process has come (use Stepper), to switch between views in any order (use Tabs), or for one piece of text (use Markdown).',
  alternatives: ['Stepper', 'Tabs', 'Markdown', 'Pagination'],
  props: z.object({
    label: requiredText(LIMITS.label).describe('Name of the guide, such as "Your first week".'),
    stops: stopsSchema.describe('The stops in reading order. Stop ids must be unique.'),
    currentId: limitedText().max(LIMITS.id).optional().describe('Id of the stop being read. Leave it empty for the first one.'),
    headingLevel: z.enum(HEADING_LEVELS).optional().describe('Heading level of the stop title, so it fits the outline of the page. Headings in body start one level below. Defaults to "h2".'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'stops', kind: 'json' },
    { name: 'currentId', kind: 'string' },
    { name: 'headingLevel', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    StopRequested: {
      browserName: 'aui-guided-reader-stop-requested',
      description: 'Report that a reader asked for another stop. The page does not turn until the host sets currentId.',
      detail: z.object({
        id: z.string().describe('The id of the stop to open.'),
        via: z.enum(GUIDED_READER_VIAS).describe('The control the reader used: "previous", "next" or the "list".'),
      }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'contents', 'label', 'stops', 'stop', 'page', 'position', 'eyebrow', 'stop-title', 'body', 'step',
    'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Opening the bakery',
      state: 'ready',
      currentId: 'ovens',
      stops: [
        { id: 'arrive', title: 'Arrive and unlock', read: true, body: 'Come in by the side door.' },
        {
          id: 'ovens', title: 'Light the ovens', eyebrow: '4:30 in the morning',
          body: 'The deck ovens need **fifty minutes** to reach heat, so light them before anything else.\n\n1. Open the damper fully.\n2. Set each deck to 240°C.\n3. Write the time on the board.\n\nIf a deck stays cold after ten minutes, leave it off and use the other two.',
        },
        { id: 'shape', title: 'Shape the first batch', body: 'Take the dough from the cold room.' },
        { id: 'counter', title: 'Set the counter', body: 'Put out the baskets.' },
        { id: 'till', title: 'Open the till', locked: true, lockedReason: 'Opens after your till training.' },
      ],
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-guided-reader
      label=${String(props.label ?? '')}
      .stops=${(props.stops as GuidedReaderStop[]) ?? []}
      current-id=${String(props.currentId ?? '')}
      heading-level=${String(props.headingLevel ?? DEFAULT_HEADING_LEVEL)}
      state=${String(props.state ?? 'ready')}
      @aui-guided-reader-stop-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-guided-reader>
  ` as TemplateResult,
});

registerComponent(GuidedReaderEntry);
