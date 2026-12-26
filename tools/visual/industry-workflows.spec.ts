import { expect, test, type Page } from '@playwright/test';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '../..');
const recipes = 'docs-site/showcase-recipes/';
const read = (path: string) => readFileSync(join(root, path), 'utf8');

// Serve the real HTML and components from memory, without writing to the shared docs build.
async function gallery(page: Page) {
  const bundle = await build({
    entryPoints: [join(root, 'docs-site/client/showcase-recipes/industries.ts')],
    bundle: true, write: false, format: 'esm', target: 'es2022',
    tsconfigRaw: { compilerOptions: {} }, define: { 'process.env.NODE_ENV': '"production"' },
  });
  const assets = new Map([
    ['/industries/', read(recipes + 'industries.html')],
    ['/industries/recipes.css', read(recipes + 'recipes.css')],
    ['/industries/industries.css', read(recipes + 'industries.css')],
    ['/assets/root.css', read('packages/tokens/dist/root.css')],
    ['/assets/example-theme.js', read(recipes + 'theme.js')],
    ['/industries/recipe.js', bundle.outputFiles[0]!.text],
  ]);
  await page.route('https://gallery.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    const body = assets.get(path);
    const contentType = path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html';
    return body ? route.fulfill({ body, contentType }) : route.abort();
  });
  await page.goto('https://gallery.test/industries/');
}

for (const width of [390, 1280]) {
  test('industry gallery protects the finding and exports the displayed draft at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await gallery(page);
    await page.getByLabel('Industry', { exact: true }).selectOption('Logistics');
    await page.getByLabel('Search workflows').fill('no such profession');
    await expect(page.getByText(/No workflows match/)).toBeVisible();
    await page.getByLabel('Search workflows').fill('warehouse');
    await page.getByRole('button', { name: /Cycle count reconciler/ }).click();
    await expect(page.getByText(/C12 is four units short/)).toBeVisible();
    await expect(page).toHaveURL(/#cycle-count-reconciler$/);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const preview = page.getByLabel('Preview', { exact: true });
    await preview.selectOption('0');
    await expect(page.getByText(/C12 is four units short/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit finding' })).toBeDisabled();
    await expect(page.getByText(/Restore .*Cycle count sheet/)).toBeVisible();
    await preview.selectOption('');
    await page.getByRole('button', { name: 'Edit finding' }).click();
    await page.getByLabel('Sample finding').fill('Recount C12 with the shift lead.');
    await page.getByRole('button', { name: 'Apply edit' }).click();
    await expect(page.getByText('Recount C12 with the shift lead.', { exact: true })).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('Download recipe').click()]);
    expect(download.suggestedFilename()).toBe('cycle-count-reconciler.recipe.json');
    const file = JSON.parse(readFileSync((await download.path())!, 'utf8'));
    expect(JSON.stringify(file.root)).toContain('Recount C12 with the shift lead.');
    if (width === 390) await page.getByText('Back to results').click();
    await page.getByText('Clear filters').click();
    await expect(page.getByRole('button', { name: /Referral packet checker/ })).toBeVisible();
  });
}

test('the Studio picker keeps the unsaved warning and opens the filtered workflow by id', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  const bundle = await build({
    stdin: {
      resolveDir: root, loader: 'ts',
      contents: `
        import { render } from 'lit';
        import { openSheet } from './packages/studio/src/app/sheets.ts';
        function draw(filters) {
          render(openSheet({ recipes: [], unsaved: true, filters, change: draw,
            open: () => {}, close: () => {}, start: id => document.querySelector('output').textContent = id,
          }), document.querySelector('main'));
        }
        draw();
      `,
    },
    bundle: true, write: false, format: 'iife', target: 'es2022',
    tsconfigRaw: { compilerOptions: {} }, define: { 'process.env.NODE_ENV': '"production"' },
  });
  await page.setContent('<main data-size="narrow" class="recipe-builder"></main><output></output>');
  await page.addStyleTag({ content: read('packages/tokens/dist/root.css') + read('packages/studio/src/app/styles.css') });
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  await page.getByRole('radio', { name: 'By industry' }).check();
  await expect(page.getByText(/changes you haven’t saved/)).toBeVisible();
  await page.getByLabel('Search workflows').fill('nurse');
  await page.getByLabel('Industry', { exact: true }).selectOption('Healthcare');
  await page.getByLabel('Activity', { exact: true }).selectOption('plan');
  await expect(page.getByText('1 workflow')).toBeVisible();
  await page.getByRole('button', { name: /Nurse manager/ }).click();
  await expect(page.locator('output')).toHaveText('shift-coverage-planner');
  await page.getByText('Clear filters').click();
  await expect(page.getByLabel('Industry', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Activity', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Search workflows')).toHaveValue('');
});
