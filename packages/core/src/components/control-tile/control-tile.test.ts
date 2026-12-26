import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './control-tile.js';
import { CONTROL_TILE_CONDITIONS, CONTROL_TILE_LIMITS, ControlTileEntry, type ControlTile } from './control-tile.js';

const UNTIL = '2026-03-04T17:30:00Z';
const NOW = '2026-03-04T15:10:00Z';

async function mount(props: Partial<ControlTile> = {}): Promise<ControlTile> {
  const el = document.createElement('aui-control-tile') as ControlTile;
  Object.assign(el, { label: 'Porch light', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

async function set(el: ControlTile, props: Partial<ControlTile>): Promise<void> {
  Object.assign(el, props);
  await el.updateComplete;
}

const $ = <T extends Element = HTMLElement>(el: ControlTile, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const toggle = (el: ControlTile) => $<HTMLButtonElement>(el, '[part="switch"]')!;
const cancel = (el: ControlTile) => $<HTMLButtonElement>(el, '[part="timer-cancel"]');
const words = (el: ControlTile, part: string) => $(el, `[part="${part}"]`)?.textContent?.trim();
const stateKind = (el: ControlTile) => $(el, '[part~="state"]')?.getAttribute('data-kind') ?? null;

function events(el: ControlTile, name: string): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener(`aui-control-tile-${name}`, (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

beforeEach(() => {
  clearLocaleContext(document);
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ControlTile', () => {
  it('names the switch after the thing and describes it with its status in words', async () => {
    const el = await mount({ checked: true, detail: 'Front of the house' });
    expect(toggle(el).getAttribute('role')).toBe('switch');
    expect(toggle(el).getAttribute('aria-checked')).toBe('true');
    expect($(el, '#label')?.textContent).toBe('Porch light');
    expect(toggle(el).getAttribute('aria-labelledby')).toBe('label');
    expect(toggle(el).getAttribute('aria-describedby')).toBe('status');
    expect(words(el, 'status')).toBe('On');
    expect(words(el, 'detail')).toBe('Front of the house');
  });

  it.each([
    ['steady', 'On', 'Off'],
    ['pending', 'Still on, waiting for an answer', 'Still off, waiting for an answer'],
    ['settled', 'On, done', 'Off, done'],
    ['unavailable', 'Not responding, last known on', 'Not responding, last known off'],
    ['attention', 'On, needs attention', 'Off, needs attention'],
  ] as const)('says %s in words for both positions', async (condition, on, off) => {
    const el = await mount({ condition, reason: 'Look at it.', checked: true });
    expect(words(el, 'status')).toBe(on);
    await set(el, { checked: false });
    expect(words(el, 'status')).toBe(off);
  });

  it('gives the reason only while it applies, and ties it to the switch', async () => {
    const el = await mount({ condition: 'attention', reason: 'The filter is full.' });
    expect(words(el, 'reason')).toBe('The filter is full.');
    expect(toggle(el).getAttribute('aria-describedby')).toBe('status reason');
    await set(el, { condition: 'steady' });
    expect(words(el, 'reason')).toBeUndefined();
  });
});

describe('ControlTile requests', () => {
  it('reports the wanted position and never moves by itself', async () => {
    const el = await mount();
    const seen = events(el, 'change-requested');
    toggle(el).click();
    await el.updateComplete;
    expect(seen).toEqual([{ checked: true }]);
    expect(toggle(el).getAttribute('aria-checked')).toBe('false');
    expect(el.checked).toBe(false);
  });

  it('repeats the same request on a second press instead of undoing the first', async () => {
    const el = await mount({ checked: true });
    const seen = events(el, 'change-requested');
    toggle(el).click();
    toggle(el).click();
    expect(seen).toEqual([{ checked: false }, { checked: false }]);
  });

  it('ignores a held key but not a fresh one', async () => {
    const el = await mount();
    const key = (repeat: boolean, name = 'Enter') => {
      const event = new KeyboardEvent('keydown', { key: name, repeat, bubbles: true, cancelable: true });
      toggle(el).dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect([key(false), key(true), key(true, ' '), key(true, 'Tab')]).toEqual([false, true, true, false]);
  });

  it.each(['pending', 'unavailable'] as const)('refuses a press while %s, and stays focusable', async (condition) => {
    const el = await mount({ checked: true, condition, until: UNTIL, now: NOW });
    const seen = [events(el, 'change-requested'), events(el, 'timer-cancel-requested')];
    toggle(el).click();
    cancel(el)?.click();
    expect(seen).toEqual([[], []]);
    expect(toggle(el).disabled).toBe(false);
    expect(toggle(el).getAttribute('aria-disabled')).toBe('true');
  });

  it('keeps focus on the switch from the press through the answer', async () => {
    const el = await mount();
    toggle(el).focus();
    toggle(el).click();
    await set(el, { condition: 'pending' });
    expect(el.shadowRoot!.activeElement).toBe(toggle(el));
    await set(el, { condition: 'settled', checked: true });
    expect(el.shadowRoot!.activeElement).toBe(toggle(el));
  });

  it('reads out the answer to a press, and nothing the thing does on its own', async () => {
    const el = await mount();
    const said = () => $(el, '[part="announcer"]')!.textContent;
    await set(el, { checked: true });
    expect(said()).toBe('');
    toggle(el).click();
    await set(el, { condition: 'pending' });
    expect(said()).toBe('Porch light: Still on, waiting for an answer');
    await set(el, { condition: 'settled', checked: false });
    expect(said()).toBe('Porch light: Off, done');
    await set(el, { condition: 'steady' });
    await set(el, { checked: true });
    expect(said()).toBe('Porch light: Off, done');
  });
});

describe('ControlTile timer', () => {
  it('shows the end time in the host time zone, with the day only when it is another day', async () => {
    setLocaleContext(document, { locale: 'en-GB', timeZone: 'Europe/Paris' });
    const el = await mount({ checked: true, until: UNTIL, now: NOW });
    expect(words(el, 'timer')).toContain('On until 18:30');
    await set(el, { until: '2026-03-04T23:30:00Z' });
    expect(words(el, 'timer')).toContain('5 Mar');
  });

  it('uses the Gregorian calendar whatever the locale prefers', async () => {
    setLocaleContext(document, { locale: 'fa-IR-u-nu-latn', timeZone: 'UTC' });
    const el = await mount({ checked: true, until: '2026-03-05T17:30:00Z', now: NOW });
    expect(words(el, 'timer')).toMatch(/5 مارس|مارس 5/);
  });

  it('shows no timer while off or out of reach', async () => {
    const el = await mount({ checked: false, until: UNTIL, now: NOW });
    expect(cancel(el)).toBeNull();
    await set(el, { checked: true, condition: 'unavailable' });
    expect(cancel(el)).toBeNull();
  });

  it('reports the cancel with the time it was showing', async () => {
    const el = await mount({ checked: true, until: UNTIL, now: NOW });
    const seen = events(el, 'timer-cancel-requested');
    expect(cancel(el)!.getAttribute('aria-label')).toBe('Cancel timer for Porch light');
    cancel(el)!.click();
    expect(seen).toEqual([{ until: UNTIL }]);
    expect(cancel(el)).not.toBeNull();
  });

  it('hands focus to the switch when the timer it was on goes away', async () => {
    const el = await mount({ checked: true, until: UNTIL, now: NOW });
    cancel(el)!.focus();
    await set(el, { until: undefined });
    expect(el.shadowRoot!.activeElement).toBe(toggle(el));
  });

  it('leaves focus alone when the person has moved on before the timer goes', async () => {
    const el = await mount({ checked: true, until: UNTIL, now: NOW });
    const other = document.createElement('button');
    document.body.append(other);
    cancel(el)!.focus();
    cancel(el)!.click();
    other.focus();
    await set(el, { until: undefined });
    expect(document.activeElement).toBe(other);
  });

  it('never claims it turned off: past the end it says it was due', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-04T17:29:00Z'));
    const el = await mount({ checked: true, until: UNTIL });
    expect(words(el, 'timer')).toContain('On until');
    await vi.advanceTimersByTimeAsync(61_000);
    await el.updateComplete;
    expect(words(el, 'timer')).toContain('Was due to turn off at');
    expect(words(el, 'status')).toBe('On');
  });

  it('leaves no timer running once removed', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const el = await mount({ checked: true, until: UNTIL });
    expect(vi.getTimerCount()).toBe(1);
    el.remove();
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('ControlTile states', () => {
  it('renders every designed state', async () => {
    assertStateCopy(ControlTileEntry.states);
    for (const state of REQUIRED_STATES) {
      const el = await mount({ state });
      expect(stateKind(el)).toBe(state === 'ready' ? null : state);
    }
  });

  it.each([
    [{ label: ' ' }], [{ label: 7 }], [{ label: 'x'.repeat(CONTROL_TILE_LIMITS.label + 1) }],
    [{ condition: 'broken' }], [{ condition: 'attention', reason: ' ' }], [{ until: 'tonight' }], [{ reason: {} }],
  ])('shows the error state for %j', async (props) => {
    expect(stateKind(await mount(props as Partial<ControlTile>))).toBe('error');
  });

  it('keeps the last known state readable offline, and refuses a press', async () => {
    const el = await mount({ state: 'offline', checked: true });
    const seen = events(el, 'change-requested');
    toggle(el).click();
    expect(seen).toEqual([]);
    expect(words(el, 'status')).toBe('On');
  });

  it('returns focus after the state leaves ready for a moment', async () => {
    const el = await mount();
    toggle(el).focus();
    await set(el, { state: 'loading' });
    // A browser blurs a control that turns inert; happy-dom does not.
    toggle(el).blur();
    await set(el, { state: 'ready' });
    expect(el.shadowRoot!.activeElement).toBe(toggle(el));
  });

  it('takes focus() before it is connected without throwing, and after it is appended', async () => {
    const el = document.createElement('aui-control-tile') as ControlTile;
    el.label = 'Porch light';
    expect(() => el.focus()).not.toThrow();
    document.body.append(el);
    el.focus();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement).toBe(toggle(el));
  });

  it('renders text as text', async () => {
    const el = await mount({ label: '<img src=x onerror=alert(1)>' });
    expect($(el, 'img')).toBeNull();
  });
});

describe('ControlTile entry', () => {
  const parse = (props: Record<string, unknown>) => ControlTileEntry.props.safeParse({ label: 'Porch light', state: 'ready', ...props }).success;

  it('bounds its text and accepts its own preview', () => {
    expect(ControlTileEntry.props.safeParse(ControlTileEntry.preview!.props).success).toBe(true);
    expect(CONTROL_TILE_CONDITIONS.every((condition) => parse({ condition }))).toBe(true);
    expect(parse({ label: 'x'.repeat(CONTROL_TILE_LIMITS.label + 1) })).toBe(false);
    expect(parse({ reason: 'x'.repeat(CONTROL_TILE_LIMITS.reason + 1) })).toBe(false);
    expect(parse({ until: 'tonight' })).toBe(false);
  });
});

describe('ControlTile focus through a dropped connection', () => {
  it.each(['offline', 'streaming'] as const)('stays on the switch when the state becomes %s', async (state) => {
    const el = await mount();
    el.focus();
    el.state = state;
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset.focusKey).toBe('switch');
  });
});
