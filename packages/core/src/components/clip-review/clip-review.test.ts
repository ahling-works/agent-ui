import { describe, it, expect, beforeEach } from 'vitest';
import './clip-review.js';
import { ClipReviewEntry, CLIP_REVIEW_IMAGE_EVENT, type ClipReview } from './clip-review.js';
import type { ImageUrlRequest } from '../../image-source.js';

async function mount(props: Partial<ClipReview> = {}): Promise<ClipReview> {
  const el = document.createElement('aui-clip-review') as ClipReview;
  Object.assign(el, { label: 'Plaza, run 3 and run 4', beforeUrl: 'frames/run-3.png', afterUrl: 'frames/run-4.png', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const shadow = (el: ClipReview, selector: string) => el.shadowRoot?.querySelector(selector) ?? null;

describe('ClipReview', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('declares all five states and describes every prop', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ClipReviewEntry.states[state as 'loading']).toBeDefined();
    }
    for (const [, schema] of Object.entries(ClipReviewEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('draws both frames with their names and alt text', async () => {
    const el = await mount({ beforeLabel: 'Run 3', afterLabel: 'Run 4', beforeAlt: 'Deck intact', afterAlt: 'Player below the deck' });
    const images = [...(el.shadowRoot?.querySelectorAll('img') ?? [])];
    expect(images.map((i) => i.getAttribute('src'))).toEqual(['frames/run-3.png', 'frames/run-4.png']);
    expect(images.map((i) => i.getAttribute('alt'))).toEqual(['Deck intact', 'Player below the deck']);
    expect([...(el.shadowRoot?.querySelectorAll('.side-label') ?? [])].map((n) => n.textContent?.trim())).toEqual(['Run 3', 'Run 4']);
  });

  it('marks the point on the after frame only, and names it in text', async () => {
    const el = await mount({ marker: { x: 62, y: 70, label: 'Player falls below the deck' } });
    const marker = shadow(el, '[data-side="after"] .point') as HTMLElement | null;
    expect(marker?.getAttribute('style')).toContain('62%');
    expect(shadow(el, '[data-side="before"] .point')).toBeNull();
    expect(shadow(el, '.moment')?.textContent?.trim()).toBe('Player falls below the deck');
  });

  it('places the marker from the left edge, so right-to-left pages mark the same point', async () => {
    const el = await mount({ marker: { x: 25, y: 70, label: 'Player falls below the deck' } });
    expect(shadow(el, '.point')?.getAttribute('style')?.replace(/\s+/g, ' ').trim()).toBe('left: 25%; top: 70%');
  });

  it('fits a picture that is not 16:9 whole, with the marker inside its box', async () => {
    const el = await mount({ marker: { x: 50, y: 25, label: 'Player falls below the deck' } });
    const image = shadow(el, '[data-side="after"] img') as HTMLImageElement;
    Object.defineProperties(image, { naturalWidth: { value: 400 }, naturalHeight: { value: 400 } });
    image.dispatchEvent(new Event('load'));
    await el.updateComplete;
    const picture = shadow(el, '[data-side="after"] .picture');
    expect(picture?.getAttribute('style')).toBe('width: 56.25%; height: 100%');
    expect(picture?.contains(shadow(el, '.point'))).toBe(true);
  });

  it('refuses a marker outside the frame', async () => {
    const el = await mount({ marker: { x: 140, y: 10, label: 'Off the frame' } });
    expect(shadow(el, '.root')).toBeNull();
  });

  it('is empty until both frames are supplied', async () => {
    const el = await mount({ afterUrl: '' });
    expect(shadow(el, '.root')).toBeNull();
  });

  it('draws a remote frame only when the host approves it', async () => {
    const refused = await mount({ afterUrl: 'https://frames.example/run-4.png' });
    expect(shadow(refused, '[data-side="after"] img')).toBeNull();
    expect(shadow(refused, '[data-side="before"] img')).not.toBeNull();

    document.body.innerHTML = '';
    const approve = (event: Event) => (event as CustomEvent<ImageUrlRequest>).detail.approve();
    document.addEventListener(CLIP_REVIEW_IMAGE_EVENT, approve);
    try {
      const approved = await mount({ afterUrl: 'https://frames.example/run-4.png' });
      expect(shadow(approved, '[data-side="after"] img')?.getAttribute('src')).toBe('https://frames.example/run-4.png');
    } finally {
      document.removeEventListener(CLIP_REVIEW_IMAGE_EVENT, approve);
    }
  });
});
