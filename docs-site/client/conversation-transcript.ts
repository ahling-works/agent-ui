import type { AgentRunViewModel } from '../../packages/ag-ui/dist/index.js';
import { toToolCallCardProps } from '../../packages/ag-ui/dist/index.js';
import type { ConversationMode } from './live-conversation.ts';
import { markdownPart } from './conversation-markdown.ts';
import { sampleTool } from './sample-conversation.ts';

function node(tag: string, text = '', className = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

type Speaker = { name: string; role: 'You' | 'Assistant'; mode?: ConversationMode };

export function createTranscript(log: HTMLElement, follow: HTMLButtonElement, latest: HTMLButtonElement, next: HTMLButtonElement) {
  let following = true;
  const unread = new Set<HTMLElement>();
  const atEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 8;
  const update = () => {
    follow.setAttribute('aria-pressed', String(following));
    latest.hidden = following;
    next.hidden = unread.size === 0;
    next.textContent = `Next unread (${unread.size})`;
  };
  const pin = () => {
    following = true;
    unread.clear();
    log.scrollTop = log.scrollHeight;
    update();
  };
  log.addEventListener('scroll', () => {
    if (!atEnd() && following) following = false;
    if (atEnd()) unread.clear();
    update();
  });
  log.addEventListener('focusin', event => {
    if (!(event.target instanceof HTMLElement) || !event.target.matches('a, button, summary')) return;
    following = false;
    update();
  });
  latest.addEventListener('click', pin);
  follow.addEventListener('click', () => {
    if (!following) pin();
    else {
      following = false;
      update();
    }
  });
  next.addEventListener('click', () => {
    const item = unread.values().next().value;
    if (!item) return;
    unread.delete(item);
    item.scrollIntoView({ block: 'nearest' });
    item.focus({ preventScroll: true });
    update();
  });
  update();

  function changed(row?: HTMLElement) {
    if (following) log.scrollTop = log.scrollHeight;
    else if (row) unread.add(row);
    update();
  }

  function start(speaker: Speaker) {
    const article = node('article', '', 'conversation-message');
    article.tabIndex = -1;
    const heading = node('header', '', 'conversation-speaker');
    heading.append(node('strong', speaker.name));
    if (speaker.role === 'Assistant') heading.append(node('span', speaker.role));
    if (speaker.mode) heading.append(node('span', speaker.mode === 'live' ? 'Live' : 'Sample', 'conversation-turn-mode'));
    const body = node('div', '', 'conversation-parts');
    article.append(heading, body);
    log.append(article);
    changed(speaker.role === 'Assistant' ? article : undefined);
    return body;
  }

  return { start, changed };
}

export function plainLine(log: ReturnType<typeof createTranscript>, speaker: Speaker, text: string) {
  const row = log.start(speaker);
  row.append(node('p', text));
  log.changed();
  return row;
}

function payloadView(label: string, fields: Record<string, string>, raw: boolean) {
  const heading = node('h5', label);
  if (raw) return [heading, node('pre', JSON.stringify(fields, null, 2))];
  const list = node('dl');
  for (const [key, value] of Object.entries(fields)) list.append(node('dt', key), node('dd', value));
  return [heading, list];
}

function samplePayloads(allowed: string | undefined, input: unknown, output: unknown) {
  if (!allowed || !input || typeof input !== 'object' || !('component' in input) || input.component !== allowed) return;
  let result: unknown;
  try {
    if (typeof output === 'string') result = JSON.parse(output);
  } catch {
    // Keep a permitted request visible while its result is incomplete.
  }
  const source = result && typeof result === 'object' && 'source' in result ? result.source : undefined;
  const resultComponent = result && typeof result === 'object' && 'component' in result ? result.component : undefined;
  return { request: { component: allowed },
    result: source === 'Sample catalog' && resultComponent === allowed ? { component: allowed, source } : undefined };

}

function phaseLabel(phase: ReturnType<typeof toToolCallCardProps>['phase']) {
  switch (phase) {
    case 'succeeded': return 'Completed';
    case 'failed': return 'Failed';
    case 'declined': return 'Declined';
    case 'retrying': return 'Trying again';
    case 'cancelled': return 'Cancelled';
    case 'awaiting-approval': return 'Waiting for host';
    case 'running': return 'Running';
    default: return 'Queued';
  }
}

export function payloadPreferences() {
  let raw = false;
  const openCards = new Set<() => void>();
  return {
    raw: () => raw,
    toggle() {
      raw = !raw;
      for (const redraw of openCards) redraw();
    },
    open: (redraw: () => void) => openCards.add(redraw),
    close: (redraw: () => void) => openCards.delete(redraw),
  };
}

export function toolSummaries(body: HTMLElement, allowedSample: string | undefined,
  onChange: () => void, preferences: ReturnType<typeof payloadPreferences>) {
  const cards = new Map<string, { refresh: (snapshot: AgentRunViewModel) => void }>();
  const timings = new Map<string, { start: number; elapsed?: number }>();

  function toolCard(id: string) {
    const card = node('div', '', 'conversation-tool');
    const heading = node('strong');
    const meta = node('span');
    const details = document.createElement('details');
    const summary = node('summary', 'Request and result');
    const payload = node('div', '', 'conversation-tool-payload');
    details.append(summary, payload);
    details.hidden = true;
    card.append(heading, meta, details);
    body.append(card);

    let data: ReturnType<typeof samplePayloads>;
    function disclose() {
      payload.replaceChildren();
      if (!details.open || !data) return;
      const raw = preferences.raw();
      const button = node('button', raw ? 'Structured view' : 'Raw JSON');
      button.addEventListener('click', () => {
        preferences.toggle();
        payload.querySelector('button')?.focus();
      });
      payload.append(button, ...payloadView('Request', data.request, raw));
      if (data.result) payload.append(...payloadView('Result', data.result, raw));
    }
    details.addEventListener('toggle', () => {
      if (details.open) preferences.open(disclose);
      else preferences.close(disclose);
      disclose();
    });

    return {
      refresh(snapshot: AgentRunViewModel) {
        const model = toToolCallCardProps(snapshot, id);
        const sample = model.toolName === sampleTool && allowedSample !== undefined;
        heading.textContent = sample ? 'Look up a catalog example' : 'Provider tool';
        const timing = timings.get(id);
        if (timing && timing.elapsed === undefined && (model.phase === 'succeeded' || model.phase === 'failed')) {
          timing.elapsed = Math.round(performance.now() - timing.start);
        }
        const elapsed = timing?.elapsed === undefined ? '' : ` · ${timing.elapsed} ms`;
        const stopped = snapshot.status === 'cancelled' && (model.phase === 'queued' || model.phase === 'running');
        meta.textContent = (stopped ? 'Stopped' : phaseLabel(model.phase)) + elapsed;
        const next = sample ? samplePayloads(allowedSample, model.input, model.output) : undefined;
        if (JSON.stringify(next) === JSON.stringify(data)) return;
        data = next;
        details.hidden = !data;
        disclose();
        onChange();
      },
    };
  }

  return (snapshot: AgentRunViewModel) => {
    for (const tool of snapshot.toolCalls) {
      if (!cards.has(tool.id)) {
        cards.set(tool.id, toolCard(tool.id));
        timings.set(tool.id, { start: performance.now() });
      }
      cards.get(tool.id)?.refresh(snapshot);
    }
    onChange();
  };
}

export function replyText(body: HTMLElement, onChange: () => void) {
  let last: { id: string; element: HTMLElement; append: (delta: string) => void };
  return (id: string, delta: string) => {
    if (!last || last.id !== id || last.element !== body.lastElementChild) {
      const element = node('div', '', 'conversation-markdown');
      last = { id, element, append: markdownPart(element) };
      body.append(element);
    }
    last.append(delta);
    onChange();
  };
}
