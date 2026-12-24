import { expect, test } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('editor-controls');

test('Icon-only Button keeps its accessible name and falls back to visible text', async ({ page }) => {
  await page.goto(`${harness.pageUrl}?entry=Button&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  const host = page.locator('aui-button');
  await host.evaluate((element) => {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('stroke', 'currentColor');
    const path = document.createElementNS(icon.namespaceURI, 'path');
    path.setAttribute('d', 'M15 18L9 12L15 6');
    icon.append(path);
    Object.assign(element, {
      label: 'Back',
      accessibleLabel: 'Back to drafts',
      iconSvg: new XMLSerializer().serializeToString(icon),
      iconOnly: true,
      size: 'lg',
      variant: 'outline',
    });
  });
  const button = host.getByRole('button', { name: 'Back to drafts' });
  await expect(button.locator('svg')).toBeVisible();
  await expect(button.locator('[part="label"]')).toBeHidden();
  const size = await button.boundingBox();
  expect(size?.width).toBe(size?.height);
  await host.evaluate((element) => Object.assign(element, { iconSvg: '' }));
  await expect(button.locator('[part="label"]')).toHaveText('Back');
  await expect(button.locator('[part="label"]')).toBeVisible();
  const releasedColor = await button.evaluate((element) => getComputedStyle(element).backgroundColor);
  await host.evaluate((element) => Object.assign(element, { pressed: true }));
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).not.toHaveCSS('background-color', releasedColor);
});

test('Toolbar roves one Tab stop, skips unavailable buttons, and preserves activation', async ({ page }) => {
  await page.goto(`${harness.pageUrl}?entry=Toolbar&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  const group = page.locator('aui-toolbar');
  const toolbar = page.getByRole('toolbar', { name: 'Formatting' });
  await group.evaluate((group) => {
    const before = document.createElement('button');
    before.textContent = 'Before formatting';
    const after = document.createElement('button');
    after.textContent = 'After formatting';
    const count = document.createElement('output');
    count.textContent = '0';
    group.before(before);
    group.after(after, count);
    const unavailable = document.createElement('aui-button');
    unavailable.setAttribute('label', 'Underline');
    unavailable.setAttribute('state', 'ready');
    unavailable.setAttribute('disabled', '');
    group.querySelector('aui-button')?.after(unavailable);
    group.addEventListener('aui-button-activated', () => {
      count.textContent = String(Number(count.textContent) + 1);
    });
  });
  const bold = group.getByRole('button', { name: 'Bold' });
  const italic = group.getByRole('button', { name: 'Italic' });
  await page.getByRole('button', { name: 'Before formatting' }).focus();
  await page.keyboard.press('Tab');
  await expect(bold).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'After formatting' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(bold).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(italic).toBeFocused();
  await expect(page.locator('output')).toHaveText('0');
  await page.keyboard.press('Enter');
  await expect(page.locator('output')).toHaveText('1');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'After formatting' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(italic).toBeFocused();
  await page.keyboard.press('Home');
  await expect(bold).toBeFocused();
  await group.locator('aui-button[label="Bold"]').evaluate((button) => {
    button.setAttribute('disabled', '');
  });
  await page.getByRole('button', { name: 'Before formatting' }).focus();
  await page.keyboard.press('Tab');
  await expect(italic).toBeFocused();

  await group.evaluate((element) => {
    element.setAttribute('orientation', 'vertical');
    element.querySelector('aui-button[label="Bold"]')?.removeAttribute('disabled');
  });
  await expect(toolbar).toHaveAttribute('aria-orientation', 'vertical');
  await page.keyboard.press('ArrowUp');
  await expect(bold).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(bold).toBeFocused();

  const boldHost = group.locator('aui-button[label="Bold"]');
  await boldHost.evaluate((element) => {
    element.setAttribute('busy', '');
  });
  await expect(bold).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('ArrowDown');
  await expect(italic).toBeFocused();
  await boldHost.evaluate((element) => {
    element.removeAttribute('busy');
    element.setAttribute('state', 'streaming');
  });
  await expect(bold).toHaveAttribute('tabindex', '-1');
  await page.getByRole('button', { name: 'Before formatting' }).focus();
  await page.keyboard.press('Tab');
  await expect(italic).toBeFocused();
  await boldHost.evaluate((element) => {
    element.setAttribute('state', 'ready');
  });
  await group.evaluate((element) => {
    const parent = element.parentElement;
    const next = element.nextSibling;
    element.remove();
    parent?.insertBefore(element, next);
  });
  await expect(italic).toHaveAttribute('tabindex', '-1');
  await page.getByRole('button', { name: 'Before formatting' }).focus();
  await page.keyboard.press('Tab');
  await expect(bold).toBeFocused();

  await group.evaluate((element) => {
    const moreHost = document.createElement('aui-button');
    moreHost.setAttribute('label', 'More');
    moreHost.setAttribute('state', 'ready');
    element.append(moreHost);
  });
  const more = group.getByRole('button', { name: 'More' });
  await boldHost.evaluate((element) => {
    element.setAttribute('busy', '');
  });
  await expect(bold).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('End');
  await expect(more).toBeFocused();

  const moreHost = group.locator('aui-button[label="More"]');
  await moreHost.evaluate((element) => {
    element.setAttribute('busy', '');
  });
  await expect(more).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('Home');
  await expect(italic).toBeFocused();

  await group.evaluate((toolbar) => {
    const dynamicToolbar = document.createElement('aui-toolbar');
    dynamicToolbar.setAttribute('label', 'Dynamic');
    const save = document.createElement('aui-button');
    save.setAttribute('state', 'ready');
    dynamicToolbar.append(save);
    toolbar.after(dynamicToolbar);
  });
  const dynamicSave = page.locator('aui-toolbar[label="Dynamic"] aui-button');
  await expect(dynamicSave).toHaveJSProperty('isConnected', true);
  await dynamicSave.evaluate((element) => {
    Object.assign(element, { label: 'Save' });
  });
  await expect(dynamicSave.getByRole('button', { name: 'Save' })).toHaveJSProperty('tabIndex', 0);
});

test('Disclosure uses native keyboard operation and keeps projected values', async ({ page }) => {
  await page.goto(`${harness.pageUrl}?entry=Disclosure&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  const disclosure = page.locator('aui-disclosure');
  await disclosure.evaluate((group) => {
    const input = document.createElement('input');
    input.setAttribute('aria-label', 'Example notes');
    group.append(input);
    group.addEventListener('aui-disclosure-toggled', (event) => {
      group.setAttribute('data-open-event', String((event as CustomEvent<{ open: boolean }>).detail.open));
    });
  });
  const trigger = disclosure.locator('summary');
  const input = page.getByRole('textbox', { name: 'Example notes' });
  await expect(input).toBeHidden();
  await trigger.press('Enter');
  await expect(disclosure).toHaveAttribute('data-open-event', 'true');
  await input.fill('Keep this draft');
  await trigger.press('Space');
  await expect(disclosure).toHaveAttribute('data-open-event', 'false');
  await expect(input).toBeHidden();
  await trigger.press('Enter');
  await expect(disclosure).toHaveAttribute('data-open-event', 'true');
  await expect(input).toHaveValue('Keep this draft');

  await trigger.press('Enter');
  await expect(disclosure).toHaveAttribute('data-open-event', 'false');
  await expect(input).toBeHidden();
  await disclosure.evaluate((element) => {
    element.addEventListener('aui-disclosure-toggled', () => {
      Object.assign(element, { open: false });
    }, { once: true });
  });
  await trigger.press('Enter');
  await expect(disclosure).toHaveAttribute('data-open-event', 'true');
  await expect(input).toBeHidden();
});
