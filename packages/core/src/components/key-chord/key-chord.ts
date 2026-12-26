import { css, html, unsafeCSS, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './key-chord.css?inline';

const stateCopy = {
  loading: { title: 'Loading shortcut' },
  streaming: { title: 'Receiving shortcut' },
  empty: { title: 'No shortcut assigned', action: 'View available shortcuts' },
  error: { title: 'Shortcut unavailable', action: 'View available shortcuts' },
  offline: { title: 'Shortcuts unavailable offline', action: 'Reconnect' },
  ready: { title: 'Keyboard shortcut' },
} as const satisfies SurfaceStateCopy;

const keySchema = z.object({ label: limitedText().trim().min(1).max(24), spoken: limitedText().trim().min(1).max(80) });
const keysSchema = z.array(keySchema).max(6);
const kindSchema = z.enum(['chord', 'sequence']);

export type KeyBinding = Readonly<z.infer<typeof keySchema>>;

@customElement('aui-key-chord')
export class KeyChord extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = stateCopy;

  @property({ attribute: false }) accessor keys: readonly KeyBinding[] = [];
  @property({ type: String }) accessor kind: z.infer<typeof kindSchema> = 'chord';

  protected override get stateKind(): SurfaceState {
    const state = super.stateKind;
    if (state !== 'ready') return state;
    if (!keysSchema.safeParse(this.keys).success || !kindSchema.safeParse(this.kind).success) return 'error';
    return this.keys.length ? 'ready' : 'empty';
  }

  /** With nothing to keep the size of, the state stands alone. */
  protected override get reservesReadyBox(): boolean {
    return this.keys.length > 0;
  }

  protected override renderReady() {
    const sequence = this.kind === 'sequence';
    const spoken = this.keys.map(key => key.spoken).join(sequence ? ', then ' : ' plus ');
    return html`<span part="root" class="root">
      <span class="spoken">${spoken}</span>
      <span class="keys" aria-hidden="true">${this.keys.map((key, index) => html`<span class="stroke">
        ${index ? html`<span part="separator">${sequence ? 'then' : '+'}</span>` : nothing}
        <kbd part="key">${key.label}</kbd>
      </span>`)}
      </span>
    </span>`;
  }
}

export const KeyChordEntry = defineComponent({
  name: 'KeyChord',
  tagName: 'aui-key-chord',
  description: 'Show one key, a simultaneous chord, or an ordered keyboard sequence. Supply the binding for the active platform and a spoken name for each key.',
  props: z.object({
    keys: keysSchema.default([]).describe('Visible and spoken names for the keys the host accepts.'),
    kind: kindSchema.default('chord').describe('Press all keys together in a chord, or in order in a sequence.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).default('ready').describe('Availability of the shortcut.'),
  }),
  elementProperties: [{ name: 'keys', kind: 'json' }, { name: 'kind', kind: 'string' }, { name: 'state', kind: 'string' }],
  events: {},
  acceptsChildren: false,
  personalization: null,
  states: stateCopy,
  parts: ['root', 'key', 'separator', 'state', 'state-glyph', 'state-action'],
  preview: { props: { keys: [{ label: 'Ctrl', spoken: 'Control' }, { label: 'K', spoken: 'K' }], kind: 'chord', state: 'ready' } },
  render: ({ props }) => html`<aui-key-chord .keys=${props.keys} kind=${props.kind} state=${props.state}></aui-key-chord>`,
});

registerComponent(KeyChordEntry);
