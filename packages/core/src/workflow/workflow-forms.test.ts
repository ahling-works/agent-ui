import { afterEach, describe, expect, it, vi } from 'vitest';
import { SURFACE_STATES } from '@ahling_dev/agent-ui-core';
import type { Chart } from '@ahling_dev/agent-ui-core/components/chart';
import type { WorkflowItem } from './items.js';
import type { WorkflowSurface } from './surface.js';
import '../components/appointment-board/appointment-board.js';
import '../components/approval-matrix/approval-matrix.js';
import '../components/case-timeline/case-timeline.js';
import '../components/cashflow-chart/cashflow-chart.js';
import '../components/clinical-timeline/clinical-timeline.js';
import '../components/inventory-heatmap/inventory-heatmap.js';
import '../components/ledger-table/ledger-table.js';
import '../components/medication-list/medication-list.js';
import '../components/privilege-banner/privilege-banner.js';
import '../components/production-board/production-board.js';
import '../components/risk-badge/risk-badge.js';
import '../components/workload-board/workload-board.js';

async function mount(tag: string, items: readonly WorkflowItem[], props: Partial<WorkflowSurface> = {}): Promise<ShadowRoot> {
  const element = document.createElement(tag) as WorkflowSurface;
  Object.assign(element, { items, ...props });
  document.body.append(element);
  await element.updateComplete;
  return element.shadowRoot!;
}

const texts = (scope: ParentNode, selector: string): string[] =>
  [...scope.querySelectorAll(selector)].map((node) => node.textContent!.replace(/\s+/g, ' ').trim());

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe.each(['aui-ledger-table', 'aui-approval-matrix'])('%s', (tag) => {
  it('is a table with a header per field and the host values untouched', async () => {
    const root = await mount(tag, [
      { label: 'First', amount: '1,250.00', status: 'Posted' },
      { label: 'Second', status: 'Pending', account: 1000 },
    ]);
    expect(texts(root, 'thead th[scope="col"]').slice(1)).toEqual(['Amount', 'Status', 'Account']);
    expect(texts(root, 'tbody th[scope="row"]')).toEqual(['First', 'Second']);
    expect(texts(root, 'tbody tr:first-child td')).toEqual(['1,250.00', 'Posted', 'Not given']);
    expect(texts(root, 'tbody tr:last-child td')).toEqual(['Not given', 'Pending', '1000']);
  });
});

describe.each(['aui-case-timeline', 'aui-clinical-timeline'])('%s', (tag) => {
  it('is an ordered list in the host order, each entry with its date', async () => {
    const root = await mount(tag, [{ label: 'Later', date: '2026-05-01' }, { label: 'Earlier', date: '3 March' }, { label: 'Undated' }]);
    expect(root.querySelector('ol[part="items"]')).not.toBeNull();
    expect(texts(root, 'li button')).toEqual(['Later', 'Earlier', 'Undated']);
    expect(texts(root, 'li .entry-date')).toEqual(['2026-05-01', '3 March', 'No date given']);
    expect(root.querySelectorAll('time')).toHaveLength(1);
  });
});

describe.each([
  ['aui-appointment-board', 'status', 'No status given'],
  ['aui-production-board', 'status', 'No status given'],
  ['aui-workload-board', 'owner', 'No owner given'],
])('%s', (tag, key, missing) => {
  it(`groups items into named columns by ${key}`, async () => {
    const root = await mount(tag, [{ label: 'A', [key]: 'One' }, { label: 'B', [key]: 'Two' }, { label: 'C', [key]: 'One' }, { label: 'D' }]);
    expect(texts(root, '.board-title')).toEqual(['One', 'Two', missing]);
    const lists = [...root.querySelectorAll('ul')];
    expect(lists.map((list) => texts(list, 'button'))).toEqual([['A', 'C'], ['B'], ['D']]);
    expect(lists.map((list) => root.getElementById(list.getAttribute('aria-labelledby')!)?.textContent)).toEqual(['One', 'Two', missing]);
  });
});

describe('aui-inventory-heatmap', () => {
  const ITEMS = [
    { label: 'Bolts', location: 'Dock A', value: 100 },
    { label: 'Bolts', location: 'Dock B', value: 20 },
    { label: 'Washers', location: 'Dock A', value: 0 },
    { label: 'Nuts', location: 'Dock B' },
  ];

  it('is a grid of items by location with every count as text', async () => {
    const root = await mount('aui-inventory-heatmap', ITEMS);
    expect(texts(root, 'thead th')).toEqual(['Item', 'Dock A', 'Dock B']);
    expect(texts(root, 'tbody th')).toEqual(['Bolts', 'Washers', 'Nuts']);
    expect(texts(root, 'tbody td')).toEqual(['100', '20', '0', 'Not given', 'Not given', 'No count given']);
  });

  it('tints by size, and leaves 0 and a missing count untinted', async () => {
    const root = await mount('aui-inventory-heatmap', ITEMS);
    expect([...root.querySelectorAll('.count')].map((cell) => cell.getAttribute('data-tint'))).toEqual(['5', '1', '0', '0']);
  });

  it('names a count sent as text, which has no tint', async () => {
    const root = await mount('aui-inventory-heatmap', [...ITEMS, { label: 'Nuts', location: 'Dock A', value: 'about 500' }]);
    expect(texts(root, '.left-out')).toEqual(['No tint, because the count was not sent as a number: Nuts (Dock A).']);
    expect(texts(await mount('aui-inventory-heatmap', ITEMS), '.left-out')).toEqual([]);
  });

  it('keeps both counts when an item is counted twice in one location', async () => {
    const root = await mount('aui-inventory-heatmap', [ITEMS[0]!, { ...ITEMS[0]!, value: 7 }]);
    expect(texts(root, 'td button')).toEqual(['100', '7']);
  });
});

describe('aui-cashflow-chart', () => {
  const chartOf = (root: ShadowRoot) => root.querySelector<Chart>('aui-chart');

  it('plots the numbers of each period and lists every period below', async () => {
    const root = await mount('aui-cashflow-chart', [
      { label: 'January', inflow: 120, outflow: 90 }, { label: 'February', inflow: 95, outflow: 110, runway: '6 months' },
    ]);
    expect(chartOf(root)?.categories).toEqual(['January', 'February']);
    expect(chartOf(root)?.series).toEqual([{ name: 'Inflow', values: [120, 95] }, { name: 'Outflow', values: [90, 110] }]);
    expect(texts(root, '.items button')).toEqual(['January', 'February']);
    expect(root.querySelector('.items')?.textContent).toContain('6 months');
  });

  it('leaves out an amount with a hole and says so, instead of plotting 0', async () => {
    const root = await mount('aui-cashflow-chart', [
      { label: 'January', inflow: 1, net: 1 }, { label: 'February', inflow: 2 }, { label: 'March', inflow: 3, net: 3 },
    ]);
    expect(chartOf(root)?.series).toEqual([{ name: 'Inflow', values: [1, 2, 3] }]);
    expect(chartOf(root)?.note).toBe('Amounts left out, because some periods have no number for them: Net.');
  });

  it.each([
    ['without amounts', { label: 'March', runway: '5 months' }],
    ['with text amounts', { label: 'March', inflow: 'about 100' }],
  ])('names a period %s that the chart leaves out', async (_kind, march) => {
    const root = await mount('aui-cashflow-chart', [
      { label: 'January', inflow: 1 }, { label: 'February', inflow: 2 }, march, { label: 'April', inflow: 4 },
    ]);
    expect(chartOf(root)?.categories).toEqual(['January', 'February', 'April']);
    expect(chartOf(root)?.series).toEqual([{ name: 'Inflow', values: [1, 2, 4] }]);
    expect(chartOf(root)?.note).toBe('Periods left out, because they have no amount sent as a number: March.');
    expect(texts(root, '.items button')).toEqual(['January', 'February', 'March', 'April']);
  });

  it('names an amount that was only sent as text, and nothing about one never sent', async () => {
    const root = await mount('aui-cashflow-chart', [{ label: 'January', inflow: 1, outflow: 'about 3' }]);
    expect(chartOf(root)?.note).toBe('Amounts left out, because some periods have no number for them: Outflow.');
  });

  it('names the last periods an amount has no number for', async () => {
    const root = await mount('aui-cashflow-chart', [{ label: 'January', inflow: 1, net: 1 }, { label: 'February', inflow: 2 }]);
    expect(chartOf(root)?.note).toBe('Net has no number for: February.');
  });

  it('says why there is no chart when every amount has a hole', async () => {
    const root = await mount('aui-cashflow-chart', [
      { label: 'January', inflow: 1 }, { label: 'February', outflow: 2 }, { label: 'March', inflow: 3 },
    ]);
    expect(chartOf(root)).toBeNull();
    expect(texts(root, '.left-out')).toEqual(['Amounts left out, because some periods have no number for them: Inflow, Outflow.']);
  });

  it('says nothing when it plots everything', async () => {
    const root = await mount('aui-cashflow-chart', [{ label: 'January', inflow: 1, outflow: 2, net: -1, runway: '6 months' }]);
    expect(chartOf(root)?.note).toBe('');
  });

  it('draws no chart without numbers, and keeps the periods', async () => {
    const root = await mount('aui-cashflow-chart', [{ label: 'January', inflow: 'about 100' }]);
    expect(chartOf(root)).toBeNull();
    expect(texts(root, '.left-out')).toEqual(['No chart, because no period has an amount sent as a number.']);
    expect(root.querySelector('.items')?.textContent).toContain('about 100');
  });

  it('reports the period behind a selected point', async () => {
    const items = [{ label: 'January', inflow: 1 }, { label: 'February', inflow: 2 }];
    const root = await mount('aui-cashflow-chart', items);
    const seen: unknown[] = [];
    root.host.addEventListener('aui-item-selected', (event) => seen.push((event as CustomEvent).detail.item));
    chartOf(root)!.dispatchEvent(new CustomEvent('aui-chart-selection-requested', { detail: { kind: 'point', categoryIndex: 1 } }));
    chartOf(root)!.dispatchEvent(new CustomEvent('aui-chart-selection-requested', { detail: { kind: 'series', seriesIndex: 0 } }));
    expect(seen).toEqual([items[1]]);
  });
});

describe('an item without a label', () => {
  it.each([
    ['aui-case-timeline', { date: '2026-05-01', court: 'North' }, '.entry-date', '2026-05-01'],
    ['aui-production-board', { status: 'Running', line: 3 }, '.board-title', 'Running'],
    ['aui-inventory-heatmap', { location: 'Dock A', value: 5 }, 'thead th:last-child', 'Dock A'],
    ['aui-ledger-table', { status: 'Posted', amount: 5 }, 'tbody td:nth-child(2)', 'Posted'],
  ])('%s still puts the field that names it in its place', async (tag, item, selector, text) => {
    expect(texts(await mount(tag, [item]), selector)).toEqual([text]);
  });

  it('is not repeated below its own name', async () => {
    const root = await mount('aui-medication-list', [{ dose: '5 mg', route: 'By mouth' }]);
    expect(texts(root, 'li button')).toEqual(['Dose: 5 mg']);
    expect(texts(root, 'li dt')).toEqual(['Route']);
  });
});

describe.each([
  'aui-ledger-table', 'aui-approval-matrix', 'aui-inventory-heatmap',
  'aui-appointment-board', 'aui-production-board', 'aui-workload-board',
])('%s in a narrow space', (tag) => {
  const width = (name: 'clientWidth' | 'scrollWidth', value: number) =>
    vi.spyOn(HTMLElement.prototype, name, 'get').mockReturnValue(value);

  it('says in words that it scrolls sideways, and only when it does', async () => {
    width('clientWidth', 356);
    const content = width('scrollWidth', 460);
    const root = await mount(tag, [{ label: 'First', status: 'Open', owner: 'Ada' }]);
    const region = root.querySelector('[part="items"]')!;
    expect(region.hasAttribute('data-inline-overflow')).toBe(true);
    expect(region.previousElementSibling?.className).toBe('scroll-hint');
    expect(region.previousElementSibling?.textContent).toBe('Scroll sideways to see more');
    expect(region.querySelector('button')).not.toBeNull();

    content.mockReturnValue(356);
    const host = root.host as WorkflowSurface;
    host.requestUpdate();
    await host.updateComplete;
    expect(region.hasAttribute('data-inline-overflow')).toBe(false);
  });
});

describe('aui-risk-badge', () => {
  it('names the level in words, and says when none was given', async () => {
    expect(texts(await mount('aui-risk-badge', [], { status: 'High' }), '.risk')).toEqual(['Risk level: High']);
    expect(texts(await mount('aui-risk-badge', []), '.risk')).toEqual(['Risk level: Not given']);
  });
});

describe('aui-privilege-banner', () => {
  it('is a note whose marking stands outside the item list', async () => {
    const root = await mount('aui-privilege-banner', ['Advice memo'], { status: 'Attorney work product' });
    const marking = root.querySelector('[role="note"] [part="status"]')!;
    expect(marking.textContent).toBe('Attorney work product');
    expect(marking.closest('[part="items"]')).toBeNull();
  });

  it.each(SURFACE_STATES)('shows the marking once, inside the note, while %s', async (state) => {
    for (const [status, marking] of [['Attorney work product', 'Attorney work product'], ['', 'Privileged and confidential']]) {
      const root = await mount('aui-privilege-banner', [], { state, status: status! });
      expect(texts(root, '[part="status"]')).toEqual([marking]);
      expect(root.querySelectorAll('[role="note"]')).toHaveLength(1);
      expect(root.querySelector('[role="note"] [part="status"]')?.closest('[inert], [aria-hidden="true"], .state')).toBeNull();
      expect(root.querySelector('.state')?.getAttribute('data-kind')).toBe(state === 'ready' ? undefined : state);
    }
  });

  it('keeps the marking readable while its content is still loading', async () => {
    const root = await mount('aui-privilege-banner', ['Advice memo'], { state: 'loading', status: 'Attorney work product' });
    expect(texts(root, '[part="status"]')).toEqual(['Attorney work product']);
    expect(root.querySelector('[part="status"]')?.closest('[inert], [aria-hidden="true"], .state')).toBeNull();
    expect(root.querySelector('.arriving [inert] [part="items"]')).not.toBeNull();
  });

  it('is never without a marking', async () => {
    expect(texts(await mount('aui-privilege-banner', []), '[part="status"]')).toEqual(['Privileged and confidential']);
  });
});

describe('aui-medication-list', () => {
  it('shows every field in the host order and exact spelling', async () => {
    const root = await mount('aui-medication-list', [
      { name: 'Warfarin', dose: '2.50 mg', schedule: 'Evening' }, { name: 'Aspirin', dose: '75 mg' },
    ]);
    expect(texts(root, 'li button')).toEqual(['Warfarin', 'Aspirin']);
    expect(texts(root, 'li:first-child dd')).toEqual(['2.50 mg', 'Evening']);
  });
});
