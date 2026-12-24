import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateComponent } from './new-component.js';

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe('component generator', () => {
  it('writes element, styles, test and manifest entry', () => {
    dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
    const written = generateComponent('StatTile', dir);
    expect(written).toHaveLength(3);
    expect(existsSync(join(dir, 'stat-tile', 'stat-tile.ts'))).toBe(true);
    expect(existsSync(join(dir, 'stat-tile', 'stat-tile.css'))).toBe(true);
    expect(existsSync(join(dir, 'stat-tile', 'stat-tile.test.ts'))).toBe(true);
  });

  it('scaffolds all five states so the guard passes on first run', () => {
    dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
    generateComponent('StatTile', dir);
    const src = readFileSync(join(dir, 'stat-tile', 'stat-tile.ts'), 'utf8');
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(src).toContain(`${state}:`);
    }
  });

  it('scaffolds an explicit personalization decision', () => {
    dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
    generateComponent('StatTile', dir);
    const src = readFileSync(join(dir, 'stat-tile', 'stat-tile.ts'), 'utf8');
    expect(src).toContain('personalization:');
  });

  it('declares the part it renders, which a catalog entry requires', () => {
    dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
    generateComponent('StatTile', dir);
    const src = readFileSync(join(dir, 'stat-tile', 'stat-tile.ts'), 'utf8');
    expect(src).toContain('part="root"');
    expect(src).toContain("parts: ['root']");
  });

  it('scaffolds styles that use only tokens with literal fallbacks', () => {
    dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
    generateComponent('StatTile', dir);
    const css = readFileSync(join(dir, 'stat-tile', 'stat-tile.css'), 'utf8');
    expect(css).toMatch(/var\(--aui-[a-z0-9-]+,\s*[^)]+\)/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b(?![^(]*\))/i);
  });

  // Issue #17: the template predated `tagName`/`elementProperties`/`events`/
  // `acceptsChildren` on CatalogEntry, so a raw scaffold threw inside
  // `defineComponent` — at module load, before any of its own tests could
  // run. Listed literally rather than derived: the point is that dropping any
  // ONE of them from the template shows up here, and a derived list would
  // quietly shrink with the template it was derived from.
  it.each(['tagName:', 'elementProperties:', 'events:', 'acceptsChildren:', 'personalization:'])(
    'scaffolds the required CatalogEntry field %s so defineComponent accepts it unedited',
    (field) => {
      dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
      generateComponent('StatTile', dir);
      const src = readFileSync(join(dir, 'stat-tile', 'stat-tile.ts'), 'utf8');
      expect(src).toContain(field);
    },
  );

  it('scaffolds a tagName matching the registered custom element, not the PascalCase name', () => {
    dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
    generateComponent('ToolCallCard', dir);
    const src = readFileSync(join(dir, 'tool-call-card', 'tool-call-card.ts'), 'utf8');
    expect(src).toContain("tagName: 'aui-tool-call-card'");
  });

  it('scaffolds every declared prop as an element property, which defineComponent requires', () => {
    dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
    generateComponent('StatTile', dir);
    const src = readFileSync(join(dir, 'stat-tile', 'stat-tile.ts'), 'utf8');
    expect(src).toContain("elementProperties: [{ name: 'label', kind: 'string' }]");
  });

  it('converts PascalCase to kebab-case for the tag name', () => {
    dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
    generateComponent('ToolCallCard', dir);
    const src = readFileSync(join(dir, 'tool-call-card', 'tool-call-card.ts'), 'utf8');
    expect(src).toContain("'aui-tool-call-card'");
  });

  it('refuses a non-PascalCase name rather than emitting a broken tag', () => {
    dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
    expect(() => generateComponent('stat tile', dir!)).toThrow(/PascalCase/i);
  });

  it('refuses to overwrite an existing component', () => {
    dir = mkdtempSync(join(tmpdir(), 'aui-gen-'));
    generateComponent('StatTile', dir);
    expect(() => generateComponent('StatTile', dir!)).toThrow(/already exists/i);
  });
});
