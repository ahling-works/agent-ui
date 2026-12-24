import { expect, it } from 'vitest';
import { FieldGroup } from './field-group.js';

it('keeps shared help and corrections associated with the native fieldset', async () => {
  const group = new FieldGroup();
  group.legend = 'Delivery window';
  group.hint = 'Use local time.';
  group.error = 'End time follows start time.';
  const input = document.createElement('input');
  input.value = '08:00';
  group.append(input);
  document.body.append(group);

  try {
    await group.updateComplete;
    const fieldset = group.shadowRoot?.querySelector('fieldset');
    expect(fieldset?.querySelector('legend')?.textContent?.trim()).toBe('Delivery window');
    expect(fieldset?.getAttribute('aria-describedby')).toBe('group-hint group-error');
    expect(fieldset?.querySelector('#group-error')?.textContent).toBe('End time follows start time.');

    group.error = '';
    await group.updateComplete;
    expect(fieldset?.getAttribute('aria-describedby')).toBe('group-hint');
    expect(fieldset?.querySelector('#group-error')?.hasAttribute('hidden')).toBe(true);
    expect(fieldset?.querySelector('slot')?.assignedElements()).toEqual([input]);
    expect(input.value).toBe('08:00');
  } finally {
    group.remove();
  }
});

it('removes the corresponding group text and references when HTML attributes are removed', async () => {
  const group = new FieldGroup();
  group.setAttribute('legend', 'Delivery window');
  group.setAttribute('hint', 'Use local time.');
  group.setAttribute('error', 'End time follows start time.');
  document.body.append(group);

  try {
    await group.updateComplete;
    const fieldset = group.shadowRoot?.querySelector('fieldset');
    expect(fieldset?.getAttribute('aria-describedby')).toBe('group-hint group-error');

    group.removeAttribute('hint');
    group.removeAttribute('error');
    group.removeAttribute('legend');
    await group.updateComplete;
    expect(fieldset?.hasAttribute('aria-describedby')).toBe(false);
    expect(fieldset?.querySelector('legend')?.hasAttribute('hidden')).toBe(true);
    expect(group.shadowRoot?.querySelector('[data-kind="error"]')).not.toBeNull();

    group.state = 'offline';
    await group.updateComplete;
    expect(group.shadowRoot?.querySelector('fieldset')).toBe(fieldset);
    expect(group.shadowRoot?.querySelector('[data-kind="offline"]')).not.toBeNull();
  } finally {
    group.remove();
  }
});
