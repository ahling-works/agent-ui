import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CompositionProjection } from '@ahling_dev/agent-ui-core/recipes';
import { themeRule, type PageDetails } from './look.js';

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

function meta(name: 'name' | 'property', key: string, value: string | undefined): string {
  return value ? `<meta ${name}="${key}" content="${escapeText(value)}">\n` : '';
}

/** What a browser tab, a search result and a shared link show. */
function headTags({ title, description, image }: PageDetails): string {
  return [
    `<title>${escapeText(title)}</title>\n`,
    meta('name', 'description', description),
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    meta('property', 'og:image', image),
  ].join('');
}

export function recipePage(details: PageDetails, { html, data }: Pick<CompositionProjection, 'html' | 'data'>, { script, styles }: PageParts): string {
  const program = [
    script,
    `for (const [id, props] of Object.entries(${scriptJson(data)})) Object.assign(document.getElementById(id), props);`,
  ].join('\n');
  // Only this exact script may run, whatever text the recipe holds.
  const hash = createHash('sha256').update(program).digest('base64');
  return `<!doctype html>
<html lang="${escapeText(details.language ?? 'en')}" dir="${details.direction ?? 'ltr'}" data-theme="${details.theme?.base ?? 'system'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="script-src 'sha256-${hash}'; object-src 'none'; base-uri 'none'">
${headTags(details)}<style>${styles}${themeRule(details.theme)}</style>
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
