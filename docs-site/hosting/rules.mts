import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

/**
 * Turns `docs-site/headers.json` and the built folder tree into the `_headers`
 * and `_redirects` files Cloudflare reads from the site root.
 *
 * `headers.json` keeps the page groups apart with patterns such as
 * `(?!catalog/dojo/)`. Cloudflare has no such patterns: every matching rule
 * applies, from broad to narrow. Each narrower rule therefore first removes the
 * headers it replaces, and every header from a broader rule whose own pattern
 * leaves that address out.
 *
 * Run with `node docs-site/hosting/rules.mts _site`.
 */

type Header = { readonly key: string; readonly value: string };
type HeaderRule = { readonly source: string; readonly headers: readonly Header[] };

const CLOUDFLARE_PATHS = new Map([
  ['/((?!catalog/dojo/).*)', '/*'],
  ['/catalog/dojo/((?!frames/).*)', '/catalog/dojo/*'],
  ['/catalog/dojo/frames/(.*)', '/catalog/dojo/frames/*'],
  ['/catalog/assets/((?!chunks/).*)', '/catalog/assets/*'],
  ['/catalog/assets/chunks/(.*)', '/catalog/assets/chunks/*'],
  ['/assets/(.*)', '/assets/*'],
]);

export function headersFile(rules: readonly HeaderRule[]): string {
  const bySource = new Map(rules.map((rule) => [rule.source, rule.headers]));
  for (const source of bySource.keys()) {
    if (!CLOUDFLARE_PATHS.has(source)) throw new Error(`No Cloudflare path for the header rule ${source}`);
  }
  const written: { source: string; path: string; keys: string[] }[] = [];
  const blocks: string[] = [];
  for (const [source, path] of CLOUDFLARE_PATHS) {
    const headers = bySource.get(source) ?? [];
    const broader = written.filter((rule) => path.startsWith(rule.path.slice(0, -1)));
    const own = new Set(headers.map(({ key }) => key));
    const sample = path.replace('*', 'page');
    const removes = new Set(broader.flatMap((rule) =>
      new RegExp(`^${rule.source}$`).test(sample) ? rule.keys.filter((key) => own.has(key)) : rule.keys));
    const lines = [...[...removes].map((key) => `  ! ${key}`), ...headers.map(({ key, value }) => `  ${key}: ${value}`)];
    if (lines.length) blocks.push([path, ...lines].join('\n'));
    written.push({ source, path, keys: [...own] });
  }
  return `${blocks.join('\n')}\n`;
}

/** Serves each folder's `index.html` at the folder address, with or without the last slash. */
export function redirectsFile(indexes: readonly string[]): string {
  return `${indexes.flatMap((index) => {
    const folder = index.slice(0, -'index.html'.length);
    return folder === '/' ? [`/ ${index} 200`] : [`${folder} ${index} 200`, `${folder.slice(0, -1)} ${index} 200`];
  }).join('\n')}\n`;
}

function indexPages(site: string): string[] {
  return readdirSync(site, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name === 'index.html')
    .map((entry) => `/${relative(site, join(entry.parentPath, entry.name)).split(sep).join('/')}`)
    .sort();
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const site = resolve(process.argv[2] ?? '_site');
  if (!existsSync(join(site, 'index.html'))) throw new Error('Build the site first with pnpm docs:site.');
  const { headers } = JSON.parse(readFileSync(join(import.meta.dirname, '../headers.json'), 'utf8')) as { headers: HeaderRule[] };
  writeFileSync(join(site, '_headers'), headersFile(headers));
  writeFileSync(join(site, '_redirects'), redirectsFile(indexPages(site)));
}
