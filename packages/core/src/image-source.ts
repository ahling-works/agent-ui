const RELATIVE_IMAGE_BASE = new URL('https://aui.invalid/');
const OBJECT_URL = /^blob:(?:https?:\/\/[^\s/]+|null)\/[\w-]+$/iu;

export const IMAGE_URL_LIMIT = 2_048;

/**
 * What an image address may be, as LiveFrame accepts it. A relative
 * same-origin path or a `blob:` object URL this page made draws directly. A
 * credential-free HTTPS address is `remote`: the host must approve it first.
 * Anything else is undefined and never reaches a `src`.
 */
export function imageSource(raw: string): { readonly url: string; readonly remote: boolean } | undefined {
  const url = raw.trim();
  if (url === '' || url.length > IMAGE_URL_LIMIT) return undefined;
  if (OBJECT_URL.test(url)) return { url, remote: false };
  try {
    const absolute = /^[a-z][a-z\d+.-]*:/iu.test(url);
    // Without a base, or `https:user:pw@host/a` would read as a path on it.
    const parsed = absolute ? new URL(url) : new URL(url, RELATIVE_IMAGE_BASE);
    if (parsed.username || parsed.password) return undefined;
    if (absolute) return parsed.protocol === 'https:' ? { url, remote: true } : undefined;
    return parsed.origin === RELATIVE_IMAGE_BASE.origin ? { url, remote: false } : undefined;
  } catch {
    return undefined;
  }
}
