import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDrag, type DragHooks } from './drag.js';

const SOURCE = { kind: 'new', component: 'Badge', label: 'Badge' } as const;

function press(root: HTMLElement, type: string, pointerId: number, x: number): void {
  root.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: 'mouse', button: 0, clientX: x, clientY: 0, bubbles: true }));
}

describe('dragging a part', () => {
  let stop: AbortController;
  beforeEach(() => { stop = new AbortController(); });
  afterEach(() => stop.abort());

  it('ends only when the pointer that started it lets go', () => {
    const root = document.createElement('div');
    root.setPointerCapture = () => {};
    const onStart = vi.fn();
    const onEnd = vi.fn();
    const hooks: DragHooks = { signal: stop.signal, sourceFor: () => SOURCE, areaAt: () => undefined, onStart, onMove: () => {}, onEnd };
    installDrag(root, hooks);

    press(root, 'pointerdown', 1, 0);
    press(root, 'pointermove', 1, 20);
    expect(onStart).toHaveBeenCalledOnce();

    for (const release of ['pointerup', 'pointercancel']) {
      press(root, 'pointerdown', 2, 90);
      press(root, 'pointermove', 2, 120);
      press(root, release, 2, 120);
    }
    expect(onStart).toHaveBeenCalledOnce();
    expect(onEnd).not.toHaveBeenCalled();

    press(root, 'pointerup', 1, 20);
    expect(onEnd).toHaveBeenCalledOnce();
  });
});
