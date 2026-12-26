import { expect, test, type Page } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('loading-motion-contract');

async function openEntry(page: Page, entry: 'Skeleton' | 'Spinner'): Promise<void> {
  await page.goto(
    `${harness.pageUrl}?${new URLSearchParams({
      entry,
      theme: 'light',
      brand: 'inherit-host',
      mode: 'inline',
      state: 'ready',
    })}`,
  );
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
}

test('Skeleton remains visible when forced colors removes author fills', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await openEntry(page, 'Skeleton');

  const line = await page.locator('aui-skeleton').evaluate((element) => {
    const target = element.shadowRoot!.querySelector<HTMLElement>('.line')!;
    const style = getComputedStyle(target);
    const box = target.getBoundingClientRect();
    return {
      width: box.width,
      height: box.height,
      borderStyle: style.borderStyle,
      borderWidth: Number.parseFloat(style.borderWidth),
      forcedColorAdjust: style.forcedColorAdjust,
      backgroundImage: style.backgroundImage,
    };
  });

  expect(line).toMatchObject({
    borderStyle: 'solid',
    forcedColorAdjust: 'none',
    backgroundImage: 'none',
  });
  expect(line.width).toBeGreaterThan(0);
  expect(line.height).toBeGreaterThan(0);
  expect(line.borderWidth).toBeGreaterThanOrEqual(1);
});

test('Spinner keeps all dots visible in forced colors and reduced motion', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await openEntry(page, 'Spinner');

  const dots = await page.locator('aui-spinner').evaluate((element) =>
    [...element.shadowRoot!.querySelectorAll<HTMLElement>('.dot')].map((dot) => {
      const style = getComputedStyle(dot);
      const box = dot.getBoundingClientRect();
      return {
        width: box.width,
        height: box.height,
        opacity: style.opacity,
        borderStyle: style.borderStyle,
        borderWidth: Number.parseFloat(style.borderWidth),
        forcedColorAdjust: style.forcedColorAdjust,
      };
    }),
  );

  expect(dots).toHaveLength(3);
  for (const dot of dots) {
    expect(dot.width).toBeGreaterThan(0);
    expect(dot.height).toBeGreaterThan(0);
    expect(dot.opacity).toBe('1');
    expect(dot.borderStyle).toBe('solid');
    expect(dot.borderWidth).toBeGreaterThanOrEqual(1);
    expect(dot.forcedColorAdjust).toBe('none');
  }
});

for (const entry of ['Skeleton', 'Spinner'] as const) {
  test(`${entry} restarts its CSS animation after disconnect and reconnect`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
    await openEntry(page, entry);

    const lifecycle = await page.locator(`aui-${entry.toLowerCase()}`).evaluate(async (element) => {
      const selector = element.localName === 'aui-skeleton' ? '.line' : '.dot';
      const beforeTarget = element.shadowRoot!.querySelector<HTMLElement>(selector)!;
      const before = getComputedStyle(beforeTarget).animationName;
      const beforeAnimationCount = beforeTarget.getAnimations().length;
      const childCount = element.shadowRoot!.querySelectorAll(selector).length;

      element.remove();
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      document.body.append(element);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );

      const afterTarget = element.shadowRoot!.querySelector<HTMLElement>(selector)!;
      return {
        before,
        after: getComputedStyle(afterTarget).animationName,
        beforeAnimationCount,
        afterAnimationCount: afterTarget.getAnimations().length,
        childCount,
        reconnectedChildCount: element.shadowRoot!.querySelectorAll(selector).length,
      };
    });

    expect(lifecycle.before).not.toBe('none');
    expect(lifecycle.after).toBe(lifecycle.before);
    expect(lifecycle.beforeAnimationCount).toBeGreaterThan(0);
    expect(lifecycle.afterAnimationCount).toBeGreaterThan(0);
    expect(lifecycle.reconnectedChildCount).toBe(lifecycle.childCount);
  });
}

test('the catalog has entries to measure', () => {
  expect(harness.entryNames.length).toBeGreaterThan(10);
});

// One page load per entry: a single test over the whole catalog outgrows its time limit as the catalog grows.
const GROUP = 20;
for (let start = 0; start < harness.entryNames.length; start += GROUP) {
  const entries = harness.entryNames.slice(start, start + GROUP);
  test(`every loading silhouette piece takes up space: ${entries[0]} to ${entries.at(-1)}`, async ({ page }) => {
    const collapsed: string[] = [];
    let measured = 0;
    for (const entry of entries) {
      await page.goto(
        `${harness.pageUrl}?${new URLSearchParams({
          entry, theme: 'light', brand: 'inherit-host', mode: 'inline', state: 'loading',
        })}`,
      );
      await page.waitForFunction(() => document.body.dataset.ready === 'true');
      const pieces = await page.evaluate(() => {
        const found: { className: string; width: number; height: number }[] = [];
        const visit = (root: ParentNode) => {
          for (const element of root.querySelectorAll('*')) {
            if (element.shadowRoot) visit(element.shadowRoot);
            if (!element.matches('.sk-line, .sk-block, .sk-circle')) continue;
            // A notice chip shrinks its skeleton to a 1em mark; it stands in for no content.
            if (element.closest('.state-notice') || !element.checkVisibility()) continue;
            const { width, height } = element.getBoundingClientRect();
            found.push({ className: element.className, width, height });
          }
        };
        visit(document);
        return found;
      });
      measured += pieces.length;
      for (const piece of pieces) {
        if (piece.width < 1 || piece.height < 1) {
          collapsed.push(`${entry} .${piece.className} ${piece.width}x${piece.height}`);
        }
      }
    }
    expect(measured).toBeGreaterThan(0);
    expect(collapsed).toEqual([]);
  });
}
