import { html, nothing, render } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import '../../fact-grid/fact-grid.js';
import '../../list-row/list-row.js';
import '../../status-pill/status-pill.js';
import { readStructuredContent } from './bind-structured-content.js';
import { widgetConnections } from './widget-connection.js';
import styles from './dispatch-workday.css?inline';

const sections = [
  { id: 'inbox', label: 'Inbox' }, { id: 'work', label: 'Work' }, { id: 'day', label: 'Day' },
  { id: 'agreements', label: 'Agreements' }, { id: 'connections', label: 'Connections' }, { id: 'filing', label: 'Filing' },
] as const;
type Pane = (typeof sections)[number]['id'];

const words = limitedText().trim().min(1).max(800);
const recordSchema = z.object({ id: words, label: words, state: words,
  facts: z.array(z.object({ id: words, term: words, value: words })).max(12) });
const workdaySchema = z.object({
  id: z.enum(['inbox', 'work', 'day', 'agreements', 'connections', 'filing']),
  title: words,
  description: words,
  rows: z.array(recordSchema).max(24),
});
type Record = z.infer<typeof recordSchema>;
type Workday = z.infer<typeof workdaySchema>;

function decoded(value: unknown): Workday | undefined {
  const result = workdaySchema.safeParse(readStructuredContent(value));
  if (result.success) return result.data;
}

export function mountDispatchWorkday(): void {
  const surface = document.querySelector<HTMLElement>('aui-surface-shell');
  if (!surface) return;
  const connection = widgetConnections.get(surface);
  if (!connection) return;
  const { callTool, canCallTools, signal } = connection;
  surface.setAttribute('brand-strength', 'inherit-host');
  const container = document.createElement('div');
  container.style.inlineSize = '100%';
  surface.append(container);
  const selectedRecords = new Map<Pane, string>();
  let current: Workday | undefined;
  let request = 0;
  let pending: Pane | undefined;
  let failed: Pane | undefined;

  function focus(id: string) {
    container.querySelector<HTMLElement>('#' + id)?.focus();
  }

  function receive(event: Event) {
    if (!(event instanceof CustomEvent)) return;
    const next = decoded(event.detail?.result);
    if (!next) return;
    request += 1;
    pending = undefined;
    failed = undefined;
    current = next;
    paint();
  }

  async function open(pane: Pane) {
    if (!canCallTools() || pane === pending) return;
    if (pane === current?.id && !pending && !failed) return;
    const latest = ++request;
    pending = pane;
    failed = undefined;
    paint();
    try {
      const response = await callTool('get_dispatch_workday_pane', { pane });
      if (signal.aborted || latest !== request) return;
      const next = decoded(response);
      if (response.isError || next?.id !== pane) {
        failed = pane;
      } else {
        current = next;
      }
    } catch {
      if (signal.aborted || latest !== request) return;
      failed = pane;
    }
    pending = undefined;
    paint();
    focus(failed ? 'workday-retry' : 'embedded-workday-pane-title');
  }

  function pick(pane: Pane, record: Record) {
    selectedRecords.set(pane, record.id);
    paint();
    focus('embedded-workday-record-title');
  }

  function sectionNav() {
    return html`<nav aria-label="Dispatch workday views">
      <ul>${sections.map(entry => html`<li>
        <button type="button" aria-current=${current?.id === entry.id ? 'page' : nothing}
          ?disabled=${!canCallTools()} @click=${() => open(entry.id)}>${entry.label}</button>
      </li>`)}</ul>
    </nav>`;
  }

  function paneView(pane: Workday) {
    const visible = pane.rows.find(row => row.id === selectedRecords.get(pane.id)) ?? pane.rows[0];
    return html`<section aria-labelledby="embedded-workday-pane-title" class="workday-body">
      <h2 id="embedded-workday-pane-title" tabindex="-1">${pane.title}</h2>
      <p>${pane.description}</p>
      ${pane.rows.length ? html`<ul class="workday-records" aria-label=${pane.title + ' items'}>${repeat(pane.rows, row => row.id, row => html`
        <li><aui-list-row row-title=${row.label} row-state=${row.state} .selected=${visible?.id === row.id}
          @aui-list-row-activated=${() => pick(pane.id, row)}></aui-list-row></li>`)}</ul>`
        : html`<p class="workday-note">No items in this view.</p>`}
      ${visible ? html`<div class="workday-record">
        <h3 id="embedded-workday-record-title" tabindex="-1">${visible.label}</h3>
        <aui-status-pill label=${visible.state}></aui-status-pill>
        <aui-fact-grid label="Selected item facts" .facts=${visible.facts}></aui-fact-grid>
      </div>` : nothing}
    </section>`;
  }

  function paint() {
    render(html`<style>${styles}</style><section data-dispatch-workday aria-labelledby="embedded-workday-title">
      <h1 id="embedded-workday-title">Dispatch workday</h1>
      <p class="workday-note">Read the local sample records. Use the full website examples to practice changes.</p>
      <div class="workday-columns">
        ${sectionNav()}
        <div class="workday-body" aria-busy=${Boolean(pending)}>
          ${pending ? html`<p role="status">Loading ${sections.find(section => section.id === pending)?.label}…</p>` : nothing}
          ${failed ? html`<div class="workday-recovery">
            <p role="alert">The host could not open that view. The last accepted view is still here.</p>
            <button type="button" id="workday-retry" @click=${() => { if (failed) void open(failed); }}>Retry view</button>
          </div>` : nothing}
          ${canCallTools() ? nothing : html`<p class="workday-note">This host has disabled view switching. The current view is still available.</p>`}
          ${current ? paneView(current) : html`<p role="status">Waiting for the host to send the workday.</p>`}
        </div>
      </div>
    </section>`, container);
  }

  surface.addEventListener('aui-tool-result', receive, { signal });
  signal.addEventListener('abort', () => render(null, container), { once: true });
  paint();
}
