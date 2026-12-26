import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import type { Dialog } from '@ahling_dev/agent-ui-core/components/dialog';
import { clearLocaleContext } from '../../localization.js';
import './media-gallery.js';
import { MEDIA_GALLERY_LIMITS, MediaGalleryEntry, type MediaGallery, type MediaGalleryImageUrlRequest, type MediaGalleryItem } from './media-gallery.js';

const item = (id: string, over: Partial<MediaGalleryItem> = {}): MediaGalleryItem => ({
  id, title: `Title ${id}`, status: 'ready', url: `./img/${id}.png`, alt: `What ${id} shows`, ...over,
});
const ITEMS = [
  item('a', { source: 'Survey team', sourceUrl: 'https://example.com/a', dateLabel: '4 March', rights: 'Internal use only.' }),
  item('b'),
  item('gap', { status: 'pending', url: undefined, alt: undefined, note: 'Requested on Monday.' } as Partial<MediaGalleryItem>),
  item('c'),
  item('lost', { status: 'unavailable', url: './img/lost.png', rights: 'Copyright unknown.' }),
];

async function settle(el: MediaGallery): Promise<void> {
  await el.updateComplete;
  await el.shadowRoot!.querySelector<Dialog>('aui-dialog')?.updateComplete;
  await Promise.resolve();
}

async function mount(props: Partial<MediaGallery> | Record<string, unknown> = {}, before?: (el: MediaGallery) => void): Promise<MediaGallery> {
  const el = document.createElement('aui-media-gallery') as MediaGallery;
  before?.(el);
  Object.assign(el, { label: 'Site images', items: ITEMS, ...props });
  document.body.append(el);
  await settle(el);
  return el;
}

async function set(el: MediaGallery, props: Partial<MediaGallery>): Promise<void> {
  Object.assign(el, props);
  await settle(el);
}

const $ = <T extends Element = HTMLElement>(el: MediaGallery, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const $$ = <T extends Element = HTMLElement>(el: MediaGallery, selector: string) => [...el.shadowRoot!.querySelectorAll<T>(selector)];
const tile = (el: MediaGallery, id: string) => $<HTMLButtonElement>(el, `button.open[data-item-id="${id}"]`);
const dialog = (el: MediaGallery) => $<Dialog>(el, 'aui-dialog');
const step = (el: MediaGallery, name: 'previous' | 'next') => $<HTMLButtonElement>(el, `[data-step="${name}"]`)!;
const stateKind = (el: MediaGallery) => $(el, '[part~="state"]')?.getAttribute('data-kind') ?? null;
const focused = (el: MediaGallery) => el.shadowRoot!.activeElement as HTMLElement | null;

function events(el: MediaGallery, name: string): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener(name, (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

function askedBy(el: MediaGallery, approve: (url: string) => boolean): string[] {
  const asked: string[] = [];
  el.addEventListener('aui-media-gallery-image-url-requested', (event) => {
    const { detail } = event as CustomEvent<MediaGalleryImageUrlRequest>;
    asked.push(detail.url);
    if (approve(detail.url)) detail.approve();
  });
  return asked;
}

beforeEach(() => {
  clearLocaleContext(document);
  document.body.innerHTML = '';
});

describe('MediaGallery grid', () => {
  it('draws only the images that exist, and says in words what the others are', async () => {
    const el = await mount();
    expect($$<HTMLImageElement>(el, '.items img').map((image) => image.getAttribute('src'))).toEqual(['./img/a.png', './img/b.png', './img/c.png']);
    expect($$(el, '.absent').map((well) => well.textContent?.trim())).toEqual(['Not made yet', 'File missing']);
    expect($(el, '.counts')?.textContent).toBe('5 images · 1 not made yet · 1 with a missing file');
  });

  it('names each tile by what its image shows', async () => {
    const el = await mount();
    expect(tile(el, 'a')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('View larger:');
    expect(tile(el, 'a')?.querySelector('img')?.getAttribute('alt')).toBe('What a shows');
    expect(tile(el, 'a')?.querySelector('img')?.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('keeps recorded facts for an image whose file is missing, and offers none where nothing is recorded', async () => {
    const el = await mount();
    const details = $$(el, '.item').map((node) => node.querySelector('details'));
    expect(details.map(Boolean)).toEqual([true, false, false, false, true]);
    expect(details[4]?.querySelector('dd')?.textContent).toBe('Copyright unknown.');
    expect(details[0]?.querySelector('a')?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(details[0]?.hasAttribute('open')).toBe(false);
  });

  it('renders markup in text props as text', async () => {
    const el = await mount({ items: [item('a', { title: '<img src=x onerror=alert(1)>', note: '<b>bold</b>' })] });
    expect($(el, '.title')?.textContent).toBe('<img src=x onerror=alert(1)>');
    expect($(el, '.note b')).toBeNull();
  });

  it('says so when an image fails to load, and does not retry it on an equal new list', async () => {
    const el = await mount();
    tile(el, 'b')!.querySelector('img')!.dispatchEvent(new Event('error'));
    await settle(el);
    expect($$(el, '.absent')[0]?.textContent?.trim()).toBe('Image could not be shown');
    await set(el, { items: structuredClone(ITEMS) });
    expect(tile(el, 'b')).toBeNull();
    await set(el, { items: [item('b', { url: './img/b2.png' })] });
    expect(tile(el, 'b')).not.toBeNull();
  });

  it('tries a failed image again once the connection returns', async () => {
    const el = await mount({ state: 'offline' });
    tile(el, 'b')!.querySelector('img')!.dispatchEvent(new Event('error'));
    await settle(el);
    expect(tile(el, 'b')).toBeNull();
    await set(el, { state: 'ready' });
    expect(tile(el, 'b')).not.toBeNull();
  });
});

describe('MediaGallery bad input', () => {
  it.each([
    ['a ready image with no address', [item('a', { url: '' })]],
    ['a ready image with no description', [item('a', { alt: ' ' })]],
    ['two images with one id', [item('a'), item('a')]],
    ['half a size', [item('a', { width: 10 })]],
    ['an http address', [item('a', { url: 'http://example.com/a.png' })]],
    ['a data address', [item('a', { url: 'data:image/png;base64,iVBORw0KGgo=' })]],
    ['a script address', [item('a', { url: 'javascript:alert(1)' })]],
    ['a protocol-relative address', [item('a', { url: '//example.com/a.png' })]],
    ['credentials in an address', [item('a', { url: 'https://u:p@example.com/a.png' })]],
    ['a script link to the source', [item('a', { source: 'x', sourceUrl: 'javascript:alert(1)' })]],
    ['a link with no words', [item('a', { sourceUrl: 'https://example.com' })]],
    ['too many images', Array.from({ length: MEDIA_GALLERY_LIMITS.items + 1 }, (_, i) => item(String(i)))],
    ['something that is not a list', { length: 2 }],
    ['a hole in the list', [null]],
  ])('shows the error state for %s', async (_name, items) => {
    const el = await mount({ items });
    expect(stateKind(el)).toBe('error');
    expect($(el, 'img')).toBeNull();
  });

  it('is empty with no images and an error with no name', async () => {
    expect(stateKind(await mount({ items: [] }))).toBe('empty');
    expect(stateKind(await mount({ label: ' ' }))).toBe('error');
  });
});

describe('MediaGallery remote images', () => {
  const remote = (id: string) => item(id, { url: `https://images.example.com/${id}.png` });

  it('fetches a remote image only when the host approves its address', async () => {
    let asked: string[] = [];
    const el = await mount({ items: [remote('a'), remote('b'), item('c')] }, (target) => {
      asked = askedBy(target, (url) => url.endsWith('/a.png'));
    });
    expect(asked).toEqual(['https://images.example.com/a.png', 'https://images.example.com/b.png']);
    expect($$(el, '.items img').map((image) => image.getAttribute('src'))).toEqual(['https://images.example.com/a.png', './img/c.png']);
  });

  it('asks once for an address, however often the host passes an equal list', async () => {
    let asked: string[] = [];
    const el = await mount({ items: [remote('a')] }, (target) => {
      asked = askedBy(target, () => true);
    });
    await set(el, { items: [remote('a')] });
    await set(el, { items: [remote('a'), item('c')] });
    expect(asked).toHaveLength(1);
    expect($$(el, '.items img')).toHaveLength(2);
    await set(el, { items: [item('c')] });
    await set(el, { items: [remote('a')] });
    expect(asked).toHaveLength(2);
  });

  it('asks about the new list when a listener swaps it while answering', async () => {
    let asked: string[] = [];
    const el = await mount({ items: [remote('a'), remote('b')] }, (target) => {
      asked = askedBy(target, () => {
        if (asked.length === 1) target.items = [remote('z')];
        return true;
      });
    });
    expect(asked).toEqual(['https://images.example.com/a.png', 'https://images.example.com/z.png']);
    expect($$(el, '.items img').map((image) => image.getAttribute('src'))).toEqual(['https://images.example.com/z.png']);
  });

  it('asks for the larger copy only when it is opened, and falls back to the grid copy when refused', async () => {
    let asked: string[] = [];
    const el = await mount({ items: [item('a', { largeUrl: 'https://images.example.com/large.png' })] }, (target) => {
      asked = askedBy(target, () => false);
    });
    expect(asked).toEqual([]);
    await set(el, { openId: 'a' });
    expect(asked).toEqual(['https://images.example.com/large.png']);
    expect($(el, '.large img')?.getAttribute('src')).toBe('./img/a.png');
  });

  it('draws a refused image when the host approves it later, and only that one', async () => {
    const requests: MediaGalleryImageUrlRequest[] = [];
    const el = await mount({ items: [remote('a'), remote('b')] }, (target) => {
      target.addEventListener('aui-media-gallery-image-url-requested', (event) => requests.push((event as CustomEvent<MediaGalleryImageUrlRequest>).detail));
    });
    expect($(el, 'img')).toBeNull();
    requests[0]!.approve();
    await settle(el);
    expect($$(el, '.items img').map((image) => image.getAttribute('src'))).toEqual(['https://images.example.com/a.png']);
    await set(el, { items: [remote('b')] });
    requests[0]!.approve();
    await set(el, { items: [remote('a'), remote('b')] });
    expect($(el, 'img')).toBeNull();
  });

  it('shows the new list when a listener swaps it on the last request or on the larger copy', async () => {
    const large = item('a', { largeUrl: 'https://images.example.com/large.png' });
    const el = await mount({ items: [large] }, (target) => {
      askedBy(target, () => {
        target.items = [large, item('b')];
        return true;
      });
    });
    await set(el, { openId: 'a' });
    expect(tile(el, 'b')).not.toBeNull();
    expect($(el, '.large img')?.getAttribute('src')).toBe('https://images.example.com/large.png');
  });

  it('draws an object URL the host made without asking', async () => {
    let asked: string[] = [];
    const el = await mount({ items: [item('a', { url: 'blob:https://app.example.com/3f1c9a52-7d0e' })] }, (target) => {
      asked = askedBy(target, () => false);
    });
    expect(asked).toEqual([]);
    expect($(el, 'img')?.getAttribute('src')).toBe('blob:https://app.example.com/3f1c9a52-7d0e');
  });
});

describe('MediaGallery off the page', () => {
  it('asks about a remote image given while detached once it is back', async () => {
    const el = await mount();
    const asked: string[] = [];
    document.body.addEventListener('aui-media-gallery-image-url-requested', (event) => asked.push((event as CustomEvent<MediaGalleryImageUrlRequest>).detail.url));
    el.remove();
    await set(el, { items: [item('a', { url: 'https://images.example.com/a.png' })] });
    expect(asked).toEqual([]);
    document.body.append(el);
    await set(el, {});
    expect(asked).toEqual(['https://images.example.com/a.png']);
  });
});

describe('MediaGallery larger view', () => {
  it.each([['to the neighbour of a deleted image', false, 'c'], ['nowhere once the person pressed the page', true, undefined]])('returns focus after loading %s', async (_name, pressed, wanted) => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const el = await mount({ items: ids.map((id) => item(id)), openId: 'd' });
    step(el, 'next').focus();
    await set(el, { state: 'loading', openId: '', items: ids.filter((id) => id !== 'd').map((id) => item(id)) });
    step(el, 'next').blur();
    if (pressed) document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await set(el, { state: 'ready' });
    await set(el, {});
    expect(focused(el)?.dataset.itemId).toBe(wanted);
  });

  it('goes to the neighbour of a focused image deleted while loading', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const el = await mount({ items: ids.map((id) => item(id)) });
    tile(el, 'd')!.focus();
    await set(el, { state: 'loading', items: ids.filter((id) => id !== 'd').map((id) => item(id)) });
    await set(el, { state: 'ready' });
    expect(focused(el)?.dataset.itemId).toBe('c');
  });

  it('returns focus after loading when it closed during it', async () => {
    const el = await mount({ openId: 'b' });
    step(el, 'next').focus();
    await set(el, { state: 'loading', openId: '' });
    step(el, 'next').blur();
    await set(el, { state: 'ready' });
    await set(el, {});
    expect(focused(el)?.dataset.itemId).toBe('b');
  });

  it('reports a press and opens nothing until the host sets openId', async () => {
    const el = await mount();
    const seen = events(el, 'aui-media-gallery-open-requested');
    tile(el, 'b')!.click();
    await settle(el);
    expect(seen).toEqual([{ id: 'b' }]);
    expect(dialog(el)?.open).toBe(false);
    await set(el, { openId: 'b' });
    expect(dialog(el)?.open).toBe(true);
    expect(dialog(el)?.heading).toBe('Title b');
    expect($(el, '.position')?.textContent).toBe('Image 2 of 3');
  });

  it('steps over images that cannot be shown, and stops at the ends without dropping focus', async () => {
    const el = await mount({ openId: 'b' });
    const seen = events(el, 'aui-media-gallery-open-requested');
    step(el, 'next').click();
    expect(seen).toEqual([{ id: 'c' }]);
    await set(el, { openId: 'c' });
    expect(step(el, 'next').getAttribute('aria-disabled')).toBe('true');
    expect(step(el, 'next').disabled).toBe(false);
    step(el, 'next').click();
    expect(seen).toHaveLength(1);
    step(el, 'previous').click();
    expect(seen.at(-1)).toEqual({ id: 'b' });
  });

  it('does not open an image that is pending, missing or unknown', async () => {
    const el = await mount();
    for (const openId of ['gap', 'lost', 'nobody']) {
      await set(el, { openId });
      expect(dialog(el)?.open ?? false, openId).toBe(false);
    }
  });

  it('asks to close, keeps the inner dialog event to itself, and closes when told', async () => {
    const el = await mount({ openId: 'b' });
    const closes = events(el, 'aui-media-gallery-close-requested');
    const inner = events(el, 'aui-dialog-dismissed');
    dialog(el)!.dispatchEvent(new CustomEvent('aui-dialog-dismissed', { detail: { reason: 'escape' }, bubbles: true, composed: true }));
    await settle(el);
    expect(closes).toEqual([{ id: 'b' }]);
    expect(inner).toEqual([]);
    expect(dialog(el)?.open).toBe(true);
    await set(el, { openId: '' });
    expect(dialog(el)?.open).toBe(false);
  });

  it('returns focus to the image last seen, not the one first pressed', async () => {
    const el = await mount();
    tile(el, 'a')!.focus();
    await set(el, { openId: 'a' });
    await set(el, { openId: 'c' });
    await set(el, { openId: '' });
    expect(focused(el)?.dataset.itemId).toBe('c');
  });

  it('leaves focus alone on closing when the person is elsewhere', async () => {
    const elsewhere = document.createElement('input');
    document.body.append(elsewhere);
    const el = await mount({ openId: 'a' });
    elsewhere.focus();
    await set(el, { openId: '' });
    expect(document.activeElement).toBe(elsewhere);
  });

  it('closes when the open image leaves the list, and focuses an image that is still there', async () => {
    const el = await mount();
    tile(el, 'b')!.focus();
    await set(el, { openId: 'b' });
    await set(el, { items: ITEMS.filter((entry) => entry.id !== 'b') });
    expect(dialog(el)?.open).toBe(false);
    expect(focused(el)?.dataset.itemId).toBe('a');
  });

  it('keeps the same view while the connection drops and returns', async () => {
    const el = await mount({ openId: 'b' });
    const before = dialog(el);
    await set(el, { state: 'offline' });
    expect(dialog(el)).toBe(before);
    expect(before?.open).toBe(true);
    await set(el, { state: 'ready' });
    expect(dialog(el)).toBe(before);
  });

  it('stays open and usable through a moment of loading, which opens nothing by itself', async () => {
    const el = await mount({ openId: 'b' });
    step(el, 'next').focus();
    const before = step(el, 'next');
    await set(el, { state: 'loading' });
    expect(dialog(el)?.open).toBe(true);
    expect(dialog(el)?.closest('[inert]')).toBeNull();
    await set(el, { state: 'ready' });
    expect(focused(el)).toBe(before);
    el.remove();
    expect(dialog(await mount({ openId: 'b', state: 'loading' }))?.open ?? false).toBe(false);
  });
});

describe('MediaGallery keyboard and focus', () => {
  it('ignores the repeats of a held key', async () => {
    const el = await mount();
    const press = (repeat: boolean) => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, composed: true, cancelable: true });
      tile(el, 'a')!.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press(false)).toBe(false);
    expect(press(true)).toBe(true);
  });

  it('does not drop focus when the focused image becomes unavailable', async () => {
    const el = await mount();
    tile(el, 'b')!.focus();
    await set(el, { items: ITEMS.map((entry) => (entry.id === 'b' ? { ...entry, status: 'unavailable' as const } : entry)) });
    expect(focused(el)?.dataset.itemId).toBe('a');
  });

  it('moves focus to the nearest image left, not to the first', async () => {
    const many = Array.from({ length: 20 }, (_, index) => item(`i${index}`));
    const el = await mount({ items: many });
    tile(el, 'i12')!.focus();
    await set(el, { items: many.map((entry) => (entry.id === 'i12' ? { ...entry, status: 'unavailable' as const } : entry)) });
    expect(focused(el)?.dataset.itemId).toBe('i11');
    await set(el, { items: many.filter((entry) => entry.id !== 'i11' && entry.id !== 'i12') });
    expect(focused(el)?.dataset.itemId).toBe('i10');
  });
});

describe('MediaGallery contract', () => {
  it('declares copy for every state and renders each', async () => {
    assertStateCopy(MediaGalleryEntry.states);
    for (const state of REQUIRED_STATES) {
      const el = await mount({ state });
      expect(stateKind(el), state).toBe(state);
    }
  });

  it('accepts its own preview', async () => {
    expect(MediaGalleryEntry.props.safeParse(MediaGalleryEntry.preview?.props).success).toBe(true);
    const el = await mount(MediaGalleryEntry.preview!.props);
    expect(stateKind(el)).toBeNull();
  });
});
