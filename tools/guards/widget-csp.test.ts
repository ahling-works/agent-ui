import { describe, it, expect, beforeAll } from 'vitest';
import { build } from 'esbuild';
import { join } from 'node:path';
import { componentCssLayerPlugin } from '../../scripts/css-layer.mts';
import { withoutZodAddresses } from '../../scripts/without-zod-addresses.mts';
import { buildWidgetHtml, WIDGET_MIME } from '../../packages/core/src/components/surface-shell/embedded/build-widget.js';
import { REPO_ROOT } from './source-scan.js';

const WIDGET_ENTRY = join(
  REPO_ROOT,
  'packages/core/src/components/surface-shell/embedded/widget-entry.ts',
);

/**
 * Bundles the real widget entry point rather than asserting over a stub —
 * a 20-character `console.log(...)` stand-in leaves all six CSP checks below
 * running against nothing real, which is a regression-detection hole: it
 * would not have caught F1 (two missing stylesheets) growing the emitted
 * document, nor F4 (an unescaped `</script>` breakout in real bundle output).
 *
 * `lit` is deliberately NOT external: the spec's default CSP is
 * `connect-src 'none'`, so the document cannot fetch it at runtime — it has
 * to ship inlined in the same bundle. Costs ~50ms; no shippable build
 * artifact or pipeline is implied by this, that remains out of scope.
 */
async function bundleWidgetEntry(): Promise<string> {
  const result = await build({
    entryPoints: [WIDGET_ENTRY],
    bundle: true,
    minify: true,
    format: 'esm',
    write: false,
    loader: { '.css': 'text' },
    // The widget document ships the same layered component CSS the packages
    // do; measuring it without the wrapper would measure a bundle nobody gets.
    plugins: [componentCssLayerPlugin(), withoutZodAddresses],
  });
  const output = result.outputFiles?.[0];
  if (!output) throw new Error(`esbuild produced no output for ${WIDGET_ENTRY}`);
  return Buffer.from(output.contents).toString('utf8');
}

let html: string;

beforeAll(async () => {
  html = buildWidgetHtml(await bundleWidgetEntry());
});

describe('MCP Apps widget document', () => {
  it('declares the profile mime type the spec requires', () => {
    expect(WIDGET_MIME).toBe('text/html;profile=mcp-app');
  });

  it('is a complete HTML5 document', () => {
    expect(html.trimStart().toLowerCase().startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('</html>');
  });

  it('declares deterministic accessible locale defaults until initialize supplies the host context', () => {
    expect(html).toContain('<html lang="en-US" dir="ltr" data-aui-time-zone="UTC">');
  });

  it('inlines its script, because connect-src is none by default', () => {
    // A real bundle, not a stub: proof it's Lit (customElements.define) and
    // the bridge (the wire method our own transport speaks), plus a length
    // floor no 20-character stand-in could pass.
    expect(html).toContain('customElements');
    expect(html).toContain('ui/notifications/initialized');
    expect(html.length).toBeGreaterThan(20_000);
    expect(html).not.toMatch(/<script[^>]+\ssrc=/i);
  });

  it('calls startWidget() from the inline bootstrap, since the entry has no module-scope side effect', () => {
    expect(html).toMatch(/startWidget\(\)\s*;?\s*<\/script>/);
  });

  // The default policy grants no font-src, so it falls through to
  // default-src 'none' and every external font is blocked.
  it('references no external resource of any kind', () => {
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/<link[^>]+href=/i);
  });

  // @font-face does not cross a shadow boundary, so it must not sit in a
  // component's static styles; the spec injects fonts at document level.
  it('declares no @font-face', () => {
    expect(html).not.toContain('@font-face');
  });

  it('carries no eval, which the default script-src does not permit', () => {
    expect(html).not.toMatch(/\beval\s*\(/);
    expect(html).not.toMatch(/new\s+Function\s*\(/);
  });
});

// F1 proof: the token cascade, the adapter, and widget-entry.ts's theme-sync
// are each individually correct and guarded, and previously did nothing
// together because no `--aui-*` token was ever declared inside the
// document and the element never carried the selector the adapter requires.
describe('MCP Apps widget document is themed', () => {
  it('declares --aui-* tokens inline, not just as literal fallbacks', () => {
    expect(html).toMatch(/--aui-surface-base\s*:\s*#060b14/);
    expect(html).toContain('--aui-color-primary');
  });

  it('carries data-host="mcp-apps" so the adapter selector matches', () => {
    expect(html).toContain('data-host="mcp-apps"');
  });

  it('maps MCP Apps host style variables onto the --aui-* namespace', () => {
    expect(html).toMatch(/\[data-host='mcp-apps'\]/);
    expect(html).toContain('--color-background-primary');
  });
});

// Plan 9's shipped-artifact assertions, held at the source of the document
// rather than only in the build script that emits it (scripts/build-widgets.mts).
describe('MCP Apps widget document survives a host that declares no charset', () => {
  it('is ASCII-only, so no byte depends on the host guessing utf-8', () => {
    const nonAscii = /[^\u0000-\u007f]/u.exec(html);
    expect(
      nonAscii,
      `non-ASCII U+${nonAscii?.[0].codePointAt(0)?.toString(16).toUpperCase()} at ${nonAscii?.index}`,
    ).toBeNull();
  });

  it('inlines the token stylesheets without their maintenance comments', () => {
    const head = html.slice(0, html.indexOf('<script'));
    expect(head).toContain('--aui-surface-base');
    expect(head).not.toContain('/*');
  });
});

describe('a built document can carry one catalog component', () => {
  it('places the element inside the shell, where the ready state reveals it', () => {
    const doc = buildWidgetHtml('const marker = 1;', undefined, { componentTagName: 'aui-stat-tile' });
    expect(doc).toContain(
      '<aui-surface-shell state="loading" brand-strength="inherit-host" data-host="mcp-apps"><aui-stat-tile></aui-stat-tile></aui-surface-shell>',
    );
  });

  it('uses the same host-styled shell when no component is named', () => {
    expect(buildWidgetHtml('const marker = 1;')).toContain(
      '<aui-surface-shell state="loading" brand-strength="inherit-host" data-host="mcp-apps"></aui-surface-shell>',
    );
  });

  it('does not nest the shell inside itself', () => {
    const doc = buildWidgetHtml('const marker = 1;', undefined, {
      componentTagName: 'aui-surface-shell',
    });
    expect((doc.match(/<aui-surface-shell/g) ?? []).length).toBe(1);
  });

  it('refuses a tag name that is not a catalog element, since the document grants unsafe-inline', () => {
    expect(() =>
      buildWidgetHtml('const marker = 1;', undefined, {
        componentTagName: 'div onload=alert(1)',
      }),
    ).toThrow(/not a valid aui custom-element tag/);
  });
});

describe('the inlined bundle cannot break out of its <script> element', () => {
  it('escapes a </script> sequence appearing inside bundled JS (F4)', () => {
    // The exact breakout payload from the finding: unescaped, this produces
    // TWO </script> tags and injects <img onerror=...> as real markup
    // outside the script block, which unsafe-inline would then execute.
    const payload = 'const s = "</script><img src=x onerror=alert(1)>";';
    const doc = buildWidgetHtml(payload);
    // Exactly one real <script>...</script> pair: the payload's </script> is
    // escaped to <\/script>, which is inert text inside the JS string and
    // does not match this pattern, so the <img> stays trapped inside it
    // rather than becoming a sibling element the browser would parse and run.
    expect((doc.match(/<script/gi) ?? []).length).toBe(1);
    expect((doc.match(/<\/script>/gi) ?? []).length).toBe(1);
    expect(doc).toContain('<\\/script>');
  });
});
