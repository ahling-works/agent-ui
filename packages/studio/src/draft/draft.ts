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

const MAX_NAME = 64;

/** Cuts a kebab-case name to the length the recipe format takes. */
export function fitName(name: string): string {
  return name.slice(0, MAX_NAME).replace(/-+$/, '');
}

export const EMPTY_DRAFT: RecipeDraft = {
  name: '',
  title: '',
  summary: '',
  category: 'custom',
  whenToUse: [],
  root: { id: 'root', component: 'Stack', props: { state: 'ready', direction: 'column', gap: '4' }, children: [] },
};
