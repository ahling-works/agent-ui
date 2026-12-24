import { URL } from 'node:url';

/**
 * Finds a link a community recipe may not hold.
 *
 * Contributed text is shown to people and read by assistants, so the only place
 * it may point at is a reserved example domain. Text that merely mentions a
 * word such as "data:" stays allowed. Anything a browser would follow does not.
 */

const EXAMPLE_HOST = /^(?:[a-z0-9-]+\.)*example\.(?:com|net|org)\.?$/i;
/** An example host, then whatever is left before the path starts. */
const EXAMPLE_AUTHORITY = /^(?:[a-z0-9-]+\.)*example\.(?:com|net|org)\.?(?::\d*)?(?![a-z0-9-])(.*)$/i;

const NOT_IN_SCHEME = '(?<![a-z0-9+.-])';
// A backslash stays in, because Markdown drops it: "example.com\@host" becomes "example.com@host".
const AUTHORITY = '([^\\s/?#<>]*)';

const ADDRESSES: readonly RegExp[] = [
  // Browsers read "https:host" and "https:\\host" as the same address as "https://host".
  new RegExp(`${NOT_IN_SCHEME}(?:https?|wss?|ftp):[\\\\/]*${AUTHORITY}`, 'gi'),
  new RegExp(`${NOT_IN_SCHEME}[a-z][a-z0-9+.-]+:[\\\\/]{2,}${AUTHORITY}`, 'gi'),
  // An address without a scheme, where markup or Markdown would follow it.
  new RegExp(`["'(=]\\s*[\\\\/]{2}(?=[^\\s/?#<>]*\\.)${AUTHORITY}`, 'gi'),
  /(?<![\w.@/-])(www\.[^\s/?#<>]+)/gi,
];

const UNSAFE: readonly RegExp[] = [
  new RegExp(`${NOT_IN_SCHEME}(?:javascript|vbscript):\\S+`, 'i'),
  /["'(=<]\s*(?:javascript|vbscript):.*/i,
  new RegExp(`${NOT_IN_SCHEME}data:(?:[a-z][\\w.+-]*/|[;,])\\S*`, 'i'),
  new RegExp(`${NOT_IN_SCHEME}data:\\s+[a-z][\\w.+-]*/[\\w.+-]+\\s*[;,].*`, 'i'),
  new RegExp(`${NOT_IN_SCHEME}file:[\\\\/]\\S*`, 'i'),
];

function isExample(authority: string): boolean {
  const rest = EXAMPLE_AUTHORITY.exec(authority)?.[1];
  if (rest === undefined) return false;
  // Closing punctuation may follow the host. Anything that could carry on the
  // host name, or turn what came before into a user name, may not.
  return (rest === '' || /^["'`)\]},;|!*.:\\]/.test(rest)) && !/@|\.[^\s.]/.test(rest);
}

/** Where the whole string leads when it is used as a link, read by the same rules a browser uses. */
function wholeTarget(text: string): string | undefined {
  let url: URL;
  try {
    url = new URL(text, 'https://example.com/');
  } catch {
    return undefined;
  }
  if (url.protocol === 'javascript:' || url.protocol === 'vbscript:') return text;
  // "Data: 3 rows" and "File: report.pdf" are labels.
  if (url.protocol === 'data:' || url.protocol === 'file:') return /^\s*(?:data|file):\s/i.test(text) ? undefined : text;
  return url.hostname === '' || EXAMPLE_HOST.test(url.hostname) ? undefined : text;
}

function outsideAddress(text: string): string | undefined {
  for (const pattern of ADDRESSES) {
    for (const [found, authority = ''] of text.matchAll(pattern)) {
      if (/[\p{L}\p{N}]/u.test(authority) && !isExample(authority)) return found;
    }
  }
  return undefined;
}

function unsafeAddress(text: string): string | undefined {
  for (const pattern of UNSAFE) {
    const found = pattern.exec(text);
    if (found) return found[0];
  }
  return undefined;
}

const NAMED: Readonly<Record<string, string>> = { colon: ':', sol: '/', bsol: '\\', period: '.', commat: '@', tab: '\t', newline: '\n' };

/** Markdown and HTML read "&colon;" and "&#58;" as ":", so a link written that way is still a link. */
function decoded(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(colon|sol|bsol|period|commat|tab|newline));?/gi, (whole, decimal, hex, name) => {
    if (name) return NAMED[String(name).toLowerCase()]!;
    const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

function findRefused(text: string): string | undefined {
  return unsafeAddress(text) ?? outsideAddress(text) ?? wholeTarget(text);
}

/** The first link in `text` that a community recipe may not hold. */
export function refusedLink(text: string): string | undefined {
  return findRefused(text) ?? (text.includes('&') ? findRefused(decoded(text)) : undefined);
}
