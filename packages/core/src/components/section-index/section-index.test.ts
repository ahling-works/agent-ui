import { beforeEach, describe, expect, it } from 'vitest';
import './section-index.js';
import { SectionIndexEntry, type SectionIndex, type SectionIndexGroup } from './section-index.js';

const GROUPS: SectionIndexGroup[] = [
  { label: 'Overview', sections: [{ id: 'summary', label: 'Summary' }, { id: 'findings', label: 'Findings', count: 1234 }] },
  { label: 'Detail', sections: [{ id: 'risks', label: 'Risks', count: 0 }] },
];

async function mount(props: Partial<SectionIndex> = {}): Promise<SectionIndex> {
  const el = document.createElement('aui-section-index') as SectionIndex;
  Object.assign(el, { label: 'On this page', groups: GROUPS, currentId: 'findings', ...props });
  document.body.append(el);
  await settle(el);
  return el;
}

async function settle(el: SectionIndex): Promise<void> {
  while (!(await el.updateComplete));
}

async function set(el: SectionIndex, props: Partial<SectionIndex>): Promise<void> {
  Object.assign(el, props);
  await settle(el);
}

const rows = (el: SectionIndex) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('.section')];
const row = (el: SectionIndex, id: string) => rows(el).find((item) => item.dataset.focusKey === id)!;
const focused = (el: SectionIndex) => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset.focusKey;
const current = (el: SectionIndex) => rows(el).filter((item) => item.hasAttribute('aria-current')).map((item) => item.dataset.focusKey);
const stateKind = (el: SectionIndex) => el.shadowRoot!.querySelector('.state')?.getAttribute('data-kind') ?? 'ready';
const without = (id: string): SectionIndexGroup[] =>
  GROUPS.map((group) => ({ ...group, sections: group.sections.filter((section) => section.id !== id) }));

function requests(el: SectionIndex): string[] {
  const seen: string[] = [];
  el.addEventListener('aui-section-index-section-requested', (event) => seen.push((event as CustomEvent).detail.id));
  return seen;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('SectionIndex', () => {
  it('is a named landmark of lists named by their group headings', async () => {
    const el = await mount();
    expect(el.shadowRoot!.querySelector('nav')!.getAttribute('aria-label')).toBe('On this page');
    const names = [...el.shadowRoot!.querySelectorAll('ul')].map((list) => el.shadowRoot!.getElementById(list.getAttribute('aria-labelledby')!)!.textContent);
    expect(names).toEqual(['Overview', 'Detail']);
  });

  it('draws counts, zero included, and only where one was given', async () => {
    const el = await mount();
    expect(rows(el).map((item) => item.querySelector('.count')?.textContent)).toEqual([undefined, '1,234', '0']);
  });

  it('marks the section the host names and moves the marker only when told', async () => {
    const el = await mount();
    const seen = requests(el);
    expect(current(el)).toEqual(['findings']);
    expect(row(el, 'findings').getAttribute('aria-current')).toBe('location');
    row(el, 'risks').click();
    await settle(el);
    expect(seen).toEqual(['risks']);
    expect(current(el)).toEqual(['findings']);
    await set(el, { currentId: 'risks' });
    expect(current(el)).toEqual(['risks']);
    await set(el, { currentId: 'unknown' });
    expect(current(el)).toEqual([]);
  });

  it('asks again for the current section, because the page may have scrolled off it', async () => {
    const el = await mount();
    const seen = requests(el);
    row(el, 'findings').click();
    expect(seen).toEqual(['findings']);
  });

  it('does not repeat a request while Enter is held', async () => {
    const el = await mount();
    const press = (repeat: boolean) => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true });
      row(el, 'risks').dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect([press(false), press(true)]).toEqual([false, true]);
  });

  it('keeps focus where it is as the marker follows the scroll', async () => {
    const el = await mount();
    row(el, 'summary').focus();
    const before = row(el, 'summary');
    await set(el, { currentId: 'risks', groups: structuredClone(GROUPS) });
    expect(focused(el)).toBe('summary');
    expect(row(el, 'summary')).toBe(before);
  });

  it('moves focus to the next section when the focused one is removed, else the one before', async () => {
    const el = await mount();
    row(el, 'findings').focus();
    await set(el, { groups: without('findings') });
    expect(focused(el)).toBe('risks');
    await set(el, { groups: [{ sections: [{ id: 'summary', label: 'Summary' }] }] });
    expect(focused(el)).toBe('summary');
  });

  it('gives focus back after loading, unless the person has moved on', async () => {
    const el = await mount();
    row(el, 'risks').focus();
    await set(el, { state: 'loading' });
    await set(el, { state: 'ready' });
    expect(focused(el)).toBe('risks');
    const other = document.createElement('input');
    document.body.append(other);
    await set(el, { state: 'loading' });
    other.focus();
    await set(el, { state: 'ready' });
    expect(document.activeElement).toBe(other);
  });

  it('still jumps while offline, and not while sections are arriving', async () => {
    const el = await mount({ state: 'offline' });
    const seen = requests(el);
    row(el, 'risks').click();
    await set(el, { state: 'streaming' });
    row(el, 'summary').click();
    expect(row(el, 'summary').getAttribute('aria-disabled')).toBe('true');
    expect(seen).toEqual(['risks']);
  });

  it('focuses the current section, else the first', async () => {
    const el = await mount();
    el.focus();
    expect(focused(el)).toBe('findings');
    await set(el, { currentId: '' });
    el.focus();
    expect(focused(el)).toBe('summary');
  });

  it('leaves out a group with nothing in it, and is empty when all are', async () => {
    const el = await mount({ groups: [GROUPS[0]!, { label: 'Later', sections: [] }] });
    expect(el.shadowRoot!.querySelectorAll('.group')).toHaveLength(1);
    expect(stateKind(await mount({ groups: [] }))).toBe('empty');
    expect(stateKind(await mount({ groups: [{ sections: [] }] }))).toBe('empty');
  });

  it('shows the error state for input it cannot draw', async () => {
    const section = GROUPS[0]!.sections[0]!;
    const bad = [
      { label: '' },
      { groups: null },
      { groups: [null] },
      { groups: [{ sections: [section] }, { sections: [section] }] },
      { groups: [{ sections: [{ id: 'a', label: 'A', count: -1 }] }] },
      { groups: [0, 1].map((at) => ({ sections: Array.from({ length: 60 }, (_, index) => ({ id: `${at}-${index}`, label: 'A' })) })) },
    ];
    for (const props of bad) expect(stateKind(await mount(props as never))).toBe('error');
  });

  it('accepts its own preview', () => {
    expect(SectionIndexEntry.props.safeParse(SectionIndexEntry.preview!.props).success).toBe(true);
  });
});

describe('SectionIndex focus before it is drawn', () => {
  it('lands on the current section', async () => {
    const el = document.createElement('aui-section-index') as SectionIndex;
    Object.assign(el, { label: 'On this page', groups: GROUPS, currentId: 'findings' });
    document.body.append(el);
    el.focus();
    await el.updateComplete;
    expect(focused(el)).toBe('findings');
  });

  it('lands on the section that is current once the list arrives', async () => {
    const el = await mount({ groups: [], currentId: '', state: 'loading' });
    el.focus();
    await set(el, { groups: GROUPS, currentId: 'findings', state: 'ready' });
    expect(focused(el)).toBe('findings');
  });
});
