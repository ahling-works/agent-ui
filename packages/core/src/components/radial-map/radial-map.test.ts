import { afterEach, describe, expect, it, vi } from 'vitest';
import { type RadialMap } from './radial-map.js';

async function mount<T extends HTMLElement>(tag: string, props: Partial<T>): Promise<T> {
  const element = Object.assign(document.createElement(tag), { state: 'ready' }, props) as unknown as T & { updateComplete: Promise<boolean> };
  document.body.append(element);
  await element.updateComplete;
  return element;
}
const settle = (element: HTMLElement) => (element as unknown as { updateComplete: Promise<boolean> }).updateComplete;
const kind = (element: HTMLElement) => (element as unknown as { stateKind: string }).stateKind;

afterEach(() => { document.body.replaceChildren(); });

const points = [{ id: 'a', label: 'First', angle: 0 }, { id: 'b', label: 'Second', angle: 90, size: 3 }];

describe('RadialMap', () => {
  it('places zero at the start angle and turns the chosen way', async () => {
    const clockwise = await mount<RadialMap>('aui-radial-map', { points, startAngle: 270 });
    const counter = await mount<RadialMap>('aui-radial-map', { points, startAngle: 270, direction: 'counterclockwise' });
    const top = (el: HTMLElement) => parseFloat((el.shadowRoot!.querySelectorAll<HTMLElement>('.point')[1]!).style.top);
    expect(top(clockwise)).toBeCloseTo(17.8, 0);
    expect(top(counter)).toBeCloseTo(82.2, 0);
  });

  it('steps crowded neighbours inward so their targets never overlap', async () => {
    const crowd = [{ id: 'a', label: 'A', angle: 0 }, { id: 'b', label: 'B', angle: 4 }, { id: 'c', label: 'C', angle: 180 }];
    const map = await mount<RadialMap>('aui-radial-map', { points: crowd });
    const tops = [...map.shadowRoot!.querySelectorAll<HTMLElement>('.point')].map((point) => Math.round(parseFloat(point.style.top)));
    expect(tops).toEqual([18, 28, 82]);
  });

  it('reports a press without selecting anything itself', async () => {
    const map = await mount<RadialMap>('aui-radial-map', { points, selectable: true });
    const heard = vi.fn();
    map.addEventListener('aui-radial-map-selected', (event) => heard((event as CustomEvent).detail));
    map.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.point')[1]!.click();
    await settle(map);
    expect(heard).toHaveBeenCalledWith({ id: 'b' });
    expect(map.shadowRoot!.querySelector('[aria-checked="true"]')).toBeNull();
  });

  it('carries chosen artwork to the middle and marks where it belongs', async () => {
    const art = [{ id: 'a', label: 'First', angle: 90, imageSrc: '/a.webp' }];
    const map = await mount<RadialMap>('aui-radial-map', { points: art });
    const at = () => map.shadowRoot!.querySelector<HTMLElement>('.point')!.style.left;
    expect(parseFloat(at())).toBeGreaterThan(85);
    expect(map.shadowRoot!.querySelector('.seat')).toBeNull();
    map.selected = 'a';
    await settle(map);
    expect(at()).toBe('50.00%');
    expect(parseFloat(map.shadowRoot!.querySelector<HTMLElement>('.seat')!.style.left)).toBeGreaterThan(90);
  });

  it('refuses unsafe artwork', async () => {
    const points = [{ id: 'a', label: 'A', angle: 0, imageSrc: 'javascript:alert(1)' }];
    expect(kind(await mount<RadialMap>('aui-radial-map', { points }))).toBe('error');
  });

  it('keeps one tab stop and moves with the arrows, wrapping round', async () => {
    const map = await mount<RadialMap>('aui-radial-map', { points, selectable: true, selected: 'b' });
    const heard = vi.fn();
    map.addEventListener('aui-radial-map-selected', (event) => heard((event as CustomEvent).detail));
    const buttons = [...map.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.point')];
    expect(buttons.map((button) => button.tabIndex)).toEqual([-1, 0]);
    buttons[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(heard).toHaveBeenCalledWith({ id: 'a' });
  });

  it.each([
    [{ points: [{ id: 'a', label: 'A', angle: 400 }] }, 'error'],
    [{ points: [points[0]!, points[0]!] }, 'error'],
    [{ points, highlight: { from: 90, to: 30 } }, 'error'],
    [{ points: [] }, 'empty'],
    [{ points: [], highlight: { from: 0, to: 30 } }, 'ready'],
  ])('is honest about %j', async (props, expected) => {
    expect(kind(await mount<RadialMap>('aui-radial-map', props as Partial<RadialMap>))).toBe(expected);
  });
});
