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
