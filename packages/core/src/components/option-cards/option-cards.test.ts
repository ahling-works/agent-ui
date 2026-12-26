import { beforeEach, describe, expect, it } from 'vitest';
import './option-cards.js';
import {
  OPTION_CARD_ARRANGEMENTS,
  OptionCardsEntry,
  type OptionCard,
  type OptionCards,
  type OptionCardsImageUrlRequest,
} from './option-cards.js';

const TEAL = { red: 13, green: 111, blue: 106 };
const PAPER = { red: 250, green: 246, blue: 239 };
const OPTIONS: OptionCard[] = [
  { value: 'light', label: 'Light', meta: 'Default', description: 'For bright rooms.', preview: { kind: 'swatch', colors: [PAPER, TEAL] } },
  { value: 'dark', label: 'Dark', preview: { kind: 'swatch', colors: [TEAL] } },
  { value: 'contrast', label: 'High contrast', description: 'Coming later.', disabled: true },
  { value: 'auto', label: 'Match device' },
];
const image = (value: string, url: string): OptionCard => ({ value, label: value, preview: { kind: 'image', url } });

async function mount(props: Partial<OptionCards> = {}, before?: (el: OptionCards) => void): Promise<OptionCards> {
  const el = document.createElement('aui-option-cards') as OptionCards;
  before?.(el);
  Object.assign(el, { label: 'Theme', options: OPTIONS, value: 'light', ...props });
  document.body.append(el);
  await settle(el);
  return el;
}

async function settle(el: OptionCards): Promise<void> {
  while (!(await el.updateComplete));
}

async function set(el: OptionCards, props: Partial<OptionCards>): Promise<void> {
  Object.assign(el, props);
  await settle(el);
}

const cards = (el: OptionCards) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
const card = (el: OptionCards, value: string) => cards(el).find((item) => item.dataset.focusKey === value)!;
const focused = (el: OptionCards) => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset.focusKey;
const images = (el: OptionCards) => [...el.shadowRoot!.querySelectorAll('img')].map((item) => item.getAttribute('src'));
const stateKind = (el: OptionCards) => el.shadowRoot!.querySelector('.state')?.getAttribute('data-kind') ?? 'ready';

function requests(el: OptionCards): string[] {
  const seen: string[] = [];
  el.addEventListener('aui-option-cards-selection-requested', (event) => seen.push((event as CustomEvent).detail.value));
  return seen;
}

/** Records every address asked about, approving those `allow` accepts. */
function approver(allow: (url: string) => boolean, asked: string[] = []): (el: OptionCards) => void {
  return (el) =>
    el.addEventListener('aui-option-cards-image-url-requested', (event) => {
      const { url, approve } = (event as CustomEvent<OptionCardsImageUrlRequest>).detail;
      asked.push(url);
      if (allow(url)) approve();
    });
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('OptionCards', () => {
  it('names each card by its label and describes it with the rest', async () => {
    const el = await mount();
    const root = el.shadowRoot!;
    expect(root.querySelector('[role="radiogroup"]')!.getAttribute('aria-label')).toBe('Theme');
    const light = card(el, 'light');
    expect(root.getElementById(light.getAttribute('aria-labelledby')!)!.textContent).toBe('Light');
    const described = light.getAttribute('aria-describedby')!.split(' ').map((id) => root.getElementById(id)!.textContent);
    expect(described).toEqual(['Default', 'For bright rooms.']);
    expect(card(el, 'auto').hasAttribute('aria-describedby')).toBe(false);
    expect(light.querySelector('.preview')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('reports a press and waits for the host to change the value', async () => {
    const el = await mount();
    const seen = requests(el);
    card(el, 'dark').click();
    await settle(el);
    expect(seen).toEqual(['dark']);
    expect(card(el, 'light').getAttribute('aria-checked')).toBe('true');
    await set(el, { value: 'dark' });
    expect(card(el, 'dark').getAttribute('aria-checked')).toBe('true');
  });

  it('moves and asks once per arrow press, past a card that cannot be chosen', async () => {
    const el = await mount({ value: 'dark' });
    const seen = requests(el);
    card(el, 'dark').focus();
    card(el, 'dark').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    card(el, 'auto').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, repeat: true }));
    await settle(el);
    expect(focused(el)).toBe('auto');
    expect(seen).toEqual(['auto']);
    expect(cards(el).filter((item) => item.tabIndex === 0)).toEqual([card(el, 'auto')]);
  });

  it('keeps focus in the set when the focused card is removed', async () => {
    const el = await mount();
    card(el, 'dark').focus();
    await set(el, { options: OPTIONS.filter((option) => option.value !== 'dark') });
    expect(focused(el)).toBe('light');
  });

  it('refuses a disabled card, and every card while the set is not ready', async () => {
    const el = await mount();
    const seen = requests(el);
    card(el, 'contrast').click();
    await set(el, { disabled: true });
    card(el, 'dark').click();
    await set(el, { disabled: false, state: 'offline' });
    card(el, 'dark').click();
    expect(seen).toEqual([]);
  });

  it('draws one strip per colour, from channel numbers', async () => {
    const el = await mount();
    const strips = [...card(el, 'light').querySelectorAll<HTMLElement>('.color')];
    const hex = (color: typeof TEAL) => Object.values(color).map((value) => value.toString(16).padStart(2, '0')).join('');
    expect(strips.map((strip) => strip.style.backgroundColor)).toEqual([`#${hex(PAPER)}`, `#${hex(TEAL)}`]);
  });

  it('sketches every named arrangement from blocks', async () => {
    for (const arrangement of OPTION_CARD_ARRANGEMENTS) {
      const el = await mount({ options: [{ value: 'light', label: 'A', preview: { kind: 'layout', arrangement } }, OPTIONS[1]!] });
      expect(card(el, 'light').querySelector('.preview')!.getAttribute('data-arrangement')).toBe(arrangement);
      expect(card(el, 'light').querySelectorAll('.block').length).toBeGreaterThan(0);
    }
  });

  it('draws a same-origin image at once, with no alternative text of its own', async () => {
    const asked: string[] = [];
    const el = await mount({ options: [image('a', './a.png'), image('b', '/b.png')] }, approver(() => true, asked));
    expect(images(el)).toEqual(['./a.png', '/b.png']);
    expect(el.shadowRoot!.querySelector('img')!.getAttribute('alt')).toBe('');
    expect(asked).toEqual([]);
  });

  it('never draws a remote image the host has not approved', async () => {
    const options = [image('a', 'https://one.example/a.png'), image('b', 'https://two.example/b.png')];
    expect(images(await mount({ options }))).toEqual([]);
    const el = await mount({ options }, approver((url) => url.includes('one.')));
    expect(images(el)).toEqual(['https://one.example/a.png']);
  });

  it('asks about an address once, however often the host renders it', async () => {
    const asked: string[] = [];
    const options = [image('a', 'https://one.example/a.png'), OPTIONS[1]!];
    const el = await mount({ options }, approver(() => true, asked));
    await set(el, { options: structuredClone(options) });
    await set(el, { value: 'dark' });
    expect(asked).toEqual(['https://one.example/a.png']);
    await set(el, { options: [image('a', 'https://one.example/new.png'), OPTIONS[1]!] });
    expect(asked).toEqual(['https://one.example/a.png', 'https://one.example/new.png']);
  });

  it('ignores an approval that comes after the request', async () => {
    let approve = () => {};
    const el = await mount({ options: [image('a', 'https://one.example/a.png'), OPTIONS[1]!] }, (host) =>
      host.addEventListener('aui-option-cards-image-url-requested', (event) => {
        approve = (event as CustomEvent<OptionCardsImageUrlRequest>).detail.approve;
      }),
    );
    approve();
    el.requestUpdate();
    await settle(el);
    expect(images(el)).toEqual([]);
  });

  it('replaces an image that fails to load with the empty well', async () => {
    const el = await mount({ options: [image('a', './a.png'), OPTIONS[1]!] });
    el.shadowRoot!.querySelector('img')!.dispatchEvent(new Event('error'));
    await settle(el);
    expect(images(el)).toEqual([]);
    expect(card(el, 'a').querySelector('.missing')).not.toBeNull();
  });

  it('shows the error state for a preview it does not accept', async () => {
    const previews: unknown[] = [
      { kind: 'image', url: 'javascript:alert(1)' },
      { kind: 'image', url: 'http://one.example/a.png' },
      { kind: 'image', url: 'https://me:secret@one.example/a.png' },
      { kind: 'image', url: '//one.example/a.png' },
      { kind: 'image', url: 'data:image/png;base64,AAAA' },
      { kind: 'swatch', colors: ['red'] },
      { kind: 'swatch', colors: [{ red: 256, green: 0, blue: 0 }] },
      { kind: 'swatch', colors: [] },
      { kind: 'layout', arrangement: 'spiral' },
      { kind: 'html', html: '<b>x</b>' },
    ];
    for (const preview of previews) {
      const asked: string[] = [];
      const el = await mount({ options: [{ value: 'a', label: 'A', preview: preview as never }, OPTIONS[1]!] }, approver(() => true, asked));
      expect(stateKind(el), JSON.stringify(preview)).toBe('error');
      expect(asked).toEqual([]);
    }
  });

  it('shows the designed state for an empty, malformed or duplicated set', async () => {
    expect(stateKind(await mount({ options: [] }))).toBe('empty');
    for (const options of [null, [null], [OPTIONS[0], OPTIONS[0]]]) {
      expect(stateKind(await mount({ options: options as never }))).toBe('error');
    }
    expect(stateKind(await mount({ label: '' }))).toBe('error');
    expect(stateKind(await mount({ options: OPTIONS.slice(0, 1) }))).toBe('ready');
  });

  it('accepts its own preview', () => {
    expect(OptionCardsEntry.props.safeParse(OptionCardsEntry.preview!.props).success).toBe(true);
  });
});
