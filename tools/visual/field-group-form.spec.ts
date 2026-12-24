import { expect, test } from '@playwright/test';
import type { FieldGroup } from '../../packages/core/src/components/field-group/field-group.js';
import { startHarness } from './harness.js';

const harness = await startHarness('field-group-form');

test('FieldGroup keeps required fields reachable and form-associated through state changes', async ({ page }) => {
  await page.goto(`${harness.pageUrl}?entry=FieldGroup&theme=dark&state=ready`);
  const group = page.locator('aui-field-group');
  await group.evaluate(async (node: FieldGroup) => {
    const form = document.createElement('form');
    const label = document.createElement('label');
    const input = document.createElement('input');
    const save = document.createElement('button');
    const receipt = document.createElement('output');
    label.textContent = 'Recipient';
    input.name = 'recipient';
    input.required = true;
    save.textContent = 'Save delivery';
    label.append(input);
    node.before(form);
    node.append(label);
    form.append(node, save, receipt);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const recipient = new FormData(form).get('recipient');
      if (typeof recipient === 'string') receipt.textContent = `Saved ${recipient}`;
    });
    await node.updateComplete;
  });

  const input = page.getByRole('textbox', { name: 'Recipient' });
  await input.focus();
  for (const state of ['empty', 'error', 'loading', 'streaming', 'offline', 'ready'] as const) {
    await group.evaluate(async (node: FieldGroup, state) => {
      node.state = state;
      await node.updateComplete;
    }, state);
    await expect(input, state).toBeVisible({ timeout: 1500 });
    await expect(input, state).toBeFocused();
    expect(await input.evaluate((node: HTMLInputElement) => node.validity.valueMissing)).toBe(true);
  }

  await group.evaluate(async (node: FieldGroup) => {
    node.state = 'error';
    await node.updateComplete;
  });
  const save = page.getByRole('button', { name: 'Save delivery' });
  await save.click();
  await expect(input).toBeFocused();
  await input.fill('Dispatch');
  await save.click();
  await expect(page.locator('output')).toHaveText('Saved Dispatch');
});
