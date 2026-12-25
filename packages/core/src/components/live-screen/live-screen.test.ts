import { describe, it, expect, beforeEach } from 'vitest';
import './live-screen.js';
import { LiveScreenEntry, LIVE_SCREEN_IMAGE_EVENT, type LiveScreen } from './live-screen.js';
import type { ImageUrlRequest } from '../../image-source.js';

async function mount(props: Partial<LiveScreen> = {}): Promise<LiveScreen> {
  const el = document.createElement('aui-live-screen') as LiveScreen;
  Object.assign(el, { label: 'Run 4 · Legion Go', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const shadow = (el: LiveScreen, selector: string) => el.shadowRoot?.querySelector(selector) ?? null;

describe('LiveScreen', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('declares all five states and describes every prop', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(LiveScreenEntry.states[state as 'loading']).toBeDefined();
    }
    for (const [, schema] of Object.entries(LiveScreenEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('draws a relative frame with its alt text, the status as a word, the step and the frame rate', async () => {
    const el = await mount({ frameUrl: 'frames/step-12.png', frameAlt: 'The plaza entrance', status: 'live', step: 'Step 12', fps: 57.6 });
    const img = shadow(el, 'img') as HTMLImageElement | null;
    expect(img?.getAttribute('src')).toBe('frames/step-12.png');
    expect(img?.getAttribute('alt')).toBe('The plaza entrance');
    expect(shadow(el, '.status')?.textContent?.trim()).toBe('Live');
    expect(shadow(el, '.step')?.textContent?.trim()).toBe('Step 12');
    expect(shadow(el, '.fps')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('58 fps');
  });

  it('draws a remote frame only when the host approves it', async () => {
    const refused = await mount({ frameUrl: 'https://frames.example/step.png' });
    expect(shadow(refused, 'img')).toBeNull();
    expect(shadow(refused, '.placeholder')?.textContent?.trim()).toBe('This frame could not be shown');

    document.body.innerHTML = '';
    const approve = (event: Event) => (event as CustomEvent<ImageUrlRequest>).detail.approve();
    document.addEventListener(LIVE_SCREEN_IMAGE_EVENT, approve);
    try {
      const approved = await mount({ frameUrl: 'https://frames.example/step.png' });
      expect(shadow(approved, 'img')?.getAttribute('src')).toBe('https://frames.example/step.png');
    } finally {
      document.removeEventListener(LIVE_SCREEN_IMAGE_EVENT, approve);
    }
  });

  it('never draws a script or data URL', async () => {
    for (const frameUrl of ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'http://frames.example/a.png']) {
      document.body.innerHTML = '';
      document.addEventListener(LIVE_SCREEN_IMAGE_EVENT, (e) => (e as CustomEvent<ImageUrlRequest>).detail.approve(), { once: true });
      const el = await mount({ frameUrl });
      expect(shadow(el, 'img')).toBeNull();
    }
  });

  it('says no frame was captured yet rather than showing an empty box', async () => {
    const el = await mount();
    expect(shadow(el, '.placeholder')?.textContent?.trim()).toBe('No frame captured yet');
  });

  it('falls to the error state without a label or with an unknown status', async () => {
    expect(shadow(await mount({ label: '' }), '.root')).toBeNull();
    document.body.innerHTML = '';
    const unknown = await mount({ status: 'streaming' as never });
    expect(shadow(unknown, '.root')).toBeNull();
  });
});
