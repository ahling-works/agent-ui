import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import './popover.js';
import { PopoverEntry, type Popover } from './popover.js';

async function mount(props: Partial<Popover> = {}): Promise<Popover> {
  const el = document.createElement('aui-popover') as Popover;
  Object.assign(el, { open: true, heading: 'Filter by owner', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function query(el: Popover, selector: string): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
}

function dismissals(el: Popover): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener('aui-popover-dismissed', (event) =>
    seen.push((event as CustomEvent).detail),
  );
  return seen;
}

/** Every `part` token emitted anywhere in the shadow root, as the guard reads it. */
function emittedParts(el: Popover): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

async function escape(el: Popover): Promise<KeyboardEvent> {
  // `composed: true` is what a real Escape keydown carries: without it the
  // event never crosses the shadow boundary at all, and a test asserting that
  // stopPropagation kept it from the host would pass while proving nothing.
  const event = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  query(el, '.root')?.dispatchEvent(event);
  await el.updateComplete;
  return event;
}

describe('Popover element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the panel only while it is open', async () => {
    const el = await mount({ open: false });
    expect(query(el, '[part="panel"]')).toBeNull();
    expect(query(el, '[part="root"]')).not.toBeNull();

    el.open = true;
    await el.updateComplete;
    expect(query(el, '[part="panel"]')).not.toBeNull();
  });

  it('takes its accessible name from the heading it points aria-labelledby at', async () => {
    const el = await mount({ heading: 'Filter by owner' });
    const panel = query(el, '[part="panel"]');
    expect(panel?.getAttribute('role')).toBe('dialog');
    const labelledBy = panel?.getAttribute('aria-labelledby');
    expect(labelledBy).toBe('popover-heading');
    // The IDREF has to resolve inside this shadow root, not the document.
    expect(query(el, `#${labelledBy}`)?.textContent?.trim()).toBe('Filter by owner');
  });

  it('drops role="dialog" entirely when there is no heading to name it with', async () => {
    // An unnamed role="dialog" is an axe violation (aria-dialog-name) and,
    // worse, a container a screen reader announces as nothing at all. Verified
    // against axe 2026-08-18: the same markup passes named and fails unnamed.
    const el = await mount({ heading: '' });
    const panel = query(el, '[part="panel"]');
    expect(panel).not.toBeNull();
    expect(panel?.hasAttribute('role')).toBe(false);
    expect(panel?.hasAttribute('aria-labelledby')).toBe(false);
    expect(query(el, '[part="heading"]')).toBeNull();
  });

  it('still offers a Close control on an unnamed panel', async () => {
    // The head row is gated on `named || dismissible`, not on the heading
    // alone: an unheaded dismissible popover with no control is a panel whose
    // only exit is a key a pointer user never presses.
    const el = await mount({ heading: '', dismissible: true });
    expect(query(el, '.dismiss')?.textContent?.trim()).toBe('Close');
  });

  it('catches an outside press on its OWN element rather than a document listener', async () => {
    // The whole reason this component exists. A document-level click listener
    // sees events retargeted at the shadow HOST, so a press on the panel's own
    // contents reads as a press on the component and the panel closes under
    // the person using it — silently, with nothing thrown.
    const el = await mount({ dismissible: true });
    const seen = dismissals(el);
    expect(query(el, '.catcher')).not.toBeNull();
    query(el, '.catcher')?.click();
    await el.updateComplete;
    expect(seen).toEqual([{ reason: 'outside' }]);
  });

  it('renders no catcher when it is closed or when it is not dismissible', async () => {
    // A full-viewport layer left behind by a closed popover swallows every
    // press on the page, and nothing about it is visible.
    expect(query(await mount({ open: false, dismissible: true }), '.catcher')).toBeNull();
    expect(query(await mount({ open: true, dismissible: false }), '.catcher')).toBeNull();
  });

  it('reports Escape, and keeps the key from reaching a dialog behind it', async () => {
    const el = await mount({ dismissible: true });
    const seen = dismissals(el);
    const outer: string[] = [];
    el.addEventListener('keydown', () => outer.push('reached the host'));

    const event = await escape(el);
    expect(seen).toEqual([{ reason: 'escape' }]);
    // stopPropagation, so a popover opened inside a dialog closes the popover
    // and NOT the dialog behind it. The event is composed, so without the
    // stopPropagation call it WOULD reach the host -- which the
    // not-dismissible case below proves.
    expect(outer).toEqual([]);
    expect(event.composed).toBe(true);
  });

  it('lets Escape pass straight through when it is not dismissible', async () => {
    // The other half: a popover that swallowed the key while refusing to act
    // on it would leave a person with a modal they cannot close.
    const el = await mount({ dismissible: false });
    const seen = dismissals(el);
    const outer: string[] = [];
    el.addEventListener('keydown', () => outer.push('reached the host'));

    await escape(el);
    expect(seen).toEqual([]);
    expect(outer).toEqual(['reached the host']);
  });

  it('reports a Close press, naming which control it was', async () => {
    const el = await mount({ dismissible: true });
    const seen = dismissals(el);
    query(el, '.dismiss')?.click();
    await el.updateComplete;
    expect(seen).toEqual([{ reason: 'close-control' }]);
  });

  it('offers no Close control when it is not dismissible', async () => {
    const el = await mount({ dismissible: false });
    expect(query(el, '.dismiss')).toBeNull();
  });

  it('is CONTROLLED: every dismissal leaves it open until the host says otherwise', async () => {
    const el = await mount({ dismissible: true });
    query(el, '.catcher')?.click();
    await escape(el);
    query(el, '.dismiss')?.click();
    await el.updateComplete;
    expect(el.open).toBe(true);
    expect(query(el, '[part="panel"]')).not.toBeNull();
  });

  it('moves focus into the panel when it opens, and hands it back when it closes', async () => {
    // Read through getRootNode(), never document.activeElement — inside a
    // shadow root that resolves to the shadow HOST, so a restore built on it
    // hands focus to the wrong element and nothing throws.
    const opener = document.createElement('button');
    opener.textContent = 'Open the filters';
    document.body.append(opener);
    opener.focus();

    const el = await mount({ open: false, dismissible: true });
    el.open = true;
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBe(query(el, '[part="panel"]'));

    el.open = false;
    await el.updateComplete;
    expect(document.activeElement).toBe(opener);
  });

  it('hands focus back when an open popover disconnects', async () => {
    const opener = document.createElement('button');
    opener.textContent = 'Open the filters';
    document.body.append(opener);
    opener.focus();

    const el = await mount({ open: false, dismissible: true });
    el.open = true;
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBe(query(el, '[part="panel"]'));

    el.remove();
    await Promise.resolve();
    expect(document.activeElement).toBe(opener);
  });

  it.each(['closes', 'disconnects'])('leaves a person where they went when the panel %s after they left it', async (how) => {
    const [opener, next] = [document.createElement('button'), document.createElement('button')];
    document.body.append(opener, next);
    opener.focus();
    const el = await mount({ open: false, dismissible: true });
    el.open = true;
    await el.updateComplete;

    next.focus();
    if (how === 'closes') el.open = false;
    else el.remove();
    await el.updateComplete;
    await Promise.resolve();
    expect(document.activeElement).toBe(next);
  });

  it('hands focus back when a press outside only reached the container around the panel', async () => {
    const main = document.createElement('main');
    main.tabIndex = -1;
    const opener = document.createElement('button');
    main.append(opener);
    document.body.append(main);
    const el = await mount({ open: false, dismissible: true });
    main.append(el);
    await el.updateComplete;
    opener.focus();
    el.open = true;
    await el.updateComplete;

    main.focus();
    el.open = false;
    await el.updateComplete;
    expect(document.activeElement).toBe(opener);
  });

  it('hands focus back from content a wrapper forwarded into the panel', async () => {
    const wrapper = document.createElement('div');
    const root = wrapper.attachShadow({ mode: 'open' });
    root.innerHTML = '<button>Open</button><aui-popover><slot></slot></aui-popover>';
    const field = document.createElement('input');
    wrapper.append(field);
    // happy-dom does not say which slot an element is in.
    Object.defineProperty(field, 'assignedSlot', { get: () => root.querySelector('slot') });
    document.body.append(wrapper);
    const opener = root.querySelector('button')!;
    const el = root.querySelector('aui-popover') as Popover;
    await el.updateComplete;
    opener.focus();
    el.open = true;
    await el.updateComplete;

    field.focus();
    el.open = false;
    await el.updateComplete;
    expect(root.activeElement).toBe(opener);
  });

  it('does NOT take focus from a panel that was already open when it mounted', async () => {
    // A popover open at first render did not just open — nothing a person did
    // put it there — and stealing focus at page load is the one thing an
    // overlay must never do.
    const elsewhere = document.createElement('button');
    elsewhere.textContent = 'Somewhere else';
    document.body.append(elsewhere);
    elsewhere.focus();

    const el = await mount({ open: true });
    expect(document.activeElement).toBe(elsewhere);
    expect(el.shadowRoot?.activeElement).toBeNull();
  });

  it('reflects placement, and the declared default too', async () => {
    expect((await mount({ placement: 'end' })).getAttribute('placement')).toBe('end');
    expect((await mount()).getAttribute('placement')).toBe('bottom');
  });

  it('coerces an unrecognised placement rather than leaving the panel unplaced', async () => {
    // Three of the four sides are drawn only by :host([placement='...']) rules,
    // so an unknown value would leave the panel wherever the base rule put it
    // while the attribute claimed something else.
    const el = await mount({ placement: 'above' as Popover['placement'] });
    expect(el.placement).toBe('bottom');
    expect(el.getAttribute('placement')).toBe('bottom');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'shown' as Popover['state'] });
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
    // U-018: the block carries no role; the assertive channel is the announcer.
    expect(query(el, '.state')?.hasAttribute('role')).toBe(false);
    expect(query(el, '.surface-live-alert')?.getAttribute('role')).toBe('alert');
    expect(query(el, '.surface-live-region')?.textContent).toBe('');
  });

  it('shows the designed state instead of the panel when it is not ready', async () => {
    const el = await mount({ state: 'loading' });
    expect(query(el, '[part="panel"]')).toBeNull();
    expect(query(el, '.state')?.textContent?.trim()).not.toBe('');
  });

  it('draws the panel silhouette — a heading line above a body block — while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.sk-line')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.sk-block')).not.toBeNull();
  });

  it('shows the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(query(el, '.state-dots')).not.toBeNull();
  });

  it('marks the state stale while offline', async () => {
    const el = await mount({ state: 'offline' });
    expect(query(el, '.state-stale')?.hasAttribute('hidden')).toBe(false);
  });

  it('gives the host the body, and supplies no control of its own beyond Close', async () => {
    // Issue #18: a step a person must agree to belongs to the host's own light
    // DOM, so a blocked or failed custom element cannot take the control down
    // with it. The popover offers the place; it never fills it.
    const el = await mount({ dismissible: false });
    expect(query(el, '[part="body"] slot:not([name])')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('button').length).toBe(0);
  });

  it('never reads document — the whole reason the three installer versions diverged', () => {
    const source = readFileSync(join(import.meta.dirname, 'popover.ts'), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bdocument\s*\./);
  });

  it('keeps content at full contrast throughout its entry motion', () => {
    const source = readFileSync(join(import.meta.dirname, 'popover.css'), 'utf8');
    const animation = source.match(/@keyframes panel-in\s*{([\s\S]*?)\n}/)?.[1];
    expect(animation).toBeDefined();
    expect(animation).not.toContain('opacity');
  });
});

describe('Popover entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(PopoverEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(PopoverEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', async () => {
    // Both directions, swept across the configurations that gate a part:
    // `root` and `state` never coexist, and `panel`/`heading`/`body` need an
    // open, headed popover. A declared part that is never emitted is a
    // consumer's selector silently matching nothing.
    const emitted = new Set<string>();
    for (const props of [
      { open: true, heading: 'Filter by owner', dismissible: true },
      { open: false, heading: 'Filter by owner' },
      { open: true, heading: '' },
      { open: true, heading: 'Filter by owner', state: 'loading' as const },
      // `empty` is the state that carries an action, so it is the only one that
      // emits the state block's button.
      { open: true, heading: 'Filter by owner', state: 'empty' as const },
    ]) {
      for (const part of emittedParts(await mount(props))) emitted.add(part);
    }
    expect([...emitted].sort()).toEqual([...PopoverEntry.parts].sort());
  });

  it('projects children — the body is the host"s', () => {
    expect(PopoverEntry.acceptsChildren).toBe(true);
  });

  it('ships no approval vocabulary in its default or example copy', () => {
    // consent-boundary.test.ts pins the allowlist to ToolCallCard alone. A
    // CALLER may project such a control into the body -- that slot is the
    // host's -- but shipping one as the preview or the state copy would put
    // this component on the wrong side of that boundary by default.
    const words = ['approve', 'decline', 'deny', 'reject', 'confirm', 'allow', 'consent'];
    const shipped = [
      PopoverEntry.description,
      String(PopoverEntry.preview?.props.heading ?? ''),
      ...Object.values(PopoverEntry.states).map(
        (copy) => `${copy.title} ${copy.detail ?? ''} ${copy.action ?? ''}`,
      ),
    ]
      .join(' ')
      .toLowerCase();
    expect(words.filter((word) => shipped.includes(word))).toEqual([]);
  });
});
