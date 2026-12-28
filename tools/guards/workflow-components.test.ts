import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getCatalog, type CatalogEntry } from '@ahling_dev/agent-ui-core';
import type { WorkflowSurface } from '../../packages/core/src/workflow/surface.js';
import { loadRealCatalog } from './load-real-components.js';
import { collectFiles } from './source-scan.js';

/** Every component built on the shared surface, found in the source so a new one is covered too. */
const TAGS = collectFiles('packages/core/src/components', ['.ts'])
  .map((file) => readFileSync(file, 'utf8'))
  .filter((source) => source.includes('extends WorkflowSurface'))
  .map((source) => /@customElement\('([^']+)'\)/.exec(source)![1]!);

type HostProps = Partial<Record<'title' | 'subtitle' | 'status' | 'detail' | 'value' | 'target' | 'items' | 'state', unknown>>;

async function mount(tag: string, props: HostProps): Promise<WorkflowSurface> {
  const element = document.createElement(tag) as WorkflowSurface;
  Object.assign(element, props);
  document.body.append(element);
  await element.updateComplete;
  return element;
}

const root = (element: WorkflowSurface): Element => element.shadowRoot!.querySelector('[part~="root"]')!;
const shown = (element: WorkflowSurface): string => root(element).textContent!.replace(/\s+/g, ' ');
const buttons = (element: WorkflowSurface): HTMLButtonElement[] => [...root(element).querySelectorAll<HTMLButtonElement>('button.select')];

beforeAll(loadRealCatalog, 30_000);

afterEach(() => {
  document.body.replaceChildren();
});

it('covers all 43 workflow components', () => {
  expect(TAGS).toHaveLength(43);
});

describe.each(TAGS)('%s', (tag) => {
  const entry = (): CatalogEntry => getCatalog().find((candidate) => candidate.tagName === tag)!;

  it('shows the good items beside null and empty ones', async () => {
    const element = await mount(tag, { items: [null, { label: 'Kept object' }, undefined, {}, 'Kept text'] });
    expect(shown(element)).toContain('Kept object');
    expect(shown(element)).toContain('Kept text');
    expect(entry().props.safeParse({ state: 'ready', items: [null, 'Kept text'] }).success).toBe(true);
  });

  it.each([[{}], [null], ['text'], [5]])('renders without items when they are %j', async (items) => {
    const element = await mount(tag, { title: 'Still here', items });
    expect(shown(element)).toContain('Still here');
    expect(root(element).querySelector('[part="items"]')).toBeNull();
  });

  it('shows readable text for an object without a label', async () => {
    const element = await mount(tag, { items: [{ id: 'a1', amount: 5 }, { nested: { note: 'Deep' } }] });
    expect(shown(element)).toContain('a1');
    expect(shown(element)).toContain('Deep');
    expect(shown(element)).not.toContain('[object Object]');
  });

  it('keeps the id of a named item for the host, and says so where the items are described', async () => {
    const element = await mount(tag, { items: [{ label: 'Named item', id: 'host-key-7' }] });
    expect(shown(element)).toContain('Named item');
    expect(shown(element)).not.toContain('host-key-7');
    expect(entry().props.shape['items']?.description).toContain(
      'id is for the host and is not shown when the item has another name',
    );
  });

  it("shows an item's own detail, owner, date and status", async () => {
    const element = await mount(tag, {
      items: [{ label: 'Item', detail: 'Its detail', owner: 'Its owner', date: '2026-03-12', status: 'Its status', extra: 'Its extra' }],
    });
    for (const text of ['Its detail', 'Its owner', '2026-03-12', 'Its status', 'Its extra']) expect(shown(element)).toContain(text);
  });

  it('shows no heading without a title, and still has a readable name', async () => {
    const element = await mount(tag, { title: '' });
    expect(root(element).querySelector('h2')).toBeNull();
    expect(shown(element)).not.toContain(entry().name);
    expect(root(element).getAttribute('aria-label')).toBe(entry().states.ready.title);
    expect(root(element).getAttribute('aria-label')).not.toBe(entry().name);
  });

  it('draws no bar for a target of 0, and keeps the text', async () => {
    const element = await mount(tag, { value: 5, target: 0 });
    expect(root(element).querySelector('.metric-text')?.textContent).toBe('5 of 0');
    expect(root(element).querySelector('progress')).toBeNull();
  });

  it('stops the bar at the target when the value is above it', async () => {
    const element = await mount(tag, { value: 120, target: 80 });
    expect(root(element).querySelector('.metric-text')?.textContent).toBe('120 of 80');
    expect(root(element).querySelector('progress')?.getAttribute('max')).toBe('80');
    expect(root(element).querySelector('progress')?.getAttribute('value')).toBe('80');
  });

  it('shows a value without inventing a target, and nothing without either', async () => {
    expect(root(await mount(tag, { value: 0 })).querySelector('.metric')?.textContent?.trim()).toBe('0');
    expect(root(await mount(tag, {})).querySelector('.metric')).toBeNull();
  });

  it('reports the selected item exactly as the host sent it', async () => {
    const item = { label: 'Pick me', amount: 3, value: 4 };
    const element = await mount(tag, { items: [item] });
    const seen: unknown[] = [];
    document.body.addEventListener('aui-item-selected', (event) => seen.push((event as CustomEvent).detail.item), { once: true });
    buttons(element)[0]!.click();
    expect(seen).toEqual([item]);
    expect(seen[0]).toBe(item);
  });

  it('keeps the place of its items while loading, and hides them', async () => {
    const element = await mount(tag, { title: 'Kept', items: ['Kept text'], state: 'loading' });
    const kept = element.shadowRoot!.querySelector('.state-keep[data-kind="loading"] > .state-keep-content')!;
    expect(kept.textContent).toContain('Kept text');
    expect(kept.hasAttribute('inert')).toBe(true);
    element.items = [];
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('.state-keep')).toBeNull();
    expect(element.shadowRoot!.querySelector('.state[data-kind="loading"] .sk-block')).not.toBeNull();
  });

  it('keeps the content readable while streaming and offline', async () => {
    for (const state of ['streaming', 'offline']) {
      const element = await mount(tag, { state, items: ['Last known'] });
      expect(shown(element), state).toContain('Last known');
    }
  });
});
