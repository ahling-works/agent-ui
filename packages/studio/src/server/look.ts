import type { RecipePage, RecipeTheme } from '@ahling_dev/agent-ui-core/recipes';

/** A recipe's theme, written the way each kind of code carries one. */

export const THEME_USE = 'Put it on the element that holds the surface: the base as data-theme, and each token as a custom property.';

/** Token values hold no quotes a style rule could end on: the recipe format only accepts one plain value. */
export function themeRule(theme: RecipeTheme | undefined): string {
  const tokens = Object.entries(theme?.tokens ?? {});
  return tokens.length === 0 ? '' : `:root { ${tokens.map(([name, value]) => `${name}: ${value};`).join(' ')} }`;
}

/** Effect code mounts elements directly, so the host applies the theme itself. */
export function withTheme(code: string, theme: RecipeTheme | undefined): string {
  if (!theme) return code;
  return `${code}\n\n/** The recipe's look. ${THEME_USE} */\nexport const theme = ${JSON.stringify(theme, null, 2)} as const;`;
}

export type PageDetails = RecipePage & { readonly title: string; readonly theme?: RecipeTheme | undefined };
