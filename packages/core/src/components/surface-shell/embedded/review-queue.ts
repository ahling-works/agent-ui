import { html, render } from 'lit';
import { live } from 'lit/directives/live.js';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import '../../select/select.js';
import '../../stat-tile/stat-tile.js';
import { readStructuredContent } from './bind-structured-content.js';
import { widgetConnections } from './widget-connection.js';

const queueSchema = z.object({
  layout: z.literal('narrow'),
  team: z.string().min(1),
  teamLabel: z.string().min(1),
  count: wholeNumber().nonnegative(),
  teams: z.array(z.object({ value: z.string().min(1), label: z.string().min(1) })).min(1),
});

function readQueue(payload: unknown) {
  return queueSchema.safeParse(readStructuredContent(payload));
}

function queueView(queue: z.infer<typeof queueSchema>, choose: (event: Event) => void, canSwitch: boolean, pendingTeam: string | undefined, error: string) {
  return html`
    <style>
      [data-review-queue] { box-sizing: border-box; display: grid; gap: var(--aui-space-4, 16px);
        inline-size: 100%; min-inline-size: 0; padding: var(--aui-space-4, 16px); }
      [data-review-queue] h1 { margin: 0; font-size: var(--aui-fs-title-lg, 24px); }
      [data-review-queue] label { display: grid; gap: var(--aui-space-1, 4px); }
      [data-review-queue] aui-select {
        --aui-surface-sunken: color-mix(in srgb, var(--aui-surface-base, #060b14) 70%, var(--aui-surface-raised, #0b1521));
      }
      [data-review-queue] p { margin: 0; }
      [data-review-queue] [role='alert']:empty { display: none; }
      [data-review-queue] aui-stat-tile::part(root) {
        border: 0; padding: 0; box-shadow: none; background: transparent;
      }
      [data-review-queue] [aria-live] { border-block-start: 1px solid var(--aui-line-subtle, rgba(255, 255, 255, 0.38)); padding-block-start: var(--aui-space-3, 12px); }
    </style>
    <section data-review-queue aria-labelledby="review-queue-title">
      <h1 id="review-queue-title">Review queue</h1>
      <label>
        Team
        <aui-select label="Team" .value=${live(pendingTeam ?? queue.team)} .options=${queue.teams}
          .disabled=${!canSwitch} @aui-select-changed=${choose}></aui-select>
      </label>
      ${canSwitch ? '' : html`<p>Team switching is off in this host. The current count is still available.</p>`}
      <div aria-live="polite" aria-busy=${pendingTeam !== undefined}>
        <aui-stat-tile label="Awaiting review" .value=${queue.count} .caption=${queue.teamLabel}
          .compactValue=${true}></aui-stat-tile>
      </div>
      <p role="alert">${error}</p>
    </section>`;
}

export function mountReviewQueue(): void {
  const surface = document.querySelector<HTMLElement>('aui-surface-shell');
  if (!surface) return;
  const connection = widgetConnections.get(surface);
  if (!connection) return;
  surface.setAttribute('brand-strength', 'inherit-host');

  const { callTool, canCallTools, signal } = connection;
  const container = document.createElement('div');
  container.style.inlineSize = '100%';
  surface.append(container);
  let queue: z.infer<typeof queueSchema> | undefined;
  let revision = 0;

  function draw(pendingTeam?: string, error = ''): void {
    if (queue) render(queueView(queue, choose, canCallTools(), pendingTeam, error), container);
  }

  function receive(event: Event): void {
    if (!(event instanceof CustomEvent)) return;
    const result = readQueue(event.detail?.result);
    if (!result.success) return;
    revision += 1;
    queue = result.data;
    draw();
  }

  async function choose(event: Event): Promise<void> {
    if (!(event instanceof CustomEvent) || !canCallTools()) return;
    const team = event.detail?.value;
    if (typeof team !== 'string' || !queue?.teams.some(option => option.value === team)) return;
    const request = ++revision;
    draw(team);
    try {
      const response = await callTool('get_review_queue_count', { team });
      if (signal.aborted || request !== revision) return;
      const result = readQueue(response);
      if (response.isError || !result.success || result.data.team !== team) throw new Error('Queue count unavailable');
      queue = result.data;
      draw();
    } catch {
      if (signal.aborted || request !== revision) return;
      draw(undefined, 'The team change was not accepted. The last count is still shown. Check access in your host before retrying.');
    }
  }

  surface.addEventListener('aui-tool-result', receive, { signal });
  signal.addEventListener('abort', () => render(null, container), { once: true });
}
