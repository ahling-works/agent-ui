/**
 * Which image URLs a catalog component may draw, and how a remote one gets the host's approval.
 *
 * A relative URL stays on the host's own origin and draws as given. An absolute URL must be `https`
 * without credentials, and draws only after the host approves it synchronously through a bubbling,
 * composed event, so a model-written layout can never make the browser fetch from a server the host
 * did not choose. Anything else (data:, javascript:, http:, credentials in the URL) never draws.
 */
const RELATIVE_IMAGE_BASE = new URL('https://aui.invalid/');
const MAX_IMAGE_URL_LENGTH = 2_048;

export type ImageSource = Readonly<{ url: string; remote: boolean }>;

/** A request to draw one remote image. The host calls `approve()` before the event returns. */
export type ImageUrlRequest = Readonly<{ id: string; url: string; approve(): void }>;

export function imageSource(raw: string): ImageSource | undefined {
  const url = raw.trim();
  if (url === '' || url.length > MAX_IMAGE_URL_LENGTH) return undefined;
  if (/^[a-z][a-z\d+.-]*:/iu.test(url)) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? { url, remote: true } : undefined;
    } catch { return undefined; }
  }
  try {
    const parsed = new URL(url, RELATIVE_IMAGE_BASE);
    return parsed.origin === RELATIVE_IMAGE_BASE.origin && !parsed.username && !parsed.password
      ? { url, remote: false }
      : undefined;
  } catch { return undefined; }
}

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
