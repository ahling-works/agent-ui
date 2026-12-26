import { ProtocolError } from './types.js';

/**
 * Builds the one self-contained HTML document an MCP App is served as.
 *
 * The MCP Apps default sandbox policy blocks every network load, so the
 * view's script and stylesheet have to be inline. The document adds a
 * script-only policy of its own that authorizes exactly the bundled module by
 * hash: policies intersect, so the host's `unsafe-inline` allowance cannot
 * run a second inline script that reaches the document some other way.
 */

export type McpAppDocumentOptions = {
  /** The document title. Text, escaped here. */
  readonly title: string;
  /** The bundled view as one ES module, with every import already inlined. */
  readonly script: string;
  /** The bundled stylesheet, with fonts and images as `data:` URLs. */
  readonly style?: string;
  /**
   * Static markup for the body, written by the app's author and never built
   * from request data. Defaults to one `<div id="app">` mount point.
   */
  readonly body?: string;
  /** BCP 47 language tag for the document. Defaults to `en`. */
  readonly lang?: string;
};

const LANGUAGE_TAG = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u;
const TEXT_ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

function escapeText(value: string): string {
  return value.replace(/[&<>]/g, (character) => TEXT_ESCAPES[character] ?? character);
}

/** Writes a character as an escape. A backslash that already escaped it goes, or it would escape the new one. */
function escapeAs(script: string, character: RegExp, escape: string): string {
  return script.replace(character, (_, slashes: string) => slashes.slice(slashes.length % 2) + escape);
}

/**
 * `</script` in a string literal would close the element; escaped, it stays
 * inert text in the module. `<` is written `\x3c` before `!--` because `\!` is
 * a syntax error in a regular expression with the `u` flag. The HTML parser
 * rewrites CR and NUL before the browser hashes the text, so they are settled
 * here or the policy would refuse the module.
 */
function escapeScript(script: string): string {
  const settled = escapeAs(script.replace(/\r\n?/g, '\n'), /(\\*)\0/g, '\\x00');
  // Only the two together keep the element open. Alone, `<!--` may be code: `x<!--y`.
  const closed = /<script/i.test(settled) ? escapeAs(settled, /(\\*)<!--/g, '\\x3c!--') : settled;
  return closed.replace(/<\/script/gi, (match) => `<\\${match.slice(1)}`);
}

/** The same breakout for a stylesheet. `\3c` is a CSS escape for `<`, valid in strings and URLs. */
function escapeStyle(style: string): string {
  return style.replace(/<\/style/gi, '\\3c /style');
}

/** A comment, whole, or the start of a tag. A quote left open in a comment must not reach the markup after it. */
const TAG = /<!--(?:-?>|[^]*?(?:--!?>|$))|<[a-z][^\s/>]*/gi;
/** One attribute as the HTML parser reads it: a name, then perhaps a quoted or bare value. */
const ATTRIBUTE = /[\s/]*([^\s/>][^\s/>=]*)(\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*))?/y;

function hasInlineHandler(body: string): boolean {
  TAG.lastIndex = 0;
  for (let tag = TAG.exec(body); tag; tag = TAG.exec(body)) {
    if (tag[0].startsWith('<!')) continue;
    ATTRIBUTE.lastIndex = TAG.lastIndex;
    for (let found = ATTRIBUTE.exec(body); found; found = ATTRIBUTE.exec(body)) {
      if (found[2] !== undefined && /^on[a-z]+$/i.test(found[1]!)) return true;
      // The search for the next tag goes on after this one's attributes, so nothing is read twice.
      TAG.lastIndex = ATTRIBUTE.lastIndex;
    }
  }
  return false;
}

/** Early, readable refusals for the author. The document policy is what blocks a script. */
function assertBody(body: string): void {
  if (/<script[\s/>]/i.test(body)) {
    throw new ProtocolError('MCP App body markup cannot contain a script element; pass the code as `script`.');
  }
  if (hasInlineHandler(body)) {
    throw new ProtocolError('MCP App body markup cannot contain inline event handlers; the document policy blocks them.');
  }
}

async function sha256Base64(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  let binary = '';
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Emit the document for a `ui://` resource. Pass the result to `createUiResource({ text })`. */
export async function buildMcpAppDocument(options: McpAppDocumentOptions): Promise<string> {
  const lang = options.lang ?? 'en';
  if (!LANGUAGE_TAG.test(lang)) throw new ProtocolError('MCP App document language must be a BCP 47 tag.');
  if (options.title.trim().length === 0) throw new ProtocolError('MCP App document needs a title.');
  if (options.script.trim().length === 0) throw new ProtocolError('MCP App document needs a script.');
  const body = options.body ?? '<div id="app"></div>';
  assertBody(body);

  const script = escapeScript(options.script);
  const style = options.style === undefined ? '' : `<style>${escapeStyle(options.style)}</style>\n`;
  const hash = await sha256Base64(script);
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="script-src 'sha256-${hash}'">
<title>${escapeText(options.title)}</title>
${style}</head>
<body>
${body}
<script type="module">${script}</script>
</body>
</html>
`;
}
