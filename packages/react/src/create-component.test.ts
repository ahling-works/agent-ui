import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Component, Suspense, act, createElement, createRef, startTransition, type ReactElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { createRoot, type Root } from 'react-dom/client';
import { createComponent } from './create-component.js';

class FakeMeter extends HTMLElement {
  label = 'unset';
  rows: readonly string[] = [];
}

interface FakeProps {
  readonly label?: string | undefined;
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

  it('treats undefined as a prop that was not passed', async () => {
    mount();
    const element = await render(createElement(Meter, { label: undefined }));
    expect(element.label).toBe('unset');
    await render(createElement(Meter, { label: 'Open' }));
    await render(createElement(Meter, { label: undefined }));
    expect(element.label).toBe('unset');
  });

  it('leaves no native attribute behind when a prop is assigned before the element is defined', async () => {
    mount();
    let ready = (): void => undefined;
    const loaded = new Promise<void>((resolve) => {
      ready = resolve;
    });
    class LateCard extends HTMLElement {
      #title = '';
      override get title(): string {
        return this.#title;
      }
      override set title(value: string) {
        this.#title = value;
      }
    }
    const Card = createComponent<LateCard, { readonly title: string }>({
      tag: 'late-card', load: () => loaded, properties: ['title'], events: {},
    });
    await act(async () => root.render(createElement(Card, { title: 'First' })));
    customElements.define('late-card', LateCard);
    await act(async () => ready());
    const card = container.querySelector('late-card') as LateCard;
    expect(card.title).toBe('First');
    expect(card.hasAttribute('title')).toBe(false);
  });

  it('removes a dropped host attribute instead of writing "undefined"', async () => {
    mount();
    const element = await render(createElement(Meter, { id: 'm1', slot: 'primary', title: 'Tip', tabIndex: 0, hidden: true, role: 'group' }));
    expect(element.getAttribute('tabindex')).toBe('0');
    expect(element.getAttribute('hidden')).toBe('');
    await render(createElement(Meter, { id: undefined, hidden: false }));
    expect(element.getAttributeNames()).toEqual([]);
    await render(createElement(Meter, { id: 'm2' }));
    expect(element.id).toBe('m2');
  });

  it('renders host attributes on the server, and no hidden attribute for false', () => {
    expect(renderToString(createElement(Meter, { id: 'm1', hidden: false }))).toBe('<fake-meter id="m1"></fake-meter>');
    expect(renderToString(createElement(Meter, { hidden: true }))).toContain('hidden');
  });

  it('keeps a stable callback ref attached across renders and runs its cleanup once', async () => {
    mount();
    const log: string[] = [];
    const ref = (element: FakeMeter | null) => {
      log.push(element ? 'set' : 'null');
      return () => {
        log.push('cleanup');
      };
    };
    await render(createElement(Meter, { ref, label: 'One' }));
    await render(createElement(Meter, { ref, label: 'Two' }));
    expect(log).toEqual(['set']);
    await act(async () => root.render(null));
    expect(log).toEqual(['set', 'cleanup']);
  });

  it('keeps the committed handler while a newer render is suspended', async () => {
    mount();
    const committed = vi.fn();
    const pending = vi.fn();
    const never = new Promise<void>(() => undefined);
    const Blocker = ({ blocked }: { readonly blocked: boolean }): ReactNode => {
      if (blocked) throw never;
      return null;
    };
    const view = (onPick: () => void, blocked: boolean) =>
      createElement(Suspense, { fallback: null }, createElement(Meter, { onPick }), createElement(Blocker, { blocked }));
    const element = await render(view(committed, false));
    await act(async () => startTransition(() => root.render(view(pending, true))));
    element.dispatchEvent(new CustomEvent('fake-meter-pick'));
    expect(committed).toHaveBeenCalledTimes(1);
    expect(pending).not.toHaveBeenCalled();
  });

  it('throws a failed module import to the nearest error boundary', async () => {
    mount();
    const silenced = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    class Boundary extends Component<{ readonly children?: ReactNode }, { readonly message: string }> {
      override state = { message: '' };
      static getDerivedStateFromError(error: Error) {
        return { message: error.message };
      }
      override render(): ReactNode {
        return this.state.message || this.props.children;
      }
    }
    const Broken = createComponent<HTMLElement, object>({
      tag: 'broken-element', load: () => Promise.reject(new Error('chunk 404')), properties: [], events: {},
    });
    await act(async () => root.render(createElement(Boundary, null, createElement(Broken))));
    expect(container.textContent).toBe('chunk 404');
    silenced.mockRestore();
  });
});
