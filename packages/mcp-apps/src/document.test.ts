import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildMcpAppDocument } from './document.js';
import { createUiResource } from './server.js';

describe('buildMcpAppDocument', () => {
  it('authorizes exactly the inlined module by hash', async () => {
    const html = await buildMcpAppDocument({ title: 'Inbox', script: 'console.log("ready")' });
    const script = /<script type="module">([\s\S]*)<\/script>/.exec(html)?.[1];
    const hash = createHash('sha256').update(script ?? '').digest('base64');

    expect(script).toBe('console.log("ready")');
    expect(html).toContain(`content="script-src 'sha256-${hash}'"`);
    expect(html.startsWith('<!doctype html>')).toBe(true);
  });

  it('is accepted as a ui:// resource', async () => {
    const text = await buildMcpAppDocument({ title: 'Inbox', script: 'void 0', style: 'body{margin:0}' });

    expect(() => createUiResource({ uri: 'ui://fleet/inbox.html', name: 'Inbox', text })).not.toThrow();
  });

  it('keeps a script terminator inside the module as text', async () => {
    const html = await buildMcpAppDocument({ title: 'Inbox', script: 'const s = "</script><img src=x>";' });

    expect(html.match(/<\/script/gi)).toHaveLength(1);
    expect(html).toContain('"<\\/script><img src=x>"');
  });

  it('hashes the text the browser will see after the parser settles line endings and NUL', async () => {
    const html = await buildMcpAppDocument({ title: 'Inbox', script: 'const nul = "\0";\r\nvoid nul;\r' });
    const script = /<script type="module">([\s\S]*)<\/script>/.exec(html)?.[1] ?? '';

    expect(script).toBe('const nul = "\\x00";\nvoid nul;\n');
    expect(html).toContain(createHash('sha256').update(script).digest('base64'));
  });

  it('keeps an HTML comment opener valid in a unicode regular expression', async () => {
    const html = await buildMcpAppDocument({ title: 'Inbox', script: 'globalThis.pattern = /^<!--x-->/u; // <script' });
    const source = /globalThis\.pattern = \/(.*)\/u;/.exec(html)?.[1] ?? '';

    expect(html).not.toContain('<!--');
    expect(new RegExp(source, 'u').test('<!--x-->')).toBe(true);
  });

  it('keeps what an already escaped comment opener or NUL means', async () => {
    const program = 'globalThis.out = ["a<!-- b -->c".replace(/\\<!--[^]*?-->/g, ""), "\\\\<!--", "\\\0"]; // <script';
    const html = await buildMcpAppDocument({ title: 'Inbox', script: program });
    const script = /<script type="module">([\s\S]*)<\/script>/.exec(html)?.[1] ?? '';
    const run = new Function('globalThis', script) as (scope: { out?: unknown }) => void;
    const scope: { out?: unknown } = {};
    run(scope);

    expect(html).not.toContain('<!--');
    expect(scope.out).toEqual(['ac', '\\<!--', '\0']);
  });

  it('refuses an inline handler after a quoted value that contains a bracket', async () => {
    for (const body of ['<img alt="a > b" onerror="x()">', '<svg/onload=x()>', '<img src="x"onerror=x()>', "<p title=it's onclick=x()>", '<!-- <a title="x> --><b onclick="go()">', '<!--><b onclick=x()>-->']) {
      await expect(buildMcpAppDocument({ title: 'Inbox', script: 'void 0', body })).rejects.toThrow('inline event handlers');
    }
  });

  it('leaves a comment opener that is code alone', async () => {
    const html = await buildMcpAppDocument({ title: 'Inbox', script: 'let y = 1; globalThis.less = 0<!--y;' });
    expect(html).toContain('0<!--y');
  });

  it('reads long markup once, whatever is left open in it', async () => {
    const started = performance.now();
    for (const body of ['<a '.repeat(40_000), `<div data-x="${'<a '.repeat(40_000)}"></div>`, '<a x="'.repeat(20_000), '<!--'.repeat(40_000)]) {
      await buildMcpAppDocument({ title: 'Inbox', script: 'void 0', body });
    }
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('accepts body text that only looks like an inline handler', async () => {
    await expect(buildMcpAppDocument({ title: 'Inbox', script: 'void 0', body: '<a href=/x/online=1 title=" on=1">x</a>' })).resolves.toContain('online');
    await expect(
      buildMcpAppDocument({ title: 'Inbox', script: 'void 0', body: '<p>Set only = true</p>' }),
    ).resolves.toContain('Set only = true');
  });

  it('keeps a style terminator inside the stylesheet', async () => {
    const html = await buildMcpAppDocument({
      title: 'Inbox',
      script: 'void 0',
      style: 'a::after{content:"</style><script>alert(1)</script>"}',
    });

    expect(html.match(/<\/style/gi)).toHaveLength(1);
    expect(html.match(/<script/gi)).toHaveLength(2);
    expect(html.match(/<\/script/gi)).toHaveLength(2);
  });

  it('escapes the title', async () => {
    const html = await buildMcpAppDocument({ title: 'A <b> & C', script: 'void 0' });

    expect(html).toContain('<title>A &lt;b&gt; &amp; C</title>');
  });

  it('places authored body markup before the module', async () => {
    const html = await buildMcpAppDocument({ title: 'Inbox', script: 'void 0', body: '<main id="inbox"></main>' });

    expect(html.indexOf('<main id="inbox">')).toBeLessThan(html.indexOf('<script type="module">'));
    expect(html).not.toContain('<div id="app">');
  });

  it.each([
    ['a script element', '<script>alert(1)</script>'],
    ['an inline handler', '<main onclick="go()"></main>'],
  ])('refuses body markup with %s', async (_label, body) => {
    await expect(buildMcpAppDocument({ title: 'Inbox', script: 'void 0', body })).rejects.toThrow(/body markup/);
  });

  it.each([
    ['a language that is not a tag', { title: 'Inbox', script: 'void 0', lang: 'en" onload="x' }],
    ['an empty title', { title: ' ', script: 'void 0' }],
    ['an empty script', { title: 'Inbox', script: '' }],
  ])('refuses %s', async (_label, options) => {
    await expect(buildMcpAppDocument(options)).rejects.toThrow();
  });
});
