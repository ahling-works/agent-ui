import { callHostTool, type BuilderHost } from './host.js';
import type { RecipeSummary } from './sheets.js';

/** The recipes a person can open: their own first, then the ones that come with the kit and the ones other people shared. */

type Fields = Readonly<Record<string, unknown>>;

export type RecipeList = {
  readonly recipes: readonly RecipeSummary[];
  /** The folder exported files go into, as the server names it. */
  readonly project: string | undefined;
};

function records(value: unknown): readonly Fields[] {
  return Array.isArray(value) ? value.filter((item): item is Fields => typeof item === 'object' && item !== null) : [];
}

function strings(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export async function loadRecipes(host: BuilderHost, entries: readonly { readonly name: string; readonly tagName: string }[]): Promise<RecipeList | undefined> {
  const [all, saved, community] = await Promise.all(['list_recipes', 'list_saved_recipes', 'list_community_recipes'].map((tool) => callHostTool(host, tool, {})));
  if (!all?.ok) return undefined;
  const own = saved?.ok ? records(saved.value['recipes']) : [];
  const listed = records(all.value['recipes']);
  const byTag = new Map(entries.map((entry) => [entry.tagName, entry.name]));
  // The first list labels contributed text for assistants. The builder shows the author beside it instead.
  const shared = new Map((community?.ok ? records(community.value['recipes']) : []).map((recipe) => [recipe['name'], recipe]));
  const ownNames = new Set(own.map((recipe) => recipe['name']));
  const summary = (recipe: Fields): RecipeSummary => ({
    name: String(recipe['name']), title: String(recipe['title']), summary: String(recipe['summary']), saved: ownNames.has(recipe['name']), author: recipe['author'] === undefined ? undefined : String(recipe['author']),
    problems: Number(recipe['problems'] ?? 0), uses: strings(recipe['uses']).map((tag) => byTag.get(tag) ?? tag),
  });
  // A saved recipe that no longer fits the catalog is only in the second list, and still has to be found to be fixed.
  const saves = own.map((recipe) => summary({ ...listed.find(({ name }) => name === recipe['name']), ...recipe }));
  return {
    recipes: [...saves, ...listed.filter(({ name }) => !ownNames.has(name)).map((recipe) => summary({ ...recipe, ...shared.get(recipe['name']) }))],
    project: saved?.ok && typeof saved.value['project'] === 'string' ? saved.value['project'] : undefined,
  };
}
