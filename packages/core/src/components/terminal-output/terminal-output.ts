import { css, html, unsafeCSS } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './terminal-output.css?inline';

const stateCopy = {
  loading: { title: 'Loading output' },
  streaming: { title: 'Receiving output' },
  empty: { title: 'No output received', action: 'Refresh output' },
  error: { title: 'Output unavailable', action: 'Retry' },
  offline: { title: 'Output paused', action: 'Reconnect' },
  ready: { title: 'Terminal output' },
} as const satisfies SurfaceStateCopy;

const linesSchema = z.array(z.object({
  text: limitedText().max(8000),
  failure: z.boolean().optional(),
})).max(500);
const firstLineSchema = wholeNumber().min(1).max(1_000_000);

export type TerminalLine = Readonly<z.infer<typeof linesSchema>[number]>;

@customElement('aui-terminal-output')
export class TerminalOutput extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = stateCopy;

  @property({ type: String }) accessor label = 'Terminal output';
  @property({ type: Number, attribute: 'first-line' }) accessor firstLine = 1;
  @property({ attribute: false }) accessor lines: readonly TerminalLine[] = [];

  protected override get stateKind(): SurfaceState {
    const state = super.stateKind;
    if (state !== 'ready') return state;
    if (!firstLineSchema.safeParse(this.firstLine).success || !linesSchema.safeParse(this.lines).success) return 'error';
    return this.lines.length ? 'ready' : 'empty';
  }

  /** With nothing to keep the size of, the state stands alone. */
  protected override get reservesReadyBox(): boolean {
    return this.lines.length > 0;
  }

  protected override renderReady() {
    return html`
      <div class="viewport" part="root viewport" role="region" aria-label=${this.label.trim() || stateCopy.ready.title} tabindex="0">
        <ol start=${this.firstLine}>
          ${this.lines.map((line, offset) => {
            const number = this.firstLine + offset;
            return html`<li class="line" part=${line.failure ? 'line failure' : 'line'} data-line=${number} tabindex="-1">
              <span part="line-number">${number}</span><code>${line.text}</code>
            </li>`;
          })}
        </ol>
      </div>`;
  }

  /** Check whether the last loaded line is in the visible output window. */
  isAtEnd(): boolean {
    const viewport = this.renderRoot.querySelector('.viewport');
    const last = viewport?.querySelector('li:last-child');
    if (!viewport || !last) return false;
    const bounds = viewport.getBoundingClientRect();
    const lastBottom = last.getBoundingClientRect().bottom;
    return lastBottom >= Math.max(0, bounds.top) && lastBottom <= Math.min(bounds.bottom, window.innerHeight) + 1;
  }

  /** Reveal a loaded line. Set focus for a user-initiated jump. */
  revealLine(number: number, focus = false): boolean {
    if (!Number.isSafeInteger(number)) return false;
    const line = this.renderRoot.querySelector<HTMLElement>(`[data-line="${number}"]`);
    if (!line) return false;
    if (focus) line.focus({ preventScroll: true });
    line.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }
}

export const TerminalOutputEntry = defineComponent({
  name: 'TerminalOutput',
  tagName: 'aui-terminal-output',
  description: 'Show a numbered excerpt of plain-text command output. Wrap long lines and mark failures. The host owns fetching, following, copying, and any command execution.',
  props: z.object({
    label: limitedText().max(120).default('Terminal output').describe('Accessible name for the output region.'),
    firstLine: firstLineSchema.default(1).describe('Number of the first loaded line.'),
    lines: linesSchema.default([]).describe('Loaded lines, in order. Set failure for a line that reports an error.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).default('ready')
      .describe('Status of output delivery.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'firstLine', kind: 'number' },
    { name: 'lines', kind: 'json' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  personalization: null,
  states: stateCopy,
  parts: ['root', 'viewport', 'line', 'line-number', 'failure', 'state', 'state-glyph', 'state-action'],
  preview: { props: {
    label: 'Build output',
    firstLine: 221,
    lines: [
      { text: '10:26:39  Checking 24 manifest entries' },
      { text: '10:26:42  ERROR Missing field at ./examples/dispatch/night-shift/radio-assignment.json', failure: true },
      { text: '10:26:43  Validation stopped publication. Exit code 2.' },
    ],
    state: 'ready',
  } },
  render: ({ props }) => html`<aui-terminal-output label=${props.label} .firstLine=${props.firstLine} .lines=${props.lines} state=${props.state}></aui-terminal-output>`,
});

registerComponent(TerminalOutputEntry);
