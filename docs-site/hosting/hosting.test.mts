import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { headersFile, redirectsFile } from './rules.mts';
import worker from './worker.mjs';

const { headers } = JSON.parse(readFileSync(join(import.meta.dirname, '../headers.json'), 'utf8'));

/** Applies `_headers` the way Cloudflare does: every matching block, in order; `!` removes, a repeat appends. */
function applied(file: string, path: string) {
  const result = new Map<string, string>();
  const set = new Set<string>();
  let matches = false;
  for (const line of file.split('\n')) {
    if (line.startsWith('/')) matches = path.startsWith(line.slice(0, -1));
    else if (matches && line.startsWith('  ! ')) result.delete(line.slice(4).toLowerCase());
    else if (matches && line) {
      const [, key, value] = /^ {2}([^:]+): (.*)$/.exec(line)!;
      const name = key.toLowerCase();
      result.set(name, set.has(name) && result.has(name) ? `${result.get(name)}, ${value}` : value);
      set.add(name);
    }
  }
  return result;
}

const paths = ['/index.html', '/catalog/index.html', '/catalog/dojo/index.html', '/catalog/dojo/frames/a.html', '/catalog/assets/a.js', '/catalog/assets/chunks/a.js', '/assets/a.css'];

function checkHeaders(rules: typeof headers) {
  const file = headersFile(rules);
  for (const path of paths) {
    const expected = new Map<string, string>();
    for (const rule of rules) {
      if (!new RegExp(`^${rule.source}$`).test(path)) continue;
      for (const { key, value } of rule.headers) expected.set(key.toLowerCase(), value);
    }
    assert.deepEqual([...applied(file, path)].sort(), [...expected].sort(), path);
  }
}

test('each address gets exactly the headers its headers.json rules declare', () => checkHeaders(headers));

test('a header one group sets never leaks into a group its pattern leaves out', () => {
  checkHeaders(headers.map((rule: { source: string; headers: object[] }, index: number) =>
    ({ ...rule, headers: [...rule.headers, { key: `X-Only-${index}`, value: 'yes' }] })));
});

test('a group with no rule of its own still drops the headers it must not get', () => {
  headers.forEach((_: unknown, left: number) => checkHeaders(headers.filter((_: unknown, index: number) => index !== left)));
});

test('a header rule without a Cloudflare path stops the build', () => {
  assert.throws(() => headersFile([{ source: '/new/(.*)', headers: [] }]), /No Cloudflare path/);
});

test('folder addresses serve their index page', () => {
  assert.equal(redirectsFile(['/index.html', '/docs/index.html']), '/ /index.html 200\n/docs/ /docs/index.html 200\n/docs /docs/index.html 200\n');
});

test('a video request for part of a file gets that part, and a missing page gets a 404', async () => {
  const env = { ASSETS: { fetch: async (request: Request) => new URL(request.url).pathname === '/a.mp4' ? new Response('0123456789') : new Response(null, { status: 404 }) } };
  const part = await worker.fetch(new Request('https://docs.example/a.mp4', { headers: { Range: 'bytes=2-4' } }), env);
  assert.equal(part.status, 206);
  assert.equal(await part.text(), '234');
  assert.equal(part.headers.get('Content-Range'), 'bytes 2-4/10');
  const missing = await worker.fetch(new Request('https://docs.example/nope'), env);
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /could not be found/);
});
