import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { A2UIComponentDefinition } from './catalog.js';
import { createA2UIRuntime, type A2UIComponentCatalog } from './runtime.js';

const createKey = ['create', 'Surface'].join('');
const nodesKey = ['update', 'Components'].join('');
const deleteKey = ['delete', 'Surface'].join('');
const catalogKey = ['catalog', 'Id'].join('');
const v1Id = 'aui://test-agent-ui/v1';
const v2Id = 'aui://test-agent-ui/v2';

function definition(
  version: string,
  props: A2UIComponentDefinition['props'],
  personalization?: A2UIComponentDefinition['props'],
): A2UIComponentDefinition {
  return {
    props,
    acceptsChildren: false,
    ...(personalization === undefined ? {} : { personalization }),
    description: `${version} test component.`,
    render: ({ props: resolvedProps, context }) => ({
      version,
      props: resolvedProps,
      personalization: context?.personalization,
    }),
  };
}

function create(surfaceId: string, catalogId: string) {
  return {
    version: 'v0.9',
    [createKey]: { surfaceId, [catalogKey]: catalogId },
  };
}

function nodes(surfaceId: string, components: readonly Record<string, unknown>[]) {
  return {
    version: 'v0.9',
    [nodesKey]: { surfaceId, components },
  };
}

describe('A2UI versioned catalog registry', () => {
  it('keeps v1 and v2 component semantics isolated while both versions are live', () => {
    const v1: Record<string, A2UIComponentDefinition> = {
      Message: definition('v1', z.object({ text: z.string() })),
    };
    const v2: Record<string, A2UIComponentDefinition> = {
      Message: definition('v2', z.object({ content: z.string() })),
    };
    const runtime = createA2UIRuntime({
      catalogs: { [v1Id]: v1, [v2Id]: v2 },
      catalogId: v2Id,
    });

    // The runtime owns immutable map and definition snapshots after construction.
    v1.Message = definition('mutated', z.object({ content: z.string() }));

    expect(runtime.apply(create('legacy', v1Id)).ok).toBe(true);
    expect(runtime.apply(nodes('legacy', [{ id: 'root', component: 'Message', text: 'Legacy' }])).ok).toBe(true);
    expect(runtime.apply(create('current', v2Id)).ok).toBe(true);
    expect(runtime.apply(nodes('current', [{ id: 'root', component: 'Message', content: 'Current' }])).ok).toBe(true);

    expect(runtime.renderSurface('legacy')).toEqual({
      version: 'v1',
      props: { text: 'Legacy' },
      personalization: {},
    });
    expect(runtime.renderSurface('current')).toEqual({
      version: 'v2',
      props: { content: 'Current' },
      personalization: {},
    });
  });

  it('migrates new surfaces to v2 without changing retained v1 surfaces', () => {
    const runtime = createA2UIRuntime({
      catalogs: {
        [v1Id]: { Message: definition('v1', z.object({ text: z.string() })) },
        [v2Id]: { Message: definition('v2', z.object({ content: z.string() })) },
      },
      catalogId: v2Id,
    });
    runtime.apply(create('before-migration', v1Id));
    runtime.apply(nodes('before-migration', [{ id: 'root', component: 'Message', text: 'Before' }]));
    runtime.apply(create('after-migration', v2Id));
    runtime.apply(nodes('after-migration', [{ id: 'root', component: 'Message', content: 'After' }]));

    expect(runtime.getSnapshot().surfaces.map(({ id, catalog }) => ({ id, catalog }))).toEqual([
      { id: 'after-migration', catalog: v2Id },
      { id: 'before-migration', catalog: v1Id },
    ]);
    expect(runtime.renderSurface('before-migration')).toMatchObject({ version: 'v1' });
    expect(runtime.renderSurface('after-migration')).toMatchObject({ version: 'v2' });

    expect(
      runtime.apply({ version: 'v0.9', [deleteKey]: { surfaceId: 'before-migration' } }).ok,
    ).toBe(true);
    expect(runtime.renderSurface('before-migration')).toBeUndefined();
    expect(runtime.renderSurface('after-migration')).toMatchObject({ version: 'v2' });
  });

  it('rejects unknown surface catalogs, unknown defaults, and per-component version mismatches', () => {
    const catalogs = {
      [v1Id]: { Message: definition('v1', z.object({ text: z.string() })) },
      [v2Id]: { Message: definition('v2', z.object({ content: z.string() })) },
    };
    expect(() => createA2UIRuntime({ catalogs, catalogId: 'aui://test-agent-ui/v3' })).toThrow(
      /is not registered/,
    );

    const runtime = createA2UIRuntime({ catalogs, catalogId: v2Id, acceptedVersions: ['v1.0'] });
    expect(
      runtime.apply({
        version: 'v1.0',
        [createKey]: { surfaceId: 'unknown', [catalogKey]: 'aui://test-agent-ui/v3' },
      }),
    ).toMatchObject({ ok: false, errors: [{ code: 'CATALOG_NOT_ALLOWED' }] });
    expect(
      runtime.apply({
        version: 'v1.0',
        [createKey]: {
          surfaceId: 'mixed',
          [catalogKey]: v1Id,
          components: [
            {
              id: 'root',
              component: 'Message',
              [catalogKey]: v2Id,
              text: 'Wrong catalog',
            },
          ],
        },
      }),
    ).toMatchObject({ ok: false, errors: [{ code: 'CATALOG_NOT_ALLOWED' }] });
    expect(runtime.getSnapshot()).toMatchObject({ revision: 0, surfaces: [] });
  });

  it('enforces aggregate component bounds across every catalog version', () => {
    const componentCatalog: A2UIComponentCatalog = {
      Message: definition('shared', z.object({ text: z.string() })),
    };
    const runtime = createA2UIRuntime({
      catalogs: { [v1Id]: componentCatalog, [v2Id]: componentCatalog },
      catalogId: v2Id,
      maxTotalComponents: 2,
    });
    runtime.apply(create('legacy', v1Id));
    runtime.apply(nodes('legacy', [{ id: 'root', component: 'Message', text: 'One' }]));
    runtime.apply(create('current', v2Id));
    runtime.apply(nodes('current', [{ id: 'root', component: 'Message', text: 'Two' }]));
    runtime.apply(create('overflow', v2Id));

    expect(
      runtime.apply(nodes('overflow', [{ id: 'root', component: 'Message', text: 'Three' }])),
    ).toMatchObject({ ok: false, errors: [{ code: 'COMPONENT_LIMIT' }] });
    expect(runtime.getSnapshot().surfaces.find(({ id }) => id === 'overflow')?.nodes).toEqual([]);
  });

  it('resolves personalization with the schema belonging to the surface catalog version', () => {
    const resolver = vi.fn(({ catalogId }: { readonly catalogId: string }) =>
      catalogId === v1Id ? { density: 'compact' } : { tone: 'warm' },
    );
    const runtime = createA2UIRuntime({
      catalogs: {
        [v1Id]: {
          Card: definition(
            'v1',
            z.object({ title: z.string() }),
            z.object({ density: z.enum(['comfortable', 'compact']).default('comfortable') }),
          ),
        },
        [v2Id]: {
          Card: definition(
            'v2',
            z.object({ title: z.string() }),
            z.object({ tone: z.enum(['neutral', 'warm']).default('neutral') }),
          ),
        },
      },
      catalogId: v2Id,
      personalizationResolver: resolver,
    });
    runtime.apply(create('legacy', v1Id));
    runtime.apply(nodes('legacy', [{ id: 'root', component: 'Card', title: 'Legacy' }]));
    runtime.apply(create('current', v2Id));
    runtime.apply(nodes('current', [{ id: 'root', component: 'Card', title: 'Current' }]));

    expect(runtime.renderSurface('legacy')).toMatchObject({ personalization: { density: 'compact' } });
    expect(runtime.renderSurface('current')).toMatchObject({ personalization: { tone: 'warm' } });
    expect(resolver).toHaveBeenCalledWith(expect.objectContaining({ catalogId: v1Id }));
    expect(resolver).toHaveBeenCalledWith(expect.objectContaining({ catalogId: v2Id }));
  });
});
