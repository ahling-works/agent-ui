import type { JsonObject, PromptDefinition } from '@ahling_dev/agent-ui-core/mcp-server';

/** Hosts show these as slash commands, so each is named for what the person wants. */
export const STUDIO_PROMPTS: readonly PromptDefinition[] = [
  {
    name: 'cookbook',
    title: 'Agent UI cookbook',
    description: 'Find a ready-made recipe for a job and get working code for it.',
    arguments: [
      { name: 'job', description: 'What the screen should let someone do.', required: false },
      { name: 'language', description: 'typescript, python, html, a2ui or effect.', required: false },
    ],
  },
  {
    name: 'make-recipe',
    title: 'Make a recipe',
    description: 'Describe a screen, then refine it together in the visual builder.',
    arguments: [{ name: 'idea', description: 'The screen you have in mind.', required: true }],
  },
];

function argument(args: JsonObject, name: string): string | undefined {
  const value = args[name];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function cookbookText(args: JsonObject): string {
  const job = argument(args, 'job');
  const language = argument(args, 'language') ?? 'the language this project uses';
  if (!job) return 'Call the `cookbook` tool without arguments. Show me the jobs it covers, then ask which one I want.';
  return [
    `Find an Agent UI recipe for this job: ${job}`, '',
    '1. Call `search_recipes` with the job. Compare each hit\'s `whenToUse` with the job, not only its score.',
    `2. Call \`cookbook\` with the best recipe and ${language}.`,
    '3. Adapt the sample data to this project and run `check_composition` on the result.',
    '4. If no recipe fits, say so. Then compose one from `search_components` and open it with `open_recipe_builder`.',
  ].join('\n');
}

function makeRecipeText(args: JsonObject): string {
  const idea = argument(args, 'idea') ?? 'ask me what the screen is for';
  return [
    `Make an Agent UI recipe for: ${idea}`, '',
    '1. Call `search_recipes` first. Starting from a close match beats starting from nothing.',
    '2. Otherwise call `search_components` for each part, and `get_component_schema` for the props you use.',
    '3. Compose the tree and run `check_composition` until `ready` is true.',
    '4. Call `open_recipe_builder` with the tree as `root`, or with the matching `recipe`, so I can adjust it by hand.',
    '5. When I ask for a change, call `get_recipe_draft`, then `edit_recipe_draft` with small operations. The builder on my screen updates in place.',
    '6. Call `save_recipe` only when I say it is done.',
  ].join('\n');
}

const RENDERERS: Readonly<Record<string, (args: JsonObject) => string>> = { cookbook: cookbookText, 'make-recipe': makeRecipeText };

export function renderStudioPrompt(name: string, args: JsonObject): JsonObject | undefined {
  const definition = STUDIO_PROMPTS.find((prompt) => prompt.name === name);
  const render = RENDERERS[name];
  if (!definition || !render) return undefined;
  return {
    description: definition.description,
    messages: [{ role: 'user', content: { type: 'text', text: render(args) } }],
  };
}
