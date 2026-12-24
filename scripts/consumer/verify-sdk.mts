/**
 * Runs the SDK README against the packed packages: its Node example is type
 * checked, executed and compared with the output it documents, and its browser
 * example is bundled, run in Chromium, and renders a surface from HTML and data.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { build } from 'esbuild';
import { REPO_ROOT } from '../package-config.mts';

const NODE_EXAMPLE = 'sdk-node-example.ts';
const BROWSER_EXAMPLE = 'sdk-browser-example.ts';

/** Files the packed consumer type checks along with its own. */
export const SDK_EXAMPLES = [NODE_EXAMPLE, BROWSER_EXAMPLE];

async function readmeBlocks(language: string): Promise<readonly string[]> {
  const readme = await readFile(join(REPO_ROOT, 'packages/sdk/README.md'), 'utf8');
  return [...readme.matchAll(new RegExp(`\`\`\`${language}\\r?\\n([\\s\\S]*?)\`\`\``, 'g'))].map((match) => match[1]!);
}

export async function writeSdkExamples(consumerDir: string): Promise<void> {
  const [nodeExample, browserExample] = await readmeBlocks('ts');
  assert.ok(nodeExample && browserExample, 'the SDK README needs a Node and a browser example');
  await writeFile(join(consumerDir, NODE_EXAMPLE), [
    nodeExample,
    "// @ts-expect-error a value outside the enum is rejected",
    "ui.Badge({ label: 'Ready', state: 'ready', tone: 'purple' });",
    "// @ts-expect-error the required label is missing",
    "ui.Badge({ state: 'ready' });",
    "// @ts-expect-error Badge takes no children",
    "ui.Badge({ label: 'Ready', state: 'ready' }, []);",
  ].join('\n'), 'utf8');
  await writeFile(join(consumerDir, BROWSER_EXAMPLE), [
    browserExample,
    "const opened = ui.recipes.open('dashboard');",
    "const card = ui.surface('card', ui.Stack({ state: 'ready' }, [ui.Badge({ label: 'Ready to ship', state: 'ready' })]));",
    'document.body.innerHTML = card.toHtml();',
    'for (const [id, props] of Object.entries(card.toData())) Object.assign(document.getElementById(id)!, props);',
    'document.title = JSON.stringify({ issues: opened.issues().length, messages: opened.toA2UI().length });',
  ].join('\n'), 'utf8');
}

function runNodeExample(consumerDir: string, expected: string): void {
  const { status, stdout, stderr } = spawnSync(process.execPath, [NODE_EXAMPLE], { cwd: consumerDir, encoding: 'utf8' });
  assert.equal(status, 0, stderr);
  assert.equal(stdout, expected, 'the SDK README documents different output');
}

async function runBrowserExample(consumerDir: string): Promise<void> {
  // No Node platform and no externals: a reachable node: import fails this build.
  const { outputFiles } = await build({
    absWorkingDir: consumerDir, entryPoints: [BROWSER_EXAMPLE], bundle: true, format: 'esm',
    platform: 'browser', target: 'es2022', write: false, tsconfigRaw: { compilerOptions: {} },
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ type: 'module', content: outputFiles[0]!.text });
    await page.waitForFunction(() => document.title !== '', undefined, { timeout: 15_000 });
    assert.deepEqual(JSON.parse(await page.title()), { issues: 0, messages: 2 });
    await expect(page.locator('aui-badge#badge').getByText('Ready to ship')).toBeVisible();
  } finally {
    await browser.close();
  }
}

export async function verifySdk(consumerDir: string): Promise<void> {
  const [expected] = await readmeBlocks('text');
  assert.ok(expected, 'the SDK README needs the output of its example');
  runNodeExample(consumerDir, expected);
  await runBrowserExample(consumerDir);
}
