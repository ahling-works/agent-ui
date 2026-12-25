import { html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import styles from './aspect-ratio.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this frame' },
  streaming: {
    title: 'This frame is still arriving',
    detail: 'The space is reserved while the rest becomes available.',
  },
  empty: {
    title: 'Nothing in this frame yet',
    detail: 'Add media or an artifact when it is ready.',
    action: 'Add content',
  },
  error: {
    title: 'Could not show this frame',
    detail: 'The content could not be placed at a supported proportion.',
    action: 'Retry',
  },
  offline: {
    title: 'This frame is offline',
    detail: 'The reserved space remains while the content reconnects.',
    action: 'Reconnect',
  },
  ready: { title: 'Framed content' },
} as const satisfies SurfaceStateCopy;

export const ASPECT_RATIOS = ['square', 'portrait', 'landscape', 'wide', 'cinema'] as const;
export type AspectRatioValue = (typeof ASPECT_RATIOS)[number];

export const ASPECT_RATIO_FITS = ['cover', 'contain', 'fill'] as const;
export type AspectRatioFit = (typeof ASPECT_RATIO_FITS)[number];

/**
 * Reserve a stable, named proportion for projected media or an artifact.
 *
 * The closed ratio set keeps generated layouts on the design system rather
 * than accepting arbitrary CSS. The frame owns geometry and clipping only;
 * the slotted image, video, chart or application surface owns its content.
 * A non-blank label promotes the frame to a named region when the framed item
 * needs to appear in landmark navigation. Decorative frames stay silent.
 */
@customElement('aui-aspect-ratio')
export class AspectRatio extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The named proportion the frame reserves. */
  @property({ type: String, reflect: true }) accessor ratio: AspectRatioValue = 'wide';

  /** How replaced content uses the reserved space. */
  @property({ type: String, reflect: true }) accessor fit: AspectRatioFit = 'cover';

  /** Optional accessible name that makes the frame a region. */
  @property({ type: String }) accessor label = '';

  protected override willUpdate(): void {
    if (!ASPECT_RATIOS.includes(this.ratio)) this.ratio = 'wide';
    if (!ASPECT_RATIO_FITS.includes(this.fit)) this.fit = 'cover';
  }

  protected override renderReady(): TemplateResult {
    const label = this.label.trim();
    return html`
      <div
        class="root"
        part="root"
        role=${label ? 'region' : nothing}
        aria-label=${label || nothing}
      >
        <slot></slot>
      </div>
    `;
  }

  // The host's block-size is driven by `aspect-ratio`, not by content, so the
  // frame is already the reserved proportion in every state -- loading does
  // not change the host's geometry even though the glyph inside `.state` is
  // the shared, fixed-height `.sk-block` primitive rather than one shaped to
  // the frame itself.
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span>`;
  }

  // What is already framed stays visible while more arrives.
  protected override renderStreaming(): TemplateResult {
    return html`<div class="surface-streaming-root" style="display: contents">
      ${this.renderReady()}${this.renderStateBlock('streaming')}
    </div>`;
  }

  // The reserved space is honest to keep: the frame holds media or an
  // artifact, not a value that could mislead by going stale.
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const AspectRatioEntry = defineComponent({
  name: 'AspectRatio',
  tagName: 'aui-aspect-ratio',
  description:
    'Reserve a stable proportion for media, generated artifacts or embedded application ' +
    'surfaces before their content arrives. Choose a named ratio instead of supplying CSS: ' +
    '"square" (1:1), "portrait" (3:4), "landscape" (4:3), "wide" (16:9) or "cinema" ' +
    '(21:9). Use fit "cover" for edge-to-edge imagery, "contain" when every pixel must ' +
    'remain visible, and "fill" only when stretching is intentional. Supply label only when ' +
    'the framed content is a meaningful page region; omit it for decorative media. The ' +
    'component reserves geometry and clips overflow but does not fetch, decode or interpret content.',
  props: z.object({
    ratio: z
      .enum(ASPECT_RATIOS)
      .optional()
      .describe(
        'Reserved proportion: "square" (1:1), "portrait" (3:4), "landscape" (4:3), ' +
          '"wide" (16:9, the default) or "cinema" (21:9).',
      ),
    fit: z
      .enum(ASPECT_RATIO_FITS)
      .optional()
      .describe(
        'How slotted images, video and other replaced content use the frame: "cover" (the ' +
          'default), "contain" or "fill".',
      ),
    label: z
      .string()
      .optional()
      .describe(
        'Accessible region name for meaningful framed content, for example "Generated site ' +
          'preview". Blank or omitted keeps the purely visual frame out of landmark navigation.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" to show the projected content.'),
  }),
  elementProperties: [
    { name: 'ratio', kind: 'string' },
    { name: 'fit', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: { ratio: 'wide', fit: 'cover', label: 'Generated artifact preview', state: 'ready' },
  },
  render: ({ props, children }) => html`
    <aui-aspect-ratio
      ratio=${String(props.ratio ?? 'wide')}
      fit=${String(props.fit ?? 'cover')}
      label=${String(props.label ?? '')}
      state=${String(props.state ?? 'ready')}
      >${children('children')}</aui-aspect-ratio
    >
  `,
});

registerComponent(AspectRatioEntry);
