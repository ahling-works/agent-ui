import { describe, expect, it } from 'vitest';
import { keptAcrossThemes, presetInUse, searchTokens, withDerived, type Preset, type TokenGroup } from './theme-tokens.js';

const groups: readonly TokenGroup[] = [
  { title: 'Text', tokens: [{ name: '--aui-text', value: '#111', kind: 'color' }, { name: '--aui-text-muted', value: 'color-mix(in srgb, var(--aui-text) 60%, transparent)', kind: 'color' }] },
  { title: 'Spacing', tokens: [{ name: '--aui-density', value: '1', kind: 'scalar' }, { name: '--aui-space-1', value: 'calc(4px * var(--aui-density))', kind: 'space' }, { name: '--aui-space-double', value: 'calc(2 * var(--aui-space-1))', kind: 'space' }] },
];
const tokens = groups.flatMap((group) => group.tokens);
const sea: Preset = { name: 'Sea', scheme: 'dark', tokens: { '--aui-text': '#eee' } };

describe('theme tokens', () => {
  it('declares what is made from a changed token again, however far down', () => {
    expect(withDerived({ '--aui-density': '1.5' }, tokens)).toEqual({
      '--aui-density': '1.5', '--aui-space-1': 'calc(4px * var(--aui-density))', '--aui-space-double': 'calc(2 * var(--aui-space-1))',
    });
    expect(withDerived({ '--aui-density': '1.5', '--aui-space-1': '9px' }, tokens)['--aui-space-1']).toBe('9px');
  });

  it('keeps sizes and drops colours when the theme changes', () => {
    expect(keptAcrossThemes({ tokens: { '--aui-text': '#123456', '--aui-density': '1.2' } }, groups)).toEqual({ '--aui-density': '1.2' });
  });

  it('knows a preset by what it sets, whatever else changed', () => {
    expect(presetInUse({ base: 'dark', tokens: { '--aui-text': '#eee', '--aui-density': '1.2' } }, [sea])).toBe(sea);
    expect(presetInUse({ base: 'dark', tokens: { '--aui-text': '#fff' } }, [sea])).toBeUndefined();
    expect(presetInUse(undefined, [sea])).toBeUndefined();
  });

  it('finds tokens by their group as well as their name', () => {
    expect(searchTokens(groups, 'spacing 1').map(({ name }) => name)).toEqual(['--aui-space-1']);
    expect(searchTokens(groups, 'muted')).toHaveLength(1);
  });
});
