/** The DOM-order step represented by a horizontal arrow in the element's text direction. */
export function horizontalArrowStep(element: Element, key: string): -1 | 1 | null {
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null;

  const ltrStep = key === 'ArrowRight' ? 1 : -1;
  const declaredDirection = element.closest<HTMLElement>('[dir]')?.dir;
  const rtl =
    declaredDirection === 'rtl' ||
    (declaredDirection !== 'ltr' && getComputedStyle(element).direction === 'rtl');
  return rtl ? (ltrStep === 1 ? -1 : 1) : ltrStep;
}

/** For a button's keydown: a held Enter clicks again and again, and one press should be one request. */
export function ignoreHeldPress(event: KeyboardEvent): void {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
}
