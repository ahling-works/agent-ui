import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { startHarness } from './harness.js';

const harness = await startHarness('work-item-card');
const axe = readFileSync(new URL('../../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');

for (const width of [390, 900]) {
  test(`work-item result is responsive and accessible at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${harness.pageUrl}?entry=WorkItemCard&theme=light&brand=inherit-host&mode=inline&state=ready`);
    await page.waitForFunction(() => document.body.dataset.ready === 'true');

    const card = page.locator('aui-work-item-card');
    await card.evaluate(async element => {
      const el = element as HTMLElement & { updateComplete: Promise<unknown> };
      Object.assign(el, {
        label: 'Planner task', title: 'Test task', statusLabel: 'Not started',
        facts: [
          { id: 'plan', label: 'Plan', value: 'The Empire Strikes Back' },
          { id: 'bucket', label: 'Bucket', value: 'Monitoring and controlling' },
          { id: 'priority', label: 'Priority', value: 'Medium' },
          { id: 'assigned', label: 'Assigned to', value: 'Markus' },
        ],
        note: 'Test task created to verify the Planner workflow.',
        actionLabel: 'Open in Planner', unavailableFields: [], state: 'ready',
      });
      await el.updateComplete;
    });

    // Counted from where the facts sit: the computed track list also names empty auto-fit tracks.
    const columns = await card.locator('.fact').evaluateAll(facts => new Set(facts.map(fact => Math.round(fact.getBoundingClientRect().left))).size);
    expect(columns).toBe(width === 390 ? 2 : 4);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    expect(overflow).toBe(false);
    await card.locator('button').focus();
    await expect(card.locator('button')).toBeFocused();

    await page.addScriptTag({ content: axe });
    const violations = await page.evaluate(async () => {
      const runtime = window as unknown as { axe: { run: (context: unknown, options: unknown) => Promise<{ violations: unknown[] }> } };
      return (await runtime.axe.run(document.querySelector('aui-work-item-card'), {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      })).violations;
    });
    expect(violations).toEqual([]);
    await card.screenshot({ path: info.outputPath(`work-item-${width}.png`) });
  });
}
