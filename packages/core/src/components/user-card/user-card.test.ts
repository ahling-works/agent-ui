import { describe, it, expect, beforeEach } from 'vitest';
import type { CSSResult } from 'lit';
import './user-card.js';
import { UserCardEntry, UserCard } from './user-card.js';

const PIXEL = './avatar.png';

async function mount(props: Partial<UserCard> = {}): Promise<UserCard> {
  const el = document.createElement('aui-user-card') as UserCard;
  Object.assign(el, { name: 'Markus Ahling', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function part(el: UserCard, name: string): Element | null {
  return el.shadowRoot?.querySelector(`[part="${name}"]`) ?? null;
}

function text(el: UserCard, name: string): string {
  return part(el, name)?.textContent?.trim() ?? '';
}

/**
 * The component's own stylesheet, as authored, with the prose taken out.
 *
 * Comments are documentation, not declarations. Scanning them as code is how a
 * rule that EXPLAINS why a property is absent gets read as the property being
 * present — the same mistake tools/guards/token-coverage.ts records, made here
 * first and fixed the same way: strip, then match.
 */
const SHEET = (UserCard.styles as CSSResult[]).at(-1)!.cssText.replace(/\/\*[\s\S]*?\*\//g, '');

/** Every top-level rule, as a selector list and its declarations. */
function rules(): { selector: string; body: string }[] {
  return [...SHEET.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1]!.replace(/\s+/g, ' ').trim(),
    body: m[2]!,
  }));
}

/**
 * The declarations of the rule whose selector list is exactly `selector`.
 *
 * Exact, not "contains": `.email` and `.name, .email` are two different rules
 * with two different jobs here, and a loose match silently reads one for the
 * other. Returns `null` when nothing matches, so a renamed rule fails the
 * assertion that reads it rather than comparing two empty strings.
 */
function ruleBody(selector: string): string | null {
  const wanted = selector.replace(/\s+/g, ' ').trim();
  return rules().find((rule) => rule.selector === wanted)?.body ?? null;
}

describe('UserCard element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows the person', async () => {
    const el = await mount();
    expect(text(el, 'name')).toBe('Markus Ahling');
  });

  it('shows the email under the name when there is one', async () => {
    const el = await mount({ email: 'markus@example.com' });
    expect(text(el, 'email')).toBe('markus@example.com');
  });

  it('renders no email line at all when there is none', async () => {
    // Not an empty element: an empty line still costs the card its height, and
    // the floor of a sidebar is exactly where that shows.
    const el = await mount();
    expect(part(el, 'email')).toBeNull();
  });

  it('composes the avatar rather than redrawing one', async () => {
    const el = await mount({ imageUrl: PIXEL });
    const avatar = el.shadowRoot!.querySelector('aui-avatar') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    expect(avatar).not.toBeNull();
    await avatar.updateComplete;

    // The initials belong to the avatar's own shadow root. Finding them there,
    // and NOT in this card's, is what proves the picture-failure handling was
    // reused rather than half-copied.
    expect(avatar.shadowRoot?.querySelector('.initials')?.textContent?.trim()).toBe('MA');
    expect(el.shadowRoot!.querySelector('.initials')).toBeNull();
  });

  it('hands the avatar the same person and picture it was given', async () => {
    const el = await mount({ imageUrl: PIXEL });
    const avatar = el.shadowRoot!.querySelector('aui-avatar')!;
    expect(avatar.getAttribute('name')).toBe('Markus Ahling');
    expect(avatar.getAttribute('image-url')).toBe(PIXEL);
  });

  it('keeps the composed avatar decorative so the visible name is announced once', async () => {
    const el = await mount({ imageUrl: PIXEL });
    expect(el.shadowRoot!.querySelector('aui-avatar')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('lets the host approve a remote picture across the composed avatar boundary', async () => {
    const remote = 'https://images.example.test/avatar.png';
    const el = document.createElement('aui-user-card') as UserCard;
    Object.assign(el, { name: 'Markus Ahling', imageUrl: remote });
    el.addEventListener('aui-avatar-image-url-requested', (event) => {
      (event as CustomEvent<{ approve(): void }>).detail.approve();
    });
    document.body.append(el);
    await el.updateComplete;
    const avatar = el.shadowRoot!.querySelector('aui-avatar') as HTMLElement & {
      updateComplete: Promise<unknown>;
      shadowRoot: ShadowRoot;
    };
    await avatar.updateComplete;

    expect(avatar.shadowRoot.querySelector('img')?.getAttribute('src')).toBe(remote);
  });

  it('exposes the avatar as one part, so a consumer can place it', async () => {
    const el = await mount();
    expect(part(el, 'avatar')?.tagName.toLowerCase()).toBe('aui-avatar');
  });

  it('names the menu control for what it opens', async () => {
    const el = await mount({ menuLabel: 'Account options' });
    const menu = part(el, 'menu')!;
    expect(menu.tagName.toLowerCase()).toBe('button');
    expect(menu.getAttribute('aria-label')).toBe('Account options');
    expect(menu.getAttribute('aria-haspopup')).toBe('menu');
    expect(menu.getAttribute('aria-expanded')).toBe('false');
  });

  it('reflects the host-controlled menu lifecycle without replacing or moving focus from the trigger', async () => {
    const el = await mount({ menuLabel: 'Account options', menuOpen: false });
    const menu = part(el, 'menu') as HTMLButtonElement;
    menu.focus();
    expect(el.shadowRoot?.activeElement).toBe(menu);

    el.menuOpen = true;
    await el.updateComplete;
    expect(part(el, 'menu')).toBe(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(el.shadowRoot?.activeElement).toBe(menu);
  });

  it('draws no menu control when there is no name for it', async () => {
    // A nameless control is one a screen-reader user can reach and cannot
    // identify. Drawing nothing is the honest answer; the card is complete
    // without it.
    const el = await mount();
    expect(part(el, 'menu')).toBeNull();
    expect(el.shadowRoot!.querySelectorAll('button').length).toBe(0);
  });

  it('reports that the menu was asked for, and names whose', async () => {
    const el = await mount({ menuLabel: 'Account options' });
    const seen: unknown[] = [];
    el.addEventListener('aui-user-card-menu-requested', (event) => {
      seen.push((event as CustomEvent).detail);
    });
    (part(el, 'menu') as HTMLButtonElement).click();
    expect(seen).toEqual([{ name: 'Markus Ahling' }]);
  });

  it('lets the event cross the shadow boundary a host listens at', async () => {
    const el = await mount({ menuLabel: 'Account options' });
    const host = el.parentElement!;
    let crossed = false;
    host.addEventListener('aui-user-card-menu-requested', () => {
      crossed = true;
    });
    (part(el, 'menu') as HTMLButtonElement).click();
    expect(crossed).toBe(true);
  });

  it('never renders an empty card — a nameless account is the error state', async () => {
    const el = await mount({ name: '   ', email: 'markus@example.com' });
    expect(part(el, 'root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('rejects an unbounded name and omits unbounded optional text and URLs', async () => {
    const badName = await mount({ name: 'x'.repeat(161) });
    expect(badName.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

    const el = await mount({
      email: 'x'.repeat(321),
      menuLabel: 'x'.repeat(161),
      imageUrl: 'x'.repeat(2_049),
    });
    expect(part(el, 'email')).toBeNull();
    expect(part(el, 'menu')).toBeNull();
    expect(el.shadowRoot?.querySelector('aui-avatar')?.getAttribute('image-url')).toBe('');
  });

  it('lets the host-authored identity establish its own bidi direction', async () => {
    const el = await mount({ name: 'ماركوس أهلينغ', email: 'ماركوس@example.com' });
    expect(part(el, 'name')?.getAttribute('dir')).toBe('auto');
    expect(part(el, 'email')?.getAttribute('dir')).toBe('auto');
  });

  it('coerces an unrecognised state to error rather than rendering a blank card', async () => {
    const el = await mount({ state: 'signed-in' as UserCard['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the card when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(part(el, 'root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('draws a portrait beside a name line while loading, shaped like the ready card', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.sk-circle')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('.sk-line')).toHaveLength(2);
  });

  it('keeps the card as an unreachable spacer while loading, so the box is the card\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the real card stays in flow so a sidebar floor does not move
    // the moment the account starts loading, and is hidden from readers and
    // from the tab order because it is last render's account, not this one's.
    const el = await mount({ state: 'loading', menuLabel: 'Account options' });
    const root = part(el, 'root');
    expect(root).not.toBeNull();
    const spacer = root?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('loading');
  });

  it('keeps the card on screen while streaming and drops a press on its menu', async () => {
    const el = await mount({ state: 'streaming', menuLabel: 'Account options' });
    const root = part(el, 'root');
    expect(root?.closest('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    const menu = part(el, 'menu') as HTMLButtonElement;
    expect(menu.disabled).toBe(true);
    expect(menu.getAttribute('aria-busy')).toBe('true');
    let requests = 0;
    el.addEventListener('aui-user-card-menu-requested', () => (requests += 1));
    menu.click();
    expect(requests).toBe(0);
    expect(el.shadowRoot?.querySelector('.state-keep.state-reserved .state')).not.toBeNull();
  });

  it('keeps the composed avatar out of the tab order while streaming with no name yet', async () => {
    // Blank is exactly what streaming's own copy anticipates ("The name may
    // change before it settles"). The avatar composes aui-avatar's own
    // error state on a blank name — a real, focusable "Retry" button in its
    // shadow DOM — and streaming's spacer is deliberately NOT inert (readable
    // content stays reachable). Without its own guard, that button would sit
    // in the tab order while being hidden from assistive technology only by
    // aria-hidden — reachable by a sighted keyboard user and identifiable by
    // no one.
    const el = await mount({ state: 'streaming', name: '' });
    const avatar = part(el, 'avatar')!;
    expect(avatar.hasAttribute('inert')).toBe(true);
  });

  it('lets the composed avatar stay reachable once the card is genuinely ready', async () => {
    const el = await mount({ state: 'ready' });
    const avatar = part(el, 'avatar')!;
    expect(avatar.hasAttribute('inert')).toBe(false);
  });
});

describe('UserCard house style', () => {
  it('separates the name from the email by INK', () => {
    expect(ruleBody('.name')).toContain('--aui-text,');
    expect(ruleBody('.email')).toContain('--aui-text-soft');
  });

  it('never by size, and never by weight', () => {
    // The half that matters. A smaller email reviews fine at 100% and becomes
    // unreadable the moment --aui-text-scale is raised — by the person the
    // second line is for. Checked across EVERY rule that reaches either line,
    // not just their own: a shared rule could carry the size just as easily.
    for (const rule of rules()) {
      if (!/\.name\b|\.email\b/.test(rule.selector)) continue;
      expect(rule.body, `${rule.selector} declares a size`).not.toContain('font-size');
      expect(rule.body, `${rule.selector} declares a weight`).not.toContain('font-weight');
    }
  });

  it('declares the card size exactly once, on the host', () => {
    expect([...SHEET.matchAll(/font-size\s*:/g)]).toHaveLength(
      // The host, and only the host: the state block's own type now comes from
      // the shared state stylesheet, which is not this sheet.
      1,
    );
    expect(ruleBody(':host')).toContain('font-size');
  });

  it('truncates both lines rather than wrapping either', () => {
    // A wrapped email is two lines tall and the sidebar's floor moves — the
    // one thing a floor must not do.
    const lines = ruleBody('.name, .email');
    expect(lines).toContain('text-overflow: ellipsis');
    expect(lines).toContain('white-space: nowrap');
    expect(lines).toContain('overflow: hidden');
  });

  it('lets the truncation actually be reached', () => {
    // A flex item's default minimum is its content width, so without this the
    // name pushes the card wider than the rail instead of clipping, and the
    // ellipsis rules above are authored, correct, and never reached.
    expect(ruleBody('.identity')).toContain('min-inline-size: 0');
  });

  it('does not pin itself to the floor', () => {
    // The sidebar pins it with a flex spacer. Owning `margin-block-start: auto`
    // would decide the layout for every consumer and would silently do nothing
    // in a container that is not a flex column.
    expect(SHEET).not.toMatch(/margin-block-start\s*:\s*auto/);
    expect(SHEET).not.toMatch(/margin-top\s*:\s*auto/);
    expect(ruleBody(':host')).not.toContain('position');
  });
});

describe('UserCard entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(UserCardEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(UserCardEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...UserCardEntry.parts].sort()).toEqual(['avatar', 'email', 'menu', 'name', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('asks for a menu, and decides nothing', () => {
    expect(Object.keys(UserCardEntry.events)).toEqual(['MenuRequested']);
    expect(UserCardEntry.events.MenuRequested!.browserName).toBe('aui-user-card-menu-requested');
  });

  it('previews a same-origin relative picture, so no guard sweep makes a remote request', () => {
    expect(String(UserCardEntry.preview?.props.imageUrl)).toBe('./avatar-preview.png#aui-catalog-preview');
  });

  it('previews every optional part turned on, so no sweep is blind to one', async () => {
    // The same equality the parts-contract guard asserts catalog-wide, pinned
    // here so this component fails at its own test rather than only in the
    // sweep it has not been registered into yet. `email` and `menu` are gated
    // on STRING props, which those sweeps never vary — this payload is the
    // only way they reach either.
    const host = document.createElement('div');
    document.body.append(host);
    const el = document.createElement('aui-user-card') as UserCard;
    Object.assign(el, UserCardEntry.preview!.props);
    host.append(el);
    await el.updateComplete;

    const emitted = [...el.shadowRoot!.querySelectorAll('[part]')].map((n) =>
      n.getAttribute('part'),
    );
    expect(emitted.sort()).toEqual(['avatar', 'email', 'menu', 'name', 'root']);
    host.remove();
  });

  it('rejects text and URL payloads beyond the rendering bounds', () => {
    const base = { name: 'Markus Ahling', state: 'ready' };
    expect(UserCardEntry.props.safeParse({ ...base, name: 'x'.repeat(161) }).success).toBe(false);
    expect(UserCardEntry.props.safeParse({ ...base, email: 'x'.repeat(321) }).success).toBe(false);
    expect(UserCardEntry.props.safeParse({ ...base, menuLabel: 'x'.repeat(161) }).success).toBe(false);
    expect(UserCardEntry.props.safeParse({ ...base, imageUrl: 'x'.repeat(2_049) }).success).toBe(false);
  });

  it('keeps the account control visible and focused in forced colors', () => {
    expect(SHEET).toContain('@media (forced-colors: active)');
    expect(SHEET).toMatch(/\.menu\s*\{[\s\S]*?min-block-size:/);
  });
});
