import type { CompositionProjection, RecipePage, RecipeTheme } from '@ahling_dev/agent-ui-core/recipes';
import type { CookbookLanguage } from './tool-definitions.js';

/** A recipe's theme, written the way each kind of code carries one. */

const ABOUT = 'Put it on the element that holds the surface: the base as data-theme, and each token as a custom property.';

/** Token values hold no quotes a style rule could end on: the recipe format only accepts one plain value. */
export function themeRule(theme: RecipeTheme | undefined): string {
  const tokens = Object.entries(theme?.tokens ?? {});
  return tokens.length === 0 ? '' : `:root { ${tokens.map(([name, value]) => `${name}: ${value};`).join(' ')} }`;
}

/** Only text, so the same literal is valid TypeScript and Python. */
const literal = (theme: RecipeTheme) => JSON.stringify(theme, null, 2);

export function withTheme(code: string, language: CookbookLanguage, theme: RecipeTheme | undefined): string {
  if (!theme) return code;
  switch (language) {
    case 'typescript':
    case 'effect': return `${code}\n\n/** The recipe's look. ${ABOUT} */\nexport const theme = ${literal(theme)} as const;`;
    case 'python': return `${code}\n\n# The recipe's look. ${ABOUT}\nTHEME = ${literal(theme)}`;
    default: return code;
  }
}

/** A2UI names a surface's theme in the message that creates it. */
export function themedSurface({ createSurface, updateComponents }: CompositionProjection['a2ui'], theme: RecipeTheme | undefined): readonly unknown[] {
  if (!theme) return [createSurface, updateComponents];
  const surface = createSurface['createSurface'] as Readonly<Record<string, unknown>>;
  return [{ ...createSurface, createSurface: { ...surface, theme } }, updateComponents];
}

export type PageDetails = RecipePage & { readonly title: string; readonly theme?: RecipeTheme | undefined };
