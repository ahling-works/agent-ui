/**
 * The Community page: recipes people shared, read from the `community.json` the
 * package build checked and wrote.
 *
 * Every word of a recipe comes from a contributor. It reaches the page only
 * through `esc()` or as JSON, and a preview only sets the props its component
 * declares, so a recipe cannot add markup or behavior of its own.
 */

import { readFile } from 'node:fs/promises';
import { join as joinPath } from 'node:path';
import { esc, join, jsonScript } from './html.mts';
import { externalAnchor, REPO_URL } from './repo-ref.mts';

type RecipeNode = {
  readonly component: string;
  readonly slot?: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children?: readonly RecipeNode[];
};
export type CommunityRecipe = {
  readonly author: string;
  readonly recipe: { readonly name: string; readonly title: string; readonly summary: string; readonly whenToUse: readonly string[]; readonly theme?: { readonly base?: string; readonly tokens?: Readonly<Record<string, string>> }; readonly root: RecipeNode };
};
type Component = { readonly name: string; readonly tagName: string; readonly properties: readonly { readonly name: string }[] };
/** What `client/recipe-preview.ts` builds the preview from. */
export type PreviewNode = { readonly tag: string; readonly slot?: string; readonly props: Readonly<Record<string, unknown>>; readonly children: readonly PreviewNode[] };
type TocItem = { readonly id: string; readonly text: string; readonly level: number };

export async function readCommunityRecipes(repoRoot: string): Promise<readonly CommunityRecipe[]> {
  const path = joinPath(repoRoot, 'packages/studio/dist/community.json');
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    throw new Error(`docs-site: ${path} could not be read. Run \`node ./scripts/build-packages.mts\`.`, { cause: error });
  }
}

function previewNode(node: RecipeNode, components: ReadonlyMap<string, Component>): PreviewNode {
  const component = components.get(node.component);
  if (!component) throw new Error(`docs-site: a community recipe uses "${node.component}", which is not in the catalog.`);
  const declared = new Set(component.properties.map(({ name }) => name));
  return {
    tag: component.tagName,
    ...(node.slot ? { slot: node.slot } : {}),
    props: Object.fromEntries(Object.entries(node.props).filter(([name]) => declared.has(name))),
    children: (node.children ?? []).map((child) => previewNode(child, components)),
  };
}

function componentNames({ component, children = [] }: RecipeNode): readonly string[] {
  return [component, ...children.flatMap(componentNames)];
}

/** The recipe's own theme. The package build already held every token to one plain value that loads nothing. */
function themeAttributes({ theme }: CommunityRecipe['recipe']): string {
  const tokens = Object.entries(theme?.tokens ?? {}).map(([name, value]) => `${name}: ${value};`).join(' ');
  return `${theme?.base ? ` data-theme="${esc(theme.base)}"` : ''}${tokens ? ` style="${esc(tokens)}"` : ''}`;
}

/** A picture of the recipe: the text beside it says the same, so it stays out of the tab order and the reading order. */
function preview({ recipe }: CommunityRecipe, components: ReadonlyMap<string, Component>): string {
  const names = [...new Set(componentNames(recipe.root))].sort();
  return join([
    `<div class="example" data-example data-mini data-recipe="${esc(recipe.name)}" data-compose="${esc(names.join(','))}" aria-hidden="true" inert>`,
    `<div class="example-stage" data-example-stage${themeAttributes(recipe)}></div>`,
    `<script type="application/json" data-recipe-tree>${jsonScript(previewNode(recipe.root, components))}</script>`,
    '</div>',
  ]);
}

function recipeSection(entry: CommunityRecipe, components: ReadonlyMap<string, Component>, id: string): string {
  const { author, recipe } = entry;
  return join([
    `<h2 id="${esc(id)}">${esc(recipe.title)}</h2>`,
    '<div class="prose">',
    `<p>${esc(recipe.summary)}</p>`,
    `<p>By <a href="https://github.com/${esc(author)}">${esc(author)}</a>. Recipe name: <code>${esc(recipe.name)}</code></p>`,
    '</div>',
    preview(entry, components),
    '<div class="prose">',
    '<p>When to use it:</p>',
    `<ul>${recipe.whenToUse.map((sentence) => `<li>${esc(sentence)}</li>`).join('')}</ul>`,
    '</div>',
  ]);
}

function shareSection(id: string, title: string): string {
  return join([
    `<h2 id="${id}">${title}</h2>`,
    '<div class="prose">',
    '<ol>',
    '<li>Set up Agent UI Studio in your project: <code>claude mcp add agent-ui -- npx <span class="keep-together">-y</span> @ahling_dev/agent-ui-studio@latest</code></li>',
    '<li>Ask your assistant to open the recipe builder, and make your recipe.</li>',
    '<li>Press <strong>Export</strong>, then <strong>Share with the community</strong>, and check what will be shared. The next press opens a pull request on GitHub.</li>',
    '</ol>',
    `<p>Use made-up names and numbers. ${externalAnchor(`${REPO_URL}/blob/main/community/README.md`, 'Read the rules for shared recipes')}.</p>`,
    '</div>',
  ]);
}

export function communityPage(recipes: readonly CommunityRecipe[], model: { readonly components: readonly Component[] }): { readonly body: string; readonly toc: readonly TocItem[] } {
  const components = new Map(model.components.map((component) => [component.name, component]));
  const listed = recipes.map((entry) => ({ entry, id: `recipe-${entry.recipe.name}` }));
  const share = { id: 'share-a-recipe', text: recipes.length > 0 ? 'Share a recipe' : 'Share the first recipe', level: 2 };
  return {
    body: join([
      '<div class="prose">',
      '<h1>Community recipes</h1>',
      recipes.length > 0
        ? '<p class="lede">Recipes people made in Agent UI Studio and shared with everyone. Contributors wrote the text, and the data is made up. To change one, open it by name in the recipe builder.</p>'
        : '<p class="lede">Nobody has shared a recipe yet. Recipes people make in Agent UI Studio and share are listed here.</p>',
      '</div>',
      ...listed.map(({ entry, id }) => recipeSection(entry, components, id)),
      shareSection(share.id, share.text),
    ]),
    toc: [...listed.map(({ entry, id }) => ({ id, text: entry.recipe.title, level: 2 })), share],
  };
}
