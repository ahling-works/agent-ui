# TypeScript SDK

`@ahling_dev/agent-ui-sdk` builds a surface in typed code. The compiler checks
the props, the catalog's own schemas check the values, and the result exports as
A2UI messages, HTML, Effect code or a saved recipe.

```sh
npm install @ahling_dev/agent-ui-sdk@0.14.0
```

## Build a surface

```ts
import { createAgentUi } from '@ahling_dev/agent-ui-sdk';

const ui = await createAgentUi();

const surface = ui.surface('release-1', ui.Stack({ state: 'ready', gap: '4' }, [
  ui.Badge({ label: 'Ready to ship', state: 'ready' }),
]));

console.log(surface.issues());
console.log(surface.toA2UI());
```

Every catalog entry is a function on `ui`. The first argument is its props.
Entries that accept children take them second, as a list. Falsy children are
skipped, so `ready && ui.Badge(...)` works.

To fill named slots, pass a record instead of a list:

```ts
ui.SplitShell({ state: 'ready', primaryWidth: 320 }, {
  primary: [inbox],
  secondary: [message],
});
```

Use `default` in that record for the default slot. A composition can address
eight slot names, listed as `namedSlots` in the [SDK contract](sdk-contract.md).
Where an entry does not declare its slots, all eight are accepted.

## Element ids

The top element is `root`. Every other element without an `id` gets one from its
component and position: `badge`, `badge-2`, `stat-tile`. The same tree always
gets the same ids. Pass `id` in the props for an element you will refer to later,
because generated ids can shift when the tree changes.

## Check and export

| Call | Result |
|---|---|
| `surface.issues()` | Every error and warning. Empty means ready. [Issue codes](sdk-contract.md#issue-codes) |
| `surface.toA2UI()` | `[createSurface, updateComponents]`, in the order to send them. |
| `surface.toHtml()` | Markup with an id on every element. It carries no props. |
| `surface.toData()` | The props for that markup, keyed by element id. |
| `surface.uses()` | The custom-element tags an HTML host has to register. |
| `surface.toEffect()` | Statements for an `Effect.gen` body, using `mountControlled`. |
| `surface.toJSON()` | The [composition](sdk-contract.md#the-composition-format). `ui.surface(id, json)` reads it back. |
| `surface.toRecipe(details)` | A custom recipe to save. `ui.recipes.load(document)` opens it again. |

Exports throw an `AgentUiError` when the surface has an error; its `issues` lists
them all. `toJSON()` never throws, so you can save a draft.

To show the HTML form, assign the props by id once the elements are registered:

```ts
container.innerHTML = surface.toHtml();
for (const [id, props] of Object.entries(surface.toData())) {
  Object.assign(container.querySelector(`#${id}`)!, props);
}
```

An A2UI host decides which entries it registers. One that uses
`filterA2UIEligible()` does not render entries marked `controlled-only`. Check
`ui.components.get(name)?.a2uiEligibility` when you target such a host.

## Start from a recipe

```ts
ui.recipes.search('approve a release');
const dashboard = ui.recipes.open('dashboard', 'chat-summary');
dashboard
  .update('title', { text: 'This week' })
  .append('root', [ui.Badge({ label: 'Live', state: 'ready' })])
  .remove('churn');
```

`update`, `append`, `replace` and `remove` change the surface they are called on
and return it. `ui.recipes.list()` names every recipe and its variants.

## Theme a surface

```ts
dashboard.theme = { base: 'dark', tokens: { '--aui-color-accent': '#6d28d9' } };
dashboard.page = { title: 'This week', language: 'en' };
```

`toA2UI()` sends the theme when it creates the surface, and `toRecipe(details)`
saves both. A recipe from the [visual builder](recipe-builder.md) opens with the
theme and page details it was saved with. `issues()` reports a token value that
could load something, such as `url()`. [What a theme can hold](sdk-contract.md#the-composition-format)

## Find a component

`ui.components.search(intent)` ranks entries and says why each one matched.
`ui.components.get('Badge')` returns the live entry with its Zod `props`, slots,
events and preview.

## In a browser

Only Node can read the installed catalog. Elsewhere, pass the one you loaded:

```ts
import '@ahling_dev/agent-ui-core/browser/agent-ui-elements';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import { getRecipes } from '@ahling_dev/agent-ui-core/recipes';
import { createAgentUi } from '@ahling_dev/agent-ui-sdk';

const ui = await createAgentUi({ catalog: getCatalog(), recipes: await getRecipes() });
```

Leave out `recipes` if you do not open shipped ones. `getRecipes()` needs the
whole catalog registered. Do the same in a Node server that bundles its
dependencies, or keep `@ahling_dev/agent-ui-core` external.
