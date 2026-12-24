import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { z } from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { isSafeNavigationTarget } from '../../navigation-target.js';
import styles from './radial-map.css?inline';

const STATE_COPY = {
  loading: { title: 'Placing everything on the ring' },
  streaming: { title: 'More points are still arriving', detail: 'The ones already placed are final.' },
  empty: { title: 'Nothing on this ring yet', detail: 'No positions were found to place.', action: 'Look again' },
  error: { title: 'Could not draw this ring', detail: 'A position arrived without a usable angle or name.', action: 'Retry' },
  offline: { title: 'Showing the last positions received', detail: 'The connection dropped, so they may have moved.', action: 'Reconnect' },
  ready: { title: 'Ring' },
} as const satisfies SurfaceStateCopy;

export const MAX_RADIAL_POINTS = 24;
export const MAX_RADIAL_DIVISIONS = 60;
export const RADIAL_DIRECTIONS = ['clockwise', 'counterclockwise'] as const;
export type RadialDirection = (typeof RADIAL_DIRECTIONS)[number];

export type RadialPoint = {
  readonly id: string;
  readonly label: string;
  /** Degrees from `startAngle`, travelling in `direction`. */
  readonly angle: number;
  /** Relative weight, 1 to 3. */
  readonly size?: number;
  /** Artwork that stands in for the dot. When chosen, it travels to the middle. */
  readonly imageSrc?: string;
};
export type RadialHighlight = { readonly from: number; readonly to: number; readonly label?: string };
export type RadialMapSelectedDetail = { readonly id: string };

const CENTER = 180;
const RING = 164;
const TRACK = 116;
/** Closer than this and two 44px targets would overlap, so the later point steps inward. */
const CROWDED = 18;
const LANE = 36;
/** Artwork hangs from the ring itself, so it needs more room and starts further out. */
const ART_CROWDED = 22;
const ART_TRACK = 146;

const round = (value: number): number => Math.round(value * 100) / 100;

const isAngle = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 360;

function isPoint(value: unknown): value is RadialPoint {
  if (typeof value !== 'object' || value === null) return false;
  const point = value as Partial<RadialPoint>;
  if (typeof point.id !== 'string' || point.id.trim() === '') return false;
  if (typeof point.label !== 'string' || point.label.trim() === '') return false;
  if (point.imageSrc !== undefined && (typeof point.imageSrc !== 'string' || !isSafeNavigationTarget(point.imageSrc))) return false;
  return isAngle(point.angle) && (point.size === undefined || [1, 2, 3].includes(point.size));
}

function validPoints(value: unknown): readonly RadialPoint[] | null {
  if (!Array.isArray(value) || value.length > MAX_RADIAL_POINTS || !value.every(isPoint)) return null;
  return new Set(value.map((point) => point.id)).size === value.length ? value : null;
}

const validHighlight = (value: RadialHighlight | null): boolean =>
  value === null || (isAngle(value.from) && isAngle(value.to) && value.from < value.to);

/** How far inward each point sits: 0 on the track, 1 or 2 when its neighbours crowd it. */
function lanesFor(points: readonly RadialPoint[], crowded: number): ReadonlyMap<string, number> {
  const lanes = new Map<string, number>();
  const gap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
  for (const point of [...points].sort((a, b) => a.angle - b.angle)) {
    const taken = points.filter((other) => lanes.has(other.id) && gap(other.angle, point.angle) < crowded).map((other) => lanes.get(other.id));
    lanes.set(point.id, [0, 1, 2].find((lane) => !taken.includes(lane)) ?? 0);
  }
  return lanes;
}

/**
 * Things placed around a cycle, where the angle itself is the information.
 *
 * Selection is host-controlled: pressing a point reports its id and the host
 * answers with a new `selected`. The points are real buttons laid over a
 * decorative drawing, so each one has a name, a focus ring and a 44px target
 * however small its dot is.
 */
@customElement('aui-radial-map')
export class RadialMap extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor label = '';
  @property({ attribute: false }) accessor points: readonly RadialPoint[] = [];
  @property({ type: Number }) accessor divisions = 12;
  @property({ attribute: false }) accessor highlight: RadialHighlight | null = null;
  @property({ type: String, attribute: 'backdrop-src' }) accessor backdropSrc = '';
  @property({ type: String }) accessor selected = '';
  @property({ type: Boolean, reflect: true }) accessor selectable = false;
  @property({ type: Number, attribute: 'start-angle' }) accessor startAngle = 0;
  @property({ type: String }) accessor direction: RadialDirection = 'clockwise';

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    const points = validPoints(this.points);
    if (points === null || !validHighlight(this.highlight)) return 'error';
    return points.length === 0 && this.highlight === null ? 'empty' : 'ready';
  }

  private place(angle: number, radius: number): readonly [number, number] {
    const turn = this.direction === 'counterclockwise' ? -angle : angle;
    const radians = ((this.startAngle + turn) * Math.PI) / 180;
    return [round(CENTER + radius * Math.sin(radians)), round(CENTER - radius * Math.cos(radians))];
  }

  private select(id: string): void {
    const detail: RadialMapSelectedDetail = { id };
    this.dispatchEvent(new CustomEvent('aui-radial-map-selected', { bubbles: true, composed: true, detail }));
  }

  private onKeyDown(event: KeyboardEvent, index: number): void {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = (index + step + this.points.length) % this.points.length;
    const point = this.points.at(next);
    if (point === undefined) return;
    [...this.renderRoot.querySelectorAll<HTMLButtonElement>('button.point')].at(next)?.focus();
    this.select(point.id);
  }

  /** One path for every tick: the drawing stays three elements however many divisions there are. */
  private get tickPath(): string {
    const count = Math.min(MAX_RADIAL_DIVISIONS, Math.max(0, Math.floor(this.divisions)));
    return Array.from({ length: count }, (_, index) => {
      const angle = (index * 360) / count;
      return `M${this.place(angle, RING).join(' ')}L${this.place(angle, RING - 14).join(' ')}`;
    }).join('');
  }

  private get highlightPath(): string {
    if (this.highlight === null) return '';
    const { from, to } = this.highlight;
    const inner = RING - 20;
    const sweep = this.direction === 'counterclockwise' ? 0 : 1;
    const large = to - from > 180 ? 1 : 0;
    const outward = `M${this.place(from, RING).join(' ')}A${RING} ${RING} 0 ${large} ${sweep} ${this.place(to, RING).join(' ')}`;
    return `${outward}L${this.place(to, inner).join(' ')}A${inner} ${inner} 0 ${large} ${1 - sweep} ${this.place(from, inner).join(' ')}Z`;
  }

  private pointStyle(point: RadialPoint, index: number, lane: number): string {
    const art = point.imageSrc !== undefined;
    const [x, y] = art && point.id === this.selected ? [CENTER, CENTER] : this.place(point.angle, (art ? ART_TRACK : TRACK) - lane * LANE);
    return `left:${(x / 3.6).toFixed(2)}%;top:${(y / 3.6).toFixed(2)}%;animation-delay:calc(${index} * var(--aui-dur-fast, 140ms))`;
  }

  /** The point's artwork when it has any, otherwise a dot sized by its weight. */
  private renderMark(point: RadialPoint): TemplateResult {
    const on = point.id === this.selected;
    if (point.imageSrc === undefined) {
      return html`<span class="dot" part=${on ? 'point point-selected' : 'point'} data-size=${point.size ?? 1}></span>`;
    }
    return html`<img class="art" part=${on ? 'art art-selected' : 'art'} src=${point.imageSrc} alt="" draggable="false" />`;
  }

  private renderChoice(point: RadialPoint, index: number, lane: number): TemplateResult {
    const on = point.id === this.selected;
    const stop = on || (index === 0 && !this.points.some(({ id }) => id === this.selected));
    return html`<button type="button" class="point" role="radio" style=${this.pointStyle(point, index, lane)}
      data-on=${on ? '' : nothing} data-art=${point.imageSrc === undefined ? nothing : ''}
      aria-checked=${on ? 'true' : 'false'} aria-label=${point.label} tabindex=${stop ? 0 : -1}
      @click=${() => { this.select(point.id); }}
      @keydown=${(event: KeyboardEvent) => { this.onKeyDown(event, index); }}>${this.renderMark(point)}</button>`;
  }

  private renderPoint(point: RadialPoint, index: number, lane: number): TemplateResult {
    if (this.selectable) return this.renderChoice(point, index, lane);
    return html`<span class="point" role="img" aria-label=${point.label} style=${this.pointStyle(point, index, lane)}
      data-on=${point.id === this.selected ? '' : nothing} data-art=${point.imageSrc === undefined ? nothing : ''}>${this.renderMark(point)}</span>`;
  }

  /** Where the chosen artwork came from, so moving it to the middle never loses its position. */
  private renderSeat(point: RadialPoint | undefined) {
    if (point?.imageSrc === undefined) return nothing;
    const [x, y] = this.place(point.angle, RING);
    return html`<span class="seat" part="seat" style=${`left:${(x / 3.6).toFixed(2)}%;top:${(y / 3.6).toFixed(2)}%`}></span>`;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-circle ring-silhouette"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const points = validPoints(this.points) ?? [];
    const lanes = lanesFor(points, points.some((point) => point.imageSrc !== undefined) ? ART_CROWDED : CROWDED);
    const chosen = points.find((point) => point.id === this.selected);
    const caption = chosen ? (chosen.imageSrc === undefined ? chosen.label : '') : (this.highlight?.label ?? '');
    const backdrop = isSafeNavigationTarget(this.backdropSrc);
    return html`<div class="root" part="root" role=${this.selectable && points.length > 0 ? 'radiogroup' : 'group'} aria-label=${this.label}>
      ${backdrop ? html`<img class="backdrop" part="backdrop" src=${this.backdropSrc} alt="" />` : nothing}
      <svg viewBox="0 0 360 360" aria-hidden="true" data-backed=${backdrop ? '' : nothing}>
        <circle class="ring" part="ring" pathLength="1" cx=${CENTER} cy=${CENTER} r=${RING}></circle>
        <path class="tick" d=${this.tickPath}></path>
        <path class="highlight" part="highlight" d=${this.highlightPath}></path>
      </svg>
      ${this.renderSeat(chosen)}${repeat(points, (point) => point.id, (point, index) => this.renderPoint(point, index, lanes.get(point.id) ?? 0))}
      ${caption ? html`<span class="caption" part="caption">${caption}</span>` : nothing}
    </div>`;
  }
}

export const RadialMapEntry = defineComponent({
  name: 'RadialMap',
  tagName: 'aui-radial-map',
  description:
    'Place named points around a ring when their angle is the information: a sky, a tide, a day, a year. ' +
    'Give every point an id, a label and an angle in degrees, and light at most one span with highlight. ' +
    'Set selectable to let a person press a point; the press reports its id and the host sets selected.',
  whenToUse: 'Show where things stand in a repeating cycle, especially when each one opens more detail.',
  doNotUse:
    'Do not use it to compare amounts, which a ring makes hard to judge; use Chart. Never estimate an angle: ' +
    'the host supplies calculated positions.',
  alternatives: ['Chart', 'Timeline'],
  props: z.object({
    label: z.string().describe('What the ring shows, read aloud as its name.'),
    points: z
      .array(
        z.object({
          id: z.string().describe('Opaque host-owned identity, carried on the selected event.'),
          label: z.string().describe('The name of the point.'),
          angle: z.number().min(0).max(360).describe('Degrees from the start angle, in the chosen direction.'),
          size: z.number().int().min(1).max(3).optional().describe('Relative weight from 1 to 3.'),
          imageSrc: z.string().optional().describe('Artwork shown instead of a dot, supplied by the host. The chosen one moves to the middle.'),
        }),
      )
      .max(MAX_RADIAL_POINTS)
      .describe('Named positions, supplied by the host. At most 24.'),
    divisions: z.number().int().min(0).max(MAX_RADIAL_DIVISIONS).optional().describe('How many equal parts the ring is marked into.'),
    highlight: z
      .object({
        from: z.number().min(0).max(360).describe('Where the lit span starts, in degrees.'),
        to: z.number().min(0).max(360).describe('Where it ends. Must be greater than from.'),
        label: z.string().optional().describe('The name of the lit span, shown in the middle.'),
      })
      .optional()
      .describe('One span of the ring to light.'),
    backdropSrc: z.string().optional().describe('Artwork drawn behind the points instead of the plain ring, supplied by the host.'),
    selected: z.string().optional().describe('The id of the chosen point, owned by the host.'),
    selectable: z.boolean().optional().describe('Whether a person can press a point.'),
    startAngle: z.number().min(0).max(360).optional().describe('Where zero sits, in degrees clockwise from the top.'),
    direction: z.enum(RADIAL_DIRECTIONS).optional().describe('Which way angles grow.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'points', kind: 'json' },
    { name: 'divisions', kind: 'number' },
    { name: 'highlight', kind: 'json' },
    { name: 'backdropSrc', kind: 'string' },
    { name: 'selected', kind: 'string' },
    { name: 'selectable', kind: 'boolean' },
    { name: 'startAngle', kind: 'number' },
    { name: 'direction', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Selected: {
      browserName: 'aui-radial-map-selected',
      description: 'Report which point was pressed. The host decides whether it becomes selected.',
      detail: z.object({ id: z.string().describe('The id of the pressed point.') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'ring', 'highlight', 'point', 'point-selected', 'caption', 'backdrop', 'art', 'art-selected', 'seat', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Tides through one day',
      divisions: 24,
      selectable: true,
      selected: 'high',
      highlight: { from: 100, to: 160, label: 'Rising' },
      points: [
        { id: 'low', label: 'Low tide', angle: 40, size: 1 },
        { id: 'high', label: 'High tide', angle: 132, size: 3 },
        { id: 'slack', label: 'Slack water', angle: 226, size: 2 },
      ],
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-radial-map
      label=${String(props.label ?? '')}
      .points=${(props.points as RadialPoint[] | undefined) ?? []}
      .divisions=${Number(props.divisions ?? 12)}
      .highlight=${(props.highlight as RadialHighlight | undefined) ?? null}
      .backdropSrc=${String(props.backdropSrc ?? '')}
      .selected=${String(props.selected ?? '')}
      ?selectable=${props.selectable === true}
      .startAngle=${Number(props.startAngle ?? 0)}
      .direction=${(props.direction as RadialDirection | undefined) ?? 'clockwise'}
      state=${String(props.state ?? 'ready')}
      @aui-radial-map-selected=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-radial-map>
  `,
});

registerComponent(RadialMapEntry);
