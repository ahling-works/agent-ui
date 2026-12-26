# `@ahling_dev/agent-ui-react`

Typed React components for every element in the Agent UI Kit catalog. Each one
is generated from the catalog, so its props, their descriptions and its events
are the ones the element declares. React 18.2 or later.

```sh
npm install @ahling_dev/agent-ui-react@0.14.0 react react-dom effect
```

It installs the matching `@ahling_dev/agent-ui-core` and its tokens. Keep every
`@ahling_dev` package at the same version.

```tsx
import '@ahling_dev/agent-ui-tokens/root.css';
import { useState } from 'react';
import { Kanban, StatTile, type KanbanProps } from '@ahling_dev/agent-ui-react';

export function Board({ start }: { start: KanbanProps['columns'] }) {
  const [columns, setColumns] = useState(start);
  return (
    <>
      <StatTile label="Columns" value={columns.length} />
      <Kanban
        label="Launch plan"
        columns={columns}
        onCardMove={({ detail }) => setColumns(move(columns, detail))}
      />
    </>
  );
}
```

## How a wrapper behaves

| Prop | What happens |
|---|---|
| A catalog property, such as `columns` | Assigned to the element as a JavaScript property, so arrays and objects arrive whole. Dropping the prop, or passing `undefined`, restores the element's default. |
| A catalog event, such as `onCardMove` | Listens for the element's browser event and calls the latest handler with the `CustomEvent`. Its `detail` is typed. Catalog events bubble, so when a component sits inside another of the same kind, compare `event.target` with `event.currentTarget`. |
| `className`, `style`, `id`, `slot`, `hidden`, `title`, `role`, `tabIndex`, `data-*`, `aria-*`, `children` | Forwarded to the element. Use `slot` on a child to project it into a named slot. Most elements set their own `display`, which wins over `hidden`: leave the component out, or pass `style={{ display: 'none' }}`, to hide it. |
| `ref` | The element itself. An object ref or a callback ref, with a cleanup function in React 19. |

The components are host-controlled, as they are without React: an element
reports what a person asked for and changes only when its props change.
`state` is optional here and defaults to `"ready"`.

A wrapper imports its element's module on first mount, in the browser. A
bundler therefore ships only the elements a page renders, and a server render
emits the bare tag, which upgrades after hydration. In a Next.js app, render
the wrappers from a client component. If the module cannot be imported, the
wrapper throws to the nearest error boundary.

The names are the catalog names, so `Text`, `Select` and `Dialog` shadow the
DOM globals of the same name in a file that imports them. Import the namespace
when that matters: `import * as Aui from '@ahling_dev/agent-ui-react'`.

## Wrapping an element of your own

`createComponent` is the function the generated wrappers use.

```ts
import { createComponent } from '@ahling_dev/agent-ui-react/create-component';

export const Gauge = createComponent<GaugeElement, GaugeProps>({
  tag: 'acme-gauge',
  load: () => import('./acme-gauge.js'),
  properties: ['value', 'limits'],
  events: { onLimitCrossed: 'acme-gauge-limit-crossed' },
});
```

A [working example](https://github.com/ahling-works/agent-ui/tree/main/examples/react-workboard)
builds a controlled workboard from five catalog components.

[Support](https://github.com/ahling-works/agent-ui/blob/main/SUPPORT.md) ·
[Upgrading](https://github.com/ahling-works/agent-ui/blob/main/UPGRADING.md)
