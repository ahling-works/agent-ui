import { expect, it } from 'vitest';
import { Section } from './section.js';

it('projects content and exposes a native landmark only when named', async () => {
  const section = new Section();
  const child = document.createElement('p');
  child.textContent = 'Review Operations documents';
  section.append(child);
  document.body.append(section);
  try {
    await section.updateComplete;
    const root = section.shadowRoot?.querySelector('section');
    expect(root?.hasAttribute('aria-label')).toBe(false);
    expect(root?.querySelector('slot')?.assignedElements()).toEqual([child]);
    section.label = 'Review queue';
    await section.updateComplete;
    expect(root?.getAttribute('aria-label')).toBe('Review queue');
    expect(root?.querySelector('slot')?.assignedElements()).toEqual([child]);
    section.setAttribute('label', '  Review queue  ');
    await section.updateComplete;
    expect(root?.getAttribute('aria-label')).toBe('Review queue');
    section.setAttribute('label', '   ');
    await section.updateComplete;
    expect(root?.hasAttribute('aria-label')).toBe(false);
    section.removeAttribute('label');
    await section.updateComplete;
    expect(root?.hasAttribute('aria-label')).toBe(false);
  } finally {
    section.remove();
  }
});

it.each(['loading', 'streaming', 'empty', 'error', 'offline'] as const)('renders the %s state', async (state) => {
  const section = new Section();
  section.label = 'Review queue';
  section.state = state;
  document.body.append(section);
  try {
    await section.updateComplete;
    expect(section.shadowRoot?.querySelector(`[data-kind="${state}"]`)).not.toBeNull();
    const root = section.shadowRoot?.querySelector('section');
    expect(root?.getAttribute('aria-label') ?? null).toBe(
      state === 'empty' || state === 'error' ? null : 'Review queue',
    );
  } finally {
    section.remove();
  }
});
