import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './countdown.js';
import { CountdownEntry, type Countdown, type CountdownElapsedDetail } from './countdown.js';

const NOW = Date.parse('2026-03-10T12:00:00Z');
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const at = (ms: number) => new Date(NOW + ms).toISOString();

async function mount(props: Partial<Countdown> = {}, heard: CountdownElapsedDetail[] = []): Promise<Countdown> {
  const el = document.createElement('aui-countdown') as Countdown;
  el.addEventListener('aui-countdown-elapsed', (event) => heard.push((event as CustomEvent).detail));
  Object.assign(el, { label: 'Voting closes', target: at(HOUR), ...props });
  document.body.append(el);
  await settle(el);
  return el;
}

async function settle(el: Countdown): Promise<void> {
  while (!(await el.updateComplete));
}

async function set(el: Countdown, props: Partial<Countdown>): Promise<void> {
  Object.assign(el, props);
  await settle(el);
}

async function pass(el: Countdown, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await settle(el);
}

/** The clock moves on while no timer runs, as it does when a tab or machine sleeps. */
async function sleep(el: Countdown, ms: number): Promise<void> {
  vi.setSystemTime(Date.now() + ms);
  document.dispatchEvent(new Event('visibilitychange'));
  await settle(el);
}

const text = (el: Countdown, selector: string) => el.shadowRoot!.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
const remaining = (el: Countdown) => text(el, '.remaining');
const spoken = (el: Countdown) => text(el, '[part="announcer"]');
const stateKind = (el: Countdown) => el.shadowRoot!.querySelector('.state')?.getAttribute('data-kind') ?? 'ready';

beforeEach(() => {
  document.body.innerHTML = '';
  clearLocaleContext(document);
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('Countdown', () => {
  it('shows the two largest units', async () => {
    const cases: [number, string][] = [
      [3 * 24 * HOUR + 4 * HOUR + 59 * MINUTE, '3 days 4 hr'],
      [2 * HOUR, '2 hr 0 min'],
      [5 * MINUTE + 9 * SECOND, '5 min 9 sec'],
      [42 * SECOND, '42 sec'],
      [1, '1 sec'],
    ];
    for (const [ms, shown] of cases) expect(remaining(await mount({ target: at(ms) }))).toBe(shown);
  });

  it('always shows the instant itself, in the reader locale and time zone', async () => {
    const el = await mount({ target: '2026-03-10T18:30:00Z' });
    expect(text(el, 'time')).toBe('Tue, Mar 10, 6:30 PM UTC');
    expect(el.shadowRoot!.querySelector('time')!.getAttribute('datetime')).toBe('2026-03-10T18:30:00.000Z');
    setLocaleContext(document, { locale: 'de-DE', timeZone: 'Europe/Berlin' });
    await settle(el);
    expect(text(el, 'time')).toMatch(/10\. März.*19:30/);
    expect(remaining(el)).toMatch(/6 Std\..*30 Min\./);
  });

  it('adds the year when it is not this one, on any calendar', async () => {
    expect(text(await mount({ target: '2027-03-10T18:30:00Z' }), 'time')).toContain('2027');
    setLocaleContext(document, { locale: 'th-TH' });
    expect(text(await mount({ target: '2026-03-10T18:30:00Z' }), 'time')).not.toMatch(/2026|2569/);
    expect(text(await mount({ target: '2027-03-10T18:30:00Z' }), 'time')).toContain('2570');
  });

  it('ticks on the second and reaches the end exactly', async () => {
    const heard: CountdownElapsedDetail[] = [];
    const target = at(2_500);
    const el = await mount({ target }, heard);
    expect(remaining(el)).toBe('3 sec');
    await pass(el, 500);
    expect(remaining(el)).toBe('2 sec');
    await pass(el, 1_999);
    expect(remaining(el)).toBe('1 sec');
    expect(heard).toEqual([]);
    await pass(el, 1);
    expect(remaining(el)).toBe('Time is up');
    expect(heard).toEqual([{ target, alreadyPassed: false }]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is right as soon as the tab wakes', async () => {
    const heard: CountdownElapsedDetail[] = [];
    const el = await mount({ target: at(2 * HOUR) }, heard);
    await sleep(el, HOUR + 15 * MINUTE);
    expect(remaining(el)).toBe('45 min 0 sec');
    await sleep(el, HOUR);
    expect(remaining(el)).toBe('Time is up');
    expect(heard).toHaveLength(1);
  });

  it('is right at the next tick when the machine slept with the page showing', async () => {
    const el = await mount({ target: at(2 * HOUR) });
    vi.setSystemTime(NOW + HOUR);
    await pass(el, SECOND);
    expect(remaining(el)).toBe('59 min 59 sec');
  });

  it('reports the end once for each target', async () => {
    const heard: CountdownElapsedDetail[] = [];
    const el = await mount({ target: at(SECOND) }, heard);
    await pass(el, 5 * SECOND);
    await set(el, { target: at(SECOND).replace('Z', '+00:00') });
    await set(el, { label: 'Voting closed', state: 'loading' });
    await set(el, { state: 'ready' });
    el.remove();
    document.body.append(el);
    await sleep(el, MINUTE);
    expect(heard).toHaveLength(1);
    const next = new Date(Date.now() + SECOND).toISOString();
    await set(el, { target: next });
    expect(remaining(el)).toBe('1 sec');
    await pass(el, SECOND);
    expect(heard.map((detail) => detail.target)).toEqual([at(SECOND), next]);
  });

  it('says when the target had already passed', async () => {
    const heard: CountdownElapsedDetail[] = [];
    const target = at(-MINUTE);
    const el = await mount({ target, elapsedLabel: 'Voting has closed' }, heard);
    expect(remaining(el)).toBe('Voting has closed');
    expect(heard).toEqual([{ target, alreadyPassed: true }]);
    expect(spoken(el)).toBe('');
  });

  it('starts the next count from inside the elapsed event', async () => {
    const el = await mount({ target: at(SECOND) });
    el.addEventListener('aui-countdown-elapsed', () => (el.target = at(SECOND + MINUTE)), { once: true });
    await pass(el, SECOND);
    expect(remaining(el)).toBe('1 min 0 sec');
    await pass(el, SECOND);
    expect(remaining(el)).toBe('59 sec');
  });

  it('speaks at ten minutes, one minute and the end, and at no other time', async () => {
    const el = await mount({ target: at(11 * MINUTE) });
    const said: string[] = [];
    let last = spoken(el);
    expect(last).toBe('');
    for (let second = 0; second < 11 * 60; second++) {
      await pass(el, SECOND);
      if (spoken(el) !== last) said.push((last = spoken(el))!);
    }
    expect(said).toEqual(['Voting closes: 10 minutes left', 'Voting closes: 1 minute left', 'Voting closes: Time is up']);
  });

  it('says the time that is left after a sleep, not each mark it slept through', async () => {
    const el = await mount({ target: at(HOUR) });
    await sleep(el, HOUR - 42 * SECOND);
    expect(spoken(el)).toBe('Voting closes: 42 seconds left');
  });

  it('does not speak when the host moves the target closer', async () => {
    const el = await mount({ target: at(HOUR) });
    await set(el, { target: at(5 * MINUTE) });
    expect(spoken(el)).toBe('');
  });

  it('leaves announcing to a host that has taken it over', async () => {
    const el = await mount({ liveRegionMode: 'delegated', target: at(MINUTE + SECOND) });
    await pass(el, 2 * SECOND);
    expect(spoken(el)).toBeUndefined();
  });

  it('runs no timer and listens to nothing once removed, and catches up when put back', async () => {
    const el = await mount({ target: at(HOUR) });
    expect(vi.getTimerCount()).toBe(1);
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(0);
    vi.setSystemTime(NOW + 30 * MINUTE);
    document.body.append(el);
    await settle(el);
    expect(remaining(el)).toBe('30 min 0 sec');
    expect(vi.getTimerCount()).toBe(1);
  });

  it('does not start a timer when removed before its first render', async () => {
    const el = document.createElement('aui-countdown') as Countdown;
    Object.assign(el, { label: 'Voting closes', target: at(HOUR) });
    document.body.append(el);
    el.remove();
    await settle(el);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('counts on while offline, and holds still until the target is settled', async () => {
    const heard: CountdownElapsedDetail[] = [];
    const el = await mount({ target: at(SECOND), state: 'streaming' }, heard);
    await pass(el, 5 * SECOND);
    expect(heard).toEqual([]);
    await set(el, { state: 'offline', target: at(10 * SECOND) });
    await pass(el, 5 * SECOND);
    expect(stateKind(el)).toBe('offline');
    expect(heard).toHaveLength(1);
  });

  it('shows the error state for a target it cannot read', async () => {
    for (const target of ['', 'soon', '2026-03-10', '2026-03-10T12:00:00', '2026-02-30T12:00:00Z', 5 as never]) {
      expect(stateKind(await mount({ target })), String(target)).toBe('error');
    }
    expect(stateKind(await mount({ label: '' }))).toBe('error');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reads an offset without a colon', async () => {
    expect(remaining(await mount({ target: '2026-03-10T15:00+0200' }))).toBe('1 hr 0 min');
  });

  it('accepts its own preview', () => {
    expect(CountdownEntry.props.safeParse(CountdownEntry.preview!.props).success).toBe(true);
  });
});

describe('Countdown with props that arrive in parts or make no time', () => {
  it('starts once the label arrives after the target, and reports nothing early', async () => {
    const heard: CountdownElapsedDetail[] = [];
    const el = await mount({ label: '' }, heard);
    expect(stateKind(el)).toBe('error');
    // More than a few update rounds here means it is asking for itself for ever.
    let rounds = 0;
    const request = el.requestUpdate.bind(el);
    el.requestUpdate = (...args: Parameters<typeof request>) => {
      if ((rounds += 1) < 50) request(...args);
    };
    await set(el, { label: 'Voting closes' });
    expect(rounds).toBeLessThan(5);
    expect(stateKind(el)).toBe('ready');
    expect(remaining(el)).toContain('1');
    expect(heard).toEqual([]);
  });

  it.each(['+99:00', '+24:00'])('shows the error state for the impossible offset %s', async (offset) => {
    const heard: CountdownElapsedDetail[] = [];
    const el = document.createElement('aui-countdown') as Countdown;
    el.addEventListener('aui-countdown-elapsed', (event) => heard.push((event as CustomEvent).detail));
    let rounds = 0;
    const request = el.requestUpdate.bind(el);
    el.requestUpdate = (...args: Parameters<typeof request>) => {
      if ((rounds += 1) < 50) request(...args);
    };
    Object.assign(el, { label: 'x', target: `2030-05-01T09:00:00${offset}` });
    document.body.append(el);
    await settle(el);
    expect(rounds).toBeLessThan(10);
    expect(stateKind(el)).toBe('error');
    expect(heard).toEqual([]);
  });

  it('keeps counting while the target may still change, and reports the end only once it is settled', async () => {
    const heard: CountdownElapsedDetail[] = [];
    const el = await mount({ target: at(5 * SECOND), state: 'streaming' }, heard);
    const before = remaining(el);
    await pass(el, 2 * SECOND);
    expect(remaining(el)).not.toBe(before);
    await pass(el, 5 * SECOND);
    expect(heard).toEqual([]);
    await set(el, { state: 'ready' });
    expect(heard).toHaveLength(1);
  });

  it('says whether the end was already past when it was first seen, streaming or not', async () => {
    const heard: CountdownElapsedDetail[] = [];
    const past = await mount({ target: at(-HOUR), state: 'streaming' }, heard);
    await set(past, { state: 'ready' });
    const seen = await mount({ target: at(5 * SECOND), state: 'streaming' }, heard);
    await pass(seen, 10 * SECOND);
    await set(seen, { state: 'ready' });
    expect(heard.map(({ alreadyPassed }) => alreadyPassed)).toEqual([true, false]);
  });

  it('reads out an end that passed while streaming', async () => {
    const el = await mount({ target: at(5 * SECOND) });
    await set(el, { state: 'streaming' });
    await pass(el, 10 * SECOND);
    expect(spoken(el)).toBe('');
    await set(el, { state: 'ready' });
    expect(spoken(el)).toBe('Voting closes: Time is up');
  });
});
