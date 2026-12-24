/** Embedded pages are often refused the clipboard, so this falls back to copying a selection. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copySelection(text);
  }
}

function copySelection(text: string): boolean {
  const box = document.createElement('textarea');
  box.value = text;
  box.className = 'visually-hidden';
  document.body.append(box);
  box.select();
  try {
    // Deprecated, and still the only way that works without the permission.
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    box.remove();
  }
}
