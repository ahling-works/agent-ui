// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { PeoplePicker, PeoplePickerEntry } from './people-picker.js';
import { nextResult, type PeoplePickerPerson, type PeoplePickerResult } from './people-picker-model.js';

const maria = { id: 'u-maria', name: 'Maria Santos', detail: 'maria.santos@example.com' };
const marcus = { id: 'u-marcus', name: 'Marcus Wright', detail: 'Design lead' };
const omar = { id: 'u-omar', name: 'Omar Haddad', disabledReason: 'On leave until Monday' };
const mei = { id: 'u-mei', name: 'Mei Tanaka' };
const results: PeoplePickerResult[] = [marcus, omar, mei];

async function mount(props: Partial<PeoplePicker> = {}) {
  const picker = new PeoplePicker();
  Object.assign(picker, { label: 'Reviewers', results, ...props });
  document.body.append(picker);
  await picker.updateComplete;
  // Absent only in a state that replaces the field, which the tests that reach one do not read.
  const input = picker.shadowRoot!.querySelector('input')!;
  return { picker, input };
}

const $$ = (picker: PeoplePicker, selector: string) => [...picker.shadowRoot!.querySelectorAll<HTMLElement>(selector)];
const stateOf = (picker: PeoplePicker) => picker.shadowRoot!.querySelector('.state')?.getAttribute('data-kind') ?? 'ready';
const feedback = (picker: PeoplePicker) => picker.shadowRoot!.querySelector('[part="feedback"]')?.textContent ?? '';
const chips = (picker: PeoplePicker) => $$(picker, '[part="chip"] .chip-name').map((chip) => chip.textContent);

function key(target: HTMLElement, keyName: string) {
  const event = new KeyboardEvent('keydown', { key: keyName, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

function type(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

function record(picker: PeoplePicker) {
  const seen = { queries: [] as unknown[], adds: [] as unknown[], removes: [] as unknown[] };
  const push = (list: unknown[]) => (event: Event) => { if (event instanceof CustomEvent) list.push(event.detail); };
  picker.addEventListener('aui-people-picker-query-changed', push(seen.queries));
  picker.addEventListener('aui-people-picker-add-requested', push(seen.adds));
  picker.addEventListener('aui-people-picker-remove-requested', push(seen.removes));
  return seen;
}

afterEach(() => { document.body.replaceChildren(); });

describe('PeoplePicker', () => {
  it('is a labelled combobox that owns a listbox of people', async () => {
    const { picker, input } = await mount();
    expect(picker.shadowRoot?.querySelector('label')?.htmlFor).toBe(input.id);
    expect(input.getAttribute('role')).toBe('combobox');
    expect(input.getAttribute('aria-expanded')).toBe('false');
    input.focus();
    await picker.updateComplete;
    const list = picker.shadowRoot!.querySelector('[role="listbox"]')!;
    expect(input.getAttribute('aria-controls')).toBe(list.id);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(list.getAttribute('aria-label')).toBe('Reviewers');
    expect($$(picker, '[role="option"]').map((option) => option.querySelector('.name')?.textContent)).toEqual(['Marcus Wright', 'Omar Haddad', 'Mei Tanaka']);
    expect($$(picker, '[role="option"] aui-avatar').map((avatar) => avatar.getAttribute('name'))).toEqual(['Marcus Wright', 'Omar Haddad', 'Mei Tanaka']);
    expect($$(picker, '[role="option"]')[1]!.getAttribute('aria-disabled')).toBe('true');
    expect($$(picker, '[role="option"]')[1]!.textContent).toContain('On leave until Monday');
    expect(feedback(picker)).toBe('3 people');
  });

  it('reports each edit with a rising request id and ignores answers to earlier ones', async () => {
    const { picker, input } = await mount();
    const seen = record(picker);
    input.focus();
    type(input, 'ma');
    type(input, 'mar');
    await picker.updateComplete;
    expect(seen.queries).toEqual([{ query: 'ma', requestId: 1 }, { query: 'mar', requestId: 2 }]);
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(feedback(picker)).toBe('Searching…');
    Object.assign(picker, { results: [maria], resultsRequestId: 1 });
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('false');
    Object.assign(picker, { results: [marcus], resultsRequestId: 2 });
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect($$(picker, '[role="option"] .name').map((name) => name.textContent)).toEqual(['Marcus Wright']);
    expect(feedback(picker)).toBe('1 person');
    Object.assign(picker, { results: [], resultsRequestId: 2 });
    await picker.updateComplete;
    expect(feedback(picker)).toBe('No people match.');
  });

  it('keeps the accepted results when the host supplies a malformed answer', async () => {
    const { picker, input } = await mount();
    input.focus();
    for (const hostile of [null, 'everyone', [{ id: 'x' }], [marcus, marcus], [{ id: '  ', name: 'Blank' }]]) {
      Reflect.set(picker, 'results', hostile);
      await picker.updateComplete;
      expect($$(picker, '[role="option"]'), JSON.stringify(hostile)).toHaveLength(results.length);
    }
    expect(stateOf(picker)).toBe('ready');
  });

  it('says it is searching while the host is busy', async () => {
    const { picker, input } = await mount({ busy: true });
    input.focus();
    await picker.updateComplete;
    expect(feedback(picker)).toBe('Searching…');
    expect(picker.shadowRoot!.querySelector('[role="listbox"]')!.getAttribute('aria-busy')).toBe('true');
  });

  it('keeps focus in the input, skips people who cannot be added, and asks to add the active one', async () => {
    const { picker, input } = await mount({ selected: [maria] });
    const seen = record(picker);
    input.focus();
    key(input, 'ArrowDown');
    key(input, 'ArrowDown');
    await picker.updateComplete;
    expect(picker.shadowRoot?.activeElement).toBe(input);
    expect(input.getAttribute('aria-activedescendant')).toBe('result-2');
    expect($$(picker, '[role="option"]').map((option) => option.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
    expect(key(input, 'Enter').defaultPrevented).toBe(true);
    await picker.updateComplete;
    expect(seen.adds).toEqual([{ id: 'u-mei', name: 'Mei Tanaka' }]);
    expect(input.getAttribute('aria-expanded')).toBe('false');
    // Nothing is added until the host says so.
    expect(picker.selected).toEqual([maria]);
    expect(chips(picker)).toEqual(['Maria Santos']);
  });

  it('asks to add a pointed-at person without taking focus from the input, and refuses a disabled one', async () => {
    const { picker, input } = await mount();
    const seen = record(picker);
    input.focus();
    await picker.updateComplete;
    const [first, disabled] = $$(picker, '[role="option"]');
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    disabled!.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    disabled!.click();
    first!.click();
    await picker.updateComplete;
    expect(picker.shadowRoot?.activeElement).toBe(input);
    expect(seen.adds).toEqual([{ id: 'u-marcus', name: 'Marcus Wright' }]);
  });

  it('clears the draft, as a new request, once the host shows the person asked for', async () => {
    const { picker, input } = await mount({ results: [] });
    const seen = record(picker);
    input.focus();
    type(input, 'mar');
    Object.assign(picker, { results: [marcus], resultsRequestId: 1 });
    await picker.updateComplete;
    key(input, 'ArrowDown');
    key(input, 'Enter');
    await picker.updateComplete;
    expect(input.value).toBe('mar');
    picker.selected = [marcus];
    await picker.updateComplete;
    expect(input.value).toBe('');
    expect(chips(picker)).toEqual(['Marcus Wright']);
    expect(seen.queries).toEqual([{ query: 'mar', requestId: 1 }, { query: '', requestId: 2 }]);
  });

  it('keeps the draft when the host passes back a selection without the person asked for', async () => {
    const { picker, input } = await mount({ results: [] });
    input.focus();
    type(input, 'mar');
    Object.assign(picker, { results: [marcus], resultsRequestId: 1 });
    await picker.updateComplete;
    key(input, 'ArrowDown');
    key(input, 'Enter');
    picker.selected = [maria];
    await picker.updateComplete;
    expect(input.value).toBe('mar');
  });

  it('marks someone already chosen as unavailable in the results', async () => {
    const { picker, input } = await mount({ selected: [marcus] });
    const seen = record(picker);
    input.focus();
    await picker.updateComplete;
    const option = $$(picker, '[role="option"]')[0]!;
    expect(option.getAttribute('aria-disabled')).toBe('true');
    expect(option.textContent).toContain('Already added');
    option.click();
    expect(seen.adds).toEqual([]);
  });

  it('moves from the empty input to the last chip with Backspace, and asks to remove from there', async () => {
    const { picker, input } = await mount({ selected: [maria, marcus] });
    const seen = record(picker);
    input.focus();
    type(input, 'm');
    expect(key(input, 'Backspace').defaultPrevented).toBe(false);
    type(input, '');
    expect(key(input, 'Backspace').defaultPrevented).toBe(true);
    const buttons = $$(picker, '[part="remove"]');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(['Remove Maria Santos', 'Remove Marcus Wright']);
    expect(picker.shadowRoot?.activeElement).toBe(buttons[1]);
    expect(key(buttons[1]!, 'Backspace').defaultPrevented).toBe(true);
    key(buttons[1]!, 'Delete');
    expect(seen.removes).toEqual([{ id: 'u-marcus', name: 'Marcus Wright' }, { id: 'u-marcus', name: 'Marcus Wright' }]);
    // Still there: removal is the host's decision.
    expect(chips(picker)).toEqual(['Maria Santos', 'Marcus Wright']);
    picker.selected = [maria];
    await picker.updateComplete;
    expect(chips(picker)).toEqual(['Maria Santos']);
    expect(picker.shadowRoot?.activeElement).toBe($$(picker, '[part="remove"]')[0]);
    key($$(picker, '[part="remove"]')[0]!, 'Delete');
    picker.selected = [];
    await picker.updateComplete;
    expect(picker.shadowRoot?.activeElement).toBe(input);
  });

  it('stops a held Backspace at the empty draft and at one person', async () => {
    const { picker, input } = await mount({ selected: [maria, marcus] });
    const seen = record(picker);
    const hold = (target: HTMLElement) => target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Backspace', repeat: true, bubbles: true, cancelable: true }),
    );
    input.focus();
    hold(input);
    expect(picker.shadowRoot?.activeElement).toBe(input);
    key(input, 'Backspace');
    const last = $$(picker, '[part="remove"]')[1]!;
    expect(picker.shadowRoot?.activeElement).toBe(last);
    hold(last);
    expect(seen.removes).toEqual([]);
    key(last, 'Backspace');
    expect(seen.removes).toEqual([{ id: 'u-marcus', name: 'Marcus Wright' }]);
  });

  it('keeps the current results when an earlier search answers late', async () => {
    const { picker, input } = await mount({ results: undefined });
    input.focus();
    type(input, 'm');
    type(input, 'me');
    picker.results = [mei];
    picker.resultsRequestId = 2;
    await picker.updateComplete;
    picker.results = [marcus, mei];
    picker.resultsRequestId = 1;
    await picker.updateComplete;
    expect($$(picker, '[role="option"]')).toHaveLength(1);
    expect(feedback(picker)).toBe('1 person');
  });

  it('leaves focus where the person went when a removal is accepted late', async () => {
    const { picker } = await mount({ selected: [maria, marcus] });
    const other = document.body.appendChild(document.createElement('input'));
    const remove = $$(picker, '[part="remove"]')[0]!;
    remove.focus();
    remove.click();
    other.focus();
    picker.selected = [marcus];
    await picker.updateComplete;
    expect(chips(picker)).toEqual(['Marcus Wright']);
    expect(document.activeElement).toBe(other);
  });

  it('leaves focus alone when the person pressed the empty page before a removal is accepted', async () => {
    const { picker } = await mount({ selected: [maria, marcus] });
    const remove = $$(picker, '[part="remove"]')[0]!;
    remove.focus();
    remove.click();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    remove.blur();
    picker.selected = [marcus];
    await picker.updateComplete;
    expect(picker.shadowRoot?.activeElement ?? null).toBeNull();
  });

  it('waits to move focus until a field disabled for the removal can be edited again', async () => {
    const { picker } = await mount({ selected: [maria, marcus] });
    const remove = $$(picker, '[part="remove"]')[0]!;
    remove.focus();
    remove.click();
    picker.disabled = true;
    await picker.updateComplete;
    remove.blur();
    picker.selected = [marcus];
    await picker.updateComplete;
    picker.disabled = false;
    await picker.updateComplete;
    expect(picker.shadowRoot!.activeElement).toBe($$(picker, '[part="remove"]')[0]);
  });

  it('remembers an add and a removal across an equal list passed back first', async () => {
    const { picker, input } = await mount({ selected: [maria, marcus] });
    input.focus();
    type(input, 'mei');
    picker.results = [mei];
    picker.resultsRequestId = 1;
    await picker.updateComplete;
    $$(picker, '[role="option"]')[0]!.click();
    picker.selected = [maria, marcus];
    await picker.updateComplete;
    expect(input.value).toBe('mei');
    picker.selected = [maria, marcus, mei];
    await picker.updateComplete;
    expect(input.value).toBe('');

    const remove = $$(picker, '[part="remove"]')[1]!;
    remove.focus();
    key(remove, 'Delete');
    picker.selected = [maria, marcus, mei];
    await picker.updateComplete;
    picker.selected = [maria, mei];
    await picker.updateComplete;
    expect(picker.shadowRoot?.activeElement?.getAttribute('aria-label')).toBe('Remove Mei Tanaka');
  });

  it('walks the chips with the arrow keys and returns to the input past the last one', async () => {
    const { picker, input } = await mount({ selected: [maria, marcus] });
    input.focus();
    key(input, 'ArrowLeft');
    const buttons = $$(picker, '[part="remove"]');
    expect(picker.shadowRoot?.activeElement).toBe(buttons[1]);
    key(buttons[1]!, 'ArrowLeft');
    expect(picker.shadowRoot?.activeElement).toBe(buttons[0]);
    key(buttons[0]!, 'ArrowLeft');
    expect(picker.shadowRoot?.activeElement).toBe(buttons[0]);
    key(buttons[0]!, 'ArrowRight');
    key(buttons[1]!, 'ArrowRight');
    expect(picker.shadowRoot?.activeElement).toBe(input);
  });

  it('asks to remove a clicked chip', async () => {
    const { picker } = await mount({ selected: [maria, marcus] });
    const seen = record(picker);
    $$(picker, '[part="remove"]')[0]!.click();
    expect(seen.removes).toEqual([{ id: 'u-maria', name: 'Maria Santos' }]);
  });

  it('stops searching at max and says why, while removal still works', async () => {
    const { picker, input } = await mount({ selected: [maria, marcus], max: 2 });
    const seen = record(picker);
    expect(feedback(picker)).toBe('You can add up to 2 people. Remove one to add another.');
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute('aria-describedby')).toBe(picker.shadowRoot!.querySelector('[part="feedback"]')!.id);
    input.focus();
    key(input, 'ArrowDown');
    type(input, 'mei');
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(seen.queries).toEqual([]);
    key(input, 'Backspace');
    key($$(picker, '[part="remove"]')[1]!, 'Delete');
    expect(seen.removes).toEqual([{ id: 'u-marcus', name: 'Marcus Wright' }]);
    picker.selected = [maria];
    await picker.updateComplete;
    expect(feedback(picker)).toBe('');
    expect(input.readOnly).toBe(false);
  });

  it('lets a single-person picker ask to replace its person', async () => {
    const { picker, input } = await mount({ selected: [maria], multiple: false, max: 1 });
    const seen = record(picker);
    input.focus();
    key(input, 'ArrowDown');
    key(input, 'Enter');
    expect(seen.adds).toEqual([{ id: 'u-marcus', name: 'Marcus Wright' }]);
    expect(feedback(picker)).not.toContain('Only one');
  });

  it('closes on Escape without losing the draft, and on blur', async () => {
    const { picker, input } = await mount();
    input.focus();
    type(input, 'mar');
    Object.assign(picker, { results, resultsRequestId: 1 });
    await picker.updateComplete;
    const escape = key(input, 'Escape');
    await picker.updateComplete;
    expect(escape.defaultPrevented).toBe(true);
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(input.value).toBe('mar');
    input.click();
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('true');
    input.blur();
    await picker.updateComplete;
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('holds an IME draft until it is committed, then reports it once', async () => {
    const { picker, input } = await mount();
    const seen = record(picker);
    input.focus();
    input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    input.value = '田';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    picker.busy = true;
    await picker.updateComplete;
    expect(input.value).toBe('田');
    expect(seen.queries).toEqual([]);
    input.value = '田中';
    input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '田中' }));
    type(input, '田中');
    expect(seen.queries).toEqual([{ query: '田中', requestId: 1 }]);
  });

  it('asks for nothing while disabled, streaming or offline, and keeps the chosen people readable', async () => {
    for (const props of [{ disabled: true }, { state: 'streaming' }, { state: 'offline' }] as Partial<PeoplePicker>[]) {
      const { picker, input } = await mount({ selected: [maria], ...props });
      const seen = record(picker);
      expect(input.disabled, JSON.stringify(props)).toBe(true);
      const button = $$(picker, '[part="remove"]')[0] as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      key(button, 'Delete');
      type(input, 'mar');
      expect(seen).toEqual({ queries: [], adds: [], removes: [] });
      expect(chips(picker)).toEqual(['Maria Santos']);
    }
  });

  it('falls to the error state for a selection it cannot tell apart, a bad max, or no label', async () => {
    const hostile: Partial<PeoplePicker>[] = [
      { selected: [maria, maria] }, { selected: [{ id: '', name: 'Nobody' }] }, { selected: [{ id: 'u-1' }] as never },
      { selected: 'maria' as never }, { selected: [null] as never }, { selected: null as never },
      { selected: Array.from({ length: 51 }, (_, index) => ({ id: `u-${index}`, name: 'Someone' })) },
      { max: 0 }, { max: 2.5 }, { max: 51 }, { max: Number.NaN }, { label: '  ' }, { label: null }, { state: 'pending' as never },
    ];
    for (const props of hostile) expect(stateOf((await mount(props)).picker), JSON.stringify(props)).toBe('error');
  });

  it('keeps the field box under loading, hidden from a reader', async () => {
    const picker = new PeoplePicker();
    Object.assign(picker, { label: 'Reviewers', selected: [maria], state: 'loading' });
    document.body.append(picker);
    await picker.updateComplete;
    expect(stateOf(picker)).toBe('loading');
    expect(picker.shadowRoot!.querySelector('.state-keep-content')!.hasAttribute('inert')).toBe(true);
    expect(chips(picker)).toEqual(['Maria Santos']);
  });

  it('bounds every list and text in the catalog schema', () => {
    const base = { label: 'Reviewers', state: 'ready' };
    const crowd = Array.from({ length: 51 }, (_, index) => ({ id: `u-${index}`, name: 'Someone' }));
    const parses = (props: object) => PeoplePickerEntry.props.safeParse({ ...base, ...props }).success;
    expect(parses({ selected: crowd.slice(0, 50), results: crowd.slice(0, 50) })).toBe(true);
    expect(parses({ selected: crowd })).toBe(false);
    expect(parses({ results: crowd })).toBe(false);
    expect(parses({ results: [marcus, marcus] })).toBe(false);
    expect(parses({ selected: [{ id: 'u-1', name: 'x'.repeat(161) }] })).toBe(false);
    expect(parses({ results: [{ id: 'u-1', name: 'Someone', disabledReason: 'x'.repeat(161) }] })).toBe(false);
    expect(parses({ placeholder: 'x'.repeat(121) })).toBe(false);
    expect(parses({ max: 0 })).toBe(false);
    expect(parses({ resultsRequestId: -1 })).toBe(false);
  });

  it('declares states, described props and its three events', () => {
    for (const state of REQUIRED_STATES) expect(PeoplePickerEntry.states[state]).toBeDefined();
    for (const schema of Object.values(PeoplePickerEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(Object.values(PeoplePickerEntry.events).map(({ browserName }) => browserName)).toEqual([
      'aui-people-picker-query-changed', 'aui-people-picker-add-requested', 'aui-people-picker-remove-requested',
    ]);
    expect(PeoplePickerEntry.props.safeParse(PeoplePickerEntry.preview!.props).success).toBe(true);
  });
});

describe('nextResult', () => {
  const blocked = (result: PeoplePickerResult) => result.disabledReason !== undefined;

  it('returns nowhere to go for empty or entirely blocked results', () => {
    expect(nextResult([], blocked, undefined, 1)).toBeUndefined();
    expect(nextResult([omar], blocked, 'u-omar', -1)).toBeUndefined();
  });

  it('starts in the direction asked, skips blocked people, and stops at each end', () => {
    const people: PeoplePickerPerson[] = results;
    expect(nextResult(people, blocked, undefined, 1)).toBe('u-marcus');
    expect(nextResult(people, blocked, undefined, -1)).toBe('u-mei');
    expect(nextResult(people, blocked, 'u-marcus', 1)).toBe('u-mei');
    expect(nextResult(people, blocked, 'u-mei', 1)).toBe('u-mei');
    expect(nextResult(people, blocked, 'u-marcus', -1)).toBe('u-marcus');
  });
});
