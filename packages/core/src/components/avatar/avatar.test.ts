import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './avatar.js';
import { AvatarEntry, initialsFrom, type Avatar } from './avatar.js';
import { avatarPreviewMeta, avatarPreviewReference } from './preview-image.js';

const PIXEL = './avatar.png';
const REMOTE_PIXEL = 'https://images.example.test/avatar.png';
const EMBEDDED_PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZfQAAAAASUVORK5CYII=';

function setPreviewMetadata(content: string): void {
  const meta = document.createElement('meta');
  meta.name = avatarPreviewMeta;
  meta.content = content;
  document.head.append(meta);
}

async function mount(props: Partial<Avatar> = {}, approveRemote = false): Promise<Avatar> {
  const el = document.createElement('aui-avatar') as Avatar;
  Object.assign(el, { name: 'Markus Ahling', ...props });
  if (approveRemote) {
    el.addEventListener('aui-avatar-image-url-requested', (event) => {
      (event as CustomEvent<{ approve(): void }>).detail.approve();
    });
  }
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function image(el: Avatar): HTMLImageElement | null {
  return el.shadowRoot?.querySelector<HTMLImageElement>('.image') ?? null;
}

function text(el: Avatar, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('initialsFrom', () => {
  it.each([
    ['Markus Ahling', 'MA'],
    ['markus ahling', 'MA'],
    ['Markus', 'M'],
    ['Ada B. Lovelace', 'AL'],
    ['  Markus   Ahling  ', 'MA'],
    ['Ólafur Þór', 'ÓÞ'],
  ])('reduces %j to %j', (name, expected) => {
    expect(initialsFrom(name)).toBe(expected);
  });

  it('returns whole characters for a name starting outside the BMP', () => {
    const name = '𝒜da Lovelace';
    expect([...initialsFrom(name)]).toEqual(['𝒜', 'L']);
    // The failure this guards against, stated so the assertion above cannot
    // pass for a trivial reason: the naive first index is HALF a surrogate
    // pair, which renders as a replacement box — a mark that is present and
    // unreadable, which is worse than the error state.
    expect(name.charAt(0)).not.toBe('𝒜');
  });

  it('has nothing to show for a name that is only whitespace', () => {
    expect(initialsFrom('   ')).toBe('');
  });
});

describe('Avatar element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  describe('catalog preview metadata', () => {
    afterEach(() => document.head.querySelector(`meta[name="${avatarPreviewMeta}"]`)?.remove());

    it.each([
      ['missing metadata', undefined],
      ['an unrelated media type', 'data:text/plain;base64,YXZhdGFy'],
      ['invalid base64', 'data:image/png;base64,iVBORw0KGgo!'],
      ['a PNG signature without image data', 'data:image/png;base64,iVBORw0KGgo='],
    ])('keeps the authored preview URL with %s', async (_label, content) => {
      if (content !== undefined) setPreviewMetadata(content);
      expect(image(await mount({ imageUrl: avatarPreviewReference }))?.getAttribute('src')).toBe(avatarPreviewReference);
    });

    it('uses the embedded PNG only for the catalog marker and keeps the URL policy in force', async () => {
      setPreviewMetadata(EMBEDDED_PIXEL);

      expect(image(await mount({ imageUrl: avatarPreviewReference }))?.getAttribute('src')).toBe(EMBEDDED_PIXEL);
      expect(image(await mount({ imageUrl: './avatar-preview.png' }))?.getAttribute('src')).toBe('./avatar-preview.png');
      expect(image(await mount({ imageUrl: EMBEDDED_PIXEL }))).toBeNull();
      expect(image(await mount({ imageUrl: REMOTE_PIXEL }))).toBeNull();
      expect(image(await mount({ imageUrl: REMOTE_PIXEL }, true))?.getAttribute('src')).toBe(REMOTE_PIXEL);
    });
  });

  it('shows the initials derived from the name', async () => {
    const el = await mount({ name: 'Markus Ahling' });
    expect(text(el, '.initials')).toBe('MA');
  });

  it('keeps the initials in the DOM even when a picture is showing', async () => {
    // The fallback is not a branch that has to be entered — it is always
    // there, underneath. Nothing has to fire for it to be correct.
    const el = await mount({ imageUrl: PIXEL });
    expect(text(el, '.initials')).toBe('MA');
    expect(image(el)).not.toBeNull();
  });

  it('shows the initials when the picture fails to load', async () => {
    // The defect this component exists to prevent: an expired link, a 404 from
    // a photo endpoint, or a widget CSP that blocks the origin, leaving an
    // empty circle beside a row.
    const el = await mount({ imageUrl: 'https://example.invalid/gone.png' }, true);
    image(el)!.dispatchEvent(new Event('error'));
    await el.updateComplete;

    expect(image(el)!.hasAttribute('data-failed')).toBe(true);
    expect(text(el, '.initials')).toBe('MA');
  });

  it('keeps ::part(image) in the DOM after a failure, so the styling contract does not depend on the network', async () => {
    const el = await mount({ imageUrl: 'https://example.invalid/gone.png' }, true);
    image(el)!.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('[part="image"]')).not.toBeNull();
  });

  it('gives a new picture its own chance — one failure does not poison the element', async () => {
    // These elements are recycled hard: one per row in a list that re-sorts.
    const el = await mount({ imageUrl: 'https://example.invalid/gone.png' }, true);
    image(el)!.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(image(el)!.hasAttribute('data-failed')).toBe(true);

    el.imageUrl = PIXEL;
    await el.updateComplete;
    expect(image(el)!.hasAttribute('data-failed')).toBe(false);
  });

  it('renders no picture at all when there is no url', async () => {
    const el = await mount();
    expect(image(el)).toBeNull();
    expect(text(el, '.initials')).toBe('MA');
  });

  it('renders safe relative pictures without involving the host', async () => {
    const requests: string[] = [];
    const recordRequest = (event: Event) => {
      requests.push((event as CustomEvent<{ url: string }>).detail.url);
    };
    document.body.addEventListener('aui-avatar-image-url-requested', recordRequest);
    const el = await mount({ imageUrl: '  ../people/ada.png  ' });
    document.body.removeEventListener('aui-avatar-image-url-requested', recordRequest);
    expect(image(el)?.getAttribute('src')).toBe('../people/ada.png');
    expect(requests).toEqual([]);
  });

  it('requires host approval before a remote HTTPS picture reaches src', async () => {
    const denied = await mount({ imageUrl: REMOTE_PIXEL });
    expect(image(denied)).toBeNull();
    expect(text(denied, '.initials')).toBe('MA');

    const host = document.createElement('div');
    const requested: string[] = [];
    host.addEventListener('aui-avatar-image-url-requested', (event) => {
      const request = (event as CustomEvent<{ url: string; approve(): void }>).detail;
      requested.push(request.url);
      request.approve();
    });
    const approved = document.createElement('aui-avatar') as Avatar;
    Object.assign(approved, { name: 'Ada Lovelace', imageUrl: REMOTE_PIXEL });
    host.append(approved);
    document.body.append(host);
    await approved.updateComplete;

    expect(requested).toEqual([REMOTE_PIXEL]);
    expect(image(approved)?.getAttribute('src')).toBe(REMOTE_PIXEL);
    expect(image(approved)?.referrerPolicy).toBe('no-referrer');
  });

  it.each([
    'javascript:alert(1)',
    'data:image/svg+xml,<svg onload=alert(1)>',
    'blob:https://example.test/id',
    'http://images.example.test/avatar.png',
    'https://user:secret@images.example.test/avatar.png',
    '//images.example.test/avatar.png',
    '\\\\images.example.test\\avatar.png',
  ])('keeps unsafe image URL %j away from the native src sink', async (imageUrl) => {
    const requests: string[] = [];
    const recordRequest = (event: Event) => {
      requests.push((event as CustomEvent<{ url: string }>).detail.url);
    };
    document.body.addEventListener('aui-avatar-image-url-requested', recordRequest);
    const el = await mount({ imageUrl });
    document.body.removeEventListener('aui-avatar-image-url-requested', recordRequest);
    expect(image(el)).toBeNull();
    expect(text(el, '.initials')).toBe('MA');
    expect(requests).toEqual([]);
  });

  it('carries one accessible name, on the root, whether or not the picture loads', async () => {
    const el = await mount({ imageUrl: PIXEL });
    const root = el.shadowRoot?.querySelector('.root');
    expect(root?.getAttribute('role')).toBe('img');
    expect(root?.getAttribute('aria-label')).toBe('Markus Ahling');
  });

  it('leaves the picture and the initials decorative, so the person is announced once', async () => {
    const el = await mount({ imageUrl: PIXEL });
    expect(image(el)!.getAttribute('alt')).toBe('');
    expect(image(el)!.getAttribute('aria-hidden')).toBe('true');
    expect(el.shadowRoot?.querySelector('.initials')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('never renders an empty circle — a nameless avatar is the error state', async () => {
    const el = await mount({ name: '   ', imageUrl: PIXEL });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('is not a control — nothing in it can be reached by Tab', async () => {
    const el = await mount({ imageUrl: PIXEL });
    expect(el.shadowRoot?.querySelectorAll('button, a[href], input, [tabindex]').length).toBe(0);
  });

  it('reflects size and shape so the recipe rules in its own stylesheet match', async () => {
    const el = await mount({ size: 'lg', shape: 'square' });
    expect(el.getAttribute('size')).toBe('lg');
    expect(el.getAttribute('shape')).toBe('square');
  });

  it('reflects the declared defaults too, so an unconfigured avatar is still styled', async () => {
    const el = await mount();
    expect(el.getAttribute('size')).toBe('md');
    expect(el.getAttribute('shape')).toBe('circle');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'stale' as Avatar['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state over the mark when not ready', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('loading');
  });

  it('keeps the mark as an unreachable spacer while loading, so the box is the mark\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the real mark stays in flow so a row does not shove its
    // neighbours sideways the moment an avatar starts loading, and is
    // `inert` and `aria-hidden` because it is last render's picture and
    // name, not this one's.
    const el = await mount({ state: 'loading' });
    const spacer = el.shadowRoot?.querySelector('.root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });

  it('draws a round skeleton, the shape of the mark that is coming', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-circle')).not.toBeNull();
  });

  it('draws the live indicator while streaming, and keeps the mark reachable', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.root')?.closest('.state-keep-content')?.hasAttribute('inert')).toBe(
      false,
    );
  });

  it('keeps the last known name and picture visible, stale-marked, while offline', async () => {
    const el = await mount({ state: 'offline', imageUrl: PIXEL });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(text(el, '.initials')).toBe(initialsFrom('Markus Ahling'));
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });
});

describe('Avatar entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(AvatarEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(AvatarEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...AvatarEntry.parts].sort()).toEqual(['image', 'initials', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('emits no events — a mark reports nothing', () => {
    expect(Object.keys(AvatarEntry.events)).toEqual([]);
  });

  it('previews a same-origin relative picture, so no guard sweep makes a remote request', () => {
    expect(String(AvatarEntry.preview?.props.imageUrl)).toBe('./avatar-preview.png#aui-catalog-preview');
  });

  it('emits every declared part from its own preview payload', async () => {
    // The same equality the parts-contract guard asserts catalog-wide, pinned
    // here so this component fails at its own test rather than only in the
    // sweep it has not been registered into yet.
    const host = document.createElement('div');
    document.body.append(host);
    const el = document.createElement('aui-avatar') as Avatar;
    Object.assign(el, AvatarEntry.preview!.props);
    host.append(el);
    await el.updateComplete;

    const emitted = [...el.shadowRoot!.querySelectorAll('[part]')].map((n) => n.getAttribute('part'));
    expect(emitted.sort()).toEqual(['image', 'initials', 'root']);
    host.remove();
  });
});
