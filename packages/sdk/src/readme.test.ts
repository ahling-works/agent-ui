// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { format } from 'node:util';
import { expect, it } from 'vitest';
import { createAgentUi } from './index.node.js';

const IMPORT = "import { createAgentUi } from '@ahling_dev/agent-ui-sdk';\n";
const readme = readFileSync(join(import.meta.dirname, '../README.md'), 'utf8');

function block(language: string): string {
  const match = new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\`\`\``).exec(readme);
  if (!match) throw new Error(`README.md has no ${language} block.`);
  return match[1]!;
}

it('the README example prints what the README says', async () => {
  const example = block('ts');
  expect(example.startsWith(IMPORT)).toBe(true);
  const printed: string[] = [];
  const run = new Function('createAgentUi', 'console', `return (async () => {${example.slice(IMPORT.length)}})();`);
  await run(createAgentUi, { log: (...values: unknown[]) => printed.push(format(...values)) });
  expect(`${printed.join('\n')}\n`).toBe(block('text'));
});
