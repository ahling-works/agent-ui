import type { DropTarget } from './drop-target.js';

/**
 * What follows the pointer during a drag. It moves on every frame, so it writes
 * to its own elements and leaves the rest of the builder alone.
 */
export class DragLayer {
  readonly element = document.createElement('div');
  readonly #marker = document.createElement('div');
  readonly #ghost = document.createElement('div');
  readonly #label = document.createElement('span');

  constructor() {
    const grip = document.createElement('i');
    grip.className = 'grip';
    this.element.className = 'drag-layer';
    this.#marker.className = 'drop-marker';
    this.#ghost.className = 'ghost';
    this.#ghost.append(grip, this.#label);
    this.element.append(this.#marker, this.#ghost);
    this.element.hidden = true;
  }

  start(label: string, x: number, y: number): void {
    this.#label.textContent = label;
    this.element.hidden = false;
    this.move(x, y, undefined);
  }

  move(x: number, y: number, target: DropTarget | undefined): void {
    const origin = this.element.getBoundingClientRect();
    // Near the right edge the label hangs to the left of the pointer, so it is never cut off.
    const room = origin.right - x;
    const left = room < this.#ghost.offsetWidth + 16 ? x - this.#ghost.offsetWidth - 10 : x + 10;
    this.#ghost.style.translate = `${left - origin.left}px ${y - origin.top + 10}px`;
    this.#ghost.toggleAttribute('data-nowhere', target === undefined);
    this.#marker.hidden = target === undefined;
    if (!target) return;
    const { marker, shape } = target;
    this.#marker.dataset['shape'] = shape;
    Object.assign(this.#marker.style, {
      translate: `${marker.left - origin.left}px ${marker.top - origin.top}px`,
      width: `${marker.right - marker.left}px`,
      height: `${marker.bottom - marker.top}px`,
    });
  }

  end(): void {
    this.element.hidden = true;
  }
}
