import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, createElement, createRef, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createComponent } from './create-component.js';

class FakeMeter extends HTMLElement {
  label = 'unset';
  rows: readonly string[] = [];
}

interface FakeProps {
  readonly label?: string;
  readonly rows?: readonly string[];
  readonly onPick?: (event: CustomEvent<{ id: string }>) => void;
}

const load = vi.fn(async () => {
  if (!customElements.get('fake-meter')) customElements.define('fake-meter', FakeMeter);
});
const Meter = createComponent<FakeMeter, FakeProps>({
  tag: 'fake-meter',
  load,
  properties: ['label', 'rows'],
  events: { onPick: 'fake-meter-pick' },
});

let root: Root;
let container: HTMLElement;

async function render(element: ReactElement): Promise<FakeMeter> {
  await act(async () => root.render(element));
  return container.querySelector('fake-meter') as FakeMeter;
}

beforeAll(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

function mount(): void {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
}

describe('createComponent', () => {
  it('assigns catalog props as properties, so an array arrives whole', async () => {
    mount();
    const rows = ['a', 'b'];
    const element = await render(createElement(Meter, { label: 'Open', rows }));
    expect(element.label).toBe('Open');
    expect(element.rows).toBe(rows);
    expect(element.hasAttribute('rows')).toBe(false);
  });

  it('imports the element module once, on mount', async () => {
    mount();
    load.mockClear();
    await render(createElement(Meter, { label: 'One' }));
    await render(createElement(Meter, { label: 'Two' }));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('restores the element default when a prop is dropped', async () => {
    mount();
    const element = await render(createElement(Meter, { label: 'Open' }));
    await render(createElement(Meter, {}));
    expect(element.label).toBe('unset');
  });

  it('calls the latest handler for a catalog event and never a stale one', async () => {
    mount();
    const first = vi.fn();
    const second = vi.fn();
    const element = await render(createElement(Meter, { onPick: first }));
    await render(createElement(Meter, { onPick: second }));
    element.dispatchEvent(new CustomEvent('fake-meter-pick', { detail: { id: 'r1' } }));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(second.mock.calls[0]?.[0].detail).toEqual({ id: 'r1' });
  });

  it('forwards host attributes, children and the ref to the element', async () => {
    mount();
    const ref = createRef<FakeMeter>();
    const element = await render(
      createElement(Meter, { ref, className: 'wide', id: 'm1', slot: 'primary', 'data-row': 'r1' }, 'child text'),
    );
    expect(ref.current).toBe(element);
    expect(element.getAttribute('class')).toBe('wide');
    expect(element.id).toBe('m1');
    expect(element.getAttribute('slot')).toBe('primary');
    expect(element.getAttribute('data-row')).toBe('r1');
    expect(element.textContent).toBe('child text');
  });
});
