import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';
import './inline-edit.js';
import { INLINE_EDIT_VALUE_LIMIT, InlineEditEntry, type InlineEdit } from './inline-edit.js';
import styles from './inline-edit.css?inline';

afterEach(() => clearLocaleContext(document));

async function mount(props: Partial<InlineEdit> = {}): Promise<InlineEdit> {
  const el = document.createElement('aui-inline-edit') as InlineEdit;
  Object.assign(el, { label: 'Project name', value: 'Q3 renewal review', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const q = <T extends HTMLElement>(el: InlineEdit, selector: string) => el.shadowRoot!.querySelector<T>(selector);
const inputOf = (el: InlineEdit) => q<HTMLInputElement>(el, '.input');
const editOf = (el: InlineEdit) => q<HTMLButtonElement>(el, '.edit');
const messageOf = (el: InlineEdit) => q(el, '.message')?.textContent ?? '';
const stateTitle = (el: InlineEdit) => q(el, '.state-title')?.textContent?.trim();

function record(el: InlineEdit): { type: string; detail: unknown }[] {
  const events: { type: string; detail: unknown }[] = [];
  for (const type of ['aui-inline-edit-commit-requested', 'aui-inline-edit-cancel-requested']) {
    document.body.addEventListener(type, (event) => {
      if (event.composedPath().includes(el)) events.push({ type, detail: (event as CustomEvent).detail });
    });
  }
  return events;
}

async function open(el: InlineEdit): Promise<HTMLInputElement> {
  editOf(el)!.click();
  await el.updateComplete;
  return inputOf(el)!;
}

async function type(el: InlineEdit, value: string): Promise<void> {
  const input = inputOf(el)!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
}

async function press(el: InlineEdit, target: HTMLElement, key: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  await el.updateComplete;
  return event;
}

describe('InlineEdit element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  describe('reading', () => {
    it('shows the value as text in a named group with one edit button', async () => {
      const el = await mount();
      const root = q(el, '.root')!;
      expect(root.getAttribute('role')).toBe('group');
      expect(root.getAttribute('aria-label')).toBe('Project name');
      expect(q(el, '.value')?.textContent).toBe('Q3 renewal review');
      expect(inputOf(el)).toBeNull();
      expect(editOf(el)?.getAttribute('aria-label')).toBe('Edit Project name');
      expect(el.shadowRoot!.querySelectorAll('button, input, [tabindex]')).toHaveLength(1);
    });

    it('shows the placeholder, marked as not a value, when the value is empty', async () => {
      const el = await mount({ value: '', placeholder: 'Untitled project' });
      expect(q(el, '.value')?.textContent).toBe('Untitled project');
      expect(q(el, '.value')?.hasAttribute('data-unset')).toBe(true);
      expect(stateTitle(el)).toBeUndefined();

      const bare = await mount({ value: '' });
      expect(q(bare, '.value')?.textContent).toBe('Not set');
    });

    it('renders hostile text as text', async () => {
      const el = await mount({ value: '<img src=x onerror=alert(1)>', label: '<b>Name</b>' });
      expect(q(el, '.value')?.textContent).toBe('<img src=x onerror=alert(1)>');
      expect(el.shadowRoot!.querySelector('img, b')).toBeNull();
      expect(editOf(el)?.getAttribute('aria-label')).toBe('Edit <b>Name</b>');
    });

    it('draws no edit button when read-only, and F2 does nothing', async () => {
      const el = await mount({ readOnly: true });
      expect(editOf(el)).toBeNull();
      await press(el, q(el, '.root')!, 'F2');
      expect(inputOf(el)).toBeNull();
      expect(q(el, '.value')?.textContent).toBe('Q3 renewal review');
    });
  });

  describe('opening the editor', () => {
    it('opens on the edit button with the value in the input, focused and selected', async () => {
      const el = await mount();
      const input = await open(el);
      expect(input.value).toBe('Q3 renewal review');
      expect(input.getAttribute('aria-label')).toBe('Project name');
      expect(el.shadowRoot!.activeElement).toBe(input);
      expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'Q3 renewal review'.length]);
      expect(editOf(el)).toBeNull();
    });

    it('opens on F2 from the edit button', async () => {
      const el = await mount();
      const event = await press(el, editOf(el)!, 'F2');
      expect(event.defaultPrevented).toBe(true);
      expect(el.shadowRoot!.activeElement).toBe(inputOf(el));
    });

    it('forwards placeholder, maxlength and required to the input', async () => {
      const el = await mount({ value: '', placeholder: 'Untitled project', maxlength: 40, required: true });
      const input = await open(el);
      expect(input.placeholder).toBe('Untitled project');
      expect(input.maxLength).toBe(40);
      expect(input.getAttribute('aria-required')).toBe('true');
      expect(input.hasAttribute('aria-invalid')).toBe(false);
      expect(input.hasAttribute('aria-describedby')).toBe(false);
    });

    it('moves focus to the right control through the element focus contract', async () => {
      const el = await mount();
      el.focus();
      expect(el.shadowRoot!.activeElement).toBe(editOf(el));
      await open(el);
      editOf(el);
      el.focus();
      expect(el.shadowRoot!.activeElement).toBe(inputOf(el));
    });
  });

  describe('committing', () => {
    it('reports value and previousValue on Enter, closes, and returns focus to the edit button', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      await type(el, 'Q4 renewal review');
      const event = await press(el, inputOf(el)!, 'Enter');
      expect(event.defaultPrevented).toBe(true);
      expect(events).toEqual([{
        type: 'aui-inline-edit-commit-requested',
        detail: { value: 'Q4 renewal review', previousValue: 'Q3 renewal review', reason: 'enter' },
      }]);
      expect(inputOf(el)).toBeNull();
      expect(el.shadowRoot!.activeElement).toBe(editOf(el));
    });

    it('keeps showing the host value until the host changes it', async () => {
      const el = await mount();
      await open(el);
      await type(el, 'Q4 renewal review');
      await press(el, inputOf(el)!, 'Enter');
      expect(el.value).toBe('Q3 renewal review');
      expect(q(el, '.value')?.textContent).toBe('Q3 renewal review');

      el.value = 'Q4 renewal review';
      await el.updateComplete;
      expect(q(el, '.value')?.textContent).toBe('Q4 renewal review');
    });

    it('commits on blur with reason "blur", once, without taking focus back', async () => {
      const el = await mount();
      const events = record(el);
      const input = await open(el);
      await type(el, 'Renamed');
      const other = document.createElement('button');
      document.body.append(other);
      other.focus();
      input.dispatchEvent(new FocusEvent('blur'));
      await el.updateComplete;
      expect(events).toEqual([{
        type: 'aui-inline-edit-commit-requested',
        detail: { value: 'Renamed', previousValue: 'Q3 renewal review', reason: 'blur' },
      }]);
      expect(inputOf(el)).toBeNull();
      expect(document.activeElement).toBe(other);
    });

    it('does not commit a second time when Enter closes the editor and the input then blurs', async () => {
      const el = await mount();
      const events = record(el);
      const input = await open(el);
      await type(el, 'Renamed');
      await press(el, input, 'Enter');
      input.dispatchEvent(new FocusEvent('blur'));
      await el.updateComplete;
      expect(events).toHaveLength(1);
    });

    it('reports nothing for an unchanged value and just closes', async () => {
      const el = await mount({ value: '', required: true });
      const events = record(el);
      await open(el);
      await press(el, inputOf(el)!, 'Enter');
      expect(events).toEqual([]);
      expect(inputOf(el)).toBeNull();
      expect(el.shadowRoot!.activeElement).toBe(editOf(el));
    });

    it('refuses a whitespace-only value when required, with the kit wording, and stays open', async () => {
      const el = await mount({ required: true });
      const events = record(el);
      await open(el);
      await type(el, '   ');
      await press(el, inputOf(el)!, 'Enter');
      expect(events).toEqual([]);
      const input = inputOf(el)!;
      expect(messageOf(el)).toBe('Required');
      expect(q(el, '.message')?.getAttribute('role')).toBe('alert');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe(q(el, '.message')?.id);

      await type(el, 'Named');
      expect(messageOf(el)).toBe('');
      expect(inputOf(el)!.hasAttribute('aria-invalid')).toBe(false);
    });

    it('keeps the editor open when a required value is emptied and focus leaves', async () => {
      const el = await mount({ required: true });
      const events = record(el);
      const input = await open(el);
      await type(el, '');
      input.dispatchEvent(new FocusEvent('blur'));
      await el.updateComplete;
      expect(events).toEqual([]);
      expect(messageOf(el)).toBe('Required');
    });

    it('accepts an empty value when not required', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      await type(el, '');
      await press(el, inputOf(el)!, 'Enter');
      expect(events[0]?.detail).toEqual({ value: '', previousValue: 'Q3 renewal review', reason: 'enter' });
    });

    it('refuses a value longer than maxlength, with the kit wording', async () => {
      const el = await mount({ maxlength: 5 });
      const events = record(el);
      await open(el);
      await type(el, 'Too long by far');
      await press(el, inputOf(el)!, 'Enter');
      expect(events).toEqual([]);
      expect(messageOf(el)).toBe('String must contain at most 5 character(s)');
    });

    it('ignores a held Enter and keys that belong to an input method', async () => {
      const el = await mount();
      const events = record(el);
      const input = await open(el);
      await type(el, 'Renamed');
      await press(el, input, 'Enter', { repeat: true });
      await press(el, input, 'Enter', { isComposing: true });
      await press(el, input, 'Enter', { keyCode: 229 });
      input.dispatchEvent(new CompositionEvent('compositionstart'));
      const during = await press(el, input, 'Escape');
      expect(during.defaultPrevented).toBe(false);
      expect(events).toEqual([]);
      expect(inputOf(el)).toBe(input);

      input.dispatchEvent(new CompositionEvent('compositionend'));
      await press(el, input, 'Enter');
      expect(events).toHaveLength(1);
    });

    it('keeps Enter and Escape from reaching a form or dialog around it', async () => {
      const el = await mount();
      const seen: string[] = [];
      document.body.addEventListener('keydown', (event) => seen.push(event.key), { once: false });
      const input = await open(el);
      await press(el, input, 'a');
      await press(el, input, 'Enter');
      expect(seen).toEqual(['a']);
    });
  });

  describe('cancelling', () => {
    it('reports the abandoned draft on Escape, restores the value, and returns focus to the edit button', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      await type(el, 'Half-typed');
      const event = await press(el, inputOf(el)!, 'Escape');
      expect(event.defaultPrevented).toBe(true);
      expect(events).toEqual([{
        type: 'aui-inline-edit-cancel-requested',
        detail: { value: 'Half-typed', reason: 'escape' },
      }]);
      expect(inputOf(el)).toBeNull();
      expect(q(el, '.value')?.textContent).toBe('Q3 renewal review');
      expect(el.shadowRoot!.activeElement).toBe(editOf(el));

      const input = await open(el);
      expect(input.value).toBe('Q3 renewal review');
    });

    it('does not commit the abandoned draft when the input blurs after Escape', async () => {
      const el = await mount();
      const events = record(el);
      const input = await open(el);
      await type(el, 'Half-typed');
      await press(el, input, 'Escape');
      input.dispatchEvent(new FocusEvent('blur'));
      await el.updateComplete;
      expect(events.map((event) => event.type)).toEqual(['aui-inline-edit-cancel-requested']);
    });
  });

  describe('host control', () => {
    it('shows that the host is saving and drops edits until it clears', async () => {
      const el = await mount({ busy: true });
      expect(q(el, '.status')?.getAttribute('role')).toBe('status');
      expect(q(el, '.status')?.textContent?.trim()).toBe('Saving');
      expect(q(el, '.root')?.getAttribute('aria-busy')).toBe('true');
      const button = editOf(el)!;
      expect(button.getAttribute('aria-disabled')).toBe('true');
      expect(button.disabled).toBe(false);
      button.click();
      await press(el, button, 'F2');
      expect(inputOf(el)).toBeNull();

      el.busy = false;
      await el.updateComplete;
      expect(q(el, '.status')?.textContent?.trim()).toBe('');
      expect(editOf(el)!.hasAttribute('aria-disabled')).toBe(false);
      await open(el);
      expect(inputOf(el)).not.toBeNull();
    });

    it('keeps the editor open on the draft, with the host message tied to the input', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      await type(el, 'Roadmap');
      await press(el, inputOf(el)!, 'Enter');
      el.errorMessage = 'A project with this name already exists.';
      await el.updateComplete;

      const input = inputOf(el)!;
      expect(input.value).toBe('Roadmap');
      expect(messageOf(el)).toBe('A project with this name already exists.');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe('inline-edit-message');
      expect(el.shadowRoot!.getElementById('inline-edit-message')?.getAttribute('role')).toBe('alert');

      await type(el, 'Roadmap 2');
      await press(el, inputOf(el)!, 'Enter');
      expect(events.at(-1)?.detail).toEqual({ value: 'Roadmap 2', previousValue: 'Q3 renewal review', reason: 'enter' });
      expect(inputOf(el), 'still open: the host has not cleared its message').not.toBeNull();

      el.errorMessage = '';
      el.value = 'Roadmap 2';
      await el.updateComplete;
      expect(inputOf(el)).toBeNull();
      expect(q(el, '.value')?.textContent).toBe('Roadmap 2');
    });

    it('moves focus with the control when the host reopens or closes the editor', async () => {
      const el = await mount();
      await open(el);
      await type(el, 'Roadmap');
      await press(el, inputOf(el)!, 'Enter');
      expect(el.shadowRoot!.activeElement).toBe(editOf(el));

      el.errorMessage = 'A project with this name already exists.';
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement).toBe(inputOf(el));

      el.errorMessage = '';
      await el.updateComplete;
      expect(el.shadowRoot!.activeElement).toBe(editOf(el));
    });

    it('does not pull focus back when the host refuses an edit the person has left', async () => {
      const el = await mount();
      const other = document.createElement('button');
      document.body.append(other);
      other.focus();
      el.errorMessage = 'A project with this name already exists.';
      await el.updateComplete;
      expect(inputOf(el)).not.toBeNull();
      expect(document.activeElement).toBe(other);
    });

    it('keeps a refused draft readable but unchangeable while the host saves again', async () => {
      const el = await mount({ errorMessage: 'Try another name.', busy: true });
      const events = record(el);
      const input = inputOf(el)!;
      expect(input.readOnly).toBe(true);
      await press(el, input, 'Enter');
      await press(el, input, 'Escape');
      expect(events).toEqual([]);
    });

    it('reports a cancel so the host can clear its message', async () => {
      const el = await mount({ errorMessage: 'Try another name.' });
      const events = record(el);
      await press(el, inputOf(el)!, 'Escape');
      expect(events.map((event) => event.type)).toEqual(['aui-inline-edit-cancel-requested']);
      el.errorMessage = '';
      await el.updateComplete;
      expect(inputOf(el)).toBeNull();
    });

    it('takes a new host value into the editor only when nobody is typing', async () => {
      const el = await mount();
      await open(el);
      await type(el, 'Mine');
      el.value = 'Theirs';
      await el.updateComplete;
      expect(inputOf(el)!.value).toBe('Mine');
      await press(el, inputOf(el)!, 'Escape');
      expect(q(el, '.value')?.textContent).toBe('Theirs');
    });

    it('follows the host value in an untouched editor, and leaving it reports nothing', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      el.value = 'Renamed elsewhere';
      await el.updateComplete;
      expect(inputOf(el)!.value).toBe('Renamed elsewhere');
      inputOf(el)!.dispatchEvent(new FocusEvent('blur'));
      await el.updateComplete;
      expect(events).toEqual([]);
      expect(q(el, '.value')?.textContent).toBe('Renamed elsewhere');
    });

    it('reports nothing for words typed back to where the edit started', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      await type(el, 'Mine');
      el.value = 'Renamed elsewhere';
      await el.updateComplete;
      await type(el, 'Q3 renewal review');
      await press(el, inputOf(el)!, 'Enter');
      expect(events).toEqual([]);
      expect(q(el, '.value')?.textContent).toBe('Renamed elsewhere');
    });

    it('commits an edit left while the host was busy once it no longer is', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      await type(el, 'Roadmap');
      el.busy = true;
      await el.updateComplete;
      inputOf(el)!.dispatchEvent(new FocusEvent('blur'));
      expect(events).toEqual([]);
      el.busy = false;
      await el.updateComplete;
      await el.updateComplete;
      expect(events.map((event) => event.detail)).toEqual([
        { value: 'Roadmap', previousValue: 'Q3 renewal review', reason: 'blur' },
      ]);
      expect(inputOf(el)).toBeNull();
    });

    it('withdraws an edit on Escape while the host is busy, and never commits it later', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      await type(el, 'Roadmap');
      el.busy = true;
      await el.updateComplete;
      await press(el, inputOf(el)!, 'Escape');
      el.busy = false;
      await el.updateComplete;
      expect(events.map((event) => event.type)).toEqual(['aui-inline-edit-cancel-requested']);
      expect(inputOf(el)).toBeNull();
    });

    it('reports words typed back to the first value after the host showed the refused ones', async () => {
      const el = await mount();
      await open(el);
      await type(el, 'Roadmap');
      await press(el, inputOf(el)!, 'Enter');
      el.value = 'Roadmap';
      await el.updateComplete;
      el.errorMessage = 'Could not save.';
      await el.updateComplete;
      const events = record(el);
      await type(el, 'Q3 renewal review');
      await press(el, inputOf(el)!, 'Enter');
      expect(events.map((event) => event.detail)).toEqual([
        { value: 'Q3 renewal review', previousValue: 'Roadmap', reason: 'enter' },
      ]);
    });

    it('does not reopen a held edit whose words the host already shows', async () => {
      const el = await mount();
      await open(el);
      await type(el, 'Roadmap');
      el.readOnly = true;
      await el.updateComplete;
      el.value = 'Roadmap';
      await el.updateComplete;
      el.readOnly = false;
      await el.updateComplete;
      expect(inputOf(el)).toBeNull();
    });

    it('does not commit after busy when the person came back to the input', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      await type(el, 'Roadmap');
      el.busy = true;
      await el.updateComplete;
      inputOf(el)!.dispatchEvent(new FocusEvent('blur'));
      inputOf(el)!.dispatchEvent(new FocusEvent('focus'));
      el.busy = false;
      await el.updateComplete;
      expect(events).toEqual([]);
      expect(inputOf(el)!.value).toBe('Roadmap');
    });

    it('reopens on the refused words after the host shows them and rolls back', async () => {
      const el = await mount();
      await open(el);
      await type(el, 'Roadmap');
      await press(el, inputOf(el)!, 'Enter');
      el.value = 'Roadmap';
      await el.updateComplete;
      el.value = 'Q3 renewal review';
      el.errorMessage = 'A project with this name already exists.';
      await el.updateComplete;
      expect(inputOf(el)!.value).toBe('Roadmap');
    });

    it('closes when a refused edit is typed back to the accepted value', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      await type(el, 'Roadmap');
      await press(el, inputOf(el)!, 'Enter');
      el.errorMessage = 'A project with this name already exists.';
      await el.updateComplete;
      await type(el, 'Q3 renewal review');
      await press(el, inputOf(el)!, 'Enter');
      expect(inputOf(el)).toBeNull();
      expect(events).toHaveLength(1);
      el.errorMessage = 'Another refusal.';
      await el.updateComplete;
      expect(messageOf(el)).toBe('Another refusal.');
    });

    it('never writes its own public properties', async () => {
      const el = await mount({ required: true });
      await open(el);
      await type(el, 'Changed');
      await press(el, inputOf(el)!, 'Enter');
      expect([el.value, el.busy, el.errorMessage]).toEqual(['Q3 renewal review', false, '']);
    });
  });

  describe('states', () => {
    it('shows the error state without a label or with a value that is not short text', async () => {
      expect(stateTitle(await mount({ label: '  ' }))).toBe('Could not show this value');
      expect(stateTitle(await mount({ value: 'a'.repeat(INLINE_EDIT_VALUE_LIMIT + 1) }))).toBe('Could not show this value');
      expect(stateTitle(await mount({ value: 42 as never }))).toBe('Could not show this value');
      expect(stateTitle(await mount({ value: 'a'.repeat(INLINE_EDIT_VALUE_LIMIT) }))).toBeUndefined();
    });

    it.each(['loading', 'streaming', 'offline'] as const)('keeps the value and blocks editing while %s', async (state) => {
      const el = await mount({ state });
      expect(q(el, '.value')?.textContent).toBe('Q3 renewal review');
      const button = editOf(el)!;
      expect(button.getAttribute('aria-disabled')).toBe('true');
      button.click();
      await el.updateComplete;
      expect(inputOf(el)).toBeNull();
    });

    it('closes an open editor when the surface leaves ready', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      await type(el, 'Draft');
      el.state = 'offline';
      await el.updateComplete;
      expect(inputOf(el)).toBeNull();
      expect(events).toEqual([]);
    });

    it('reopens on the typed words when the surface is ready again', async () => {
      for (const away of [{ state: 'offline' }, { state: 'loading' }, { readOnly: true }] as Partial<InlineEdit>[]) {
        const el = await mount();
        const events = record(el);
        await open(el);
        await type(el, 'Draft');
        Object.assign(el, away);
        await el.updateComplete;
        expect(inputOf(el)).toBeNull();
        Object.assign(el, { state: 'ready', readOnly: false });
        await el.updateComplete;
        expect(inputOf(el)?.value).toBe('Draft');
        expect(el.shadowRoot!.activeElement).toBe(inputOf(el));
        expect(events).toEqual([]);
        el.remove();
      }
    });

    it('takes Enter again after a composition the surface cut short', async () => {
      const el = await mount();
      const events = record(el);
      await open(el);
      inputOf(el)!.dispatchEvent(new CompositionEvent('compositionstart'));
      el.state = 'offline';
      await el.updateComplete;
      el.state = 'ready';
      await el.updateComplete;
      await open(el);
      await type(el, 'Roadmap');
      await press(el, inputOf(el)!, 'Enter');
      expect(events).toHaveLength(1);
    });

    it('localizes its own words', async () => {
      setLocaleContext(document, {
        messages: ({ id, values, defaultMessage }) => ({
          'inlineEdit.edit': `${values?.['label']} bearbeiten`,
          'inlineEdit.validation.required': 'Erforderlich',
        }[id] ?? defaultMessage),
      });
      const el = await mount({ required: true });
      expect(editOf(el)?.getAttribute('aria-label')).toBe('Project name bearbeiten');
      await open(el);
      await type(el, ' ');
      await press(el, inputOf(el)!, 'Enter');
      expect(messageOf(el)).toBe('Erforderlich');
    });
  });
});

describe('InlineEdit catalog entry', () => {
  it('declares every required state with real copy', () => {
    for (const state of REQUIRED_STATES) expect(InlineEditEntry.states[state].title.length).toBeGreaterThan(0);
  });

  it('bounds every text it accepts', () => {
    const props = InlineEditEntry.props;
    const base = { label: 'Name', value: 'x', state: 'ready' };
    expect(props.safeParse(base).success).toBe(true);
    expect(props.safeParse(InlineEditEntry.preview!.props).success).toBe(true);
    expect(props.safeParse({ ...base, value: 'a'.repeat(INLINE_EDIT_VALUE_LIMIT + 1) }).success).toBe(false);
    expect(props.safeParse({ ...base, label: 'a'.repeat(121) }).success).toBe(false);
    expect(props.safeParse({ ...base, errorMessage: 'a'.repeat(301) }).success).toBe(false);
    expect(props.safeParse({ ...base, maxlength: -1 }).success).toBe(false);
    expect(props.safeParse({ ...base, maxlength: 1.5 }).success).toBe(false);
  });

  it('forwards every prop to the element', () => {
    expect(InlineEditEntry.elementProperties?.map((property) => property.name)).toEqual(
      expect.arrayContaining(Object.keys(InlineEditEntry.props.shape)),
    );
  });

  it('types the detail of both events', () => {
    const { CommitRequested, CancelRequested } = InlineEditEntry.events;
    expect(CommitRequested.detail.safeParse({ value: 'a', previousValue: 'b', reason: 'blur' }).success).toBe(true);
    expect(CommitRequested.detail.safeParse({ value: 'a', previousValue: 'b', reason: 'change' }).success).toBe(false);
    expect(CancelRequested.detail.safeParse({ value: 'a', reason: 'escape' }).success).toBe(true);
  });

  it('is not form-associated', async () => {
    const { InlineEdit: InlineEditClass } = await import('./inline-edit.js');
    expect((InlineEditClass as unknown as { formAssociated?: boolean }).formAssociated).toBeUndefined();
  });

  it('styles from tokens with logical properties, focus rings and a touch target', () => {
    expect(styles).not.toMatch(/\b(?:margin|padding|border)-(?:left|right)\b|text-align:\s*(?:left|right)/);
    expect(styles).toContain(':focus-visible');
    expect(styles).toContain('min-block-size: 44px');
    expect(styles).toContain('prefers-reduced-motion: reduce');
  });
});
