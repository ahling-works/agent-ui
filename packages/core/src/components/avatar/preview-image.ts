export const avatarPreviewPath = './avatar-preview.png';
// The catalog opts into the embedded image without reserving the host's filename.
export const avatarPreviewReference = `${avatarPreviewPath}#aui-catalog-preview`;
export const avatarPreviewMeta = 'aui-avatar-preview';

const PNG_DATA_PREFIX = 'data:image/png;base64,';
const PNG_HEADER = '\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR';
const PNG_END = '\x00\x00\x00\x00IEND\xaeB\x60\x82';

export function embeddedAvatarPreview(document: Document): string | undefined {
  const content = document.head.querySelector<HTMLMetaElement>(`meta[name="${avatarPreviewMeta}"]`)?.content;
  if (!content?.startsWith(PNG_DATA_PREFIX)) return undefined;

  try {
    const png = atob(content.slice(PNG_DATA_PREFIX.length));
    return png.startsWith(PNG_HEADER) && png.endsWith(PNG_END) ? content : undefined;
  } catch {
    return undefined;
  }
}
