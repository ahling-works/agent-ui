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

/** A request to draw one remote image. The host calls `approve()` before the event returns. */
export type ImageUrlRequest = Readonly<{ id: string; url: string; approve(): void }>;

/**
 * The URL to draw for one image, or undefined when it may not draw. A remote URL is offered to the
 * host as `eventName` and draws only if the host approves it before the dispatch returns.
 */
export function approvedImageUrl(host: HTMLElement, eventName: string, id: string, raw: string): string | undefined {
  const source = imageSource(raw);
  if (!source) return undefined;
  if (!source.remote) return source.url;
  let approved = false;
  const detail: ImageUrlRequest = Object.freeze({ id, url: source.url, approve: () => { approved = true; } });
  host.dispatchEvent(new CustomEvent<ImageUrlRequest>(eventName, { detail, bubbles: true, composed: true }));
  return approved ? source.url : undefined;
}
