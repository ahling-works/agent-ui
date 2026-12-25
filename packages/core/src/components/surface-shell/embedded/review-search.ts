import { html, render } from 'lit';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { readStructuredContent } from './bind-structured-content.js';
import { widgetConnections } from './widget-connection.js';

const searchSchema = z.object({
  query: limitedText().min(1).max(80),
  results: z.array(z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    team: z.string().min(1),
    due: z.string().date(),
    reviewer: z.string().min(1),
  })),
});

function resultRow(result: z.infer<typeof searchSchema>['results'][number]) {
  return html`<li>
    <h2>${result.title}</h2>
    <dl>
      <div><dt>Team</dt><dd>${result.team}</dd></div>
      <div><dt>Due</dt><dd><time datetime=${result.due}>${result.due}</time></dd></div>
      <div><dt>Reviewer</dt><dd>${result.reviewer}</dd></div>
    </dl>
    <details><summary>Packet ID</summary><code>${result.id}</code></details>
  </li>`;
}

function resultsView({ query, results }: z.infer<typeof searchSchema>) {
  return html`
    <style>
      [data-review-search] { box-sizing: border-box; inline-size: 100%; padding: var(--aui-space-4, 16px); overflow-wrap: anywhere; }
      [data-review-search] :is(p, h2, dl, dd, ul) { margin: 0; }
      [data-review-search] ul { padding: 0; list-style: none; }
      [data-review-search] li { padding-block: var(--aui-space-3, 12px); }
      [data-review-search] li + li { border-block-start: 1px solid var(--aui-line-subtle, rgba(255, 255, 255, 0.38)); }
      [data-review-search] h2 { font-size: var(--aui-fs-title, 1.25rem); line-height: var(--aui-leading-tight, 1.2); }
      [data-review-search] dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 6rem), 1fr));
        gap: var(--aui-space-2, 8px); margin-block-start: var(--aui-space-3, 12px); }
      [data-review-search] :is(dt, summary) { color: var(--aui-text-soft, #b9c5d2); }
      [data-review-search] :is(dt, details) { font-size: var(--aui-fs-caption, 14px); }
      [data-review-search] summary { inline-size: fit-content; min-block-size: 44px; align-content: center; cursor: pointer; }
      [data-review-search] summary:focus-visible { outline: var(--aui-focus-width, 2px) solid var(--aui-focus-ring, light-dark(#0d6f6a, #3dd6d0)); }
    </style>
    <section data-review-search aria-label="Review document results">
      ${results.length
        ? html`<ul>${results.map(resultRow)}</ul>`
        : html`<p>No review packets matched “${query}”. Try part of a document name or packet ID.</p>`}
    </section>`;
}

export function mountReviewSearch(): void {
  const surface = document.querySelector<HTMLElement>('aui-surface-shell');
  const connection = surface && widgetConnections.get(surface);
  if (!surface || !connection) return;
  surface.setAttribute('brand-strength', 'inherit-host');
  const container = document.createElement('div');
  surface.append(container);
  const { signal } = connection;
  surface.addEventListener('aui-tool-result', event => {
    if (!(event instanceof CustomEvent)) return;
    const result = searchSchema.safeParse(readStructuredContent(event.detail?.result));
    render(result.success ? resultsView(result.data) : null, container);
  }, { signal });
  signal.addEventListener('abort', () => render(null, container), { once: true });
}
