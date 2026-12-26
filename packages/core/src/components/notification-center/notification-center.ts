import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import styles from './notification-center.css?inline';

const STATE_COPY = { ready: { title: 'Ready' }, loading: { title: 'Loading' }, streaming: { title: 'Updating' }, empty: { title: 'Nothing to show', action: 'Add one' }, error: { title: 'Could not load this surface', action: 'Retry' }, offline: { title: 'Showing the last available state', action: 'Reconnect' } } as const satisfies SurfaceStateCopy;

@customElement('aui-notification-center')
export class NotificationCenter extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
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
    if ('notification-center' === 'progress-gauge') {
      const max = this.max > 0 ? this.max : 100;
      const value = Math.min(Math.max(this.value, 0), max);
      return html`<div class="root" part="root"><div class="heading"><span part="label">${title}</span><strong>${Math.round((value / max) * 100)}%</strong></div><progress part="progress" max=${max} value=${value}></progress></div>`;
    }
    if ('notification-center' === 'sparkline') {
      const points = this.values.length ? this.values : [0];
      const max = Math.max(...points, 1); const min = Math.min(...points, 0); const span = Math.max(max - min, 1);
      const path = points.map((point, index) => `${index ? 'L' : 'M'} ${(index / Math.max(points.length - 1, 1)) * 100} ${30 - ((point - min) / span) * 26}`).join(' ');
      return html`<div class="root" part="root" role="img" aria-label=${title}><span class="spark-label">${title}</span><svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path d=${path}></path></svg></div>`;
    }
    if ('notification-center' === 'code-block') return html`<figure class="root" part="root"><figcaption>${this.language || 'Code'}</figcaption><pre><code>${this.code || this.detail}</code></pre></figure>`;
    if ('notification-center' === 'date-range') return html`<div class="root" part="root"><span part="label">${title || 'Date range'}</span><div class="range"><time>${this.start || 'Start date'}</time><span aria-hidden="true">→</span><time>${this.end || 'End date'}</time></div></div>`;
    if ('notification-center' === 'tags-input') return html`<div class="root" part="root"><label part="label">${title}</label><div class="tags">${this.tags.map((tag) => html`<button type="button" @click=${() => this.dispatchEvent(new CustomEvent('aui-tag-remove-requested',{detail:{tag},bubbles:true,composed:true}))}>${tag}<span aria-hidden="true">×</span></button>`)}<span class="placeholder">${this.placeholder}</span></div></div>`;
    if ('notification-center' === 'permission-grant') return html`<article class="root" part="root"><div><h3>${title}</h3><p>${this.detail}</p></div><button type="button" @click=${() => this.dispatchEvent(new CustomEvent('aui-permission-grant-requested',{detail:{title},bubbles:true,composed:true}))}>Grant access</button></article>`;
    if ('notification-center' === 'action-bar') return html`<div class="root" part="root" aria-label=${title || 'Actions'}><slot></slot></div>`;
    if ('notification-center' === 'detail-panel') return html`<aside class="root" part="root"><header><h2>${title}</h2><p>${this.detail}</p></header><slot></slot></aside>`;
    if ('notification-center' === 'chat-panel') return html`<section class="root" part="root"><header><h2>${title || 'Conversation'}</h2><p>${this.detail}</p></header><div class="body"><slot></slot></div></section>`;
    if ('notification-center' === 'message-viewer') return html`<article class="root" part="root"><header><strong>${title || this.label}</strong><span>${this.detail}</span></header><p><slot></slot>${this.code}</p></article>`;
    if ('notification-center' === 'preflight-report') return html`<section class="root" part="root"><h2>${title || 'Preflight report'}</h2><ul>${items.map((item) => html`<li><span class="status" aria-hidden="true">✓</span>${String(item.label ?? item.title ?? item)}</li>`)}</ul></section>`;
    return html`<section class="root" part="root"><header><h2>${title}</h2><p>${this.detail}</p></header><ul>${items.map((item) => html`<li><button type="button" @click=${() => this.dispatchEvent(new CustomEvent('aui-item-selected',{detail:{item},bubbles:true,composed:true}))}>${String(item.label ?? item.title ?? item.name ?? item)}</button></li>`)}</ul><slot></slot></section>`;
  }
}

export const NotificationCenterEntry = defineComponent({
  name: 'NotificationCenter',
  tagName: 'aui-notification-center',
  description: 'A grouped notification surface for agent and workspace events.',
  props: z.object({
    label: z.string().optional(),
    title: z.string().optional(),
    detail: z.string().optional(),
    code: z.string().optional(),
    language: z.string().optional(),
    start: z.string().optional(),
    end: z.string().optional(),
    placeholder: z.string().optional(),
    value: z.number().optional(),
    max: z.number().optional(),
    items: z.array(z.any()).optional(),
    values: z.array(z.number()).optional(),
    tags: z.array(z.string()).optional(),
    state: z.enum(['loading','streaming','empty','error','offline','ready'])
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'title', kind: 'string' }, { name: 'detail', kind: 'string' },
    { name: 'code', kind: 'string' }, { name: 'language', kind: 'string' }, { name: 'start', kind: 'string' },
    { name: 'end', kind: 'string' }, { name: 'placeholder', kind: 'string' }, { name: 'value', kind: 'number' },
    { name: 'max', kind: 'number' }, { name: 'items', kind: 'json' }, { name: 'values', kind: 'json' }, { name: 'tags', kind: 'json' }, { name: 'state', kind: 'string' }
  ],
  events: {
    ItemSelected: { browserName: 'aui-item-selected', description: 'Report an item selection.', detail: z.object({ item: z.any() }) },
    TagRemoveRequested: { browserName: 'aui-tag-remove-requested', description: 'Request removal of a tag.', detail: z.object({ tag: z.string() }) },
    PermissionGrantRequested: { browserName: 'aui-permission-grant-requested', description: 'Request an explicit permission grant.', detail: z.object({ title: z.string() }) }
  },
  acceptsChildren: true,
  parts: ['root', 'label', 'progress', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { title: 'NotificationCenter', state: 'ready' } },
  render: ({ props }) => html`<aui-notification-center .label=${props.label ?? ''} .title=${props.title ?? ''} .detail=${props.detail ?? ''} .code=${props.code ?? ''} .language=${props.language ?? ''} .start=${props.start ?? ''} .end=${props.end ?? ''} .placeholder=${props.placeholder ?? ''} .value=${props.value ?? 0} .max=${props.max ?? 100} .items=${props.items ?? []} .values=${props.values ?? []} .tags=${props.tags ?? []} state=${props.state}></aui-notification-center>`
});
registerComponent(NotificationCenterEntry);
