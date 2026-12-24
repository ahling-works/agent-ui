// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { Combobox, ComboboxEntry } from './combobox.js';
import { nextOption } from './combobox-model.js';

const options = [
  { value: 'alpha', label: 'Design Alpha' },
  { value: 'private', label: 'Design Private', disabled: true },
  { value: 'beta', label: 'Design Beta' },
];

async function mount() {
  const picker = new Combobox();
  picker.label = 'Project';
  picker.query = 'design';
  picker.result = { kind: 'ready', requestId: 0, query: 'design', options };
  document.body.append(picker);
  await picker.updateComplete;
  const input = picker.shadowRoot?.querySelector('input');
  if (!input) throw new Error('Combobox input is missing');
  return { picker, input };
}

function key(input: HTMLInputElement, keyName: string) {
  input.dispatchEvent(new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true }));
}

function type(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

afterEach(() => { document.body.replaceChildren(); });

describe('Combobox', () => {
  it('clears a removed query attribute and shows a state notice when the label is removed', async () => {
    const picker = new Combobox();
    picker.setAttribute('label', 'Project');
    picker.setAttribute('query', 'archive');
    document.body.append(picker);
    await picker.updateComplete;
    expect(picker.shadowRoot?.querySelector('input')?.value).toBe('archive');

    picker.removeAttribute('query');
    await picker.updateComplete;
    expect(picker.query).toBe('');
    expect(picker.shadowRoot?.querySelector('input')?.value).toBe('');

    picker.removeAttribute('label');
    await picker.updateComplete;
    expect(picker.shadowRoot?.querySelector('[data-kind="error"]')).not.toBeNull();
    picker.state = 'offline';
    await picker.updateComplete;
    expect(picker.shadowRoot?.querySelector('[data-kind="offline"]')).not.toBeNull();
    expect(picker.shadowRoot?.querySelector('input')).toBeNull();
  });

  it('keeps input focus, skips disabled options, and requests the active value', async () => {
    const { picker, input } = await mount();
    const selections: unknown[] = [];
    picker.addEventListener('aui-combobox-option-selected', (event) => { if (event instanceof CustomEvent) selections.push(event.detail); });
    input.focus();
    key(input, 'ArrowDown');
    key(input, 'ArrowDown');
    await picker.updateComplete;
    expect(picker.shadowRoot?.activeElement).toBe(input);
    expect(input.getAttribute('aria-activedescendant')).toBe('option-2');
    key(input, 'Enter');
    await picker.updateComplete;
    expect(selections).toEqual([{ value: 'beta', label: 'Design Beta', query: 'design' }]);
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(input.value).toBe('design');
  });

  it('selects a pointer result while the input retains focus', async () => {
    const { picker, input } = await mount();
    const selections: unknown[] = [];
    picker.addEventListener('aui-combobox-option-selected', (event) => { if (event instanceof CustomEvent) selections.push(event.detail); });
    input.focus();
    await picker.updateComplete;
    const option = picker.shadowRoot?.querySelector<HTMLElement>('[role="option"]');
    expect(option).toBeDefined();
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    option?.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    option?.click();
    await picker.updateComplete;
    expect(picker.shadowRoot?.activeElement).toBe(input);
    expect(selections).toEqual([{ value: 'alpha', label: 'Design Alpha', query: 'design' }]);
  });

  it('ignores a result for the same text from an earlier edit', async () => {
    const { picker, input } = await mount();
    const requests: unknown[] = [];
    picker.addEventListener('aui-combobox-query-changed', (event) => { if (event instanceof CustomEvent) requests.push(event.detail); });
    input.focus();
    type(input, 'designs');
    type(input, 'design');
    await picker.updateComplete;
    expect(requests).toEqual([{ query: 'designs', requestId: 1 }, { query: 'design', requestId: 2 }]);
    expect(input.getAttribute('aria-expanded')).toBe('false');
    picker.result = { kind: 'ready', requestId: 0, query: 'design', options };
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('false');
    picker.result = { kind: 'ready', requestId: 1, query: 'designs', options };
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('false');
    picker.result = { kind: 'ready', requestId: 2, query: 'design', options };
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('true');
    picker.result = { kind: 'ready', requestId: 0, query: 'design', options: [] };
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('true');
    key(input, 'Escape');
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(picker.shadowRoot?.activeElement).toBe(input);
  });

  it('invalidates an outstanding search as soon as the host changes the query', async () => {
    const { picker, input } = await mount();
    input.focus();
    type(input, 'archive');
    picker.query = 'draft';
    picker.query = 'archive';
    picker.result = { kind: 'ready', requestId: 1, query: 'archive', options };
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('false');

    type(input, 'design');
    picker.result = { kind: 'ready', requestId: 2, query: 'design', options };
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps the accepted choices when the host supplies a malformed matching result', async () => {
    const { picker, input } = await mount();
    input.focus();
    Reflect.set(picker, 'result', { kind: 'ready', requestId: 0, query: 'design', options: null });
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(picker.shadowRoot?.querySelectorAll('[role="option"]')).toHaveLength(options.length);
  });

  it('returns the exact nonblank option key supplied by the host', async () => {
    const { picker, input } = await mount();
    const selections: unknown[] = [];
    picker.addEventListener('aui-combobox-option-selected', (event) => { if (event instanceof CustomEvent) selections.push(event.detail); });
    picker.result = ComboboxEntry.props.parse({ label: 'Project', state: 'ready', result: {
      kind: 'ready', requestId: 0, query: 'design', options: [{ value: ' archive ', label: 'Archive' }],
    } }).result;
    input.focus();
    await picker.updateComplete;
    key(input, 'ArrowDown');
    key(input, 'Enter');
    expect(selections).toEqual([{ value: ' archive ', label: 'Archive', query: 'design' }]);
  });

  it('keeps the draft usable through pending, empty and failed lookups', async () => {
    const { picker, input } = await mount();
    input.focus();
    type(input, 'none');
    const results = [
      { result: { kind: 'loading', requestId: 1, query: 'none' }, status: 'Searching…' },
      { result: { kind: 'ready', requestId: 1, query: 'none', options: [] }, status: 'No matches.' },
      { result: { kind: 'error', requestId: 1, query: 'none' }, status: 'Search failed.' },
    ] as const;
    for (const { result, status } of results) {
      picker.result = result.kind === 'ready' ? { ...result, options: [] } : result;
      await picker.updateComplete;
      expect(input.disabled).toBe(false);
      expect(input.value).toBe('none');
      const statusElement = picker.shadowRoot?.querySelector('[part="feedback"]');
      expect(statusElement?.getAttribute('role')).toBe('status');
      expect(statusElement?.textContent).toContain(status);
    }
  });

  it('preserves an IME draft through an asynchronous update and emits once on commit', async () => {
    const { picker, input } = await mount();
    const requests: unknown[] = [];
    picker.addEventListener('aui-combobox-query-changed', (event) => {
      if (event instanceof CustomEvent) requests.push(event.detail);
    });
    input.focus();
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    input.value = '設';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    picker.result = { kind: 'loading', query: 'design', requestId: 0 };
    await picker.updateComplete;
    expect(input.value).toBe('設');
    expect(requests).toEqual([]);
    input.value = '設計';
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '設計' }));
    type(input, '設計');
    await picker.updateComplete;
    expect(requests).toEqual([{ query: '設計', requestId: 1 }]);
  });

  it('refuses duplicate option keys in the catalog schema', () => {
    const invalid = { label: 'Project', result: { kind: 'ready', requestId: 0, query: '', options: [options[0], options[0]] }, state: 'ready' };
    expect(ComboboxEntry.props.safeParse(invalid).success).toBe(false);
  });
});

describe('nextOption', () => {
  it('returns no navigation target for empty or entirely disabled results', () => {
    expect(nextOption([], undefined, 1)).toBeUndefined();
    expect(nextOption(options.filter(({ disabled }) => disabled), 'private', -1)).toBeUndefined();
  });

  it('starts in the requested direction, skips disabled results, and stops at each end', () => {
    expect(nextOption(options, undefined, 1)).toBe('alpha');
    expect(nextOption(options, undefined, -1)).toBe('beta');
    expect(nextOption(options, 'alpha', 1)).toBe('beta');
    expect(nextOption(options, 'beta', -1)).toBe('alpha');
    expect(nextOption(options, 'alpha', -1)).toBe('alpha');
    expect(nextOption(options, 'beta', 1)).toBe('beta');
  });
});
