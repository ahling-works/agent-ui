import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CompositionProjection } from '@ahling_dev/agent-ui-core/recipes';

/**
 * A recipe as one web page that opens in any browser, with nothing to install
 * and nothing to load. The components and their styles are the ones this
 * version of the studio was built with.
 */

export type PageParts = { readonly script: string; readonly styles: string };

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeText = (value: string) => value.replace(/[&<>"]/g, (character) => ESCAPES[character]!);

/** JSON that cannot close the script element it is written into. */
const scriptJson = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');

export function readPageParts(directory: string): PageParts {
  return { script: readFileSync(join(directory, 'page.js'), 'utf8'), styles: readFileSync(join(directory, 'page.css'), 'utf8') };
}

export function recipePage(title: string, { html, data }: Pick<CompositionProjection, 'html' | 'data'>, { script, styles }: PageParts): string {
  const program = [
    script,
    `for (const [id, props] of Object.entries(${scriptJson(data)})) Object.assign(document.getElementById(id), props);`,
  ].join('\n');
  // Only this exact script may run, whatever text the recipe holds.
  const hash = createHash('sha256').update(program).digest('base64');
  return `<!doctype html>
<html lang="en" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="script-src 'sha256-${hash}'; object-src 'none'; base-uri 'none'">
<title>${escapeText(title)}</title>
<style>${styles}</style>
</head>
<body>
<main>
${html}
</main>
<script type="module">${program}</script>
</body>
</html>
`;
}
