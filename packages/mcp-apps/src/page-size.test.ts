import { afterEach, expect, it, vi } from 'vitest';
import { measurePage } from './page-size.js';

afterEach(() => document.body.replaceChildren());

it('puts back a pane that growing the page sent to its top, and leaves every other scroll alone', () => {
  const page = document.createElement('main');
  page.style.height = '100%';
  const [reset, moving] = [document.createElement('div'), document.createElement('div')];
  page.append(reset, moving);
  document.body.append(page);
  reset.scrollTop = 700;
  moving.scrollTop = 40;
  const resetTo = vi.spyOn(reset, 'scrollTo');
  const movingTo = vi.spyOn(moving, 'scrollTo');
  page.getBoundingClientRect = () => {
    expect(page.style.height).toBe('max-content');
    reset.scrollTop = 0;
    return { width: 300, height: 912.4 } as DOMRect;
  };

  expect(measurePage(page).height).toBe(913);
  expect(page.style.height).toBe('100%');
  expect(resetTo).toHaveBeenCalledExactlyOnceWith({ top: 700, left: 0, behavior: 'instant' });
  // A second call would end a smooth scroll on its way.
  expect(movingTo).not.toHaveBeenCalled();
});
