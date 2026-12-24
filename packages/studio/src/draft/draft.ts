import type { CompositionNode, RecipePage, RecipeTheme } from '@ahling_dev/agent-ui-core/recipes';

/**
 * A recipe while someone is still working on it. It has the fields of a saved
 * recipe, but any of the text may be blank and the tree may still have errors.
 * Saving is where both have to be right.
 */
export type RecipeDetails = {
  readonly name: string;
  readonly title: string;
  readonly summary: string;
  readonly category: string;
  readonly whenToUse: readonly string[];
};

export type RecipeDraft = RecipeDetails & {
  readonly theme?: RecipeTheme;
  readonly page?: RecipePage;
  readonly root: CompositionNode;
};

/** The recipe format's limit. */
const MAX_NAME = 64;

export function fitName(name: string): string {
  return name.slice(0, MAX_NAME).replace(/-+$/, '');
}

/** "Storage request!" is saved as storage-request.recipe.json. */
export function fileName(title: string): string {
  return fitName(title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, ''));
}

/** A recipe is saved under its name, so one that has a title but no name yet gets it from the title. */
export function named(draft: RecipeDraft): RecipeDraft {
  return draft.name ? draft : { ...draft, name: fileName(draft.title) };
}

export const EMPTY_DRAFT: RecipeDraft = {
  name: '',
  title: '',
  summary: '',
  category: 'custom',
  whenToUse: [],
  root: { id: 'root', component: 'Stack', props: { state: 'ready', direction: 'column', gap: '4' }, children: [] },
};
