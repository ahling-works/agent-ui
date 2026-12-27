import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import styles from './preflight-report.css?inline';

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
  @property({ type: String }) accessor start = '';
  @property({ type: String }) accessor end = '';
  @property({ type: String }) accessor placeholder = '';
  @property({ type: Number }) accessor value = 0;
  @property({ type: Number }) accessor max = 100;
  @property({ type: Array }) accessor items: readonly unknown[] = [];
  @property({ type: Array }) accessor values: readonly number[] = [];
  @property({ type: Array }) accessor tags: readonly string[] = [];

  protected override renderReady(): TemplateResult {
    const items = this.items as Array<Record<string, unknown>>;
    const title = this.title || this.label;
    return html`<section class="root" part="root"><h2>${title || 'Preflight report'}</h2><ul>${items.map((item) => { const status = String(item?.status ?? 'passed').toLowerCase(); const passing = ['passed', 'pass', 'ok', 'success'].includes(status); return html`<li><span class=${passing ? 'status passed' : 'status failed'} aria-label=${passing ? 'Passed' : 'Failed'}>${passing ? '✓' : '!'}</span>${String(item?.label ?? item?.title ?? item)}</li>`; })}</ul></section>`;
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
  events: {
    ItemSelected: { browserName: 'aui-item-selected', description: 'Report an item selection.', detail: z.object({ item: z.any().describe('The item associated with the event.') }) },
    TagRemoveRequested: { browserName: 'aui-tag-remove-requested', description: 'Request removal of a tag.', detail: z.object({ tag: z.string().describe('The tag associated with the event.') }) },
    PermissionGrantRequested: { browserName: 'aui-permission-grant-requested', description: 'Request an explicit permission grant.', detail: z.object({ title: z.string().describe('The title associated with the event.') }) }
  },
  acceptsChildren: true,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { title: 'Preflight checks', items: [{ label: 'Typecheck', status: 'passed' }, { label: 'Visual review', status: 'passed' }], state: 'ready' } },
  render: ({ props }) => html`<aui-preflight-report .label=${props.label ?? ''} .title=${props.title ?? ''} .detail=${props.detail ?? ''} .code=${props.code ?? ''} .language=${props.language ?? ''} .start=${props.start ?? ''} .end=${props.end ?? ''} .placeholder=${props.placeholder ?? ''} .value=${props.value ?? 0} .max=${props.max ?? 100} .items=${props.items ?? []} .values=${props.values ?? []} .tags=${props.tags ?? []} state=${props.state}></aui-preflight-report>`
});
registerComponent(PreflightReportEntry);
