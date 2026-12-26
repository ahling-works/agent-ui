import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { ignoreHeldPress } from '../../keyboard-navigation.js';
import { RequestedFocus, renderSteadyContent } from '../../steady-surface.js';
import styles from './relationship-map.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the links' },
  streaming: {
    title: 'Links are still arriving',
    detail: 'The links already shown are complete.',
  },
  empty: {
    title: 'No records to map',
    detail: 'Links appear here once there is a record to look at.',
    action: 'Choose a record',
  },
  error: {
    title: 'Could not show these links',
    detail: 'The record in the middle is not in the list, an id is used twice, or a link is incomplete.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the links as last received',
    detail: 'The connection dropped. Another record may not open until it returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Links between records' },
} as const satisfies SurfaceStateCopy;

export const RELATIONSHIP_MAP_LIMITS = Object.freeze({
  label: 160,
  id: 128,
  title: 200,
  kindLabel: 64,
  summary: 400,
  linkLabel: 80,
  records: 500,
  links: 1_000,
  /** Neighbours drawn on one side before the rest wait behind "Show all". */
  shownPerSide: 6,
});

export const RELATIONSHIP_MAP_VIEWS = ['map', 'list'] as const;
export type RelationshipMapView = (typeof RELATIONSHIP_MAP_VIEWS)[number];

const LIMITS = RELATIONSHIP_MAP_LIMITS;
const requiredText = (max: number) => limitedText().trim().min(1).max(max);

const recordSchema = z.object({
  id: requiredText(LIMITS.id).describe('Stable identity of the record, unique in the list.'),
  title: requiredText(LIMITS.title).describe('What the record is called.'),
  kindLabel: limitedText().max(LIMITS.kindLabel).optional().describe('What kind of record it is, such as "Supplier".'),
  summary: limitedText().max(LIMITS.summary).optional().describe('One or two sentences, shown when the record is in the middle.'),
});

const linkSchema = z.object({
  fromId: requiredText(LIMITS.id).describe('Id of the record the link starts at.'),
  toId: requiredText(LIMITS.id).describe('Id of the record the link points to.'),
  label: requiredText(LIMITS.linkLabel).describe('What the link means, read from start to end, such as "supplies" or "depends on".'),
});

/** One record that can sit in the middle or beside it. */
export type RelationshipMapRecord = z.infer<typeof recordSchema>;
/** One typed link, read as "start label end". */
export type RelationshipMapLink = z.infer<typeof linkSchema>;

/** Which record a person asked to put in the middle. */
export type RelationshipMapCenterDetail = { readonly id: string };
/** Which view a person asked for. */
export type RelationshipMapViewDetail = { readonly view: RelationshipMapView };

type Side = 'incoming' | 'outgoing';
type Neighbour = { readonly id: string; readonly record: RelationshipMapRecord | undefined; readonly labels: string[] };
type Neighbourhood = {
  readonly center: RelationshipMapRecord;
  readonly incoming: readonly Neighbour[];
  readonly outgoing: readonly Neighbour[];
  readonly links: readonly RelationshipMapLink[];
};

const recordsSchema = z.array(recordSchema).max(LIMITS.records);
const linksSchema = z.array(linkSchema).max(LIMITS.links);

function recordIndex(records: unknown): ReadonlyMap<string, RelationshipMapRecord> | undefined {
  if (!recordsSchema.safeParse(records).success) return undefined;
  const list = records as readonly RelationshipMapRecord[];
  const index = new Map(list.map((record) => [record.id, record]));
  return index.size === list.length ? index : undefined;
}

/** The same link sent twice says nothing new, so it is drawn once. */
function distinctLinks(links: unknown): readonly RelationshipMapLink[] | undefined {
  if (!linksSchema.safeParse(links).success) return undefined;
  const seen = new Map<string, RelationshipMapLink>();
  for (const link of links as readonly RelationshipMapLink[]) seen.set(JSON.stringify([link.fromId, link.toId, link.label]), link);
  return [...seen.values()];
}

function neighbourhood(
  center: RelationshipMapRecord,
  records: ReadonlyMap<string, RelationshipMapRecord>,
  links: readonly RelationshipMapLink[],
): Neighbourhood {
  const sides = { incoming: new Map<string, Neighbour>(), outgoing: new Map<string, Neighbour>() };
  const touching = links.filter((link) => link.fromId === center.id || link.toId === center.id);
  const add = (side: Side, id: string, label: string) => {
    const known = sides[side].get(id);
    if (known) known.labels.push(label);
    else sides[side].set(id, { id, record: records.get(id), labels: [label] });
  };
  for (const link of touching) {
    if (link.fromId === center.id) add('outgoing', link.toId, link.label);
    else add('incoming', link.fromId, link.label);
  }
  return { center, incoming: [...sides.incoming.values()], outgoing: [...sides.outgoing.values()], links: touching };
}

/**
 * One record and its direct links, in both directions.
 *
 * The map draws one step only. Pressing a neighbour asks the host to put it in
 * the middle, so a person walks a large graph a step at a time and never meets
 * a tangle of crossing lines. The list view says the same links as sentences.
 */
@customElement('aui-relationship-map')
export class RelationshipMap extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;

  /** Accessible name of the map. */
  @property({ type: String }) accessor label = '';

  /** Id of the record in the middle. */
  @property({ type: String, attribute: 'center-id' }) accessor centerId = '';

  /** The records the links can name. */
  @property({ type: Array }) accessor records: readonly RelationshipMapRecord[] = [];

  /** The typed links between records. */
  @property({ type: Array }) accessor links: readonly RelationshipMapLink[] = [];

  /** Whether the links are drawn as a map or read as a list. */
  @property({ type: String }) accessor view: RelationshipMapView = 'map';

  @state() private accessor expanded: ReadonlySet<Side> = new Set();
  @state() private accessor announcement = '';

  private index: ReadonlyMap<string, RelationshipMapRecord> | undefined = new Map();
  private distinct: readonly RelationshipMapLink[] | undefined = [];
  private near: Neighbourhood | undefined;
  private shownCenter: string | undefined;
  /** The first neighbour "Show all" is about to reveal, which takes focus from the button that leaves. */
  private revealing: { readonly side: Side; readonly id: string } | undefined;
  private readonly focusing = new RequestedFocus(this);

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (typeof this.label !== 'string' || this.label.trim() === '' || !this.index || !this.distinct) return 'error';
    if (!RELATIONSHIP_MAP_VIEWS.includes(this.view)) return 'error';
    if (supplied === 'loading' || supplied === 'empty') return supplied;
    if (this.index.size === 0) return supplied === 'ready' ? 'empty' : supplied;
    // While the records arrive, the middle one may not be among them yet.
    return this.near || supplied === 'streaming' ? supplied : 'error';
  }

  protected override renderStateView(kind: SurfaceState): TemplateResult {
    if (kind === 'empty' || kind === 'error') return super.renderStateView(kind);
    return renderSteadyContent(kind, this.renderReady(), () => this.renderStateBlock(kind));
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('records')) this.index = recordIndex(this.records);
    if (changed.has('links')) this.distinct = distinctLinks(this.links);
    const center = this.index?.get(this.centerId);
    if (changed.has('records') || changed.has('links') || changed.has('centerId')) {
      this.near = center && this.index && this.distinct ? neighbourhood(center, this.index, this.distinct) : undefined;
    }
    // While loading the map is hidden and so is what it says.
    if (!center || center.id === this.shownCenter || this.state === 'loading') return;
    // The first record is what the person arrived at, not a change to report.
    if (this.shownCenter !== undefined) this.announcement = this.describeCenter(getLocaleContext(this));
    this.shownCenter = center.id;
    this.expanded = new Set();
  }

  protected override update(changed: PropertyValues<this>): void {
    this.focusing.commit(() => super.update(changed));
  }

  protected override updated(): void {
    const revealed = this.revealing;
    this.revealing = undefined;
    if (this.focusing.answers(this.shownCenter)) this.centerHeading()?.focus();
    else if (this.focusing.lost) {
      const next = revealed ? this.neighbourButton(revealed.side, revealed.id) : null;
      (next ?? this.centerHeading())?.focus();
    }
  }

  private centerHeading(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('.center-title') ?? this.renderRoot.querySelector<HTMLElement>('.root');
  }

  private neighbourButton(side: Side, id: string): HTMLElement | null {
    return [...this.renderRoot.querySelectorAll<HTMLElement>(`.${side} button.record`)].find((button) => button.dataset.recordId === id) ?? null;
  }

  private emit(name: string, detail: RelationshipMapCenterDetail | RelationshipMapViewDetail): void {
    this.dispatchEvent(new CustomEvent(`aui-relationship-map-${name}`, { detail, bubbles: true, composed: true }));
  }

  private requestCenter(id: string, event: Event): void {
    this.focusing.ask(id, event.currentTarget);
    this.emit('center-requested', { id });
  }

  private message(context: LocaleContext, id: string, fallback: string, values?: Record<string, string | number>): string {
    return formatMessage(context, `relationshipMap.${id}`, fallback, values);
  }

  private describeCenter(context: LocaleContext): string {
    // Its links may still be on their way, so their number is not said.
    return this.near ? this.message(context, 'centerChanged', '{title} is in the middle.', { title: this.near.center.title }) : '';
  }

  private renderRecord(record: RelationshipMapRecord | undefined, id: string, context: LocaleContext): TemplateResult {
    if (record && record.id === this.near?.center.id) {
      return html`<span class="record self" part="record"><span class="record-title" dir="auto">${record.title}</span></span>`;
    }
    if (!record) {
      return html`<span class="record missing" part="record" data-missing>
        <span class="record-title" dir="auto">${id}</span>
        <span class="kind">${this.message(context, 'missing', 'Record not available')}</span>
      </span>`;
    }
    return html`<button
      class="record"
      part="record"
      type="button"
      data-record-id=${record.id}
      @click=${(event: Event) => this.requestCenter(record.id, event)}
    >
      <span class="record-title" dir="auto">${record.title}</span>
      ${record.kindLabel?.trim() ? html`<span class="kind" dir="auto">${record.kindLabel}</span>` : nothing}
    </button>`;
  }

  private renderSide(side: Side, neighbours: readonly Neighbour[], context: LocaleContext): TemplateResult {
    const open = this.expanded.has(side) || neighbours.length <= LIMITS.shownPerSide;
    const shown = open ? neighbours : neighbours.slice(0, LIMITS.shownPerSide);
    const heading = side === 'incoming'
      ? this.message(context, 'incoming', 'Points to this')
      : this.message(context, 'outgoing', 'This points to');
    return html`<div class="side ${side}" part="side" data-side=${side} ?data-empty=${neighbours.length === 0}>
      <strong class="side-title" id=${`${side}-title`}>${heading} <span class="count">${neighbours.length}</span></strong>
      ${neighbours.length === 0
        ? html`<p class="none">${this.message(context, 'none', 'No links')}</p>`
        : html`<ul class="neighbours" role="list" aria-labelledby=${`${side}-title`}>
            ${repeat(shown, (neighbour) => neighbour.id, (neighbour) => html`<li class="neighbour" part="neighbour">
              <span class="link-labels" part="link-label" dir="auto">${neighbour.labels.join(', ')}</span>
              ${this.renderRecord(neighbour.record, neighbour.id, context)}
            </li>`)}
          </ul>`}
      ${open
        ? nothing
        : html`<button class="more" part="more" type="button" @click=${() => {
            this.revealing = { side, id: neighbours[LIMITS.shownPerSide]!.id };
            this.expanded = new Set([...this.expanded, side]);
          }}>${this.message(context, 'showAll', 'Show all {count}', { count: neighbours.length })}<span class="visually-hidden">: ${heading}</span></button>`}
    </div>`;
  }

  private renderCenter(near: Neighbourhood): TemplateResult {
    const { center } = near;
    return html`<div class="center" part="center">
      ${center.kindLabel?.trim() ? html`<span class="kind" dir="auto">${center.kindLabel}</span>` : nothing}
      <strong class="center-title" part="center-title" tabindex="-1" dir="auto">${center.title}</strong>
      ${center.summary?.trim() ? html`<p class="summary" part="summary" dir="auto">${center.summary}</p>` : nothing}
    </div>`;
  }

  private renderMap(near: Neighbourhood, context: LocaleContext): TemplateResult {
    return html`<div class="map" part="map">
      ${this.renderCenter(near)}
      ${this.renderSide('incoming', near.incoming, context)}
      ${this.renderSide('outgoing', near.outgoing, context)}
    </div>`;
  }

  /** Each link as a sentence, in the order the host sent them. */
  private renderList(near: Neighbourhood, context: LocaleContext): TemplateResult {
    const link = (entry: RelationshipMapLink) => html`<li class="sentence" part="sentence">
      ${this.renderRecord(this.index?.get(entry.fromId), entry.fromId, context)}
      <span class="link-labels" part="link-label" dir="auto">${entry.label}</span>
      ${this.renderRecord(this.index?.get(entry.toId), entry.toId, context)}
    </li>`;
    return html`<div class="list" part="list">
      ${this.renderCenter(near)}
      ${near.links.length === 0
        ? html`<p class="none">${this.message(context, 'none', 'No links')}</p>`
        : html`<ul class="sentences" role="list" aria-label=${this.message(context, 'listLabel', 'Links of {title}', { title: near.center.title })}>
            ${repeat(near.links, (entry) => JSON.stringify([entry.fromId, entry.toId, entry.label]), link)}
          </ul>`}
    </div>`;
  }

  private renderViews(context: LocaleContext): TemplateResult {
    const choice = (view: RelationshipMapView, text: string) => html`<button
      class="view"
      part="view"
      type="button"
      data-view=${view}
      aria-pressed=${String(this.view === view)}
      @click=${() => {
        if (this.view !== view) this.emit('view-requested', { view });
      }}
    >${text}</button>`;
    return html`<div class="views" role="group" aria-label=${this.message(context, 'views', 'View')}>
      ${choice('map', this.message(context, 'map', 'Map'))}${choice('list', this.message(context, 'list', 'List'))}
    </div>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const near = this.near;
    return html`<section class="root" part="root" tabindex="-1" aria-label=${this.label} @keydown=${ignoreHeldPress} @focusout=${this.focusing.left}>
      <header>
        <strong class="label" part="label" dir="auto">${this.label}</strong>
        ${this.renderViews(context)}
      </header>
      ${near ? (this.view === 'map' ? this.renderMap(near, context) : this.renderList(near, context)) : html`<div class="waiting"></div>`}
      <span class="visually-hidden" aria-live="polite" aria-atomic="true">${this.announcement}</span>
    </section>`;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.focusing.forget();
  }

  /** The middle record between its two sides. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-block"></span><span class="sk-block"></span><span class="sk-block"></span></span>`;
  }
}

export const RelationshipMapEntry = defineComponent({
  name: 'RelationshipMap',
  tagName: 'aui-relationship-map',
  description:
    'Show one record in the middle with its direct links: what points to it on one side and what it points to ' +
    'on the other, each link named by what it means. A person can switch to a plain list that reads every link as ' +
    'a sentence. Pressing a neighbour reports CenterRequested; the map moves when the host sets centerId to that ' +
    'id and sends the links of the new record. Write each link label so that "start title, label, end title" reads as a ' +
    'sentence, such as "Pump house, supplies, North tank". Only links that touch the middle record are drawn, so ' +
    'sending more is harmless. A link to a record that is not in records is shown by its id as not available.',
  whenToUse:
    'Use it when a person needs to see how one record relates to others and move from one to the next, such as a supplier and its parts, or a decision and what depends on it.',
  doNotUse:
    'Do not use it for steps in an order (use ProcessMap), the branches of a conversation (use ConversationMap), or records that sit inside one another (use TreeView).',
  alternatives: ['ProcessMap', 'ConversationMap', 'TreeView'],
  props: z.object({
    label: requiredText(LIMITS.label).describe('Name of the map, such as "Water network links".'),
    centerId: limitedText().max(LIMITS.id).describe('Id of the record in the middle. It must be one of records.'),
    records: recordsSchema.describe('The records the links name, including the one in the middle. Record ids must be unique.'),
    links: linksSchema.describe('Typed links between records.'),
    view: z.enum(RELATIONSHIP_MAP_VIEWS).optional().describe('"map" to draw the two sides, or "list" to read every link as a sentence. Defaults to "map".'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'centerId', kind: 'string' },
    { name: 'records', kind: 'json' },
    { name: 'links', kind: 'json' },
    { name: 'view', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    CenterRequested: {
      browserName: 'aui-relationship-map-center-requested',
      description: 'Report that a person asked to put another record in the middle. Nothing moves until the host sets centerId.',
      detail: z.object({ id: z.string().describe('The id of the record to put in the middle.') }),
    },
    ViewRequested: {
      browserName: 'aui-relationship-map-view-requested',
      description: 'Report that a person asked for the map or the list. The view changes when the host sets view.',
      detail: z.object({ view: z.enum(RELATIONSHIP_MAP_VIEWS).describe('The view asked for.') }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'label', 'view', 'map', 'list', 'center', 'center-title', 'summary', 'side', 'neighbour', 'sentence',
    'link-label', 'record', 'more', 'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Water network links',
      state: 'ready',
      centerId: 'north-tank',
      view: 'map',
      records: [
        { id: 'north-tank', title: 'North tank', kindLabel: 'Storage', summary: 'Holds a day of supply for the upper district.' },
        { id: 'pump-house', title: 'Pump house', kindLabel: 'Pumping' },
        { id: 'reservoir', title: 'Hill reservoir', kindLabel: 'Source' },
        { id: 'upper-main', title: 'Upper main', kindLabel: 'Pipe' },
        { id: 'level-alarm', title: 'Level alarm', kindLabel: 'Sensor' },
        { id: 'hospital', title: 'District hospital', kindLabel: 'Customer' },
        { id: 'school', title: 'Hill school', kindLabel: 'Customer' },
        { id: 'fire-station', title: 'Fire station', kindLabel: 'Customer' },
        { id: 'inspection', title: 'Yearly inspection', kindLabel: 'Task' },
        { id: 'repair-fund', title: 'Repair fund', kindLabel: 'Budget' },
      ],
      links: [
        { fromId: 'pump-house', toId: 'north-tank', label: 'fills' },
        { fromId: 'level-alarm', toId: 'north-tank', label: 'watches' },
        { fromId: 'north-tank', toId: 'upper-main', label: 'supplies' },
        { fromId: 'north-tank', toId: 'hospital', label: 'is the reserve for' },
        { fromId: 'north-tank', toId: 'survey-1987', label: 'was measured in' },
        { fromId: 'north-tank', toId: 'school', label: 'supplies' },
        { fromId: 'north-tank', toId: 'fire-station', label: 'supplies' },
        { fromId: 'north-tank', toId: 'inspection', label: 'is due for' },
        { fromId: 'north-tank', toId: 'repair-fund', label: 'draws on' },
        { fromId: 'reservoir', toId: 'pump-house', label: 'feeds' },
      ],
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-relationship-map
      label=${String(props.label ?? '')}
      center-id=${String(props.centerId ?? '')}
      .records=${(props.records as RelationshipMapRecord[]) ?? []}
      .links=${(props.links as RelationshipMapLink[]) ?? []}
      view=${String(props.view ?? 'map')}
      state=${String(props.state ?? 'ready')}
      @aui-relationship-map-center-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-relationship-map-view-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-relationship-map>
  `,
});

registerComponent(RelationshipMapEntry);
