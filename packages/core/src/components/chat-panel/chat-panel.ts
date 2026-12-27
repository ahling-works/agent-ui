import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import styles from './chat-panel.css?inline';

const STATE_COPY = { ready: { title: 'Ready' }, loading: { title: 'Loading' }, streaming: { title: 'Updating' }, empty: { title: 'Nothing to show', action: 'Add one' }, error: { title: 'Could not load this surface', action: 'Retry' }, offline: { title: 'Showing the last available state', action: 'Reconnect' } } as const satisfies SurfaceStateCopy;

@customElement('aui-chat-panel')
export class ChatPanel extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
  protected override get reservesReadyBox(): boolean { return true; }
  @property({ type: String }) accessor label = '';
  @property({ type: String }) accessor title = '';
  @property({ type: String }) accessor detail = '';
  @property({ type: String }) accessor code = '';
  @property({ type: String }) accessor language = '';
  @property({ type: String }) accessor start = '';
  @property({ type: String }) accessor end = '';
  @property({ type: String }) accessor placeholder = '';
  @property({ type: Number }) accessor value = 0;
  @property({ type: Number }) accessor max = 100;
  @property({ type: Array }) accessor items: readonly unknown[] = [];
  @property({ type: Array }) accessor values: readonly number[] = [];
  @property({ type: Array }) accessor tags: readonly string[] = [];

  protected override renderReady(): TemplateResult {
    const title = this.title || this.label;
    return html`<section class="root" part="root"><header><h2>${title || 'Conversation'}</h2><p>${this.detail}</p></header><div class="body"><slot name="transcript"></slot><slot></slot><slot name="composer"></slot></div></section>`;
  }
}

export const ChatPanelEntry = defineComponent({
  name: 'ChatPanel',
  tagName: 'aui-chat-panel',
  description: 'A composable conversation surface with a header, transcript slot, and composer slot.',
  props: z.object({
    label: z.string().optional().describe('Optional short label for the surface.'),
    title: z.string().optional().describe('Optional heading for the surface.'),
    detail: z.string().optional().describe('Optional supporting detail text.'),
    code: z.string().optional().describe('Optional code or content text.'),
    language: z.string().optional().describe('Optional language label for code content.'),
    start: z.string().optional().describe('Start date value for a range.'),
    end: z.string().optional().describe('End date value for a range.'),
    placeholder: z.string().optional().describe('Placeholder text for an editable control.'),
    value: z.number().optional().describe('Numeric value for the surface.'),
    max: z.number().optional().describe('Maximum numeric value for the surface.'),
    items: z.array(z.any()).optional().describe('Items displayed by the surface.'),
    values: z.array(z.number()).optional().describe('Numeric values displayed by the surface.'),
    tags: z.array(z.string()).optional().describe('Tags displayed by the surface.'),
    state: z.enum(['loading','streaming','empty','error','offline','ready']).describe('Designed surface state to render.')
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'title', kind: 'string' }, { name: 'detail', kind: 'string' },
    { name: 'code', kind: 'string' }, { name: 'language', kind: 'string' }, { name: 'start', kind: 'string' },
    { name: 'end', kind: 'string' }, { name: 'placeholder', kind: 'string' }, { name: 'value', kind: 'number' },
    { name: 'max', kind: 'number' }, { name: 'items', kind: 'json' }, { name: 'values', kind: 'json' }, { name: 'tags', kind: 'json' }, { name: 'state', kind: 'string' }
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { title: 'Agent handoff', detail: 'Review the latest findings before sharing.', code: 'The deployment checklist is ready for review.', state: 'ready' } },
  render: ({ props }) => html`<aui-chat-panel .label=${props.label ?? ''} .title=${props.title ?? ''} .detail=${props.detail ?? ''} .code=${props.code ?? ''} .language=${props.language ?? ''} .start=${props.start ?? ''} .end=${props.end ?? ''} .placeholder=${props.placeholder ?? ''} .value=${props.value ?? 0} .max=${props.max ?? 100} .items=${props.items ?? []} .values=${props.values ?? []} .tags=${props.tags ?? []} state=${props.state}></aui-chat-panel>`
});
registerComponent(ChatPanelEntry);
