import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './text.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading text' },
  streaming: { title: 'Waiting for the text', detail: 'The explanation is still arriving.' },
  empty: { title: 'No explanation yet', detail: 'There is no text to display.', action: 'Reload' },
  error: { title: 'Text unavailable', detail: 'This paragraph arrived empty or exceeded its size limit.', action: 'Retry' },
  offline: { title: 'Text offline', detail: 'Any displayed text is the last version received.', action: 'Reconnect' },
  ready: { title: 'Text' },
} as const satisfies SurfaceStateCopy;

const textSchema = limitedText().trim().min(1).max(600);
const toneSchema = z.enum(['default', 'muted']);

@customElement('aui-text')
export class Text extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;

  @property({ type: String }) accessor text = '';
  @property({ type: String, reflect: true }) accessor tone: z.infer<typeof toneSchema> = 'default';

  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && !textSchema.safeParse(this.text).success ? 'error' : kind;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return textSchema.safeParse(this.text).success;
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const text = textSchema.safeParse(this.text);
    return html`<p class="root" part="root" dir="auto">${text.success ? text.data : '\u00a0'}</p>`;
  }
}

export const TextEntry = defineComponent({
  name: 'Text',
  tagName: 'aui-text',
  description: 'Present a short paragraph of plain text in a composed surface, such as a scope note or an explanation under a reading.',
  props: z.object({
    text: textSchema.describe('The paragraph to display, up to 600 characters.'),
    tone: toneSchema.optional().describe('Choose muted for supporting copy. Defaults to default.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'text', kind: 'string' },
    { name: 'tone', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { text: 'Archived files count toward the storage limit until the retention period ends.', tone: 'default', state: 'ready' } },
  render: ({ props }) => html`<aui-text .text=${props.text} .tone=${props.tone ?? 'default'} .state=${props.state}></aui-text>`,
});

registerComponent(TextEntry);
