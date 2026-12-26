import { describe, expect, it } from 'vitest';
import { Heading } from './heading.js';

describe('Heading', () => {
  it('renders native heading level independently of visual rank', async () => {
    const heading = new Heading();
    heading.text = 'Account activity';
    heading.headingLevel = 'h4';
    heading.rank = 'page';
    document.body.append(heading);
    try {
      await heading.updateComplete;
      expect(heading.shadowRoot?.querySelector('h4')?.textContent).toBe('Account activity');
      expect(heading.getAttribute('rank')).toBe('page');
      heading.headingLevel = 'h2';
      await heading.updateComplete;
      expect(heading.shadowRoot?.querySelector('h2')?.textContent).toBe('Account activity');
      expect(heading.getAttribute('rank')).toBe('page');
    } finally {
      heading.remove();
    }
  });

  it('uses a native h2 for an unrecognized direct HTML level', async () => {
    const heading = new Heading();
    heading.text = 'Review queue';
    heading.setAttribute('heading-level', 'div');
    heading.setAttribute('text', 'Review queue');
    document.body.append(heading);
    try {
      await heading.updateComplete;
      expect(heading.shadowRoot?.querySelector('h2')?.textContent).toBe('Review queue');
      heading.removeAttribute('text');
      await heading.updateComplete;
      expect(heading.shadowRoot?.querySelector('h2')).toBeNull();
      heading.state = 'offline';
      await heading.updateComplete;
      expect(heading.shadowRoot?.querySelector('[data-kind="offline"]')).not.toBeNull();
    } finally {
      heading.remove();
    }
  });

  it.each(['loading', 'streaming', 'empty', 'error', 'offline'] as const)('renders the %s state', async (state) => {
    const heading = new Heading();
    heading.text = 'Review queue';
    heading.state = state;
    document.body.append(heading);
    try {
      await heading.updateComplete;
      expect(heading.shadowRoot?.querySelector(`[data-kind="${state}"]`)).not.toBeNull();
      expect(Boolean(heading.shadowRoot?.querySelector('h2'))).toBe(state !== 'empty' && state !== 'error');
    } finally {
      heading.remove();
    }
  });

  it('keeps its size while loading, without letting stale words be read', async () => {
    const heading = new Heading();
    heading.text = 'Review queue';
    heading.state = 'loading';
    document.body.append(heading);
    try {
      await heading.updateComplete;
      const kept = heading.shadowRoot!.querySelector('h2')!.closest('.state-keep-content')!;
      expect([kept.getAttribute('aria-hidden'), kept.hasAttribute('inert')]).toEqual(['true', true]);
      heading.text = '';
      await heading.updateComplete;
      expect(heading.shadowRoot!.querySelector('.state-keep')).toBeNull();
      expect(heading.shadowRoot!.querySelector('[data-kind="loading"]')).not.toBeNull();
    } finally {
      heading.remove();
    }
  });
});
