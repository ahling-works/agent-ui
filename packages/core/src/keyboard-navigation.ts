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

/**
 * For a keydown on a button or on anything around it: a held Enter or Space
 * presses the button again and again, and one long press should be one request.
 */
export function ignoreHeldPress(event: KeyboardEvent): void {
  if (!event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
  const target = event.composedPath()[0];
  if (target instanceof HTMLElement && target.matches('button, summary')) event.preventDefault();
}
