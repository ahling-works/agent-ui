import { render } from 'lit';
import { expect, it, vi } from 'vitest';
import { Disclosure, DisclosureEntry } from './disclosure.js';

it('reports a native toggle and handles removal of its label', async () => {
  const disclosure = new Disclosure();
  disclosure.setAttribute('label', 'Try an example');
  const changed = vi.fn();
  disclosure.addEventListener('aui-disclosure-toggled', changed);
  document.body.append(disclosure);
  try {
    await disclosure.updateComplete;
    const details = disclosure.shadowRoot?.querySelector('details');
    expect(details?.querySelector('summary')?.textContent).toBe('Try an example');
    expect(details).not.toBeNull();
    if (!details) throw new Error('Missing details');
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    expect(disclosure.open).toBe(true);
    expect(changed.mock.calls[0]?.[0].detail).toEqual({ open: true });

    disclosure.removeAttribute('label');
    await disclosure.updateComplete;
    expect(details.querySelector('summary')?.textContent).toBe('Details');
    expect(details.open).toBe(true);
  } finally {
    disclosure.remove();
  }
});

it('ignores stale toggle events from a replaced details element', async () => {
  const disclosure = new Disclosure();
  disclosure.label = 'Details';
  disclosure.open = true;
  document.body.append(disclosure);
  try {
    await disclosure.updateComplete;
    const oldDetails = disclosure.shadowRoot?.querySelector('details');
    if (!oldDetails) throw new Error('Missing details');

    disclosure.open = false;
    disclosure.state = 'streaming';
    await disclosure.updateComplete;

    oldDetails.open = true;
    oldDetails.dispatchEvent(new Event('toggle'));
    expect(disclosure.open).toBe(false);
  } finally {
    disclosure.remove();
  }
});

it('dispatches only its own toggle event when Disclosures are nested', async () => {
  const outerDispatch = vi.fn();
  const innerDispatch = vi.fn();
  const container = document.createElement('div');
  document.body.append(container);
  try {
    render(
      DisclosureEntry.render({
        props: { label: 'Outer', open: true, state: 'ready' },
        children: () =>
          DisclosureEntry.render({
            props: { label: 'Inner', open: true, state: 'ready' },
            children: () => null,
            dispatch: innerDispatch,
          } as Parameters<typeof DisclosureEntry.render>[0]),
        dispatch: outerDispatch,
      } as Parameters<typeof DisclosureEntry.render>[0]),
      container,
    );
    const disclosures = container.querySelectorAll('aui-disclosure');
    const outer = disclosures[0] as Disclosure;
    const inner = disclosures[1] as Disclosure;
    await outer.updateComplete;
    await inner.updateComplete;

    const innerDetails = inner.shadowRoot?.querySelector('details');
    if (!innerDetails) throw new Error('Missing inner details');
    innerDetails.open = false;
    innerDetails.dispatchEvent(new Event('toggle'));

    expect(innerDispatch).toHaveBeenCalledWith({ open: false });
    expect(outerDispatch).not.toHaveBeenCalled();
  } finally {
    container.remove();
  }
});
