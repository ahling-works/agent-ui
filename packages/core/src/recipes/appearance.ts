import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';

/** How a custom recipe looks, and what the page around it says. Both are optional and neither changes the elements. */

export const RECIPE_THEME_BASES = ['light', 'dark', 'truedark', 'system'] as const;
export type RecipeThemeBase = (typeof RECIPE_THEME_BASES)[number];

export type RecipeTheme = {
  /** The built-in theme to start from. Absent means whatever the surface around it uses. */
  readonly base?: RecipeThemeBase;
  /** `--aui-*` custom properties that differ from the base. */
  readonly tokens?: Readonly<Record<string, string>>;
};

export type RecipePage = {
  readonly title?: string;
  readonly description?: string;
  /** A language tag such as "en" or "pt-BR". */
  readonly language?: string;
  readonly direction?: 'ltr' | 'rtl';
  /** The picture shown where the page is shared. */
  readonly image?: string;
};

/** What a recipe carries besides its elements. */
export type RecipeLook = {
  readonly theme?: RecipeTheme | undefined;
  readonly page?: RecipePage | undefined;
};

const MAX_TOKENS = 200;
const MAX_TOKEN_VALUE = 400;
const TOKEN_NAME = /^--aui-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TOKEN_CHARACTERS = /^[\w\s#%.,()/*+"'-]+$/;
const LANGUAGE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
/** Functions that compute a value. Everything that can load something is left out, `url()` first. */
const TOKEN_FUNCTIONS: ReadonlySet<string> = new Set([
  'rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'color-mix', 'light-dark',
  'calc', 'min', 'max', 'clamp', 'var', 'cubic-bezier', 'steps', 'linear',
]);

/** A reference may only read this kit's own tokens. A host's variable can hold anything, a `url()` too. */
const REFERENCE = /\bvar\(\s*([^\s,)]*)/gi;

export function isRecipeTokenName(name: string): boolean {
  return TOKEN_NAME.test(name);
}

/** CSS ends a quoted string at a line break, closed or not. */
const QUOTED = /"[^"\n\r\f]*"|'[^'\n\r\f]*'/g;

/** Whether every quote and bracket closes. An open one would swallow the rest of a stylesheet. */
function isClosed(value: string): boolean {
  const unquoted = value.replace(QUOTED, '');
  let depth = 0;
  for (const character of unquoted) {
    if (character === '(') depth += 1;
    else if (character === ')') depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0 && !/["']/.test(unquoted);
}

/**
 * Whether a token may hold this value. A recipe can come from anyone, so the
 * value has to stay one declaration and must not fetch anything.
 */
export function isRecipeTokenValue(value: string): boolean {
  if (value.trim() === '' || value.length > MAX_TOKEN_VALUE || !TOKEN_CHARACTERS.test(value) || value.includes('/*')) return false;
  const functions = [...value.matchAll(/([\w-]*)\s*\(/g)].map((match) => match[1]!.toLowerCase());
  const references = [...value.matchAll(REFERENCE)].map((match) => match[1]!);
  return isClosed(value) && functions.every((name) => name === '' || TOKEN_FUNCTIONS.has(name)) && references.every(isRecipeTokenName);
}

/** Asked before any token is read, so a theme full of wrong ones is refused for its size alone, as the Python SDK does. */
const tokenCount = z.custom<Record<string, string>>(
  (tokens) => typeof tokens !== 'object' || tokens === null || Object.keys(tokens).length <= MAX_TOKENS,
  `must hold at most ${MAX_TOKENS} tokens`,
);

export const recipeThemeSchema = z.object({
  base: z.enum(RECIPE_THEME_BASES).optional(),
  tokens: tokenCount.pipe(z.record(
    z.string().refine(isRecipeTokenName, 'must be an --aui-* token name'),
    z.string().refine(isRecipeTokenValue, 'must be one plain CSS value, without url()'),
  )).optional(),
}).strict();

export const recipePageSchema = z.object({
  title: limitedText().trim().min(1).max(120).optional(),
  description: limitedText().trim().min(1).max(300).optional(),
  language: limitedText().max(35).regex(LANGUAGE, 'must be a language tag, e.g. "en" or "pt-BR"').optional(),
  direction: z.enum(['ltr', 'rtl']).optional(),
  image: limitedText().max(2000).regex(/^https:\/\/[^\s"'<>]+$/, 'must be an https address').optional(),
}).strict();

export const recipeLookSchema = z.object({ theme: recipeThemeSchema.optional(), page: recipePageSchema.optional() }).strict();
