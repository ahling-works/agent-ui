import { expect, it } from 'vitest';
import { Button } from '@ahling_dev/agent-ui-core/components/button';
import { Toolbar } from './toolbar.js';

function button(label: string): Button {
  const item = new Button();
  item.label = label;
  return item;
}

it('releases a slotted button when its toolbar is disconnected', async () => {
  const toolbar = new Toolbar();
  toolbar.label = 'Formatting';
  const bold = button('Bold');
  const italic = button('Italic');
  toolbar.append(bold, italic);
  document.body.append(toolbar);

  try {
    await toolbar.updateComplete;
    const slot = toolbar.shadowRoot?.querySelector('slot');
    slot?.dispatchEvent(new Event('slotchange'));
    await italic.updateComplete;
    expect(toolbar.shadowRoot?.querySelector('[role="toolbar"]')?.getAttribute('aria-label')).toBe('Formatting');
    expect(italic.shadowRoot?.querySelector('button')?.tabIndex).toBe(-1);
  } finally {
    toolbar.remove();
  }
  document.body.append(italic);
  try {
    await italic.updateComplete;
    expect(italic.shadowRoot?.querySelector('button')?.getAttribute('tabindex')).toBeNull();
  } finally {
    italic.remove();
  }
});

it('resyncs when a button recovers via a property change', async () => {
  const toolbar = new Toolbar();
  toolbar.label = 'Actions';
  const save = button('');
  toolbar.append(save);
  document.body.append(toolbar);

  try {
    await toolbar.updateComplete;
    await save.updateComplete;
    // Without a label the button draws its error state, so there is no action to give a tab stop.
    expect(save.shadowRoot?.querySelector('[part~="state-action"]')).not.toBeNull();
    expect(save.shadowRoot?.querySelector('[part~="root"]')).toBeNull();

    save.label = 'Save';
    await save.updateComplete;
    const action = save.shadowRoot?.querySelector<HTMLButtonElement>('[part~="root"]');
    expect(action?.getAttribute('aria-label')).toBe('Save');
    expect(action?.getAttribute('tabindex')).toBeNull();
  } finally {
    toolbar.remove();
  }
});
