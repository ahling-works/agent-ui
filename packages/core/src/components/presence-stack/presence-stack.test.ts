import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import type { Popover } from '@ahling_dev/agent-ui-core/components/popover';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './presence-stack.js';
import { PRESENCE_STACK_LIMITS, PresenceStackEntry, type PresenceStack, type PresenceStackPerson } from './presence-stack.js';

const person = (id: string, extra: Partial<PresenceStackPerson> = {}): PresenceStackPerson => ({ id, name: `Person ${id}`, ...extra });
const people = (count: number) => Array.from({ length: count }, (_, index) => person(String(index)));

const popover = (el: PresenceStack) => el.shadowRoot!.querySelector<Popover>('aui-popover')!;

async function settle(el: PresenceStack): Promise<void> {
  for (let turn = 0; turn < 3; turn += 1) {
    await el.updateComplete;
    await popover(el)?.updateComplete;
  }
}

async function mount(props: Partial<PresenceStack> = {}): Promise<PresenceStack> {
  const el = document.createElement('aui-presence-stack') as PresenceStack;
  Object.assign(el, { people: people(5), ...props });
  document.body.append(el);
  await settle(el);
  return el;
}

async function set(el: PresenceStack, props: Partial<PresenceStack>): Promise<void> {
  Object.assign(el, props);
  await settle(el);
}

async function openList(el: PresenceStack): Promise<void> {
  trigger(el).focus();
  trigger(el).click();
  await settle(el);
}

function elsewhere(): HTMLButtonElement {
  const button = document.createElement('button');
  document.body.append(button);
  return button;
}

const $ = <T extends Element = HTMLElement>(el: PresenceStack, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const trigger = (el: PresenceStack) => $<HTMLButtonElement>(el, '[part="trigger"]')!;
const faces = (el: PresenceStack) => trigger(el).querySelectorAll('aui-avatar').length;
const names = (el: PresenceStack) => [...el.shadowRoot!.querySelectorAll('.name')].map((node) => node.textContent);
const stateKind = (el: PresenceStack) => $(el, '[part~="state"]')?.getAttribute('data-kind') ?? null;
const panel = (el: PresenceStack) => popover(el).shadowRoot!.querySelector<HTMLElement>('.panel');

beforeEach(() => {
  clearLocaleContext(document);
  document.body.innerHTML = '';
});

describe('PresenceStack', () => {
  it('shows the first few and counts the rest', async () => {
    const el = await mount();
    expect(faces(el)).toBe(3);
    expect($(el, '[part="more"]')!.textContent).toBe('+2');
    expect(trigger(el).getAttribute('aria-label')).toBe('5 people here now');
  });

  it('shows the last person rather than "+1", which takes the same room', async () => {
    const el = await mount({ people: people(4) });
    expect(faces(el)).toBe(4);
    expect($(el, '[part="more"]')).toBeNull();
  });

  it('counts one person in the singular, and in the host locale', async () => {
    expect(trigger(await mount({ people: people(1) })).getAttribute('aria-label')).toBe('1 person here now');
    setLocaleContext(document, { locale: 'ar-EG' });
    expect(trigger(await mount()).getAttribute('aria-label')).toContain('٥');
  });

  it('keeps avatars out of the accessible tree and quiet', async () => {
    const el = await mount();
    for (const avatar of el.shadowRoot!.querySelectorAll('aui-avatar')) {
      expect(avatar.getAttribute('aria-hidden')).toBe('true');
      expect(avatar.shadowRoot!.querySelector('[aria-live]')).toBeNull();
    }
  });

  it('draws nothing when nobody is here', async () => {
    const el = await mount({ people: [] });
    expect(trigger(el)).toBeNull();
    expect($(el, '[part="root"]')!.textContent!.trim()).toBe('');
  });

  it('falls back from a visible count or size it cannot use', async () => {
    const el = await mount({ visibleCount: 0, size: 'huge' as never });
    expect(faces(el)).toBe(3);
    expect(el.size).toBe('md');
  });

  it('asks before loading a remote picture, through its own boundary', async () => {
    let asked = 0;
    document.body.addEventListener('aui-avatar-image-url-requested', () => { asked += 1; });
    const el = await mount({ people: [person('a', { imageUrl: 'https://pictures.example/a.png' })] });
    expect(asked).toBe(1);
    expect($(el, 'aui-avatar')!.shadowRoot!.querySelector('img')).toBeNull();
  });
});

describe('PresenceStack list', () => {
  it('opens every name on request and closes on Escape, giving focus back', async () => {
    const el = await mount({ people: [person('a', { detail: 'Reading' }), ...people(4)] });
    expect(names(el)).toEqual([]);
    await openList(el);
    expect(names(el)).toHaveLength(5);
    expect($(el, '.detail')!.textContent).toBe('Reading');
    expect(trigger(el).getAttribute('aria-expanded')).toBe('true');
    expect(el.shadowRoot!.activeElement).toBe(popover(el));
    panel(el)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await settle(el);
    expect(panel(el)).toBeNull();
    expect(el.shadowRoot!.activeElement).toBe(trigger(el));
  });

  it('closes on Escape from the button too, and only then keeps the key to itself', async () => {
    const el = await mount();
    const heard: string[] = [];
    document.body.addEventListener('keydown', (event) => heard.push(event.key));
    const escape = () => trigger(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    await openList(el);
    escape();
    await settle(el);
    expect(panel(el)).toBeNull();
    expect(heard).toEqual([]);
    escape();
    expect(heard).toEqual(['Escape']);
  });

  it('keeps the popover event inside', async () => {
    const el = await mount();
    let heard = 0;
    document.body.addEventListener('aui-popover-dismissed', () => { heard += 1; });
    await openList(el);
    popover(el).shadowRoot!.querySelector<HTMLElement>('.dismiss')!.click();
    await settle(el);
    expect(panel(el)).toBeNull();
    expect(heard).toBe(0);
  });

  it('closes when focus moves elsewhere, and does not pull it back', async () => {
    const el = await mount();
    const other = elsewhere();
    await openList(el);
    other.focus();
    $(el, '[part="root"]')!.dispatchEvent(new FocusEvent('focusout', { relatedTarget: other }));
    await settle(el);
    expect(panel(el)).toBeNull();
    expect(document.activeElement).toBe(other);
    expect(trigger(el).disabled).toBe(false);
  });

  it('stays open while focus moves between the button and the list, or the window loses it', async () => {
    const el = await mount();
    await openList(el);
    for (const relatedTarget of [popover(el), trigger(el), null]) {
      $(el, '[part="root"]')!.dispatchEvent(new FocusEvent('focusout', { relatedTarget }));
      await settle(el);
      expect(panel(el)).not.toBeNull();
    }
  });
});

describe('PresenceStack comings and goings', () => {
  it('keeps the button, its focus and the open list while people change', async () => {
    const el = await mount();
    const button = trigger(el);
    button.focus();
    await set(el, { people: people(2) });
    expect(el.shadowRoot!.activeElement).toBe(button);
    await openList(el);
    await set(el, { people: [person('new'), ...people(3)] });
    expect(names(el)).toEqual(['Person new', 'Person 0', 'Person 1', 'Person 2']);
    expect(el.shadowRoot!.activeElement).toBe(popover(el));
  });

  it('keeps the same avatar for a person who moves along', async () => {
    const el = await mount({ people: [person('a'), person('b')] });
    const [, second] = trigger(el).querySelectorAll('aui-avatar');
    await set(el, { people: [person('b')] });
    expect(trigger(el).querySelector('aui-avatar')).toBe(second);
  });

  it('stays while the last person leaves under the keyboard, then goes when focus does', async () => {
    const el = await mount();
    trigger(el).focus();
    await set(el, { people: [] });
    expect(el.shadowRoot!.activeElement).toBe(trigger(el));
    expect(trigger(el).textContent!.trim()).toBe('Nobody is here now');
    elsewhere().focus();
    await settle(el);
    expect(trigger(el)).toBeNull();
  });

  it('announces none of it', async () => {
    const el = await mount();
    const live = () => [...el.shadowRoot!.querySelectorAll('[aria-live]')].map((node) => node.textContent!.trim()).join('');
    await set(el, { people: people(9) });
    await set(el, { people: people(1) });
    expect(live()).toBe('');
  });
});

describe('PresenceStack states', () => {
  it('renders every designed state', async () => {
    assertStateCopy(PresenceStackEntry.states);
    for (const state of REQUIRED_STATES) {
      expect(stateKind(await mount({ state }))).toBe(state === 'ready' ? null : state);
    }
  });

  it.each([
    ['not a list', 'x'], ['a repeated id', [person('a'), person('a')]], ['no name', [{ id: 'a', name: ' ' }]],
    ['too many', people(PRESENCE_STACK_LIMITS.people + 1)],
  ])('shows the error state for %s', async (_name, value) => {
    expect(stateKind(await mount({ people: value as never }))).toBe('error');
  });

  it('says who was here, not who is, while offline', async () => {
    const el = await mount({ state: 'offline' });
    expect(trigger(el).getAttribute('aria-label')).toBe('5 people were here');
  });

  it('closes the list when the state leaves, and gives focus back to the button after', async () => {
    const el = await mount();
    await openList(el);
    await set(el, { state: 'loading' });
    await set(el, { state: 'ready' });
    expect(panel(el)).toBeNull();
    expect(el.shadowRoot!.activeElement).toBe(trigger(el));
  });

  it('takes focus() before it is connected without throwing', () => {
    expect(() => (document.createElement('aui-presence-stack') as PresenceStack).focus()).not.toThrow();
  });
});

describe('PresenceStack entry', () => {
  it('accepts its preview and bounds its input', () => {
    const { props } = PresenceStackEntry;
    expect(props.safeParse(PresenceStackEntry.preview!.props).success).toBe(true);
    const parse = (extra: object) => props.safeParse({ people: people(2), state: 'ready', ...extra }).success;
    expect(parse({})).toBe(true);
    expect(parse({ people: people(PRESENCE_STACK_LIMITS.people + 1) })).toBe(false);
    expect(parse({ visibleCount: 0 })).toBe(false);
    expect(parse({ size: 'huge' })).toBe(false);
  });
});
