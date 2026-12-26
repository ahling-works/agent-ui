import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext } from '../../localization.js';
import { describeExpandContract } from '../../expandable.test-helper.js';
import './live-frame.js';
import { LIVE_FRAME_LIMITS, LiveFrameEntry, type LiveFrame, type LiveFrameImageUrlRequest } from './live-frame.js';

const FRAME = {
  label: 'Browser session',
  frameUrl: './frames/latest.png',
  frameAlt: 'Checkout page with the shipping form half filled in',
  width: 1280,
  height: 720,
  status: 'live',
} as const;

async function mount(props: Partial<LiveFrame> | Record<string, unknown> = {}, before?: (el: LiveFrame) => void): Promise<LiveFrame> {
  const el = document.createElement('aui-live-frame') as LiveFrame;
  before?.(el);
  Object.assign(el, { ...FRAME, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

async function set(el: LiveFrame, props: Partial<LiveFrame>): Promise<void> {
  Object.assign(el, props);
  await el.updateComplete;
}

const $ = <T extends Element = HTMLElement>(el: LiveFrame, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const image = (el: LiveFrame) => $<HTMLImageElement>(el, 'img');
const action = (el: LiveFrame, name: 'control' | 'playback') => $<HTMLButtonElement>(el, `button[data-action="${name}"]`);
const announcer = (el: LiveFrame) => $(el, '[part="announcer"]')!.textContent;
const stateKind = (el: LiveFrame) => $(el, '[part~="state"]')?.getAttribute('data-kind') ?? null;

function events(el: LiveFrame, name: string): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener(name, (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

beforeEach(() => {
  clearLocaleContext(document);
  document.body.innerHTML = '';
});

describe('LiveFrame tile and frame rate', () => {
  it('shows a whole-number frame rate, and nothing when it is unknown', async () => {
    const el = await mount({ frameRate: 57.6 });
    expect($(el, '[part="frame-rate"]')!.textContent).toBe('58 fps');
    await set(el, { frameRate: 0 });
    expect($(el, '[part="frame-rate"]')!.textContent).toBe('0 fps');
    await set(el, { frameRate: undefined });
    expect($(el, '[part="frame-rate"]')).toBeNull();
  });

  it.each([-1, Number.NaN, 5_000])('refuses a frame rate of %s', async (frameRate) => {
    expect(stateKind(await mount({ frameRate }))).toBe('error');
  });

  it('refuses a variant it does not know', async () => {
    expect(stateKind(await mount({ variant: 'poster' }))).toBe('error');
  });

  it('puts the picture first in a tile and keeps every word and control', async () => {
    const el = await mount({ variant: 'tile', activity: 'Step 12', controllable: true, pausable: true, controlState: 'agent' });
    expect($(el, '.root')!.firstElementChild!.getAttribute('part')).toBe('stage');
    expect($(el, '[part="status"]')!.textContent!.trim()).toBe('Live');
    expect($(el, '[part="activity"]')!.textContent).toBe('Step 12');
    expect($(el, '[part="control"]')!.textContent).toBe('Agent in control');
    expect(action(el, 'control')).not.toBeNull();
    expect(action(el, 'playback')).not.toBeNull();
  });

  it('draws a tile as a panel on a canvas', async () => {
    const el = await mount({ variant: 'tile', displayMode: 'fullscreen' });
    expect($(el, '.root')!.dataset.variant).toBe('panel');
    expect($(el, '.root')!.firstElementChild!.tagName).toBe('HEADER');
  });
});

describe('LiveFrame', () => {
  it('draws the frame with its description, in a box reserved at the frame’s shape', async () => {
    const el = await mount();
    expect($(el, 'section')?.getAttribute('aria-label')).toBe('Browser session');
    expect(image(el)?.getAttribute('src')).toBe('./frames/latest.png');
    expect(image(el)?.getAttribute('alt')).toBe(FRAME.frameAlt);
    expect(image(el)?.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(image(el)?.getAttribute('width')).toBe('1280');
    const box = $(el, '.frame')!.getAttribute('style')!;
    expect(box).toContain('aspect-ratio: 1280 / 720');
    expect(box).toContain('max-inline-size: 1280px');
  });

  it('reserves a box and says it is waiting when no frame has arrived', async () => {
    const el = await mount({ frameUrl: '', frameAlt: '' });
    expect(stateKind(el)).toBeNull();
    expect(image(el)).toBeNull();
    expect($(el, '.placeholder')?.textContent).toBe('Waiting for the first frame');
    expect($(el, '.frame')!.getAttribute('style')).toContain('aspect-ratio: 1280 / 720');
  });

  it('shows status, who is in control, the activity and the capture time in words', async () => {
    const el = await mount({ controlState: 'agent', activity: 'Filling in the address.', capturedAtLabel: '2 seconds ago' });
    expect($(el, '.status')?.textContent?.trim()).toBe('Live');
    expect($(el, '.control')?.textContent).toBe('Agent in control');
    expect($(el, '.activity')?.textContent).toBe('Filling in the address.');
    expect($(el, '.captured')?.textContent).toBe('2 seconds ago');
    await set(el, { status: 'paused', controlState: 'person' });
    expect($(el, '.status')?.textContent?.trim()).toBe('Paused');
    expect($(el, '.control')?.textContent).toBe('You are in control');
    await set(el, { status: 'ended', controlState: 'none' });
    expect($(el, '.status')?.textContent?.trim()).toBe('Ended');
    expect($(el, '.control')).toBeNull();
  });

  it('places the pointer by frame pixels, so it scales with the frame', async () => {
    const el = await mount({ pointer: { x: 320, y: 540 } });
    const marker = $(el, '.pointer')!;
    expect(marker.getAttribute('aria-hidden')).toBe('true');
    expect(marker.getAttribute('style')).toBe('left: 25%; top: 75%');
  });

  it('does not draw a pointer that lies outside the frame, or one with no frame under it', async () => {
    expect($(await mount({ pointer: { x: 2000, y: 10 } }), '.pointer')).toBeNull();
    expect($(await mount({ frameUrl: '', frameAlt: '', pointer: { x: 10, y: 10 } }), '.pointer')).toBeNull();
  });
});

describe('LiveFrame image sources', () => {
  it('never puts data, http, credentialed or script addresses in src', async () => {
    const refused = [
      'data:image/png;base64,iVBORw0KGgo=',
      'blob:javascript:alert(1)',
      'blob:https://example.com/3f1c/../x y',
      'http://example.com/frame.png',
      'https://user:secret@example.com/frame.png',
      'javascript:alert(1)',
      '//example.com/frame.png',
      'file:///etc/passwd',
      `./${'a'.repeat(LIVE_FRAME_LIMITS.frameUrl)}.png`,
    ];
    for (const frameUrl of refused) {
      const el = await mount({ frameUrl });
      expect(stateKind(el), frameUrl.slice(0, 40)).toBe('error');
      expect(image(el), frameUrl.slice(0, 40)).toBeNull();
    }
  });

  it('draws an object URL the host made from the frame without asking', async () => {
    const asked: string[] = [];
    const el = await mount({ frameUrl: 'blob:https://app.example.com/3f1c9a52-7d0e-4b6a-9c1e-2f4b8d6a0e11' }, (target) =>
      target.addEventListener('aui-live-frame-image-url-requested', () => asked.push('asked')));
    expect(stateKind(el)).toBeNull();
    expect(image(el)?.getAttribute('src')).toBe('blob:https://app.example.com/3f1c9a52-7d0e-4b6a-9c1e-2f4b8d6a0e11');
    expect(asked).toEqual([]);
  });

  it('asks the host before using an HTTPS address, and draws it only when approved', async () => {
    const asked: string[] = [];
    const refusedBy = await mount({ frameUrl: 'https://frames.example.com/1.png' }, (el) =>
      el.addEventListener('aui-live-frame-image-url-requested', (event) => asked.push((event as CustomEvent<LiveFrameImageUrlRequest>).detail.url)));
    expect(asked).toEqual(['https://frames.example.com/1.png']);
    expect(stateKind(refusedBy)).toBeNull();
    expect(image(refusedBy)).toBeNull();
    expect($(refusedBy, '.placeholder')?.textContent).toBe('The latest frame could not be shown.');

    const approvedBy = await mount({ frameUrl: 'https://frames.example.com/1.png' }, (el) =>
      el.addEventListener('aui-live-frame-image-url-requested', (event) => (event as CustomEvent<LiveFrameImageUrlRequest>).detail.approve()));
    expect(image(approvedBy)?.getAttribute('src')).toBe('https://frames.example.com/1.png');
  });

  it('asks again for each new address, and an approval does not carry over', async () => {
    let approve = true;
    const el = await mount({ frameUrl: 'https://frames.example.com/1.png' }, (node) =>
      node.addEventListener('aui-live-frame-image-url-requested', (event) => {
        if (approve) (event as CustomEvent<LiveFrameImageUrlRequest>).detail.approve();
      }));
    expect(image(el)).not.toBeNull();
    approve = false;
    await set(el, { frameUrl: 'https://other.example.com/2.png' });
    expect(image(el)).toBeNull();
  });

  it('asks again when the host changes the address while answering', async () => {
    const asked: string[] = [];
    const el = await mount({ frameUrl: 'https://frames.example.invalid/a.png' }, (target) => {
      target.addEventListener('aui-live-frame-image-url-requested', (event) => {
        const { url, approve } = (event as CustomEvent<LiveFrameImageUrlRequest>).detail;
        asked.push(url);
        if (url.endsWith('a.png')) {
          target.frameUrl = 'https://frames.example.invalid/b.png';
          approve();
        }
      });
    });
    expect(asked).toEqual(['https://frames.example.invalid/a.png', 'https://frames.example.invalid/b.png']);
    expect(image(el)).toBeNull();
  });

  it('falls back to a message when the frame fails to load, and recovers on the next frame', async () => {
    const el = await mount();
    image(el)!.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(image(el)).toBeNull();
    expect($(el, '.placeholder')?.textContent).toBe('The latest frame could not be shown.');
    await set(el, { frameUrl: './frames/next.png' });
    expect(image(el)?.getAttribute('src')).toBe('./frames/next.png');
  });
});

describe('LiveFrame requests', () => {
  it('offers no buttons until the host enables them', async () => {
    const el = await mount();
    expect(el.shadowRoot!.querySelectorAll('button')).toHaveLength(0);
  });

  it('asks to take over or hand back, and changes nothing itself', async () => {
    const el = await mount({ controllable: true, controlState: 'agent' });
    const seen = events(el, 'aui-live-frame-control-requested');
    expect(action(el, 'control')?.textContent?.trim()).toBe('Take over');
    action(el, 'control')!.click();
    await el.updateComplete;
    expect(seen).toEqual([{ control: 'person' }]);
    expect(el.controlState).toBe('agent');
    expect(action(el, 'control')?.textContent?.trim()).toBe('Take over');
    await set(el, { controlState: 'person' });
    expect(action(el, 'control')?.textContent?.trim()).toBe('Hand back control');
    action(el, 'control')!.click();
    expect(seen).toEqual([{ control: 'person' }, { control: 'agent' }]);
  });

  it('asks to pause or resume, and changes nothing itself', async () => {
    const el = await mount({ pausable: true });
    const seen = events(el, 'aui-live-frame-playback-requested');
    expect(action(el, 'playback')?.textContent?.trim()).toBe('Pause');
    action(el, 'playback')!.click();
    await el.updateComplete;
    expect(seen).toEqual([{ status: 'paused' }]);
    expect(el.status).toBe('live');
    expect($(el, '.status')?.textContent?.trim()).toBe('Live');
    await set(el, { status: 'paused' });
    expect(action(el, 'playback')?.textContent?.trim()).toBe('Resume');
    action(el, 'playback')!.click();
    expect(seen).toEqual([{ status: 'paused' }, { status: 'live' }]);
  });

  it('reaches a host outside the shadow root', async () => {
    const el = await mount({ controllable: true });
    const seen: Event[] = [];
    document.body.addEventListener('aui-live-frame-control-requested', (event) => seen.push(event), { once: true });
    action(el, 'control')!.click();
    expect(seen).toHaveLength(1);
    expect(seen[0]!.composed).toBe(true);
  });

  it('offers nothing to ask for once the session has ended', async () => {
    const el = await mount({ controllable: true, pausable: true, status: 'ended' });
    expect(action(el, 'control')).toBeNull();
    expect(action(el, 'playback')).toBeNull();
  });

  it('switches the buttons off while offline or streaming', async () => {
    for (const state of ['offline', 'streaming'] as const) {
      const el = await mount({ controllable: true, pausable: true, state });
      const seen = events(el, 'aui-live-frame-control-requested');
      expect(action(el, 'control')?.disabled).toBe(true);
      expect(action(el, 'playback')?.disabled).toBe(true);
      action(el, 'control')!.click();
      expect(seen).toHaveLength(0);
      el.remove();
    }
  });
});

describe('LiveFrame announcements', () => {
  it('says nothing on first render', async () => {
    const el = await mount({ controlState: 'agent' });
    expect($(el, '[part="announcer"]')?.getAttribute('aria-live')).toBe('polite');
    expect(announcer(el)).toBe('');
  });

  it('announces a change of status and a change of control', async () => {
    const el = await mount({ controlState: 'agent' });
    await set(el, { status: 'paused' });
    expect(announcer(el)).toBe('The session is paused.');
    await set(el, { controlState: 'person' });
    expect(announcer(el)).toBe('You are in control.');
    await set(el, { status: 'live' });
    expect(announcer(el)).toBe('The session is live.');
    await set(el, { controlState: 'agent' });
    expect(announcer(el)).toBe('The agent is in control.');
    await set(el, { status: 'ended' });
    expect(announcer(el)).toBe('The session has ended.');
  });

  it('announces both when status and control change together', async () => {
    const el = await mount({ controlState: 'agent' });
    await set(el, { status: 'paused', controlState: 'person' });
    expect(announcer(el)).toBe('The session is paused. You are in control.');
  });

  it('stays quiet for every new frame, caption, timestamp and pointer position', async () => {
    const el = await mount({ controlState: 'agent' });
    for (let frame = 0; frame < 5; frame += 1) {
      await set(el, {
        frameUrl: `./frames/${frame}.png`,
        frameAlt: `Frame ${frame}`,
        activity: `Step ${frame}`,
        capturedAtLabel: `${frame} seconds ago`,
        pointer: { x: frame * 10, y: frame * 10 },
      });
      expect(announcer(el)).toBe('');
    }
    expect($(el, '.frame')?.closest('[aria-live]')).toBeNull();
    expect($(el, '.activity')?.closest('[aria-live]')).toBeNull();
  });
});

describe('LiveFrame states and entry', () => {
  it('keeps the last frame on screen while offline and marks it stale', async () => {
    const el = await mount({ state: 'offline', capturedAtLabel: '40 seconds ago' });
    expect(image(el)?.getAttribute('src')).toBe('./frames/latest.png');
    expect($(el, '.stale')?.textContent).toBe('Stale frame');
    expect($(el, '[part~="state"][data-kind="offline"]')).not.toBeNull();
    expect($(await mount(), '.stale')).toBeNull();
  });

  it('falls to the error state for incomplete or malformed props', async () => {
    const hostile: Record<string, unknown>[] = [
      { label: '   ' },
      { frameAlt: '' },
      { frameAlt: '   ' },
      { height: undefined },
      { width: undefined },
      { width: 0 },
      { width: 12.5 },
      { width: LIVE_FRAME_LIMITS.dimension + 1 },
      { width: Number.NaN },
      { status: 'buffering' },
      { controlState: 'robot' },
      { pointer: { x: 'left', y: 4 } },
      { pointer: { x: -1, y: 4 } },
      { pointer: 'top-left' },
      { width: undefined, height: undefined, pointer: { x: 1, y: 1 } },
      { activity: 'x'.repeat(LIVE_FRAME_LIMITS.activity + 1) },
      { frameAlt: 'x'.repeat(LIVE_FRAME_LIMITS.frameAlt + 1) },
      { state: 'pending' },
    ];
    for (const props of hostile) {
      const el = await mount(props);
      expect(stateKind(el), JSON.stringify(props).slice(0, 60)).toBe('error');
      expect(image(el)).toBeNull();
    }
  });

  it('accepts a frame with no stated size, in a default box', async () => {
    const el = await mount({ width: undefined, height: undefined });
    expect(stateKind(el)).toBeNull();
    expect($(el, '.frame')?.hasAttribute('style')).toBe(false);
    expect(image(el)).not.toBeNull();
  });

  it('shows the empty state only when the host asks for it', async () => {
    expect(stateKind(await mount({ state: 'empty' }))).toBe('empty');
  });

  it('declares states, described props, events and parts', () => {
    for (const state of REQUIRED_STATES) expect(LiveFrameEntry.states[state]).toBeDefined();
    expect(() => assertStateCopy(LiveFrameEntry.states)).not.toThrow();
    for (const [name, schema] of Object.entries(LiveFrameEntry.props.shape)) expect(schema.description, name).toBeTruthy();
    expect(LiveFrameEntry.events.ControlRequested.browserName).toBe('aui-live-frame-control-requested');
    expect(LiveFrameEntry.events.PlaybackRequested.browserName).toBe('aui-live-frame-playback-requested');
    expect(LiveFrameEntry.events.Expanded.browserName).toBe('aui-live-frame-expand-requested');
    expect(LiveFrameEntry.parts).toEqual(expect.arrayContaining(['frame', 'image', 'pointer', 'stale', 'action', 'announcer']));
    expect(LiveFrameEntry.props.safeParse(LiveFrameEntry.preview!.props).success).toBe(true);
  });
});

describeExpandContract({
  name: 'LiveFrame',
  mount: (props) => mount(props),
  surfaceName: 'Browser session',
  eventName: 'aui-live-frame-expand-requested',
});
