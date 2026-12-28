import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import styles from './preflight-report.css?inline';

function displayItem(item: unknown): string {
  if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') return String(item);
  if (item !== null && typeof item === 'object') {
    for (const key of ['label', 'title', 'name']) {
      const value = (item as Record<string, unknown>)[key];
      if (typeof value === 'string' && value) return value;
    }
    return JSON.stringify(item);
  }
  return '';
}

const STATE_COPY = { ready: { title: 'Ready' }, loading: { title: 'Loading' }, streaming: { title: 'Updating' }, empty: { title: 'Nothing to show', action: 'Add one' }, error: { title: 'Could not load this surface', action: 'Retry' }, offline: { title: 'Showing the last available state', action: 'Reconnect' } } as const satisfies SurfaceStateCopy;

@customElement('aui-preflight-report')
export class PreflightReport extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
  protected override get reservesReadyBox(): boolean { return true; }
  @property({ type: String }) accessor label = '';
  @property({ type: String }) accessor title = '';
  @property({ type: String }) accessor detail = '';
  @property({ type: String }) accessor code = '';
  @property({ type: String }) accessor language = '';
  @property({ type: String }) accessor placeholder = '';
  @property({ type: Number }) accessor value = 0;
  @property({ type: Number }) accessor max = 100;
  @property({ type: Array }) accessor items: readonly unknown[] = [];
  @property({ type: Array }) accessor values: readonly number[] = [];
  @property({ type: Array }) accessor tags: readonly string[] = [];

  protected override renderReady(): TemplateResult {
    const items = Array.isArray(this.items) ? this.items : [];
    const title = this.title || this.label;
    return html`<section class="root" part="root"><h2>${title || 'Preflight report'}</h2><ul>${items.map((item) => {
      const record = item !== null && typeof item === 'object' ? item as Record<string, unknown> : undefined;
      const status = typeof record?.status === 'string' ? record.status.toLowerCase() : 'unknown';
      const passing = ['passed', 'pass', 'ok', 'success'].includes(status);
      return html`<li><span class=${passing ? 'status passed' : 'status unknown'} aria-label=${passing ? 'Passed' : 'Unknown'}>${passing ? '✓' : '?'}</span>${displayItem(item)}</li>`;
    })}</ul></section>`;
  }
}

export const PreflightReportEntry = defineComponent({
  name: 'PreflightReport',
  tagName: 'aui-preflight-report',
  description: 'A checklist report for approvals, permissions, and readiness checks.',
  props: z.object({
    label: z.string().optional().describe('Optional short label for the surface.'),
    title: z.string().optional().describe('Optional heading for the surface.'),
    detail: z.string().optional().describe('Optional supporting detail text.'),
    code: z.string().optional().describe('Optional code or content text.'),
    language: z.string().optional().describe('Optional language label for code content.'),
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
    { name: 'code', kind: 'string' }, { name: 'language', kind: 'string' },
    { name: 'placeholder', kind: 'string' }, { name: 'value', kind: 'number' },
    { name: 'max', kind: 'number' }, { name: 'items', kind: 'json' }, { name: 'values', kind: 'json' }, { name: 'tags', kind: 'json' }, { name: 'state', kind: 'string' }
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { title: 'Preflight checks', items: [{ label: 'Typecheck', status: 'passed' }, { label: 'Visual review', status: 'passed' }], state: 'ready' } },
  render: ({ props }) => html`<aui-preflight-report .label=${props.label ?? ''} .title=${props.title ?? ''} .detail=${props.detail ?? ''} .code=${props.code ?? ''} .language=${props.language ?? ''} .placeholder=${props.placeholder ?? ''} .value=${props.value ?? 0} .max=${props.max ?? 100} .items=${props.items ?? []} .values=${props.values ?? []} .tags=${props.tags ?? []} state=${props.state}></aui-preflight-report>`
});
registerComponent(PreflightReportEntry);
