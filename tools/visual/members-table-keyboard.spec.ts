import { test, expect } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('members-table-keyboard');
const PAGE_URL = `${harness.pageUrl}?${new URLSearchParams({
  entry: 'MembersTable',
  theme: 'light',
  brand: 'inherit-host',
  mode: 'inline',
  state: 'ready',
})}`;

test('native table actions follow the browser keyboard model', async ({ page }) => {
  await page.goto(PAGE_URL);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');

  const table = page.getByRole('table', { name: 'People with access' });
  await expect(table).toHaveCount(1);
  await expect(page.getByRole('grid')).toHaveCount(0);
  for (const heading of ['Name', 'Role', 'Status', 'Actions']) {
    await expect(table.getByRole('columnheader', { name: heading })).toHaveCount(1);
  }

  const component = page.locator('aui-members-table');
  await component.evaluate((element) => {
    const target = window as typeof window & { __MEMBERS_MENU_EVENTS__?: unknown[] };
    target.__MEMBERS_MENU_EVENTS__ = [];
    element.addEventListener('aui-members-table-menu-requested', (event) => {
      target.__MEMBERS_MENU_EVENTS__?.push((event as CustomEvent).detail);
    });
  });

  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Manage Markus Ahling' })).toBeFocused();
  await page.keyboard.press('Enter');

  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Manage Alec Brandt' })).toBeFocused();
  await page.keyboard.press('Space');

  expect(
    await page.evaluate(() =>
      (window as typeof window & { __MEMBERS_MENU_EVENTS__?: unknown[] }).__MEMBERS_MENU_EVENTS__,
    ),
  ).toEqual([
    { id: 'm1', name: 'Markus Ahling' },
    { id: 'm2', name: 'Alec Brandt' },
  ]);
  await expect(page.locator('aui-menu')).toHaveCount(0);
});

function hasReadableWords(element: Element): boolean {
  const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode();
  if (!(text instanceof Text)) return false;

  const words = [...text.data.matchAll(/\S+/gu)];
  const bounds = element.getBoundingClientRect();
  const range = document.createRange();
  return words.length > 0 && words.every(word => {
    range.setStart(text, word.index);
    range.setEnd(text, word.index + word[0].length);
    const lineRects = range.getClientRects();
    const rect = lineRects.item(0);
    return lineRects.length === 1 && rect !== null &&
      rect.left >= Math.max(0, bounds.left) - 1 &&
      rect.right <= Math.min(innerWidth, bounds.right) + 1 &&
      rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
  });
}

test('narrow tables group access details with the person and keep their row action visible', async ({ page }) => {
  const member = {
    id: 'rivera',
    name: 'Alexandria Martínez Rivera',
    email: 'alex.rivera@northwind.example',
    role: 'Regional operations and regulatory compliance manager',
    standing: 'invited',
  };
  await page.setViewportSize({ width: 390, height: 680 });
  await page.goto(PAGE_URL);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');

  const component = page.locator('aui-members-table');
  await component.evaluate((element, record) => {
    const layout = document.createElement('div');
    layout.style.display = 'flex';
    element.before(layout);
    layout.append(element);
    Object.assign(element, { members: [record] });
    element.addEventListener('aui-members-table-menu-requested', event => {
      if (event instanceof CustomEvent) element.setAttribute('data-menu-requested', event.detail.id);
    });
  }, member);
  const table = page.getByRole('table', { name: 'People with access' });
  const tableBounds = await table.boundingBox();
  const componentBounds = await component.boundingBox();
  expect(tableBounds?.width).toBe(componentBounds?.width);
  expect(tableBounds?.x).toBeGreaterThanOrEqual(0);
  expect(tableBounds && tableBounds.x + tableBounds.width).toBeLessThanOrEqual(390);
  const row = table.getByRole('row').filter({ hasText: member.name });
  for (const value of [member.name, member.email, member.role]) {
    const text = row.getByText(value, { exact: true }).filter({ visible: true });
    await expect(text).toBeVisible();
    expect(await text.evaluate(hasReadableWords), `The narrow row should show ${value} without splitting or clipping words`).toBe(true);
  }
  const role = row.getByText(member.role, { exact: true }).filter({ visible: true });
  expect(await role.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length;
  })).toBeGreaterThan(1);
  await expect(table.getByRole('columnheader')).toHaveCount(2);
  const identity = row.getByRole('cell').first();
  const details = await identity.ariaSnapshot();
  for (const value of [member.name, member.email, 'Role:', member.role, 'Status:', member.standing]) {
    expect(details).toContain(value);
  }
  expect(details.indexOf('Status:')).toBeLessThan(details.indexOf('Role:'));
  expect((await row.boundingBox())?.y).toBe(tableBounds?.y);
  await page.keyboard.press('Tab');
  const action = row.getByRole('button', { name: `Manage ${member.name}` });
  await expect(action).toBeFocused();
  const bounds = await action.boundingBox();
  expect(bounds?.width).toBeGreaterThanOrEqual(44);
  expect(bounds?.x).toBeGreaterThanOrEqual(0);
  expect(bounds && bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Enter');
  await expect(component).toHaveAttribute('data-menu-requested', member.id);

  await component.evaluate(element => {
    element.parentElement?.style.setProperty('display', 'grid');
    element.parentElement?.style.setProperty('grid-template-columns', 'min-content');
  });
  const gridBounds = await component.boundingBox();
  expect(gridBounds?.width).toBeGreaterThan(0);
  expect((await table.boundingBox())?.width).toBe(gridBounds?.width);
  expect(gridBounds && gridBounds.x + gridBounds.width).toBeLessThanOrEqual(390);
  await expect(action).toBeFocused();

  await component.evaluate(element => element.parentElement?.style.removeProperty('grid-template-columns'));
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(table.getByRole('columnheader')).toHaveCount(4);
  await expect(action).toBeFocused();
});
