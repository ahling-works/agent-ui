import { beforeEach, describe, expect, it } from 'vitest';
import { setLocaleContext, clearLocaleContext } from '../../localization.js';
import './segmented-control.js';
import { SegmentedControlEntry, type SegmentedControl, type SegmentedControlOption } from './segmented-control.js';

const OPTIONS: SegmentedControlOption[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week', count: 1200 },
  { value: 'month', label: 'Month', disabled: true },
  { value: 'year', label: 'Year' },
];

async function mount(props: Partial<SegmentedControl> = {}): Promise<SegmentedControl> {
  const el = document.createElement('aui-segmented-control') as SegmentedControl;
  Object.assign(el, { label: 'Time range', options: OPTIONS, value: 'day', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

async function set(el: SegmentedControl, props: Partial<SegmentedControl>): Promise<void> {
  Object.assign(el, props);
  await settle(el);
}

async function settle(el: SegmentedControl): Promise<void> {
  while (!(await el.updateComplete));
}

const radios = (el: SegmentedControl) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
const radio = (el: SegmentedControl, value: string) => radios(el).find((item) => item.dataset.focusKey === value)!;
const focused = (el: SegmentedControl) => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset.focusKey;
const tabStops = (el: SegmentedControl) => radios(el).filter((item) => item.tabIndex === 0).map((item) => item.dataset.focusKey);
const stateKind = (el: SegmentedControl) => el.shadowRoot!.querySelector('.state')?.getAttribute('data-kind') ?? 'ready';

function requests(el: SegmentedControl): string[] {
  const seen: string[] = [];
  el.addEventListener('aui-segmented-control-selection-requested', (event) => seen.push((event as CustomEvent).detail.value));
  return seen;
}

async function press(el: SegmentedControl, value: string, key: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  radio(el, value).dispatchEvent(event);
  await settle(el);
  return event;
}

beforeEach(() => {
  document.body.innerHTML = '';
  clearLocaleContext(document);
});

describe('SegmentedControl', () => {
  it('is a named radio group with the host value checked and one tab stop', async () => {
    const el = await mount({ value: 'week' });
    const group = el.shadowRoot!.querySelector('[role="radiogroup"]')!;
    expect(group.getAttribute('aria-label')).toBe('Time range');
    expect(radios(el).map((item) => item.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false', 'false']);
    expect(tabStops(el)).toEqual(['week']);
  });

  it('writes a count in the reader locale', async () => {
    setLocaleContext(document, { locale: 'de-DE' });
    const el = await mount();
    expect(radio(el, 'week').textContent!.replace(/\s+/g, ' ')).toBe('Week 1.200');
  });

  it('reports a press and waits for the host to change the value', async () => {
    const el = await mount();
    const seen = requests(el);
    radio(el, 'week').click();
    await settle(el);
    expect(seen).toEqual(['week']);
    expect(radio(el, 'day').getAttribute('aria-checked')).toBe('true');
    await set(el, { value: 'week' });
    expect(radio(el, 'week').getAttribute('aria-checked')).toBe('true');
  });

  it('says nothing for the current value, unless it takes back an unanswered request', async () => {
    const el = await mount();
    const seen = requests(el);
    radio(el, 'day').click();
    expect(seen).toEqual([]);
    radio(el, 'week').click();
    radio(el, 'day').click();
    expect(seen).toEqual(['week', 'day']);
    radio(el, 'day').click();
    expect(seen).toEqual(['week', 'day']);
  });

  it('moves and asks with the arrows, skipping an unavailable option and wrapping', async () => {
    const el = await mount({ value: 'week' });
    const seen = requests(el);
    radio(el, 'week').focus();
    expect((await press(el, 'week', 'ArrowRight')).defaultPrevented).toBe(true);
    expect(focused(el)).toBe('year');
    await press(el, 'year', 'ArrowDown');
    expect(focused(el)).toBe('day');
    await press(el, 'day', 'End');
    await press(el, 'year', 'Home');
    await press(el, 'day', 'ArrowUp');
    expect(seen).toEqual(['year', 'day', 'year', 'day', 'year']);
    expect(tabStops(el)).toEqual(['year']);
  });

  it('reverses the horizontal arrows in a right-to-left page', async () => {
    const el = await mount({ dir: 'rtl' });
    radio(el, 'day').focus();
    await press(el, 'day', 'ArrowLeft');
    expect(focused(el)).toBe('week');
  });

  it('answers a held key once', async () => {
    const el = await mount();
    const seen = requests(el);
    radio(el, 'day').focus();
    await press(el, 'day', 'ArrowRight');
    const held = await press(el, 'week', 'ArrowRight', { repeat: true });
    expect(held.defaultPrevented).toBe(true);
    expect((await press(el, 'week', 'Enter', { repeat: true })).defaultPrevented).toBe(true);
    expect(seen).toEqual(['week']);
    expect(focused(el)).toBe('week');
  });

  it('leaves a browser shortcut alone', async () => {
    const el = await mount();
    const seen = requests(el);
    expect((await press(el, 'day', 'ArrowRight', { altKey: true })).defaultPrevented).toBe(false);
    expect(seen).toEqual([]);
  });

  it('gives the tab stop back to the chosen option when focus leaves', async () => {
    const el = await mount();
    radio(el, 'day').focus();
    await press(el, 'day', 'ArrowRight');
    expect(tabStops(el)).toEqual(['week']);
    radio(el, 'week').blur();
    await settle(el);
    expect(tabStops(el)).toEqual(['day']);
  });

  it('does not move focus when a late answer to an earlier press arrives', async () => {
    const el = await mount();
    const seen = requests(el);
    radio(el, 'week').focus();
    radio(el, 'week').click();
    await press(el, 'week', 'ArrowRight');
    await set(el, { value: 'week' });
    expect(focused(el)).toBe('year');
    expect(seen).toEqual(['week', 'year']);
  });

  it('keeps the same focused control when the host sends an equal new array', async () => {
    const el = await mount();
    const before = radio(el, 'week');
    before.focus();
    await set(el, { options: structuredClone(OPTIONS) });
    expect(radio(el, 'week')).toBe(before);
    expect(focused(el)).toBe('week');
  });

  it('moves focus to the tab stop when the focused option is removed', async () => {
    const el = await mount();
    radio(el, 'week').focus();
    await set(el, { options: OPTIONS.filter((option) => option.value !== 'week') });
    expect(focused(el)).toBe('day');
  });

  it('gives focus back after passing through loading', async () => {
    const el = await mount();
    radio(el, 'week').focus();
    await set(el, { state: 'loading' });
    await set(el, { state: 'ready' });
    expect(focused(el)).toBe('week');
  });

  it('does not take focus back once the person has gone elsewhere', async () => {
    const other = document.createElement('input');
    document.body.append(other);
    const el = await mount();
    radio(el, 'week').focus();
    await set(el, { state: 'loading' });
    other.focus();
    other.blur();
    await set(el, { state: 'ready' });
    expect(focused(el)).toBeUndefined();
    radio(el, 'week').focus();
    await set(el, { state: 'loading' });
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await set(el, { state: 'ready' });
    expect(focused(el)).toBeUndefined();
  });

  it('refuses presses and keys while disabled, offline, streaming or loading', async () => {
    const el = await mount({ disabled: true });
    const seen = requests(el);
    radio(el, 'week').click();
    await press(el, 'day', 'ArrowRight');
    expect(radio(el, 'week').getAttribute('aria-disabled')).toBe('true');
    for (const state of ['offline', 'streaming', 'loading'] as const) {
      await set(el, { disabled: false, state });
      radio(el, 'week').click();
      await press(el, 'day', 'ArrowRight');
    }
    await set(el, { state: 'ready' });
    radio(el, 'month').click();
    expect(seen).toEqual([]);
  });

  it('focuses the chosen option, before the first render too, and ignores focus while detached', async () => {
    const el = document.createElement('aui-segmented-control') as SegmentedControl;
    expect(() => el.focus()).not.toThrow();
    Object.assign(el, { label: 'Time range', options: OPTIONS, value: 'week' });
    document.body.append(el);
    el.focus();
    await settle(el);
    expect(focused(el)).toBe('week');
  });

  it('shows the designed state for input it cannot draw', async () => {
    expect(stateKind(await mount({ options: [] }))).toBe('empty');
    const bad: Partial<SegmentedControl>[] = [
      { label: ' ' },
      { options: [...OPTIONS, { value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }] },
      { options: [OPTIONS[0]!, OPTIONS[0]!] },
      { options: [{ value: 'x', label: 'x'.repeat(41) }, OPTIONS[0]!] },
      { options: null as never },
      { options: [null, 3] as never },
      { value: 7 as never },
      { size: 'huge' as never },
    ];
    for (const props of bad) expect(stateKind(await mount(props)), JSON.stringify(props)).toBe('error');
  });

  it('still draws when the host has narrowed the set to one option', async () => {
    const el = await mount({ options: OPTIONS.slice(0, 1) });
    expect(stateKind(el)).toBe('ready');
    expect(tabStops(el)).toEqual(['day']);
  });

  it('draws markup in a label as text', async () => {
    const el = await mount({ options: [{ value: 'a', label: '<b>Bold</b>' }, { value: 'b', label: 'B' }] });
    expect(radio(el, 'a').querySelector('b')).toBeNull();
    expect(radio(el, 'a').textContent).toBe('<b>Bold</b>');
  });

  it('accepts its own preview and refuses duplicate values in the schema', () => {
    const { props } = SegmentedControlEntry.preview!;
    expect(SegmentedControlEntry.props.safeParse(props).success).toBe(true);
    expect(SegmentedControlEntry.props.safeParse({ ...props, options: [OPTIONS[0], OPTIONS[0]] }).success).toBe(false);
  });
});
