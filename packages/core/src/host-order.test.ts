import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyHostOrder, readHostOrder } from './components/surface-shell/embedded/host-order.js';

type Variables = Readonly<Record<string, string>>;

const CLAUDE = (
  JSON.parse(readFileSync(join(import.meta.dirname, '../../../fixtures/mcp-apps/claude-desktop-host-context.json'), 'utf8')) as {
    initializeResult: { result: { hostContext: { styles: { variables: Variables } } } };
  }
).initializeResult.result.hostContext.styles.variables;

/** The values the MCP Apps repository's own example host sends. */
const REFERENCE_HOST: Variables = {
  '--color-background-primary': 'light-dark(#ffffff, #1a1a1a)',
  '--color-background-secondary': 'light-dark(#f5f5f5, #2d2d2d)',
  '--color-border-primary': 'light-dark(#e5e7eb, #404040)',
  '--color-border-secondary': 'light-dark(#d1d5db, #525252)',
};

describe('readHostOrder', () => {
  it('sees that Claude lifts its primary background in the dark, and rules with its primary border', () => {
    expect(readHostOrder(CLAUDE, 'dark')).toEqual({ surfaces: 'primary-lightest', lines: 'primary-strongest' });
    expect(readHostOrder(CLAUDE, 'light')).toEqual({ lines: 'primary-strongest' });
  });

  it("keeps the reference host's order in both themes", () => {
    expect(readHostOrder(REFERENCE_HOST, 'dark')).toEqual({});
    expect(readHostOrder(REFERENCE_HOST, 'light')).toEqual({});
  });

  it.each([
    ['short hex', '#333', '#222'],
    ['hex with alpha', '#333333ff', '#222222ff'],
    ['commas', 'rgb(51, 51, 51)', 'rgb(34, 34, 34)'],
    ['spaces and a slash', 'rgb(51 51 51 / 1)', 'rgb(34 34 34 / 1)'],
    ['percentages', 'rgb(20% 20% 20% / 100%)', 'rgb(13% 13% 13%)'],
  ])('reads %s', (_label, primary, secondary) => {
    const variables = { '--color-background-primary': primary, '--color-background-secondary': secondary };
    expect(readHostOrder(variables, 'dark')).toEqual({ surfaces: 'primary-lightest' });
  });

  it.each([
    ['nothing', {}],
    ['one background', { '--color-background-primary': '#333333' }],
    ['a notation it does not read', { '--color-background-primary': 'oklch(0.4 0 0)', '--color-background-secondary': 'var(--other)' }],
    ['a see-through background', { '--color-background-primary': 'rgb(255 255 255 / 5%)', '--color-background-secondary': '#222222' }],
    ['a broken color', { '--color-background-primary': 'rgb(a, b, c)', '--color-background-secondary': '#22' }],
  ])('keeps the usual order for %s', (_label, variables) => {
    expect(readHostOrder(variables as Variables, 'dark')).toEqual({});
  });
});

describe('applyHostOrder', () => {
  it('marks the surface, and clears the marks when the host changes', () => {
    const surface = document.createElement('div');
    applyHostOrder(surface, { variables: CLAUDE, theme: 'dark' });
    expect(surface.getAttribute('data-host-surfaces')).toBe('primary-lightest');
    expect(surface.getAttribute('data-host-lines')).toBe('primary-strongest');
    applyHostOrder(surface, { variables: CLAUDE, theme: 'light' });
    expect(surface.hasAttribute('data-host-surfaces')).toBe(false);
    applyHostOrder(surface, { variables: {}, theme: 'dark' });
    expect(surface.hasAttribute('data-host-lines')).toBe(false);
  });
});
