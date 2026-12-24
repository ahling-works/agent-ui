import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { LocaleController } from '../../locale-controller.js';
import { formatMessage, formatNumber } from '../../localization.js';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './meter.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading measurement' },
  streaming: { title: 'Waiting for the reading', detail: 'The current value is still arriving.' },
  empty: { title: 'No reading yet', detail: 'This source has no measurement to display.', action: 'Refresh' },
  error: { title: 'Measurement unavailable', detail: 'Check the label, value, and upper limit.', action: 'Retry' },
  offline: { title: 'Measurement offline', detail: 'Any displayed reading is the last one received.', action: 'Reconnect' },
  ready: { title: 'Measurement' },
} as const satisfies SurfaceStateCopy;

const labelSchema = limitedText().trim().min(1).max(160);
const valueSchema = z.number().finite().nonnegative();
const maxSchema = z.number().finite().positive();

@customElement('aui-meter')
export class Meter extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy = STATE_COPY;

  private readonly locale = new LocaleController(this);

  @property({ type: String }) accessor label = '';
  @property({ type: Number }) accessor value: number | null = null;
  @property({ type: Number }) accessor max = 100;
  @property({ type: String }) accessor reading = '';

  private get hasReading(): boolean {
    return labelSchema.safeParse(this.label).success
      && valueSchema.safeParse(this.value).success
      && maxSchema.safeParse(this.max).success;
  }

  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && !this.hasReading ? 'error' : kind;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return this.hasReading;
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const max = maxSchema.safeParse(this.max);
    const value = valueSchema.safeParse(this.value);
    const upperLimit = max.success ? max.data : 100;
    const measured = value.success ? value.data : 0;
    const boundedValue = Math.min(measured, upperLimit);
    const percent = (boundedValue / upperLimit) * 100;
    const context = this.locale.context;
    const reading = labelSchema.safeParse(this.reading);
    const displayedReading = reading.success ? reading.data : formatMessage(
      context, 'meter.reading', '{value} / {max}',
      { value: formatNumber(measured, context), max: formatNumber(upperLimit, context) },
    );
    return html`
      <div class="root" part="root">
        <div class="header" aria-hidden="true">
          <span class="label" part="label" dir="auto">${this.label}</span>
          <span class="reading" part="reading" dir="auto">${displayedReading}</span>
        </div>
        <div class="track" part="track" role="meter" ?data-over-limit=${measured > upperLimit}
          aria-label=${this.label} aria-valuemin="0"
          aria-valuemax=${upperLimit} aria-valuenow=${boundedValue} aria-valuetext=${displayedReading}>
          <span class="fill" part="fill" style=${styleMap({ inlineSize: `${percent}%` })}></span>
        </div>
      </div>`;
  }
}

export const MeterEntry = defineComponent({
  name: 'Meter',
  tagName: 'aui-meter',
  description: 'Show a measured quantity against a known upper limit, such as storage used. The track stops at the limit and the reading retains the measured value.',
  props: z.object({
    label: labelSchema.describe('The visible and accessible name of the measurement.'),
    value: valueSchema.describe('The actual quantity measured, starting at zero.'),
    max: maxSchema.optional().describe('The upper limit of the scale. Defaults to 100.'),
    reading: labelSchema.optional().describe('A complete, localized reading with units, such as “72 of 100 GB used”.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'value', kind: 'number' },
    { name: 'max', kind: 'number' },
    { name: 'reading', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'label', 'reading', 'track', 'fill', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { label: 'Archive storage', value: 72, max: 100, reading: '72 of 100 GB used', state: 'ready' } },
  render: ({ props }) => html`<aui-meter
    .label=${props.label} .value=${props.value} .max=${props.max ?? 100}
    .reading=${props.reading ?? ''} .state=${props.state}></aui-meter>`,
});

registerComponent(MeterEntry);
