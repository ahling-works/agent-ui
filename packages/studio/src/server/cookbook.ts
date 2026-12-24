import type { RecipeRecord } from '@ahling_dev/agent-ui-core/mcp-server';
import { withSurfaceTheme, type CompositionNode, type CompositionProjection, type RecipeTheme } from '@ahling_dev/agent-ui-core/recipes';
import { outline } from '../draft/tree.js';
import { pythonCode, typescriptCode } from './codegen.js';
import { COMMUNITY_NOTICE } from './community.js';
import type { CommunityCredit, CommunityEntry } from './library.js';
import { THEME_USE, withTheme } from './look.js';
import type { CookbookLanguage } from './tool-definitions.js';

/** The cookbook: what to reach for, how it is put together, and code that runs. */

const JOBS: Readonly<Record<string, string>> = {
  approvals: 'Ask someone to approve or choose',
  'tool-runs': 'Show what an agent is doing',
  transcripts: 'Show a conversation',
  'ai-prompt': 'Take a prompt and show the result',
  data: 'Show records and numbers',
  settings: 'Let someone change settings',
  navigation: 'Help someone find their way',
  notifications: 'Show notifications',
  onboarding: 'Walk someone through setup',
  documentation: 'Explain how something works',
};

const FENCE: Readonly<Record<CookbookLanguage, string>> = {
  typescript: 'ts', python: 'python', html: 'html', a2ui: 'json', effect: 'ts',
};

export function codeFor(
  language: CookbookLanguage,
  root: CompositionNode,
  projection: CompositionProjection,
  surfaceId: string,
  theme?: RecipeTheme,
): string {
  const { createSurface, updateComponents } = withSurfaceTheme(projection.a2ui, theme);
  switch (language) {
    case 'typescript': return typescriptCode(root, surfaceId, theme);
    case 'python': return pythonCode(root, surfaceId, theme);
    case 'html': return projection.html;
    case 'a2ui': return JSON.stringify([createSurface, updateComponents], null, 2);
    case 'effect': return withTheme(projection.effect, theme);
  }
}

function jobTitle(category: string): string {
  return JOBS[category] ?? (category === 'custom' ? 'Your own recipes' : category.replaceAll('-', ' '));
}

function communitySection(community: readonly CommunityEntry[]): readonly string[] {
  if (community.length === 0) return [];
  const entries = community.map(({ author, recipe }) => `- **${recipe.name}** by ${author}: ${recipe.summary.replace(/\s+/g, ' ')}`);
  return ['## Community', '', COMMUNITY_NOTICE, '', ...entries, ''];
}

export function cookbookIndex(recipes: readonly RecipeRecord[], community: readonly CommunityEntry[] = []): string {
  const byJob = new Map<string, RecipeRecord[]>();
  for (const recipe of recipes) {
    const job = jobTitle(recipe.category);
    byJob.set(job, [...(byJob.get(job) ?? []), recipe]);
  }
  const sections = [...byJob].sort(([left], [right]) => left.localeCompare(right)).flatMap(([job, entries]) => [
    `## ${job}`, '', ...entries.map((recipe) => `- **${recipe.name}**: ${recipe.summary}`), '',
  ]);
  return [
    '# Agent UI cookbook', '',
    'Call `cookbook` with a recipe name below for the steps and code. Pass `language` for TypeScript, Python, HTML, A2UI or Effect.', '',
    ...sections,
    ...communitySection(community),
    '## Nothing fits?', '',
    '1. Call `search_components` with the job in plain words, and read `whenToUse` on the closest hits.',
    '2. Compose a tree and run `check_composition`. It reports every problem at once.',
    '3. Call `open_recipe_builder` with that tree as `root`, so the person can adjust it by hand.',
    '4. Call `save_recipe`. The result is listed here from then on.',
  ].join('\n');
}

export type CookbookEntry = {
  readonly record: RecipeRecord;
  readonly root: CompositionNode;
  readonly projection: CompositionProjection;
  readonly theme?: RecipeTheme | undefined;
  readonly language: CookbookLanguage;
  readonly community?: CommunityCredit | undefined;
  readonly summaryOf: (tag: string) => { readonly name: string; readonly whenToUse: string } | undefined;
};

/** Markup holds neither its props nor its look, so the guide lists both. */
function besideMarkup({ data }: CompositionProjection, theme: RecipeTheme | undefined): readonly string[] {
  const listed = (label: string, value: object) => [label, '', '```json', JSON.stringify(value, null, 2), '```', ''];
  return [
    ...listed('Set these props on the matching elements:', data),
    ...(theme ? listed(`This is the recipe's look. ${THEME_USE}`, theme) : []),
  ];
}

export function cookbookGuide({ record, root, projection, theme, language, community, summaryOf }: CookbookEntry): string {
  const parts = projection.uses.flatMap((tag) => {
    const entry = summaryOf(tag);
    return entry ? [`- **${entry.name}**: ${entry.whenToUse}`] : [];
  });
  return [
    `# ${record.title}`, '', record.summary, '',
    ...(community ? [community.notice, ''] : []),
    '## When to use it', '', ...record.whenToUse.map((sentence) => `- ${sentence}`), '',
    '## How it is put together', '', '```text', outline(root), '```', '', ...parts, '',
    `## Build it (${language})`, '', `\`\`\`${FENCE[language]}`, codeFor(language, root, projection, record.name, theme), '```', '',
    ...(language === 'html' ? besideMarkup(projection, theme) : []),
    '## Make it yours', '',
    'Replace the sample data, then run `check_composition` on the result.',
    `To adjust it by hand, call \`open_recipe_builder\` with \`{ "recipe": "${record.name}" }\`.`,
    ...(record.alternatives?.length ? ['', `Also consider: ${record.alternatives.join(', ')}.`] : []),
  ].join('\n');
}
