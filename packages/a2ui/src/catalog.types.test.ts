// @vitest-environment node
import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { defineComponent } from '@ahling_dev/agent-ui-core';
import { toA2UICatalog, toA2UICatalogDefinition } from './catalog.js';

const source = defineComponent({
  name: 'TypedA2UIProbe',
  tagName: 'aui-typed-a2ui-probe',
  description: 'Render typed cards through the A2UI adapter.',
  props: z.object({
    cards: z
      .array(
        z.object({
          id: z.string(),
          label: z.string(),
          metadata: z.record(z.string(), z.string()).optional(),
        }),
      )
      .describe('The cards to render.'),
    density: z.enum(['compact', 'comfortable']).optional().describe('The card spacing.'),
  }),
  elementProperties: [
    { name: 'cards', kind: 'json' },
    { name: 'density', kind: 'string' },
    { name: 'accent', kind: 'string' },
  ],
  events: {
    CardOpened: {
      browserName: 'aui-typed-a2ui-probe-card-opened',
      description: 'Report the opened card.',
      detail: z.object({
        id: z.string().describe('The opened card id.'),
        source: z.enum(['pointer', 'keyboard']).describe('How the card was opened.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: [],
  personalization: z.object({
    accent: z.enum(['neutral', 'brand']).describe('The person-selected card accent.'),
  }),
  states: {
    loading: { title: 'Loading cards' },
    streaming: { title: 'Receiving cards' },
    empty: { title: 'No cards yet', action: 'Add a card' },
    error: { title: 'Could not load cards', action: 'Retry' },
    offline: { title: 'Disconnected', action: 'Reconnect' },
    ready: { title: 'Cards' },
  },
  render: ({ props, dispatch }) => {
    expectTypeOf(props.accent).toEqualTypeOf<'neutral' | 'brand' | undefined>();
    const first = props.cards[0];
    if (first) dispatch?.({ id: first.id, source: 'keyboard' });
    return props.cards.map(({ id, label }) => `${id}:${label}:${props.accent}`);
  },
});

const definition = toA2UICatalogDefinition(source);
const catalog = toA2UICatalog([source] as const);

function compileTimeContract(): void {
  definition.render({
    props: {
      cards: [{ id: 'c1', label: 'One', metadata: { owner: 'Ada' } }],
      accent: 'brand',
    },
    children: () => undefined,
    dispatch: (detail) => {
      expectTypeOf(detail).toEqualTypeOf<{
        id: string;
        source: 'pointer' | 'keyboard';
      }>();
    },
  });

  catalog.TypedA2UIProbe.render({
    props: { cards: [], density: 'compact', accent: 'neutral' },
    children: () => undefined,
  });

  // @ts-expect-error -- cards is required by the inferred Zod schema.
  definition.render({ props: {}, children: () => undefined });
  definition.render({
    // @ts-expect-error -- nested card fields retain their schema types.
    props: { cards: [{ id: 1, label: 'One' }], accent: 'brand' },
    children: () => undefined,
  });
  // @ts-expect-error -- personalization fields retain their inferred schema values.
  definition.render({ props: { cards: [], accent: 'custom' }, children: () => undefined });
  catalog.TypedA2UIProbe.render({
    // @ts-expect-error -- known catalog keys retain their schema-specific props.
    props: { cards: [], density: 'spacious', accent: 'neutral' },
    children: () => undefined,
  });
}

void compileTimeContract;

describe('generic A2UI catalog typing', () => {
  it('preserves the runtime definition while forwarding typed props and details', () => {
    const details: unknown[] = [];
    expect(
      definition.render({
        props: {
          cards: [{ id: 'c1', label: 'One' }],
          density: 'comfortable',
          accent: 'brand',
        },
        children: () => undefined,
        dispatch: (detail) => details.push(detail),
      }),
    ).toEqual(['c1:One:brand']);
    expect(details).toEqual([{ id: 'c1', source: 'keyboard' }]);
    expect(definition.props).toBe(source.props);
    // This fixture opts into personalization (see its schema above), so the
    // definition now carries that field too; personalization-free entries keep
    // the base shape (pinned in catalog.test.ts).
    expect(Object.keys(definition)).toEqual([
      'props',
      'acceptsChildren',
      'personalization',
      'description',
      'render',
    ]);
    expect(Object.keys(catalog)).toEqual(['TypedA2UIProbe']);
  });
});
