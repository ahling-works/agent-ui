import { beforeAll, expect, it } from 'vitest';
import { defineRecipe, type RecipeInput } from '../../packages/core/src/recipes/define.js';
import { recipeFitSchema } from '../../packages/core/src/recipes/placement.js';
import { loadRealCatalog } from './load-real-components.js';
import { mountRecipe } from './recipe-harness.js';

beforeAll(loadRealCatalog);

const layout = {
  name: 'slot-ownership',
  title: 'Queue layout',
  summary: 'A list alongside its result.',
  group: 'application',
  category: 'data',
  states: ['ready', 'loading'],
  whenToUse: ['Show the queue next to the count.'],
} as const satisfies Omit<RecipeInput, 'uses' | 'variants'>;

it('points to a child whose named slot belongs to a different parent', () => {
  const fixture: RecipeInput = {
    ...layout,
    uses: ['aui-section', 'aui-stack'],
    variants: [{
      name: 'default',
      html: '<aui-section id="root"><aui-stack id="item" slot="secondary"></aui-stack></aui-section>',
      data: { root: { state: 'ready' }, item: { state: 'ready' } },
    }],
  };
  expect(() => defineRecipe(fixture)).toThrow(
    /child id="item" uses slot="secondary".*aui-section.*id="root".*does not declare/u,
  );
});

it('keeps both declared SplitShell slots through recipe projection and rendering', async () => {
  const recipe = defineRecipe({
    ...layout,
    uses: ['aui-heading', 'aui-split-shell'],
    variants: [{
      name: 'default',
      html: '<aui-split-shell id="root"><aui-heading id="queue" slot="primary"></aui-heading><aui-heading id="result" slot="secondary"></aui-heading></aui-split-shell>',
      data: {
        root: { primaryWidth: 268, state: 'ready' },
        queue: { text: 'Review queue', state: 'ready' },
        result: { text: 'Review details', state: 'ready' },
      },
    }],
  });
  const mounted = await mountRecipe(recipe);
  try {
    expect(mounted.errors).toEqual([]);
    const shell = mounted.container.querySelector('aui-split-shell');
    const primary = shell?.querySelector('[slot="primary"] aui-heading');
    const secondary = shell?.querySelector('[slot="secondary"] aui-heading');
    expect(primary?.shadowRoot?.querySelector('h2')?.textContent).toBe('Review queue');
    expect(secondary?.shadowRoot?.querySelector('h2')?.textContent).toBe('Review details');
  } finally {
    mounted.cleanup();
  }
});

it.each([
  { placements: [] },
  { placements: ['unknown'] },
  { placements: ['pane', 'pane'] },
  { placements: ['pane'], minWidthPx: 0 },
  { placements: ['pane'], minWidthPx: Infinity },
])('rejects invalid recipe fit metadata (%j)', (fit) => {
  expect(recipeFitSchema.safeParse(fit).success).toBe(false);
});
