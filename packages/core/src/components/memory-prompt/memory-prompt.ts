import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { z } from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './memory-prompt.css?inline';

const STATE_COPY = {
  loading: { title: 'Checking what is remembered' },
  streaming: { title: 'Still putting this into words', detail: 'Nothing is remembered until you say so.' },
  empty: { title: 'Nothing to remember', detail: 'No note has been suggested.', action: 'Write one' },
  error: { title: 'Could not show this note', detail: 'It arrived without its words.', action: 'Retry' },
  offline: { title: 'Your answer cannot be saved yet', detail: 'The connection dropped, so nothing has changed.', action: 'Reconnect' },
  ready: { title: 'Note to remember' },
} as const satisfies SurfaceStateCopy;

export const MEMORY_PROMPT_STATUSES = ['asking', 'kept', 'forgotten'] as const;
export type MemoryPromptStatus = (typeof MEMORY_PROMPT_STATUSES)[number];
export type MemoryAnswerDetail = { readonly noteKey: string; readonly keep: boolean };

/**
 * One thing an agent noticed about a person, and the question of whether to keep it.
 *
 * The words shown are the words that would be stored, so there is no gap
 * between what was agreed to and what is remembered. Answering only reports;
 * the settled line appears when the host says the note was kept or dropped.
 */
@customElement('aui-memory-prompt')
export class MemoryPrompt extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String, attribute: 'note-key' }) accessor noteKey = '';
  @property({ type: String }) accessor note = '';
  @property({ type: String, reflect: true }) accessor status: MemoryPromptStatus = 'asking';

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;
    if (!MEMORY_PROMPT_STATUSES.includes(this.status)) return 'error';
    return this.note.trim() === '' ? 'empty' : 'ready';
  }

  private answer(keep: boolean): void {
    const detail: MemoryAnswerDetail = { noteKey: this.noteKey, keep };
    this.dispatchEvent(new CustomEvent('aui-memory-answered', { bubbles: true, composed: true, detail }));
  }

  private renderAsking(): TemplateResult {
    const context = getLocaleContext(this);
    return html`<p class="ask" part="ask">${formatMessage(context, 'memoryPrompt.ask', 'Should I remember this?')}</p>
      <div class="actions" part="actions">
        <button type="button" part="keep" @click=${() => { this.answer(true); }}>${formatMessage(context, 'memoryPrompt.keep', 'Yes, remember')}</button>
        <button type="button" part="drop" @click=${() => { this.answer(false); }}>${formatMessage(context, 'memoryPrompt.drop', 'No')}</button>
      </div>`;
  }

  private renderSettled(): TemplateResult {
    const context = getLocaleContext(this);
    const words = this.status === 'kept'
      ? formatMessage(context, 'memoryPrompt.kept', 'Remembered. You can remove it any time.')
      : formatMessage(context, 'memoryPrompt.forgotten', 'Not kept.');
    return html`<p class="ask" part="ask" role="status">${words}</p>`;
  }

  protected override renderReady(): TemplateResult {
    return html`<div class="root" part="root">
      <p class="note" part="note">${this.note}</p>
      ${this.status === 'asking' ? this.renderAsking() : this.renderSettled()}
    </div>`;
  }
}

export const MemoryPromptEntry = defineComponent({
  name: 'MemoryPrompt',
  tagName: 'aui-memory-prompt',
  description:
    'Say one thing you noticed about the person and ask before remembering it. Write the note exactly as it would be ' +
    'stored, addressed to them. Answering only reports the choice; the host stores or drops the note and then sets status.',
  whenToUse: 'Ask permission to carry one observation or preference into later conversations.',
  doNotUse:
    'Do not use it for sensitive guesses about health, beliefs or identity, or to confirm an action. ' +
    'For consent to an operation, use ApprovalCard.',
  alternatives: ['ApprovalCard', 'ChoiceRow'],
  props: z.object({
    noteKey: z.string().describe('Opaque host-owned identity, carried on the answer event.'),
    note: z.string().describe('One observation, in the exact words that would be stored.'),
    status: z.enum(MEMORY_PROMPT_STATUSES).optional().describe('Whether the host is still asking, kept the note, or dropped it.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'noteKey', kind: 'string' },
    { name: 'note', kind: 'string' },
    { name: 'status', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Answered: {
      browserName: 'aui-memory-answered',
      description: 'Report whether the person agreed to have the note remembered. Never a receipt.',
      detail: z.object({
        noteKey: z.string().describe('The note this is about.'),
        keep: z.boolean().describe('True when the person agreed to have it remembered.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'note', 'ask', 'actions', 'keep', 'drop', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { noteKey: 'n-1', note: 'You like the short version first.', status: 'asking', state: 'ready' } },
  render: ({ props, dispatch }) => html`
    <aui-memory-prompt
      .noteKey=${String(props.noteKey ?? '')}
      .note=${String(props.note ?? '')}
      status=${String(props.status ?? 'asking')}
      state=${String(props.state ?? 'ready')}
      @aui-memory-answered=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-memory-prompt>
  `,
});

registerComponent(MemoryPromptEntry);
