import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import {
  displayModeProp,
  expandableProp,
  expandRequestedEvent,
  renderExpandControl,
  type DisplayMode,
} from '@ahling_dev/agent-ui-core/expandable';
import { expandControlStyles } from '../../expandable-styles.js';
import { imageSource } from '../../image-source.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import styles from './live-frame.css?inline';

const STATE_COPY = {
  loading: { title: 'Connecting to the session' },
  streaming: {
    title: 'The session is starting',
    detail: 'The first frames are still arriving.',
  },
  empty: {
    title: 'No session to show',
    detail: 'Nothing is being driven right now.',
    action: 'Start a session',
  },
  error: {
    title: 'Could not show this session',
    detail: 'The frame address is not one this view accepts, or its details are incomplete.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last frame received',
    detail: 'The connection dropped, so this frame may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Session frame' },
} as const satisfies SurfaceStateCopy;

export const LIVE_FRAME_LIMITS = Object.freeze({
  label: 160,
  frameUrl: 2_048,
  frameAlt: 512,
  capturedAtLabel: 128,
  activity: 512,
  /** Longest edge of a captured frame, in pixels. */
  dimension: 16_384,
  /** Frames per second. */
  frameRate: 1_000,
});

export const LIVE_FRAME_STATUSES = ['live', 'paused', 'ended'] as const;
export const LIVE_FRAME_VARIANTS = ['panel', 'tile'] as const;
export const LIVE_FRAME_CONTROL_STATES = ['agent', 'person', 'none'] as const;

export type LiveFrameStatus = (typeof LIVE_FRAME_STATUSES)[number];
export type LiveFrameVariant = (typeof LIVE_FRAME_VARIANTS)[number];
export type LiveFrameControlState = (typeof LIVE_FRAME_CONTROL_STATES)[number];

const dimension = () => wholeNumber().min(1).max(LIVE_FRAME_LIMITS.dimension);

const pointerSchema = z.object({
  x: z.number().min(0).max(LIVE_FRAME_LIMITS.dimension).describe('Horizontal position in frame pixels, from the left edge.'),
  y: z.number().min(0).max(LIVE_FRAME_LIMITS.dimension).describe('Vertical position in frame pixels, from the top edge.'),
});

/** Where the pointer is, in the captured frame's own pixels. */
export type LiveFramePointer = z.infer<typeof pointerSchema>;

/** What a control request carries: who the person asks to be in control. */
export type LiveFrameControlRequestDetail = { readonly control: 'person' | 'agent' };

/** What a playback request carries: the status the person asks for. */
export type LiveFramePlaybackRequestDetail = { readonly status: 'paused' | 'live' };

/**
 * The host's answer to a remote frame address. Not approving leaves the frame
 * undrawn; nothing is fetched.
 */
export type LiveFrameImageUrlRequest = Readonly<{ url: string; approve(): void }>;

const propsSchema = z.object({
  label: limitedText().trim().min(1).max(LIVE_FRAME_LIMITS.label).describe('Accessible name of the session, such as "Browser session".'),
  frameUrl: limitedText()
    .max(LIVE_FRAME_LIMITS.frameUrl)
    .optional()
    .describe('Address of the latest frame: a relative same-origin path, a blob: object URL the host made from the frame, or a credential-free HTTPS address the host approves. The host replaces it for each new frame.'),
  frameAlt: limitedText().max(LIVE_FRAME_LIMITS.frameAlt).optional().describe('What the frame shows, in a sentence. Required when frameUrl is set.'),
  width: dimension().optional().describe('Width of the captured frame in pixels. Set it with height so the box is reserved before the frame loads.'),
  height: dimension().optional().describe('Height of the captured frame in pixels. Set it with width.'),
  status: z.enum(LIVE_FRAME_STATUSES).describe('Whether the session is live, paused or ended.'),
  capturedAtLabel: limitedText().max(LIVE_FRAME_LIMITS.capturedAtLabel).optional().describe('When the frame was captured, in words, such as "2 seconds ago".'),
  activity: limitedText().max(LIVE_FRAME_LIMITS.activity).optional().describe('What the agent is doing right now, in a short sentence.'),
  frameRate: z.number().min(0).max(LIVE_FRAME_LIMITS.frameRate).optional().describe('Frames per second the session is running at, shown as a whole number. Leave it out when unknown.'),
  pointer: pointerSchema.optional().describe('Where the pointer is, in frame pixels. Needs width and height. A position outside the frame is not drawn.'),
  controlState: z.enum(LIVE_FRAME_CONTROL_STATES).optional().describe('Who is driving: the agent, the person, or nobody. Defaults to "none".'),
  controllable: z.boolean().optional().describe('Whether to offer a button that asks to take over or hand back control. Defaults to false.'),
  pausable: z.boolean().optional().describe('Whether to offer a button that asks to pause or resume the session. Defaults to false.'),
  variant: z.enum(LIVE_FRAME_VARIANTS).optional().describe('panel (default) for one session a person watches or steers; tile for one of several in a grid, with the status on the picture. On a canvas a tile is drawn as a panel.'),
  expandable: expandableProp,
  displayMode: displayModeProp,
  state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Under "offline" the last frame stays visible and is marked stale.'),
});

/**
 * The latest frame of a screen an agent is driving, with honest status.
 *
 * The host owns capture and transport and passes each frame in as a prop. This
 * element never polls, opens a connection or sends input: every button reports
 * a request and changes nothing here.
 */
@customElement('aui-live-frame')
export class LiveFrame extends SurfaceElement {
  static override styles = [stateStyles, expandControlStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;

  @property({ type: String }) accessor label = '';
  @property({ type: String, attribute: 'frame-url' }) accessor frameUrl = '';
  @property({ type: String, attribute: 'frame-alt' }) accessor frameAlt = '';
  @property({ type: Number }) accessor width: number | undefined = undefined;
  @property({ type: Number }) accessor height: number | undefined = undefined;
  @property({ type: String }) accessor status: LiveFrameStatus = 'live';
  @property({ type: String, attribute: 'captured-at-label' }) accessor capturedAtLabel = '';
  @property({ type: String }) accessor activity = '';
  @property({ type: Number, attribute: 'frame-rate' }) accessor frameRate: number | undefined = undefined;
  @property({ attribute: false }) accessor pointer: LiveFramePointer | undefined = undefined;
  @property({ type: String, attribute: 'control-state' }) accessor controlState: LiveFrameControlState = 'none';
  @property({ type: Boolean }) accessor controllable = false;
  @property({ type: Boolean }) accessor pausable = false;
  /** Reflected because the tile's width limit is CSS, and covers the loading box too. */
  @property({ type: String, reflect: true }) accessor variant: LiveFrameVariant = 'panel';
  @property({ type: Boolean }) accessor expandable = false;
  /** Reflected because the reflow on a canvas is CSS. */
  @property({ type: String, attribute: 'display-mode', reflect: true })
  accessor displayMode: DisplayMode = 'inline';

  @state() private accessor announcement = '';
  @state() private accessor failedUrl = '';

  /** The address cleared for the `src` sink, or empty when none is. */
  private approvedUrl = '';

  /** Everything a host can get wrong, checked in one place. */
  private get valid(): boolean {
    const supplied = {
      label: this.label,
      frameUrl: this.frameUrl || undefined,
      frameAlt: this.frameAlt || undefined,
      width: this.width ?? undefined,
      height: this.height ?? undefined,
      status: this.status,
      capturedAtLabel: this.capturedAtLabel || undefined,
      activity: this.activity || undefined,
      frameRate: this.frameRate ?? undefined,
      pointer: this.pointer ?? undefined,
      variant: this.variant,
      controlState: this.controlState,
      state: 'ready',
    };
    if (!propsSchema.safeParse(supplied).success) return false;
    if ((supplied.width === undefined) !== (supplied.height === undefined)) return false;
    if (supplied.pointer && supplied.width === undefined) return false;
    if (!supplied.frameUrl) return true;
    return typeof supplied.frameAlt === 'string' && supplied.frameAlt.trim() !== '' && imageSource(supplied.frameUrl) !== undefined;
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    return this.valid ? supplied : 'error';
  }

  /** A dropped connection is exactly when the last frame is worth keeping. */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /** The frame's box is known before the frame is; the silhouette lies over it. */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('frameUrl')) this.approveFrame();
    // Status and control are the two facts worth interrupting for. A new frame,
    // a new caption or a new timestamp is not: those arrive many times a
    // second, and announcing them would talk over the person.
    if (!this.hasUpdated || this.stateKind === 'error') return;
    const context = getLocaleContext(this);
    const news = [
      changed.has('status') ? this.statusAnnouncement(context) : '',
      changed.has('controlState') ? this.controlAnnouncement(context) : '',
    ].filter(Boolean);
    if (news.length > 0) this.announcement = news.join(' ');
  }

  /** `retries` bounds a listener that answers every request by naming yet another address. */
  private approveFrame(retries = 3): void {
    this.approvedUrl = '';
    this.failedUrl = '';
    const asked = this.frameUrl;
    const source = imageSource(asked);
    if (!source) return;
    if (!source.remote) {
      this.approvedUrl = source.url;
      return;
    }
    let approved = false;
    const detail: LiveFrameImageUrlRequest = Object.freeze({
      url: source.url,
      approve: () => {
        approved = true;
      },
    });
    this.dispatchEvent(
      new CustomEvent<LiveFrameImageUrlRequest>('aui-live-frame-image-url-requested', { detail, bubbles: true, composed: true }),
    );
    // An answer is about the address asked for. A host that moved on while answering is asked again.
    if (this.frameUrl !== asked) {
      if (retries > 0) this.approveFrame(retries - 1);
    } else if (approved) this.approvedUrl = source.url;
  }

  private statusLabel(context: LocaleContext): string {
    if (this.status === 'paused') return formatMessage(context, 'liveFrame.status.paused', 'Paused');
    if (this.status === 'ended') return formatMessage(context, 'liveFrame.status.ended', 'Ended');
    return formatMessage(context, 'liveFrame.status.live', 'Live');
  }

  private statusAnnouncement(context: LocaleContext): string {
    if (this.status === 'paused') return formatMessage(context, 'liveFrame.announce.paused', 'The session is paused.');
    if (this.status === 'ended') return formatMessage(context, 'liveFrame.announce.ended', 'The session has ended.');
    return formatMessage(context, 'liveFrame.announce.live', 'The session is live.');
  }

  private controlLabel(context: LocaleContext): string {
    if (this.controlState === 'agent') return formatMessage(context, 'liveFrame.control.agent', 'Agent in control');
    if (this.controlState === 'person') return formatMessage(context, 'liveFrame.control.person', 'You are in control');
    return '';
  }

  private controlAnnouncement(context: LocaleContext): string {
    if (this.controlState === 'agent') return formatMessage(context, 'liveFrame.announce.agent', 'The agent is in control.');
    if (this.controlState === 'person') return formatMessage(context, 'liveFrame.announce.person', 'You are in control.');
    return formatMessage(context, 'liveFrame.announce.none', 'Nobody is in control.');
  }

  private request(name: string, detail: LiveFrameControlRequestDetail | LiveFramePlaybackRequestDetail): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private renderPointer(): TemplateResult | typeof nothing {
    const { pointer, width, height } = this;
    if (!pointer || !width || !height || pointer.x > width || pointer.y > height) return nothing;
    // Physical offsets on purpose: frame pixels count from the left edge in
    // every writing direction.
    const place = `left: ${(pointer.x / width) * 100}%; top: ${(pointer.y / height) * 100}%`;
    return html`<span class="pointer" part="pointer" aria-hidden="true" style=${place}></span>`;
  }

  private renderFrame(context: LocaleContext, stale: boolean): TemplateResult {
    const { width, height } = this;
    const sized = Boolean(width && height);
    const box = sized ? `aspect-ratio: ${width} / ${height}; max-inline-size: ${width}px` : nothing;
    const drawable = this.approvedUrl !== '' && this.failedUrl !== this.approvedUrl;
    const placeholder = this.frameUrl.trim() === ''
      ? formatMessage(context, 'liveFrame.frame.waiting', 'Waiting for the first frame')
      : formatMessage(context, 'liveFrame.frame.unavailable', 'The latest frame could not be shown.');
    return html`<div class="frame" part="frame" style=${box} ?data-sized=${sized} ?data-stale=${stale}>
      ${drawable
        ? html`<img
            part="image"
            src=${this.approvedUrl}
            alt=${this.frameAlt}
            width=${width ?? nothing}
            height=${height ?? nothing}
            referrerpolicy="no-referrer"
            decoding="async"
            draggable="false"
            @error=${() => {
              this.failedUrl = this.approvedUrl;
            }}
          />`
        : html`<p class="placeholder"><span class="screen" aria-hidden="true"></span>${placeholder}</p>`}
      ${drawable ? this.renderPointer() : nothing}
      ${stale
        ? html`<span class="stale" part="stale">${formatMessage(context, 'liveFrame.frame.stale', 'Stale frame')}</span>`
        : nothing}
    </div>`;
  }

  private renderActions(context: LocaleContext, interactive: boolean): TemplateResult | typeof nothing {
    const ended = this.status === 'ended';
    const control = this.controllable && !ended;
    const playback = this.pausable && !ended;
    if (!control && !playback) return nothing;
    const handBack = this.controlState === 'person';
    const paused = this.status === 'paused';
    return html`<div class="actions" part="actions">
      ${control
        ? html`<button
            class="action"
            part="action"
            type="button"
            data-action="control"
            ?disabled=${!interactive}
            @click=${() => this.request('aui-live-frame-control-requested', { control: handBack ? 'agent' : 'person' })}
          >
            ${handBack
              ? formatMessage(context, 'liveFrame.action.handBack', 'Hand back control')
              : formatMessage(context, 'liveFrame.action.takeOver', 'Take over')}
          </button>`
        : nothing}
      ${playback
        ? html`<button
            class="action"
            part="action"
            type="button"
            data-action="playback"
            ?disabled=${!interactive}
            @click=${() => this.request('aui-live-frame-playback-requested', { status: paused ? 'live' : 'paused' })}
          >
            ${paused
              ? formatMessage(context, 'liveFrame.action.resume', 'Resume')
              : formatMessage(context, 'liveFrame.action.pause', 'Pause')}
          </button>`
        : nothing}
    </div>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    const kind = this.stateKind;
    const stale = kind === 'offline';
    const control = this.controlLabel(context);
    const activity = this.activity.trim();
    const captured = this.capturedAtLabel.trim();
    // On a canvas there is one session and all the room it wants.
    const tile = this.variant === 'tile' && this.displayMode !== 'fullscreen';
    const heading = html`<div class="heading">
      <strong class="label" part="label" dir="auto">${this.label}</strong>
      ${control ? html`<span class="control" part="control">${control}</span>` : nothing}
    </div>`;
    const status = html`<span class="status" part="status" data-status=${this.status}>
      <span class="status-dot" aria-hidden="true"></span>${this.statusLabel(context)}
    </span>`;
    const rate = typeof this.frameRate === 'number'
      ? html`<span class="rate" part="frame-rate" dir="auto">${formatMessage(context, 'liveFrame.frameRate', '{rate} fps', { rate: Math.round(this.frameRate) })}</span>`
      : nothing;
    const expand = renderExpandControl(this, {
      expandable: this.expandable,
      displayMode: this.displayMode,
      surface: this.label,
      localeKey: 'liveFrame',
      tagBase: 'live-frame',
    });
    const stage = html`<div class="stage" part="stage">${this.renderFrame(context, stale)}</div>`;
    const actions = this.renderActions(context, kind === 'ready');
    const caption = html`<div class="caption-text">
      ${activity ? html`<span class="activity" part="activity" dir="auto">${activity}</span>` : nothing}
      ${captured ? html`<span class="captured" part="captured" dir="auto">${captured}</span>` : nothing}
    </div>`;
    const body = tile
      ? html`${stage}${status}
          <header>${heading}${rate}${expand}</header>
          <footer>${caption}${actions}</footer>`
      : html`<header>${heading}${rate}${status}${expand}</header>
          ${stage}
          <footer>
            <div class="caption">
              <span class="activity-dot" data-status=${this.status} aria-hidden="true"></span>${caption}
            </div>
            ${actions}
          </footer>`;
    return html`<section class="root" part="root" aria-label=${this.label} data-variant=${tile ? 'tile' : 'panel'}>
      ${body}
      <p class="visually-hidden" part="announcer" aria-live="polite" aria-atomic="true">${this.announcement}</p>
    </section>`;
  }

  /** A frame, then the caption row: its round status dot beside one line. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span>
      <span class="sk-row"><span class="sk-circle"></span><span class="sk-line"></span></span>`;
  }
}

export const LiveFrameEntry = defineComponent({
  name: 'LiveFrame',
  tagName: 'aui-live-frame',
  description:
    'Show the latest frame of a screen, browser or desktop session an agent is driving, with whether ' +
    'the session is live, paused or ended, what the agent is doing, when the frame was captured and who ' +
    'is in control. The host owns capture and transport: pass each new frame as frameUrl with frameAlt, ' +
    'and width and height so the box is reserved. The element never fetches on a timer, opens a ' +
    'connection or sends input. Take over, Hand back control, Pause, Resume and the canvas control each ' +
    'report a request and change nothing until the host updates the props.',
  whenToUse:
    'Use it to let a person watch a session an agent is driving and ask to step in, pause it or see it larger. Use variant "tile" to show several sessions in a grid.',
  doNotUse:
    'Do not use it for a finished document or export — use RenderedPageViewer or ArtifactPreview — or for a line of progress with no picture — use ActivityLine.',
  alternatives: ['RenderedPageViewer', 'ArtifactPreview', 'ActivityLine', 'AspectRatio'],
  props: propsSchema,
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'frameUrl', kind: 'string' },
    { name: 'frameAlt', kind: 'string' },
    { name: 'width', kind: 'number' },
    { name: 'height', kind: 'number' },
    { name: 'status', kind: 'string' },
    { name: 'capturedAtLabel', kind: 'string' },
    { name: 'activity', kind: 'string' },
    { name: 'frameRate', kind: 'number' },
    { name: 'pointer', kind: 'json' },
    { name: 'controlState', kind: 'string' },
    { name: 'controllable', kind: 'boolean' },
    { name: 'pausable', kind: 'boolean' },
    { name: 'variant', kind: 'string' },
    { name: 'expandable', kind: 'boolean' },
    { name: 'displayMode', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ControlRequested: {
      browserName: 'aui-live-frame-control-requested',
      description: 'Report that a person asked to take over or hand back control. Nothing changes until the host sets controlState.',
      detail: z.object({
        control: z.enum(['person', 'agent']).describe('Who the person asks to be in control: "person" to take over, "agent" to hand back.'),
      }),
    },
    PlaybackRequested: {
      browserName: 'aui-live-frame-playback-requested',
      description: 'Report that a person asked to pause or resume the session. Nothing changes until the host sets status.',
      detail: z.object({
        status: z.enum(['paused', 'live']).describe('The status asked for: "paused" to pause, "live" to resume.'),
      }),
    },
    Expanded: expandRequestedEvent('live-frame'),
  },
  acceptsChildren: false,
  parts: [
    'root', 'label', 'control', 'frame-rate', 'status', 'expand', 'stage', 'frame', 'image', 'pointer', 'stale',
    'activity', 'captured', 'actions', 'action', 'announcer', 'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Browser session',
      status: 'live',
      // Ships as tools/preview-assets/live-frame-preview.png, staged next to
      // every page that renders a preview.
      frameUrl: './live-frame-preview.png',
      frameAlt: 'A checkout form with two fields filled in and the third selected',
      width: 640,
      height: 360,
      pointer: { x: 190, y: 243 },
      activity: 'Filling in the shipping address on the checkout page.',
      capturedAtLabel: 'Captured 2 seconds ago',
      frameRate: 30,
      controlState: 'agent',
      controllable: true,
      pausable: true,
      expandable: true,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-live-frame
      label=${String(props.label ?? '')}
      frame-url=${String(props.frameUrl ?? '')}
      frame-alt=${String(props.frameAlt ?? '')}
      .width=${typeof props.width === 'number' ? props.width : undefined}
      .height=${typeof props.height === 'number' ? props.height : undefined}
      status=${String(props.status ?? 'live')}
      captured-at-label=${String(props.capturedAtLabel ?? '')}
      activity=${String(props.activity ?? '')}
      .frameRate=${typeof props.frameRate === 'number' ? props.frameRate : undefined}
      .pointer=${props.pointer as LiveFramePointer | undefined}
      control-state=${String(props.controlState ?? 'none')}
      ?controllable=${props.controllable === true}
      ?pausable=${props.pausable === true}
      variant=${String(props.variant ?? 'panel')}
      ?expandable=${props.expandable === true}
      display-mode=${String(props.displayMode ?? 'inline')}
      state=${String(props.state ?? 'ready')}
      @aui-live-frame-control-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-live-frame-playback-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-live-frame-expand-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-live-frame>
  `,
});

registerComponent(LiveFrameEntry);
