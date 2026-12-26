/** Everything scrolled away from its start, shadow trees included. */
function scrolled(root: Element | ShadowRoot): Element[] {
  const found = root instanceof Element && (root.scrollTop !== 0 || root.scrollLeft !== 0) ? [root] : [];
  if (root instanceof Element && root.shadowRoot) found.push(...scrolled(root.shadowRoot));
  for (const child of root.children) found.push(...scrolled(child));
  return found;
}

/** The size a host should give the frame: the width it already has, and the height the content wants. */
export function measurePage(page: HTMLElement): { readonly width: number; readonly height: number } {
  // A document stretched to its frame reports the frame's height back, so the frame could never shrink.
  const height = page.style.height;
  // A pane that scrolls because the page has a fixed height grows to fit for a moment, which sends it to its top.
  const places = scrolled(page).map((element) => ({ element, top: element.scrollTop, left: element.scrollLeft }));
  page.style.height = 'max-content';
  const box = page.getBoundingClientRect();
  page.style.height = height;
  for (const { element, top, left } of places) {
    // Any `scrollTo` ends a smooth scroll that is still on its way, so only what moved is put back.
    if (element.scrollTop !== top || element.scrollLeft !== left) element.scrollTo({ top, left, behavior: 'instant' });
  }
  return { width: Math.ceil(page.ownerDocument.defaultView?.innerWidth ?? box.width), height: Math.ceil(box.height) };
}
