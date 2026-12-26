import { describe, it, expect, beforeEach } from 'vitest';
import './tabs.js';
import { TabsEntry, type Tab, type Tabs } from './tabs.js';

const TABS: Tab[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'documents', label: 'Documents', badge: '12' },
  { id: 'people', label: 'People' },
];

async function mount(props: Partial<Tabs> = {}): Promise<Tabs> {
  const el = document.createElement('aui-tabs') as Tabs;
  Object.assign(el, { tabs: TABS, current: 'documents', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function tabButtons(el: Tabs): HTMLButtonElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.tab') ?? [])];
}

/** Every `part` token emitted anywhere in the shadow root, as the guard reads it. */
function emittedParts(el: Tabs): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

async function press(el: Tabs, index: number, key: string): Promise<void> {
  el.addEventListener(
    'aui-tab-selected',
    (event) => {
      el.current = (event as CustomEvent<{ id: string }>).detail.id;
    },
    { once: true },
  );
  tabButtons(el)[index]?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  await el.updateComplete;
}

describe('Tabs element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders one tab per view, in order, inside a tablist', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('[role="tablist"]')).not.toBeNull();
    expect(tabButtons(el)).toHaveLength(3);
    expect(tabButtons(el).map((tab) => tab.getAttribute('role'))).toEqual(['tab', 'tab', 'tab']);
    expect(tabButtons(el)[0]?.textContent).toContain('Overview');
    expect(el.shadowRoot?.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe(
      'Views',
    );
  });

  it('marks exactly one tab selected, and it is the current one', async () => {
    const el = await mount();
    const selected = tabButtons(el).filter((tab) => tab.getAttribute('aria-selected') === 'true');
    expect(selected).toHaveLength(1);
    expect(selected[0]?.textContent).toContain('Documents');
  });

  it('keeps a SINGLE roving tab stop on the selected tab', async () => {
    // The keyboard guard exempts tabindex="-1" only inside a composite that
    // keeps exactly one member at tabindex="0". Zero would make the whole
    // strip unreachable by Tab; two would mean it is not roving at all.
    const el = await mount();
    expect(tabButtons(el).map((tab) => tab.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
    const list = el.shadowRoot!.querySelector('[role="tablist"]')!;
    expect(list.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  });

  it('falls back to the first tab when current names no view, keeping one tab stop', async () => {
    // The ordinary disagreement: a host swaps the set and leaves the old id
    // behind. Selecting nothing would leave the strip with no tab stop at all.
    const el = await mount({ current: 'gone' });
    expect(tabButtons(el).map((tab) => tab.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    expect(tabButtons(el)[0]?.getAttribute('aria-selected')).toBe('true');
  });

  it('points every tab at the panel, and the panel back at the selected tab', async () => {
    const el = await mount();
    const panel = el.shadowRoot!.querySelector('[role="tabpanel"]')!;
    for (const tab of tabButtons(el)) {
      expect(tab.getAttribute('aria-controls')).toBe(panel.id);
      // The IDREF has to resolve inside this shadow root, not the document.
      expect(el.shadowRoot?.getElementById(tab.getAttribute('aria-controls')!)).toBe(panel);
    }
    const labelledBy = panel.getAttribute('aria-labelledby')!;
    expect(el.shadowRoot?.getElementById(labelledBy)?.textContent).toContain('Documents');
  });

  it('builds its DOM ids from the index, so an id with a space cannot break the IDREFs', async () => {
    const el = await mount({
      tabs: [
        { id: 'two words', label: 'First' },
        { id: 'ok', label: 'Second' },
      ],
      current: 'two words',
    });
    const panel = el.shadowRoot!.querySelector('[role="tabpanel"]')!;
    expect(panel.getAttribute('aria-labelledby')).toBe('tab-0');
    expect(el.shadowRoot?.getElementById('tab-0')?.textContent).toContain('First');
  });

  it('moves and activates with Left/Right, wrapping at both ends', async () => {
    const el = await mount({ current: 'overview' });
    await press(el, 0, 'ArrowRight');
    expect(el.current).toBe('documents');
    await press(el, 1, 'ArrowLeft');
    expect(el.current).toBe('overview');
    await press(el, 0, 'ArrowLeft');
    expect(el.current).toBe('people');
  });

  it('reverses Left/Right movement in RTL', async () => {
    const el = await mount({ current: 'documents', dir: 'rtl' });
    await press(el, 1, 'ArrowRight');
    expect(el.current).toBe('overview');
    await press(el, 0, 'ArrowLeft');
    expect(el.current).toBe('documents');
  });

  it('jumps to the ends with Home and End', async () => {
    const el = await mount({ current: 'documents' });
    await press(el, 1, 'End');
    expect(el.current).toBe('people');
    await press(el, 2, 'Home');
    expect(el.current).toBe('overview');
  });

  it('leaves Up and Down alone — a horizontal tablist does not own them', async () => {
    const el = await mount({ current: 'overview' });
    await press(el, 0, 'ArrowDown');
    await press(el, 0, 'ArrowUp');
    expect(el.current).toBe('overview');
  });

  it('reports each switch once, and says nothing when the same tab is pressed again', async () => {
    const el = await mount({ current: 'overview' });
    const seen: string[] = [];
    el.addEventListener('aui-tab-selected', (event) => {
      const id = (event as CustomEvent<{ id: string }>).detail.id;
      seen.push(id);
      el.current = id;
    });
    tabButtons(el)[2]?.click();
    await el.updateComplete;
    tabButtons(el)[2]?.click();
    await el.updateComplete;
    expect(seen).toEqual(['people']);
  });

  it('requests a view without mutating host-controlled current when the host rejects it', async () => {
    const el = await mount({ current: 'overview' });
    const seen: string[] = [];
    el.addEventListener('aui-tab-selected', (event) => {
      seen.push((event as CustomEvent<{ id: string }>).detail.id);
    });
    tabButtons(el)[1]?.click();
    await el.updateComplete;
    expect(seen).toEqual(['documents']);
    expect(el.current).toBe('overview');
    expect(tabButtons(el).map((tab) => tab.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'false',
    ]);
  });

  it('carries the badge inside the tab, so it joins the accessible name', async () => {
    const el = await mount();
    expect(tabButtons(el)[1]?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Documents 12');
  });

  it('coerces an unrecognised variant to line rather than losing the selected marker', async () => {
    const el = await mount({ variant: 'segmented' as Tabs['variant'] });
    expect(el.variant).toBe('line');
    expect(el.getAttribute('variant')).toBe('line');
  });

  it('shows the empty state rather than an empty tablist', async () => {
    const el = await mount({ tabs: [] });
    expect(el.shadowRoot?.querySelector('[role="tablist"]')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('rejects malformed, duplicate, and oversized tab collections', async () => {
    const cases: unknown[] = [
      null,
      [{ id: 'same', label: 'One' }, { id: 'same', label: 'Two' }],
      Array.from({ length: 101 }, (_, index) => ({ id: `tab-${index}`, label: `Tab ${index}` })),
      [{ id: 'ok', label: '' }],
    ];
    for (const tabs of cases) {
      const el = await mount({ tabs: tabs as Tab[] });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      expect(tabButtons(el)).toHaveLength(0);
      el.remove();
    }
  });

  it('sends host focus to the selected tab', async () => {
    const el = await mount({ current: 'people' });
    el.focus();
    expect(el.shadowRoot?.activeElement).toBe(tabButtons(el)[2]);
  });

  it('keeps focus on the same tab identity when tabs reorder', async () => {
    const el = await mount({ current: 'documents' });
    tabButtons(el)[1]?.focus();
    el.tabs = [TABS[1]!, TABS[0]!, TABS[2]!];
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBe(tabButtons(el)[0]);
    expect((el.shadowRoot?.activeElement as HTMLElement | null)?.dataset['tabId']).toBe(
      'documents',
    );
  });

  it('releases focus when the focused tab disappears', async () => {
    const el = await mount({ current: 'documents' });
    tabButtons(el)[1]?.focus();
    el.tabs = [TABS[0]!, TABS[2]!];
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBeNull();
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'switching' as Tabs['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('draws the strip and a panel-shaped block while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelectorAll('.sk-line')).toHaveLength(3);
    expect(el.shadowRoot?.querySelector('.sk-block')).not.toBeNull();
  });

  it('keeps the strip and panel on screen under offline, with the stale marker beside them', async () => {
    const el = await mount({ state: 'offline' });
    expect(tabButtons(el)).toHaveLength(3);
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('keeps the strip and panel on screen under streaming, with the live indicator beside them', async () => {
    const el = await mount({ state: 'streaming' });
    expect(tabButtons(el)).toHaveLength(3);
    expect(el.shadowRoot?.querySelectorAll('.state-dots i')).toHaveLength(3);
  });
});

describe('Tabs entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(TabsEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(TabsEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('projects the panel content, because the host owns what a view contains', () => {
    expect(TabsEntry.acceptsChildren).toBe(true);
  });

  it('emits exactly the parts it declares, and declares exactly what it emits', async () => {
    const seen = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      for (const variant of ['line', 'pill'] as const) {
        const el = await mount({ state, variant });
        for (const part of emittedParts(el)) seen.add(part);
        el.remove();
      }
    }
    expect([...seen].sort()).toEqual([...TabsEntry.parts].sort());
  });

  it('bounds and de-duplicates the public tabs schema', () => {
    const duplicate = TABS.map((tab) => ({ ...tab, id: 'same' }));
    const oversized = Array.from({ length: 101 }, (_, index) => ({
      id: `tab-${index}`,
      label: `Tab ${index}`,
    }));
    expect(TabsEntry.props.shape.tabs?.safeParse(duplicate).success).toBe(false);
    expect(TabsEntry.props.shape.tabs?.safeParse(oversized).success).toBe(false);
  });

  it('ignores focus before it is connected', () => {
    expect(() => document.createElement('aui-tabs').focus()).not.toThrow();
  });

  it('names the strip from label, and as "Views" when none is given', async () => {
    const name = (el: Tabs) => el.shadowRoot?.querySelector('[role=tablist]')?.getAttribute('aria-label');
    expect(name(await mount({ label: 'Run details' }))).toBe('Run details');
    expect(name(await mount({ label: '  ' }))).toBe('Views');
  });
});
