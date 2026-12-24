import { starterProps, type PartEntry } from './parts.js';

/** Real components as pictures of themselves, drawn only once they scroll into view. */

const DRAWN_WIDTH = 340;

export class Thumbnails {
  readonly #observer: IntersectionObserver;
  readonly #sizes: ResizeObserver;
  readonly #entries = new WeakMap<Element, PartEntry>();

  constructor(signal: AbortSignal) {
    this.#observer = new IntersectionObserver((changes) => {
      for (const { isIntersecting, target } of changes) if (isIntersecting) this.#draw(target as HTMLElement);
    }, { rootMargin: '120px' });
    // Each picture is scaled to its tile, whatever width the panel settles at.
    this.#sizes = new ResizeObserver((changes) => {
      for (const { target, contentRect } of changes) (target as HTMLElement).style.setProperty('--thumb-scale', String(contentRect.width / DRAWN_WIDTH));
    });
    signal.addEventListener('abort', () => { this.#observer.disconnect(); this.#sizes.disconnect(); }, { once: true });
  }

  /** Use as a Lit ref: called with the box when it appears. */
  readonly attach = (entry: PartEntry) => (box: Element | undefined): void => {
    if (!box || this.#entries.get(box) === entry) return;
    this.#entries.set(box, entry);
    box.replaceChildren();
    this.#observer.observe(box);
  };

  #draw(box: HTMLElement): void {
    this.#observer.unobserve(box);
    const entry = this.#entries.get(box);
    if (!entry) return;
    const element = document.createElement(entry.tagName);
    Object.assign(element, starterProps(entry));
    const page = document.createElement('div');
    page.className = 'thumb-page';
    page.append(element);
    box.append(page);
    this.#sizes.observe(box);
  }
}
