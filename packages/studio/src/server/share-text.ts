import { flattenComposition, type CustomRecipe } from '@ahling_dev/agent-ui-core/recipes';

/**
 * The words of a pull request that shares a recipe. The recipe's own text goes
 * in as text: it cannot mention anyone, point at an issue or become markup.
 */

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/** A break nobody sees, which stops GitHub from turning what follows into a link. */
const BREAK = '\u200b';
const REFERENCE = /@|#(?=\w)|\bGH-(?=\d)/gi;

export function pullRequestTitle(recipe: CustomRecipe): string {
  return `Add community recipe: ${oneLine(recipe.title).replace(REFERENCE, `$&${BREAK}`)}`;
}

export function plainMarkdown(text: string): string {
  return oneLine(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/[\\`*_[\]~|$]/g, '\\$&')
    // A line may not start a heading or a list.
    .replace(/^[#+=-]/, '\\$&')
    .replace(/^(\d+)([.)])/, '$1\\$2')
    // After the escapes above, so the entity is the only one GitHub decodes.
    .replace(REFERENCE, '$&&#8203;');
}

export function pullRequestBody(recipe: CustomRecipe, file: string): string {
  const components = [...new Set(flattenComposition(recipe.root).map((node) => node.component))].sort();
  return [
    `**${plainMarkdown(recipe.title)}**`, '',
    `Adds \`${file}\`.`, '',
    '### What it shows', '', plainMarkdown(recipe.summary), '',
    '### When to use it', '', ...recipe.whenToUse.map((sentence) => `- ${plainMarkdown(sentence)}`), '',
    '### Components', '', components.map(plainMarkdown).join(', '), '',
    'Shared from Agent UI Studio.',
  ].join('\n');
}
