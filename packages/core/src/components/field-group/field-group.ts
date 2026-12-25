import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SURFACE_STATES, type SurfaceState } from '../../states.js';
import { stateStyles } from '../../state-styles.js';
import { stateMark, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import styles from './field-group.css?inline';

const STATE_COPY = {
  ready: { title: 'Field group' },
  loading: { title: 'Preparing these fields' },
  streaming: { title: 'More fields are arriving' },
  empty: { title: 'Field group details are missing', action: 'Review the form' },
  error: { title: 'Could not show the group details', action: 'Review the group definition' },
  offline: { title: 'Showing the last field group received', action: 'Reconnect' },
} as const satisfies SurfaceStateCopy;

@customElement('aui-field-group')
export class FieldGroup extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor legend: string | null = '';
  @property({ type: String }) accessor hint: string | null = '';
  @property({ type: String }) accessor error: string | null = '';

  protected override get stateKind(): SurfaceState {
    return this.requireNonBlank(super.stateKind, this.legend ?? '');
  }

  protected override renderReady(kind: SurfaceState = this.stateKind): TemplateResult {
    const legend = this.legend?.trim();
    const hint = (this.hint ?? '').trim();
    const error = (this.error ?? '').trim();
    const arriving = kind === 'loading' || kind === 'streaming';
    const describedBy = [hint && 'group-hint', error && 'group-error', arriving && 'group-activity'].filter(Boolean).join(' ');
    return html`
      <fieldset part="root" aria-describedby=${describedBy || nothing}>
        <legend part="legend" dir="auto" ?hidden=${!legend && !arriving}>
          <span class="legend-line">
            ${legend}
            ${arriving ? html`<span id="group-activity" class="state state-notice" part="state" data-kind=${kind} aria-hidden="true">
              ${stateMark(kind)}<span>${this.stateCopyFor(kind).title}</span>
            </span>` : nothing}
          </span>
        </legend>
        <p id="group-hint" class="hint" part="hint" dir="auto" ?hidden=${!hint}>${hint}</p>
        <p id="group-error" class="error" part="error" dir="auto" ?hidden=${!error}>${error}</p>
        <div class="fields" part="fields"><slot></slot></div>
      </fieldset>
    `;
  }

  protected override renderStateView(kind: SurfaceState): TemplateResult {
    const hasStateBlock = kind === 'empty' || kind === 'error' || kind === 'offline';
    return html`<div>
      ${hasStateBlock ? this.renderStateBlock(kind) : nothing}
      ${this.renderReady(kind)}
    </div>`;
  }
}

export const FieldGroupEntry = defineComponent({
  name: 'FieldGroup',
  tagName: 'aui-field-group',
  description: 'Group related form controls under a native fieldset and legend. Add one shared hint or a correction that applies to the whole group. Project existing controls or Field elements. Keep values and validation in the host.',
  props: z.object({
    legend: z.string().trim().min(1).describe('Name of the related controls, such as Delivery window.'),
    hint: z.string().optional().describe('Instructions shared by the group.'),
    error: z.string().optional().describe('A correction for a constraint that spans the group, such as date order.'),
    state: z.enum(SURFACE_STATES).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'legend', kind: 'string' },
    { name: 'hint', kind: 'string' },
    { name: 'error', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'legend', 'hint', 'error', 'fields', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { legend: 'Delivery window', hint: 'Use local times at the delivery address.', state: 'ready' } },
  render: ({ props, children }) => html`
    <aui-field-group
      .legend=${props.legend}
      .hint=${props.hint ?? ''}
      .error=${props.error ?? ''}
      .state=${props.state}
    >${children('children')}</aui-field-group>
  `,
});

registerComponent(FieldGroupEntry);
