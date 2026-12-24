import { randomUUID } from 'node:crypto';
import type { JsonObject } from '@ahling_dev/agent-ui-core/mcp-server';
import type { CustomRecipe } from '@ahling_dev/agent-ui-core/recipes';
import {
  COMMUNITY_FOLDER,
  checkCommunityRecipes,
  communityFile,
  communityPath,
  recipeFileText,
  type CommunityCatalog,
  type CommunityRecipe,
} from './community.js';
import { createGitHub, runGh, type GhRunner, type GitHub } from './github.js';
import { publishPullRequest, REPOSITORY, ShareFailure, type Wait } from './share-pull-request.js';
import { pullRequestBody, pullRequestTitle } from './share-text.js';

/**
 * Shares a finished recipe with everyone, as a pull request that adds one file.
 *
 * With the GitHub CLI signed in, the studio opens the pull request itself.
 * Without it, the person gets GitHub's own page for a new file, already filled
 * in. Nothing on GitHub changes without the code a review gave, and that code
 * only fits the recipe exactly as it was reviewed. An assistant can edit the
 * same draft, so a change after the review needs a new look, not a pull request.
 *
 * Whether a person pressed the button is the app's to enforce: the tool is for
 * the app only, and the server cannot see who called it.
 */

/** Stands in for a name only the person knows. It is not a valid one, so the build refuses it if it is left in. */
export const LOGIN_PLACEHOLDER = 'YOUR_GITHUB_NAME';
const MAX_URL_CHARACTERS = 7_000;
const MAX_OPEN_REVIEWS = 20;

export type ShareResult = { readonly ok: true; readonly answer: JsonObject } | { readonly ok: false; readonly message: string };
export type RecipeSharer = (recipe: CustomRecipe, reviewCode?: string) => Promise<ShareResult>;

export type RecipeSharerOptions = {
  readonly catalog: CommunityCatalog;
  readonly community: readonly CommunityRecipe[];
  readonly run?: GhRunner | undefined;
  readonly wait?: Wait;
};

/** The GitHub name of the person signed in to the GitHub CLI, when there is one. */
async function signedInLogin(github: GitHub): Promise<string | undefined> {
  try {
    const { login } = await github<{ readonly login?: unknown }>({ path: 'user' });
    return typeof login === 'string' ? login : undefined;
  } catch {
    return undefined;
  }
}

/** Holds the recipe to the rules the build uses, beside the community recipes this version knows. */
function problemsWith(recipe: CustomRecipe, login: string | undefined, { catalog, community }: RecipeSharerOptions): readonly string[] {
  // The name of the folder is not known yet without a login, so it is not checked.
  const mine = communityFile({ author: login ?? 'octocat', recipe });
  const others = community.filter(({ author, recipe: other }) => !(author === login && other.name === recipe.name)).map(communityFile);
  return checkCommunityRecipes([mine, ...others], catalog).problems.filter(({ path }) => path === mine.path).map(({ message }) => message);
}

function browserReview(recipe: CustomRecipe): JsonObject {
  const path = communityPath(LOGIN_PLACEHOLDER, recipe.name);
  const empty = `https://github.com/${REPOSITORY}/new/main/${COMMUNITY_FOLDER}?filename=${encodeURIComponent(path)}`;
  const filled = `${empty}&value=${encodeURIComponent(recipeFileText(recipe))}`;
  const complete = filled.length <= MAX_URL_CHARACTERS;
  return { step: 'review', route: 'browser', url: complete ? filled : empty, file: `${COMMUNITY_FOLDER}/${path}`, repository: REPOSITORY, complete };
}

/** Remembers what each review showed. A code works once. */
function createReviews() {
  const open = new Map<string, string>();
  return {
    start(shown: string): string {
      const code = randomUUID();
      open.set(code, shown);
      if (open.size > MAX_OPEN_REVIEWS) open.delete(open.keys().next().value!);
      return code;
    },
    finish(code: string, shown: string): boolean {
      const reviewed = open.get(code);
      open.delete(code);
      return reviewed === shown;
    },
  };
}

export function createRecipeSharer(options: RecipeSharerOptions): RecipeSharer {
  const github = createGitHub(options.run ?? runGh);
  const sharing = new Set<string>();
  const reviews = createReviews();

  async function publish(recipe: CustomRecipe, login: string, file: string, title: string): Promise<ShareResult> {
    sharing.add(file);
    try {
      const plan = { login, name: recipe.name, file, title, text: recipeFileText(recipe), body: pullRequestBody(recipe, file) };
      return { ok: true, answer: { step: 'done', ...await publishPullRequest(github, plan, options.wait) } };
    } catch (error) {
      if (error instanceof ShareFailure) return { ok: false, message: error.message };
      throw error;
    } finally {
      sharing.delete(file);
    }
  }

  return async (recipe, reviewCode) => {
    const login = await signedInLogin(github);
    const problems = problemsWith(recipe, login, options);
    if (problems.length > 0) return { ok: false, message: `Fix this before sharing: ${problems.join(' ')}` };
    if (!login) return { ok: true, answer: browserReview(recipe) };
    const file = `${COMMUNITY_FOLDER}/${communityPath(login, recipe.name)}`;
    const title = pullRequestTitle(recipe);
    if (sharing.has(file)) return { ok: false, message: 'This recipe is already being shared. Wait for it to finish.' };
    const shown = `${file}\n${recipeFileText(recipe)}`;
    if (reviewCode !== undefined && reviews.finish(reviewCode, shown)) return publish(recipe, login, file, title);
    const changed = reviewCode === undefined ? {} : { changed: true };
    return { ok: true, answer: { step: 'review', route: 'github', login, file, repository: REPOSITORY, title, code: reviews.start(shown), ...changed } };
  };
}
