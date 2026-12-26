import { describe, expect, it } from 'vitest';
import { selectEntries, skipOtherEntries } from './affected.mts';

const COMPONENTS = 'packages/core/src/components';

describe('choosing which components to draw', () => {
  it('follows a component to everything that uses it', () => {
    const { run, all, entries } = selectEntries([`${COMPONENTS}/avatar/avatar.css`]);
    expect([run, all]).toEqual([true, false]);
    expect(entries).toEqual(expect.arrayContaining(['Avatar', 'UserCard', 'MembersTable']));
    expect(entries).not.toContain('Kanban');
  });

  it('follows shared styles, and controllers through other files', () => {
    expect(selectEntries(['packages/core/src/state-styles.css']).entries.length).toBeGreaterThan(100);
    const { entries } = selectEntries(['packages/core/src/controllers/person-moved.ts']);
    expect(entries).toContain('Treemap');
    expect(entries).not.toContain('Badge');
  });

  it('counts a deleted file in a component folder as that component', () => {
    expect(selectEntries([`${COMPONENTS}/kanban/gone.css`]).entries).toEqual(['Kanban']);
  });

  it('draws the component whose picture changed', () => {
    expect(selectEntries(['tools/visual/__screenshots__/Card--dark--blend--inline--ready.png']).entries).toEqual(['Card']);
  });

  it.each([
    'packages/tokens/src/tokens.css', 'pnpm-lock.yaml', 'playwright.config.ts', 'tools/visual/page.ts',
    'tools/visual/visual.spec.ts', 'tools/visual/in-linux.mts', 'scripts/css-layer.mts',
  ])('draws everything when %s changes', (file) => {
    expect(selectEntries([file])).toMatchObject({ run: true, all: true });
  });

  it('skips the suite for files that draw nothing', () => {
    const files = ['README.md', `${COMPONENTS}/kanban/kanban.test.ts`, 'packages/tokens/src/index.test.ts', 'python/pyproject.toml'];
    expect(selectEntries(files)).toEqual({ run: false, all: false, entries: [] });
  });

  it('runs a behaviour spec that changed without drawing the catalog', () => {
    expect(selectEntries(['tools/visual/dialog-focus.spec.ts'])).toEqual({ run: true, all: false, entries: [] });
  });
});

describe('leaving out the other components', () => {
  const skipped = (entries: readonly string[], title: string) =>
    new RegExp(skipOtherEntries({ run: true, all: false, entries })!).test(`chromium visual.spec.ts ${title}`);
  const drawn = (entry: string) => `${entry} theme=dark brand=blend mode=inline state=ready matches its baseline`;

  it('keeps only the whole-catalog tests of the chosen ones', () => {
    expect(skipped(['Card', 'Menu'], drawn('Card'))).toBe(false);
    expect(skipped(['Card', 'Menu'], drawn('UserCard'))).toBe(true);
    expect(skipped(['Card'], drawn('CardList'))).toBe(true);
    expect(skipped(['Card'], 'Badge occupies the same box in every state')).toBe(true);
    expect(skipped(['Card'], 'Badge fills the visible shell slot')).toBe(true);
    expect(skipped(['Card'], 'Badge theme=light paints no boundary below 3:1')).toBe(true);
    expect(skipped([], drawn('Card'))).toBe(true);
  });

  it('always keeps the behaviour specs, and everything when all are chosen', () => {
    expect(skipped([], 'nested close restores the invoking control')).toBe(false);
    expect(skipOtherEntries({ run: true, all: true, entries: ['Card'] })).toBeUndefined();
  });
});
