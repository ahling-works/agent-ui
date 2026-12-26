import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Page } from '@playwright/test';

const tiles = (page: Page) =>
  page.$$eval('aui-stat-tile', (elements) => elements.map((element) => `${Reflect.get(element, 'label')}=${Reflect.get(element, 'value')}`));

async function proveWorkboard(page: Page) {
  await page.waitForFunction(() => customElements.get('aui-kanban') && customElements.get('aui-prompt-composer'));
  assert.deepEqual(await tiles(page), ['To do=2', 'In progress=1', 'Done=1'], 'React props reach the elements as properties');

  const composer = page.locator('aui-prompt-composer textarea');
  await composer.fill('Write the release notes');
  await composer.press('Enter');
  await page.waitForFunction(() => Reflect.get(document.querySelector('aui-stat-tile')!, 'value') === 3);
  assert.equal(await page.$eval('aui-prompt-composer', (element) => Reflect.get(element, 'value')), '', 'the host clears the controlled draft');

  await page.getByRole('button', { name: 'Move Draft the launch brief' }).first().focus();
  for (const key of ['Space', 'ArrowRight', 'Space']) await page.keyboard.press(key);
  await page.waitForFunction(() => Reflect.get(document.querySelectorAll('aui-stat-tile')[1]!, 'value') === 2);
  assert.deepEqual(await tiles(page), ['To do=2', 'In progress=2', 'Done=1'], 'a reported card move comes back as new columns');

  await page.getByRole('tab', { name: 'Not done' }).click();
  await page.waitForFunction(() => (Reflect.get(document.querySelector('aui-kanban')!, 'columns') as unknown[]).length === 2);
}

export async function verifyReact(directory: string) {
  const browser = await chromium.launch();
  try {
    for (const width of [1320, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await page.goto(pathToFileURL(join(directory, 'index.html')).href);
      await proveWorkboard(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false, `the workboard must fit at ${width}px`);
      assert.deepEqual(errors, [], 'the workboard runs without page errors');
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
