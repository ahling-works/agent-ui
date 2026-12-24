import { isRecipeTokenValue, type RecipeTheme } from '@ahling_dev/agent-ui-core/recipes';
import { humanize } from './fields.js';

/** The design tokens as the build found them, so a new token is editable without any change here. */

export type Token = { readonly name: string; readonly value: string; readonly kind: string };
export type TokenGroup = { readonly title: string; readonly tokens: readonly Token[] };
export type Preset = { readonly name: string; readonly scheme: 'light' | 'dark'; readonly tokens: Readonly<Record<string, string>> };
export type ThemeSource = { readonly groups: readonly TokenGroup[]; readonly presets: readonly Preset[] };

export type TokenValues = Readonly<Record<string, string>>;

export const tokenLabel = (name: string): string => humanize(name.replace(/^--aui-/, ''));

export function tokensOf(theme: RecipeTheme | undefined): TokenValues {
  return theme?.tokens ?? {};
}

const mentions = (value: string, names: ReadonlySet<string>) => [...value.matchAll(/--aui-[a-z0-9-]+/g)].some(([name]) => names.has(name));

/**
 * A token made from others, such as every space from the density, was worked
 * out where it was declared: on the page around the recipe. Changing its source
 * further in has no effect until it is declared again there too.
 */
export function withDerived(changed: TokenValues, tokens: readonly Token[]): TokenValues {
  const result: Record<string, string> = { ...changed };
  let names = new Set(Object.keys(changed));
  while (names.size > 0) {
    const next = tokens.filter(({ name, value }) => !(name in result) && mentions(value, names));
    for (const { name, value } of next) result[name] = value;
    names = new Set(next.map(({ name }) => name));
  }
  return result;
}

/** Every word has to match, in the label or the token's own name. */
export function searchTokens(groups: readonly TokenGroup[], query: string): readonly Token[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return groups.flatMap(({ title, tokens }) => tokens.filter(({ name }) => {
    const text = `${name} ${tokenLabel(name)} ${title}`.toLowerCase();
    return words.every((word) => text.includes(word));
  }));
}

/** A preset stays chosen for as long as nothing it sets was changed. */
export function presetInUse(theme: RecipeTheme | undefined, presets: readonly Preset[]): Preset | undefined {
  const tokens = tokensOf(theme);
  return presets.find((preset) => preset.scheme === theme?.base && Object.entries(preset.tokens).every(([name, value]) => tokens[name] === value));
}

/** Colours belong to a theme. Sizes, spacing and fonts are kept when the theme changes. */
export function keptAcrossThemes(theme: RecipeTheme | undefined, groups: readonly TokenGroup[]): TokenValues {
  const colours = new Set(groups.flatMap(({ tokens }) => tokens.filter(({ kind }) => kind === 'color').map(({ name }) => name)));
  return Object.fromEntries(Object.entries(tokensOf(theme)).filter(([name]) => !colours.has(name)));
}

export function acceptsToken({ kind }: Token, value: string): boolean {
  return isRecipeTokenValue(value) && (kind !== 'color' || CSS.supports('color', value));
}
