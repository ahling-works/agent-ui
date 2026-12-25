# `@ahling_dev/agent-ui-sdk`

Build an Agent UI Kit surface in typed TypeScript, check it, and export it as
A2UI messages, HTML, Effect code or a saved recipe.

## Install

```sh
npm install @ahling_dev/agent-ui-sdk@0.14.0
```

It installs the matching `@ahling_dev/agent-ui-core`. Keep every `@ahling_dev`
package at the same version. Node 24, ESM only.

## Use

```ts
import { createAgentUi } from '@ahling_dev/agent-ui-sdk';

const ui = await createAgentUi();

const surface = ui.surface('release-1', ui.Stack({ state: 'ready', gap: '4' }, [
  ui.Badge({ label: 'Ready to ship', state: 'ready' }),
]));

console.log(surface.issues());
console.log(surface.toHtml());
console.log(JSON.stringify(surface.toA2UI()[1]));

const dashboard = ui.recipes.open('dashboard', 'chat-summary').update('title', { text: 'This week' });
console.log(dashboard.get('title')?.props);
```

It prints:

```text
[]
<aui-stack id="root">
  <aui-badge id="badge"></aui-badge>
</aui-stack>
{"version":"v0.9","updateComponents":{"surfaceId":"release-1","components":[{"id":"root","component":"Stack","state":"ready","gap":"4","children":["badge"]},{"id":"badge","component":"Badge","label":"Ready to ship","state":"ready"}]}}
{
  text: 'This week',
  headingLevel: 'h2',
  rank: 'subsection',
  state: 'ready'
}
```

Each catalog entry is a typed function on `ui`. A misspelled prop, a value
outside an enum, a missing required prop, or children on an entry that takes
none is a compile error.

In a browser, pass the catalog you loaded:

```ts
import '@ahling_dev/agent-ui-core/browser/agent-ui-elements';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import { getRecipes } from '@ahling_dev/agent-ui-core/recipes';
import { createAgentUi } from '@ahling_dev/agent-ui-sdk';

const ui = await createAgentUi({ catalog: getCatalog(), recipes: await getRecipes() });
```

The SDK makes no network requests and writes no files.

[Full guide](https://github.com/ahling-works/agent-ui/blob/main/docs/agents/typescript-sdk.md) ·
[Support](https://github.com/ahling-works/agent-ui/blob/main/SUPPORT.md) ·
[Upgrading](https://github.com/ahling-works/agent-ui/blob/main/UPGRADING.md)
