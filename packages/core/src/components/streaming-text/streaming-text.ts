import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { StateCopy, SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './streaming-text.css?inline';

const STATE_COPY = {
  loading: { title: 'Preparing this response' },
  streaming: {
    title: 'Response in progress',
    detail: 'New words appear here as they are received.',
  },
  empty: {
    title: 'No response yet',
    detail: 'There is no generated text to read on this surface.',
    action: 'Start the response',
  },
  error: {
    title: 'Could not show this response',
    detail: 'It arrived without a label, so the text would have no accessible name.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the response received so far',
    detail: 'The connection dropped, so this text may be incomplete.',
    action: 'Reconnect',
  },
  ready: { title: 'Response' },
} as const satisfies SurfaceStateCopy;

const ANNOUNCEMENT_LIMIT = 120;
export const STREAMING_TEXT_RENDER_LIMIT = 65_536;

const LARGE_UPDATE_ANNOUNCEMENT = 'A large response update arrived. Read it in the response.';
const TRUNCATION_COPY =
  'Earlier response text is omitted from this live view; the most recent portion is shown.';

interface BoundedText {
  readonly value: string;
  readonly truncated: boolean;
}

function takeBoundedTail(value: string, limit: number): BoundedText {
  if (value.length <= limit) return { value, truncated: false };

  let start = value.length - limit;
  const first = value.charCodeAt(start);
  const previous = value.charCodeAt(start - 1);
  if (first >= 0xdc00 && first <= 0xdfff && previous >= 0xd800 && previous <= 0xdbff) start += 1;
  return { value: value.slice(start), truncated: true };
}

function stateMessage(target: Node, kind: SurfaceState): StateCopy {
  const context = getLocaleContext(target);
  const copy = STATE_COPY[kind];
  return {
    title: formatMessage(context, `streamingText.state.${kind}.title`, copy.title),
    ...('detail' in copy
      ? { detail: formatMessage(context, `streamingText.state.${kind}.detail`, copy.detail) }
      : {}),
    ...('action' in copy
      ? { action: formatMessage(context, `streamingText.state.${kind}.action`, copy.action) }
      : {}),
  };
}

function endsAtNaturalBoundary(value: string): boolean {
  return /[.!?][\s\n]*$/.test(value) || /\n\s*\n$/.test(value);
}

/**
 * Text that grows while an agent is responding.
 *
 * The host owns the complete current string. This component does not accept
 * HTML and never parses Markdown: interpolating the value as text keeps an
 * untrusted response inert in controlled, declarative, and embedded hosts.
 * Rich rendering belongs in a separately audited renderer.
 *
 * Visual text updates immediately, but assistive narration is deliberately
 * coalesced. Announcing every model token turns a screen reader into a stream
 * of interrupted syllables, so appended text waits for a sentence boundary
 * or a bounded chunk. Initial content is context and is never live-announced.
 * The host's `text` value is never changed, while this live view keeps only the
 * most recent bounded portion in the DOM and explicitly identifies omissions.
 */
@customElement('aui-streaming-text')
export class StreamingText extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible and visible name for the generated response. */
  @property({ type: String }) accessor label = '';

  /** Complete plain-text response received so far. */
  @property({ type: String }) accessor text = '';

  @state() private accessor announcement = '';

  private hasRenderedOnce = false;
  private previousTextLength = 0;
  private previousTextTail = '';
  private previousStateKind: SurfaceState = 'ready';
  private pendingAnnouncement = '';
  private snapshotText(): void {
    this.previousTextLength = this.text.length;
    this.previousTextTail = takeBoundedTail(this.text, STREAMING_TEXT_RENDER_LIMIT).value;
  }

  private resetAnnouncementContext(): void {
    this.pendingAnnouncement = '';
    this.announcement = '';
    this.snapshotText();
    this.previousStateKind = this.stateKind;
  }

  private isAppendToPreviousText(): boolean {
    if (this.text.length < this.previousTextLength) return false;
    const retainedStart = this.previousTextLength - this.previousTextTail.length;
    return this.text.slice(retainedStart, this.previousTextLength) === this.previousTextTail;
  }

  private queueAppendedText(start: number): void {
    const appendedLength = this.text.length - start;
    if (appendedLength <= 0) return;

    const remaining = ANNOUNCEMENT_LIMIT - this.pendingAnnouncement.length;
    if (appendedLength > remaining) {
      this.pendingAnnouncement = '';
      this.announcement = LARGE_UPDATE_ANNOUNCEMENT;
      return;
    }

    this.pendingAnnouncement += this.text.slice(start);
    if (
      this.pendingAnnouncement.length >= ANNOUNCEMENT_LIMIT ||
      endsAtNaturalBoundary(this.pendingAnnouncement)
    ) {
      this.announcement = this.pendingAnnouncement.trim();
      this.pendingAnnouncement = '';
    }
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (this.label.trim() === '') return 'error';
    if (supplied === 'ready' && this.text === '') return 'empty';
    return supplied;
  }

  protected override firstUpdated(): void {
    this.snapshotText();
    this.previousStateKind = this.stateKind;
    this.hasRenderedOnce = true;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasRenderedOnce) this.resetAnnouncementContext();
  }

  override disconnectedCallback(): void {
    this.resetAnnouncementContext();
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (!this.hasRenderedOnce) return;
    if (!this.isConnected) {
      this.resetAnnouncementContext();
      return;
    }

    const currentStateKind = this.stateKind;
    const wasStreaming = this.previousStateKind === 'streaming';

    if (changed.has('text')) {
      const previousWasTruncated = this.previousTextLength > STREAMING_TEXT_RENDER_LIMIT;
      const isAppend = this.isAppendToPreviousText();
      if (currentStateKind === 'streaming' && isAppend) {
        this.queueAppendedText(this.previousTextLength);
      } else if (currentStateKind === 'streaming') {
        this.pendingAnnouncement = '';
        this.announcement = formatMessage(
          getLocaleContext(this),
          'streamingText.announcement.revised',
          'The response was revised.',
        );
      }
      this.snapshotText();

      if (!previousWasTruncated && this.previousTextLength > STREAMING_TEXT_RENDER_LIMIT) {
        this.pendingAnnouncement = '';
        this.announcement = TRUNCATION_COPY;
      }
    }

    if (wasStreaming && currentStateKind === 'ready') {
      const tail = this.pendingAnnouncement.trim();
      this.announcement = tail
        ? formatMessage(
            getLocaleContext(this),
            'streamingText.announcement.completeWithTail',
            '{tail} Response complete.',
            { tail },
          )
        : formatMessage(getLocaleContext(this), 'streamingText.announcement.complete', 'Response complete.');
      this.pendingAnnouncement = '';
    } else if (!wasStreaming && currentStateKind === 'streaming') {
      this.pendingAnnouncement = '';
      this.announcement = '';
    } else if (currentStateKind !== 'streaming') {
      this.pendingAnnouncement = '';
    }

    this.previousStateKind = currentStateKind;
  }

  private renderText(kind: SurfaceState = 'ready'): TemplateResult {
    const copy = stateMessage(this, kind);
    const notice = kind === 'loading' || kind === 'streaming' || kind === 'offline';
    const renderedText = takeBoundedTail(this.text, STREAMING_TEXT_RENDER_LIMIT);
    return html`
      <section
        class="root"
        part="root"
        aria-labelledby="streaming-text-label"
        aria-busy=${kind === 'streaming' ? 'true' : nothing}
      >
        <div class="heading" part="heading">
          <span id="streaming-text-label" class="label" part="label">${this.label}</span>
          ${notice
            ? html`
                <span
                  class="state state-notice"
                  part="state"
                  data-kind=${kind}
                  aria-label=${`${copy.title}${copy.detail ? `. ${copy.detail}` : ''}`}
                >${stateMark(kind)}
                  <span class="notice-title">${copy.title}</span>
                  ${copy.detail ? html`<span class="notice-detail">${copy.detail}</span>` : nothing}
                </span>
              `
            : nothing}
        </div>
        <div
          class="content"
          part="content"
          role="document"
          aria-label=${this.label}
          aria-describedby=${renderedText.truncated ? 'streaming-text-truncation' : nothing}
        >
          <span
            id="streaming-text-truncation"
            class="truncation"
            part="truncation"
            ?hidden=${!renderedText.truncated}
          >
            ${renderedText.truncated ? TRUNCATION_COPY : nothing}
          </span>
          <span class="text" part="text">${renderedText.value}</span>
          <span class="caret" part="caret" aria-hidden="true" ?hidden=${kind !== 'streaming'}></span>
        </div>
        <span class="announcement" role="status" aria-atomic="true">${this.announcement}</span>
      </section>
    `;
  }

  /**
   * The name of the response, then the body that is coming.
   *
   * Only ever seen on the path where nothing has arrived at all: once `text`
   * holds anything, `render()` keeps it on screen with the compact notice
   * instead, and the notice's mark is `stateMark`'s single bar.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderText();
  }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const copy = stateMessage(this, kind);
    return html`
      <div class="state" part="state" data-kind=${kind}>
        ${this.renderStateBody(
          kind,
          copy.title,
          copy.detail !== undefined ? copy.detail : undefined,
          copy.action !== undefined ? copy.action : undefined,
        )}
      </div>
    `;
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (this.text !== '' && (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline')) {
      return this.renderSurface(this.renderText(kind));
    }
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

export const StreamingTextEntry = defineComponent({
  name: 'StreamingText',
  tagName: 'aui-streaming-text',
  description:
    'Render a generated response as safe plain text while it grows. Supply the complete text received ' +
    'so far and use state "streaming" until it is complete. Appended words appear immediately but are ' +
    'announced at sentence boundaries or in bounded chunks, rather than interrupting a screen reader for ' +
    'every token. Initial text is not announced as new. HTML and Markdown are intentionally not parsed; ' +
    'use a separately audited rich-text renderer when formatting is essential. Offline retains the last ' +
    'text received and says that it may be incomplete. The host text value is preserved, while the live ' +
    'DOM renders only its most recent bounded portion and identifies omitted earlier text.',
  props: z.object({
    label: z.string().describe('Accessible and visible name for this response, e.g. "Research summary".'),
    text: z
      .string()
      .describe('Complete host-owned plain-text response received so far. HTML is displayed as text, never executed.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Streaming and offline retain the response received so far.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'text', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'heading', 'label', 'content', 'truncation', 'text', 'caret', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Research summary',
      text:
        'Renewal risk is concentrated in two accounts. Both cite delayed onboarding, while product usage remains above the retention threshold.\n\nThe next review should separate adoption risk from commercial risk.',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-streaming-text
      label=${String(props.label ?? '')}
      text=${String(props.text ?? '')}
      state=${String(props.state ?? 'ready')}
    ></aui-streaming-text>
  `,
});

registerComponent(StreamingTextEntry);
