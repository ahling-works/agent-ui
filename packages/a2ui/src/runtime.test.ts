import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { A2UIComponentDefinition } from './catalog.js';
import { createA2UIRuntime } from './runtime.js';

const createKey = ['create', 'Surface'].join('');
const nodesKey = ['update', 'Components'].join('');
const dataKey = ['update', 'DataModel'].join('');
const deleteKey = ['delete', 'Surface'].join('');
const callKey = ['call', 'Function'].join('');
const responseKey = ['action', 'Response'].join('');
const catalogKey = ['catalog', 'Id'].join('');
const id = 'aui://agent-ui/v1';

function definition(
  props: A2UIComponentDefinition['props'],
): A2UIComponentDefinition {
  return {
    props,
    acceptsChildren: true,
    description: 'A safe test component.',
    render: ({ props, children, dispatch }) => ({
      props,
      children: children('children'),
      dispatch,
    }),
  };
}

const catalog = {
  Panel: definition(z.object({ label: z.string().optional() })),
  Text: definition(z.object({ text: z.string() })),
  Button: definition(z.object({ label: z.string() })),
  Mixed: definition(z.object({ literal: z.string(), bound: z.string() })),
  Slots: {
    props: z.object({}),
    acceptsChildren: true,
    description: 'A named-slot test component.',
    render: ({ children }) => ({
      primary: children('primary'),
      secondary: children('secondary'),
      evidence: children('evidence'),
      actions: children('actions'),
      freeText: children('free-text'),
      toolbar: children('toolbar'),
      attachments: children('attachments'),
      sendGlyph: children('send-glyph'),
    }),
  } satisfies A2UIComponentDefinition,
  Context: {
    props: z.object({}),
    acceptsChildren: false,
    description: 'A render-context test component.',
    render: ({ context }) => context,
  } satisfies A2UIComponentDefinition,
};

function create(surfaceId = 'surface') {
  return {
    version: 'v0.9',
    [createKey]: { surfaceId, [catalogKey]: id },
  };
}

function nodes(components: readonly Record<string, unknown>[], surfaceId = 'surface') {
  return {
    version: 'v0.9',
    [nodesKey]: { surfaceId, components },
  };
}

function data(path: string, value?: unknown, includeValue = true) {
  return {
    version: 'v0.9',
    [dataKey]: {
      surfaceId: 'surface',
      path,
      ...(includeValue ? { value } : {}),
    },
  };
}

describe('A2UIRuntime', () => {
  it('requires an explicit valid catalog map', () => {
    expect(() => createA2UIRuntime({ catalog: { Broken: {} as A2UIComponentDefinition } })).toThrow(
      /Invalid A2UI catalog/,
    );
  });

  it('rejects an unknown live-region owner instead of silently changing announcement policy', () => {
    expect(() => createA2UIRuntime({
      catalog,
      liveRegionOwnership: 'agent' as 'host',
    })).toThrow(/liveRegionOwnership/);
  });

  it('applies flat component updates incrementally and returns referentially stable snapshots', () => {
    const runtime = createA2UIRuntime({ catalog });
    const listener = vi.fn();
    runtime.subscribe(listener);

    expect(runtime.apply(create()).ok).toBe(true);
    expect(
      runtime.apply(
        nodes([
          { id: 'root', component: 'Panel', label: 'Profile', children: ['title'] },
          { id: 'title', component: 'Text', text: 'Before' },
        ]),
      ).ok,
    ).toBe(true);
    expect(runtime.apply(nodes([{ id: 'title', component: 'Text', text: 'After' }])).ok).toBe(true);

    const first = runtime.getSnapshot();
    expect(runtime.getSnapshot()).toBe(first);
    expect(first.revision).toBe(3);
    expect(first.surfaces[0]?.nodes).toEqual([
      expect.objectContaining({ id: 'root', type: 'Panel', props: { label: 'Profile' } }),
      expect.objectContaining({ id: 'title', type: 'Text', props: { text: 'After' } }),
    ]);
    expect(first.surfaces[0]?.errors).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('validates an update atomically against registered names and prop schemas', () => {
    const runtime = createA2UIRuntime({ catalog });
    runtime.apply(create());
    runtime.apply(nodes([{ id: 'root', component: 'Text', text: 'Valid' }]));
    const before = runtime.getSnapshot();

    const result = runtime.apply(
      nodes([
        { id: 'root', component: 'Text', text: 'Would mutate' },
        { id: 'bad', component: 'Script', source: 'alert(1)' },
      ]),
    );
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors[0]).toMatchObject({ code: 'INVALID_COMPONENT' });
    expect(runtime.getSnapshot()).toBe(before);
    expect(runtime.getSnapshot().surfaces[0]?.nodes[0]?.props).toEqual({ text: 'Valid' });
  });

  it('reports missing references and cycles deterministically without traversing them', () => {
    const runtime = createA2UIRuntime({ catalog });
    runtime.apply(create());
    runtime.apply(
      nodes([
        { id: 'root', component: 'Panel', children: ['missing', 'loop'] },
        { id: 'loop', component: 'Panel', children: ['root'] },
      ]),
    );
    expect(runtime.getSnapshot().surfaces[0]?.errors.map((error) => error.code)).toEqual([
      'CYCLIC_CHILDREN',
      'MISSING_CHILD',
    ]);
    expect(runtime.resolveSurface('surface')).toMatchObject({
      id: 'root',
      children: [{ id: 'loop', children: [] }],
    });
  });

  it('resolves data bindings and immutable JSON Pointer updates', () => {
    const runtime = createA2UIRuntime({ catalog });
    runtime.apply(create());
    runtime.apply(nodes([{ id: 'root', component: 'Text', text: { path: '/profile/name' } }]));
    expect(runtime.getSnapshot().surfaces[0]?.errors).toMatchObject([
      { code: 'INVALID_COMPONENT' },
    ]);

    runtime.apply(data('/profile/name', 'Ada'));
    const snapshot = runtime.getSnapshot();
    expect(snapshot.surfaces[0]?.data).toEqual({ profile: { name: 'Ada' } });
    expect(snapshot.surfaces[0]?.errors).toEqual([]);
    expect(runtime.resolveSurface('surface')?.props).toEqual({ text: 'Ada' });
    expect(Object.isFrozen(snapshot.surfaces[0]?.data)).toBe(true);

    runtime.apply(data('/profile/name', undefined, false));
    expect(runtime.getSnapshot().surfaces[0]?.data).toEqual({ profile: {} });
  });

  it('rejects prototype paths, executable values, duplicate IDs, and configured limits', () => {
    const runtime = createA2UIRuntime({ catalog, maxComponentsPerSurface: 1 });
    runtime.apply(create());
    expect(runtime.apply(data('/__proto__/polluted', true)).ok).toBe(false);
    expect(runtime.apply(data('/callback', () => 'no')).ok).toBe(false);
    expect(
      runtime.apply(
        nodes([
          { id: 'root', component: 'Text', text: 'one' },
          { id: 'root', component: 'Text', text: 'two' },
        ]),
      ).ok,
    ).toBe(false);
    expect(
      runtime.apply(
        nodes([
          { id: 'root', component: 'Panel' },
          { id: 'second', component: 'Text', text: 'two' },
        ]),
      ).ok,
    ).toBe(false);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('rejects accessor properties before protocol parsing can invoke them', () => {
    const runtime = createA2UIRuntime({ catalog });
    const getter = vi.fn(() => ({ surfaceId: 'surface', [catalogKey]: id }));
    const payload = { version: 'v0.9' } as Record<string, unknown>;
    Object.defineProperty(payload, createKey, { enumerable: true, get: getter });
    expect(runtime.apply(payload)).toMatchObject({
      ok: false,
      errors: [{ code: 'INVALID_JSON' }],
    });
    expect(getter).not.toHaveBeenCalled();
  });

  it('routes only declared, allowlisted actions through the host policy', async () => {
    const save = vi.fn(() => 'saved');
    const policy = vi.fn(() => true);
    const runtime = createA2UIRuntime({
      catalog,
      actions: { save },
      actionPolicy: policy,
      now: () => new Date('2026-08-19T12:00:00.000Z'),
    });
    runtime.apply(create());
    runtime.apply(data('/profile/name', 'Ada'));
    runtime.apply(
      nodes([
        {
          id: 'root',
          component: 'Button',
          label: 'Save',
          action: { event: { name: 'save', context: { name: { path: '/profile/name' } } } },
        },
      ]),
    );

    const routed = await runtime.dispatchNodeAction('surface', 'root', { pointer: 'mouse' });
    expect(routed).toMatchObject({
      ok: true,
      envelope: {
        version: 'v0.9',
        action: {
          name: 'save',
          surfaceId: 'surface',
          sourceComponentId: 'root',
          timestamp: '2026-08-19T12:00:00.000Z',
          context: { name: 'Ada', event: { pointer: 'mouse' } },
        },
      },
      output: 'saved',
    });
    expect(save).toHaveBeenCalledOnce();
    expect(policy).toHaveBeenCalledOnce();

    const unlisted = createA2UIRuntime({ catalog });
    unlisted.apply(create());
    unlisted.apply(
      nodes([
        {
          id: 'root',
          component: 'Button',
          label: 'Delete',
          action: { event: { name: 'deleteEverything' } },
        },
      ]),
    );
    await expect(unlisted.dispatchNodeAction('surface', 'root')).resolves.toMatchObject({
      ok: false,
      error: { code: 'ACTION_NOT_ALLOWED' },
    });
  });

  it('evaluates allowlisted dynamic and local-action functions through policy', async () => {
    const upper = vi.fn(({ args }) => String(args.value).toUpperCase());
    const policy = vi.fn(() => true);
    const runtime = createA2UIRuntime({
      catalog,
      functions: { upper },
      functionPolicy: policy,
    });
    runtime.apply(create());
    runtime.apply(data('/name', 'Ada'));
    runtime.apply(
      nodes([
        {
          id: 'root',
          component: 'Panel',
          children: ['computed', 'trigger'],
        },
        {
          id: 'computed',
          component: 'Text',
          text: { call: 'upper', args: { value: { path: '/name' } } },
        },
        {
          id: 'trigger',
          component: 'Button',
          label: 'Uppercase',
          action: { functionCall: { call: 'upper', args: { value: 'local' } } },
        },
      ]),
    );
    expect(runtime.resolveSurface('surface')?.children[0]?.props).toEqual({ text: 'ADA' });
    await expect(runtime.dispatchNodeAction('surface', 'trigger')).resolves.toMatchObject({
      ok: true,
      kind: 'function',
      function: 'upper',
      output: 'LOCAL',
    });
    expect(policy).toHaveBeenCalledTimes(2);
  });

  it('rejects function and action fields outside their protocol version', () => {
    const candidate = createA2UIRuntime({ catalog, acceptedVersions: ['v1.0'] });
    expect(
      candidate.apply({
        version: 'v1.0',
        [createKey]: {
          surfaceId: 'candidate',
          components: [
            {
              id: 'root',
              component: 'Text',
              text: { call: 'format', args: {}, returnType: 'string' },
            },
          ],
        },
      }),
    ).toMatchObject({ ok: false, errors: [{ code: 'INVALID_COMPONENT' }] });
    expect(candidate.getSnapshot().surfaces).toEqual([]);

    const production = createA2UIRuntime({ catalog });
    production.apply(create());
    const invalidNodes = [
      {
        id: 'root',
        component: 'Text',
        text: { call: 'format', [catalogKey]: id, args: {} },
      },
      {
        id: 'root',
        component: 'Button',
        label: 'Save',
        action: { event: { name: 'save', wantResponse: true } },
      },
      {
        id: 'root',
        component: 'Button',
        label: 'Save',
        action: { event: { name: 'save', responsePath: '/saved' } },
      },
      {
        id: 'root',
        component: 'Text',
        [catalogKey]: id,
        text: 'Catalog override',
      },
    ];
    for (const component of invalidNodes) {
      expect(production.apply(nodes([component]))).toMatchObject({
        ok: false,
        errors: [
          expect.objectContaining({
            code: expect.stringMatching(/INVALID_COMPONENT|CATALOG_NOT_ALLOWED/),
          }),
        ],
      });
    }
    expect(production.getSnapshot().surfaces[0]?.nodes).toEqual([]);

    const patchAlias = createA2UIRuntime({ catalog });
    patchAlias.apply({
      version: 'v0.9.1',
      [createKey]: { surfaceId: 'alias', [catalogKey]: id },
    });
    expect(
      patchAlias.apply({
        version: 'v0.9.1',
        [nodesKey]: {
          surfaceId: 'alias',
          components: [
            {
              id: 'root',
              component: 'Button',
              label: 'Save',
              action: { functionCall: { call: 'save', [catalogKey]: id } },
            },
          ],
        },
      }),
    ).toMatchObject({ ok: false, errors: [{ code: 'INVALID_COMPONENT' }] });
  });

  it('propagates dynamic-list scope through nested nodes and accessibility bindings', () => {
    const runtime = createA2UIRuntime({ catalog });
    runtime.apply(create());
    runtime.apply(data('/items', [{ name: 'Ada' }, { name: 'Grace' }]));
    runtime.apply(
      nodes([
        {
          id: 'root',
          component: 'Panel',
          children: { componentId: 'item-template', path: '/items' },
        },
        {
          id: 'item-template',
          component: 'Text',
          text: { path: 'name' },
          accessibility: {
            label: { path: 'name' },
            description: 'Team member',
            hidden: false,
            live: 'polite',
          },
        },
      ]),
    );
    const resolved = runtime.resolveSurface('surface');
    expect(resolved?.children.map((child) => child.props.text)).toEqual(['Ada', 'Grace']);
    expect(resolved?.children.map((child) => child.basePath)).toEqual(['/items/0', '/items/1']);
    expect(resolved?.children[1]?.accessibility).toEqual({
      label: 'Grace',
      description: 'Team member',
      hidden: false,
      live: 'polite',
    });
    expect(runtime.getSnapshot().surfaces[0]?.errors).toEqual([]);
  });

  it('preserves repeated-template scope when dispatching event and function actions', async () => {
    const send = vi.fn();
    const invoke = vi.fn(({ args }) => args.value);
    const runtime = createA2UIRuntime({
      catalog,
      actions: { 'save-draft': send },
      functions: { saveLocal: invoke },
      now: () => new Date('2026-08-19T12:00:00.000Z'),
    });
    runtime.apply(create());
    runtime.apply(data('/items', [{ name: 'Ada' }, { name: 'Grace' }]));
    runtime.apply(
      nodes([
        {
          id: 'root',
          component: 'Panel',
          children: { componentId: 'trigger', path: '/items' },
        },
        {
          id: 'trigger',
          component: 'Button',
          label: { path: 'name' },
          action: {
            event: { name: 'save-draft', context: { person: { path: 'name' } } },
          },
        },
      ]),
    );
    const rendered = runtime.renderSurface('surface') as {
      children: Array<{ dispatch: () => void }>;
    };
    rendered.children[1]!.dispatch();
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ action: expect.objectContaining({ context: { person: 'Grace' } }) }),
    );

    runtime.apply(
      nodes([
        {
          id: 'trigger',
          component: 'Button',
          label: { path: 'name' },
          action: {
            functionCall: {
              call: 'saveLocal',
              args: { value: { path: 'name' } },
              returnType: 'string',
            },
          },
        },
      ]),
    );
    const rerendered = runtime.renderSurface('surface') as {
      children: Array<{ dispatch: () => void }>;
    };
    rerendered.children[1]!.dispatch();
    expect(invoke).toHaveBeenLastCalledWith(
      expect.objectContaining({
        args: { value: 'Grace' },
        returnType: 'string',
        origin: 'action',
      }),
    );
  });

  it('passes resolved accessibility attributes and the surface theme to renderers', () => {
    const runtime = createA2UIRuntime({ catalog });
    runtime.apply({
      version: 'v0.9.1',
      [createKey]: {
        surfaceId: 'surface',
        [catalogKey]: id,
        theme: { density: 'compact' },
      },
    });
    runtime.apply({
      version: 'v0.9.1',
      [dataKey]: { surfaceId: 'surface', path: '/name', value: 'Profile' },
    });
    runtime.apply({
      version: 'v0.9.1',
      [nodesKey]: {
        surfaceId: 'surface',
        components: [
          {
            id: 'root',
            component: 'Context',
            accessibility: {
              label: { path: '/name' },
              description: 'Account details',
              hidden: false,
              live: 'polite',
            },
          },
        ],
      },
    });
    expect(runtime.renderSurface('surface')).toEqual({
      surfaceId: 'surface',
      componentId: 'root',
      basePath: '/',
      theme: { density: 'compact' },
      personalization: {},
      accessibility: {
        label: 'Profile',
        description: 'Account details',
        hidden: false,
        live: 'polite',
      },
      attributes: {
        'aria-label': 'Profile',
        'aria-description': 'Account details',
        'aria-hidden': 'false',
        'aria-live': 'polite',
      },
      liveRegionMode: 'standalone',
    });
  });

  it('routes every named core child slot without treating it as an unknown prop', () => {
    const runtime = createA2UIRuntime({ catalog });
    runtime.apply(create());
    const result = runtime.apply(
      nodes([
        {
          id: 'root',
          component: 'Slots',
          primary: 'one',
          secondary: ['two'],
          evidence: 'three',
          actions: ['four'],
          'free-text': 'five',
          toolbar: 'six',
          attachments: 'seven',
          'send-glyph': 'eight',
        },
        { id: 'one', component: 'Text', text: 'One' },
        { id: 'two', component: 'Text', text: 'Two' },
        { id: 'three', component: 'Text', text: 'Three' },
        { id: 'four', component: 'Text', text: 'Four' },
        { id: 'five', component: 'Text', text: 'Five' },
        { id: 'six', component: 'Text', text: 'Six' },
        { id: 'seven', component: 'Text', text: 'Seven' },
        { id: 'eight', component: 'Text', text: 'Eight' },
      ]),
    );
    expect(result.ok).toBe(true);
    expect(runtime.resolveSurface('surface')?.children.map((child) => child.id)).toEqual([
      'four',
      'seven',
      'three',
      'five',
      'one',
      'two',
      'eight',
      'six',
    ]);
    expect(runtime.renderSurface('surface')).toMatchObject({
      primary: { props: { text: 'One' } },
      secondary: { props: { text: 'Two' } },
      evidence: { props: { text: 'Three' } },
      actions: { props: { text: 'Four' } },
      freeText: { props: { text: 'Five' } },
      toolbar: { props: { text: 'Six' } },
      attachments: { props: { text: 'Seven' } },
      sendGlyph: { props: { text: 'Eight' } },
    });
  });

  it('uses each surface catalog to decide whether a named field is a prop or a slot', () => {
    const slotsCatalog = 'aui://example/slots';
    const runtime = createA2UIRuntime({
      catalogs: {
        [id]: { ...catalog, Example: { ...definition(z.object({ toolbar: z.string() })), acceptsChildren: false } },
        [slotsCatalog]: { ...catalog, Example: catalog.Slots },
      },
    });
    const example = { id: 'root', component: 'Example', toolbar: 'child' };
    const child = { id: 'child', component: 'Text', text: 'Child' };
    expect(runtime.apply(create('props')).ok).toBe(true);
    expect(runtime.apply({
      version: 'v0.9', [createKey]: { surfaceId: 'slots', [catalogKey]: slotsCatalog },
    }).ok).toBe(true);
    expect(runtime.apply(nodes([example], 'props')).ok).toBe(true);
    expect(runtime.apply(nodes([example, child], 'slots')).ok).toBe(true);
    expect(runtime.resolveSurface('props')).toMatchObject({ props: { toolbar: 'child' }, children: [] });
    expect(runtime.resolveSurface('slots')?.children.map(node => node.id)).toEqual(['child']);

    const before = runtime.getSnapshot();
    const rejected = runtime.apply(nodes([{ ...child, text: 'Changed' }, { ...example, toolbar: false }], 'slots'));
    expect(rejected.ok).toBe(false);
    expect(runtime.getSnapshot()).toBe(before);
  });

  it('rejects unrelated invalid literals even when another field is dynamically bound', () => {
    const runtime = createA2UIRuntime({ catalog });
    runtime.apply(create());
    runtime.apply(data('/valid', 'bound'));
    runtime.apply(nodes([{ id: 'root', component: 'Mixed', literal: 'valid', bound: 'before' }]));
    const before = runtime.getSnapshot();
    const result = runtime.apply(
      nodes([
        {
          id: 'root',
          component: 'Mixed',
          literal: 42,
          bound: { path: '/valid' },
        },
      ]),
    );
    expect(result).toMatchObject({ ok: false, errors: [{ code: 'INVALID_COMPONENT' }] });
    expect(runtime.getSnapshot()).toBe(before);
    expect(runtime.resolveSurface('surface')?.props).toEqual({ literal: 'valid', bound: 'before' });
  });

  it('rejects a per-node catalog override when no separate catalog map exists', () => {
    const runtime = createA2UIRuntime({
      catalog,
      acceptedCatalogIds: ['aui://other/v1'],
    });
    runtime.apply(create());
    expect(
      runtime.apply(
        nodes([
          {
            id: 'root',
            component: 'Text',
            [catalogKey]: 'aui://other/v1',
            text: 'Wrong map',
          },
        ]),
      ),
    ).toMatchObject({ ok: false, errors: [{ code: 'CATALOG_NOT_ALLOWED' }] });
  });

  it('rejects declarative children when the manifest entry is a leaf', () => {
    const runtime = createA2UIRuntime({ catalog });
    runtime.apply(create());

    const result = runtime.apply(
      nodes([
        { id: 'root', component: 'Context', children: ['child'] },
        { id: 'child', component: 'Text', text: 'Not allowed' },
      ]),
    );

    expect(result).toMatchObject({
      ok: false,
      errors: [{ code: 'INVALID_COMPONENT', path: '/components/root/children' }],
    });
  });

  it('executes candidate remote function calls and emits requested responses', () => {
    const lookup = vi.fn(({ args }) => ({ found: args.id }));
    const runtime = createA2UIRuntime({
      catalog,
      acceptedVersions: ['v1.0'],
      acceptedCatalogIds: ['aui://functions/v1'],
      functions: { lookup },
      functionPolicy: (invocation) => invocation.origin === 'agent',
    });
    const response = vi.fn();
    runtime.subscribeFunctionResponses(response);
    const result = runtime.apply({
      version: 'v1.0',
      functionCallId: 'lookup-1',
      wantResponse: true,
      [callKey]: { call: 'lookup', [catalogKey]: 'aui://functions/v1', args: { id: 7 } },
    });
    expect(result.ok).toBe(true);
    expect(lookup).toHaveBeenCalledWith(
      expect.objectContaining({ catalog: 'aui://functions/v1', origin: 'agent' }),
    );
    expect(response).toHaveBeenCalledWith({
      version: 'v1.0',
      functionResponse: {
        functionCallId: 'lookup-1',
        call: 'lookup',
        value: { found: 7 },
      },
    });
    expect(runtime.getSnapshot().revision).toBe(0);
  });

  it('correlates response-requesting actions and applies the response at its path', async () => {
    const send = vi.fn();
    const runtime = createA2UIRuntime({
      catalog,
      acceptedVersions: ['v1.0'],
      actions: { suggest: send },
      nextActionId: () => 'suggest-1',
      now: () => new Date('2026-08-19T12:00:00.000Z'),
    });
    runtime.apply({
      version: 'v1.0',
      [createKey]: {
        surfaceId: 'surface',
        sendDataModel: true,
        components: [
          {
            id: 'root',
            component: 'Button',
            label: 'Suggest',
            action: {
              event: {
                name: 'suggest',
                wantResponse: true,
                responsePath: '/suggestions',
              },
            },
          },
        ],
        dataModel: { prefix: 'app' },
      },
    });
    const routed = await runtime.dispatchNodeAction('surface', 'root');
    expect(routed).toMatchObject({
      ok: true,
      kind: 'event',
      envelope: {
        action: { wantResponse: true, actionId: 'suggest-1' },
      },
      transportMetadata: {
        a2uiRendererDataModel: {
          version: 'v1.0',
          surfaces: { surface: { prefix: 'app' } },
        },
      },
    });
    expect(routed.ok && routed.kind === 'event' && 'metadata' in routed.envelope).toBe(false);
    expect(
      runtime.apply({
        version: 'v1.0',
        actionId: 'suggest-1',
        [responseKey]: { value: ['apple', 'application'] },
      }).ok,
    ).toBe(true);
    expect(runtime.getSnapshot().surfaces[0]?.data).toEqual({
      prefix: 'app',
      suggestions: ['apple', 'application'],
    });
  });

  it('batches notifications while continuing after an invalid message', () => {
    const runtime = createA2UIRuntime({ catalog });
    const listener = vi.fn();
    runtime.subscribe(listener);
    const results = runtime.applyAll([
      create(),
      { version: 'v0.9', unknown: {} },
      nodes([{ id: 'root', component: 'Text', text: 'Ready' }]),
    ]);
    expect(results.map((result) => result.ok)).toEqual([true, false, true]);
    expect(listener).toHaveBeenCalledOnce();
    expect(runtime.getSnapshot().revision).toBe(2);
  });

  it('isolates subscribers so observers cannot change a committed result', () => {
    const runtime = createA2UIRuntime({ catalog });
    const later = vi.fn();
    runtime.subscribe(() => {
      throw new Error('observer failed');
    });
    runtime.subscribe(later);
    const result = runtime.apply(create());
    expect(result.ok).toBe(true);
    expect(later).toHaveBeenCalledOnce();
    expect(runtime.getSnapshot().revision).toBe(1);
  });

  it('never resolves inherited object properties as catalog entries or action handlers', async () => {
    const runtime = createA2UIRuntime({ catalog });
    runtime.apply(create());
    expect(runtime.apply(nodes([{ id: 'root', component: 'toString' }])).ok).toBe(false);

    runtime.apply(
      nodes([
        {
          id: 'root',
          component: 'Button',
          label: 'Unsafe',
          action: { event: { name: 'toString' } },
        },
      ]),
    );
    await expect(runtime.dispatchNodeAction('surface', 'root')).resolves.toMatchObject({
      ok: false,
      error: { code: 'ACTION_NOT_ALLOWED' },
    });
  });

  it('deletes a surface and never permits a non-allowlisted catalog', () => {
    const runtime = createA2UIRuntime({ catalog });
    expect(
      runtime.apply({
        version: 'v0.9',
        [createKey]: { surfaceId: 'wrong', [catalogKey]: 'https://evil.example/catalog' },
      }).ok,
    ).toBe(false);
    runtime.apply(create());
    expect(
      runtime.apply({ version: 'v0.9', [deleteKey]: { surfaceId: 'surface' } }).ok,
    ).toBe(true);
    expect(runtime.getSnapshot().surfaces).toEqual([]);
  });

  it('preserves production themes and never reuses a deleted surface ID', () => {
    const runtime = createA2UIRuntime({ catalog });
    expect(
      runtime.apply({
        version: 'v0.9',
        [createKey]: {
          surfaceId: 'themed',
          [catalogKey]: id,
          theme: { density: 'compact' },
        },
      }).ok,
    ).toBe(true);
    expect(runtime.getSnapshot().surfaces[0]?.theme).toEqual({ density: 'compact' });
    runtime.apply({ version: 'v0.9', [deleteKey]: { surfaceId: 'themed' } });
    expect(
      runtime.apply({
        version: 'v0.9',
        [createKey]: { surfaceId: 'themed', [catalogKey]: id },
      }),
    ).toMatchObject({ ok: false, errors: [{ code: 'SURFACE_EXISTS' }] });
  });

  it('enforces global surface, component, and retained-data budgets atomically', () => {
    const surfaces = createA2UIRuntime({ catalog, maxSurfaces: 1 });
    surfaces.apply(create('one'));
    expect(surfaces.apply(create('two'))).toMatchObject({
      ok: false,
      errors: [{ code: 'SURFACE_LIMIT' }],
    });

    const components = createA2UIRuntime({
      catalog,
      maxSurfaces: 2,
      maxTotalComponents: 1,
    });
    components.apply(create('one'));
    components.apply(create('two'));
    components.apply(nodes([{ id: 'root', component: 'Text', text: 'One' }], 'one'));
    expect(
      components.apply(nodes([{ id: 'root', component: 'Text', text: 'Two' }], 'two')),
    ).toMatchObject({ ok: false, errors: [{ code: 'COMPONENT_LIMIT' }] });
    expect(components.getSnapshot().surfaces.find((surface) => surface.id === 'two')?.nodes).toEqual([]);

    const retained = createA2UIRuntime({
      catalog,
      maxSurfaces: 2,
      maxRetainedJsonValues: 3,
    });
    retained.apply(create('one'));
    expect(retained.apply(create('two'))).toMatchObject({
      ok: false,
      errors: [{ code: 'RETAINED_VALUE_LIMIT' }],
    });
    expect(retained.getSnapshot().surfaces.map((surface) => surface.id)).toEqual(['one']);
  });

  it('bounds aggregate retained UTF-8 string bytes and rolls back the overflowing delta', () => {
    const exact = createA2UIRuntime({ catalog, maxRetainedStringBytes: 35 });
    expect(exact.apply(create()).ok).toBe(true);
    expect(exact.apply(data('/note', 'abc')).ok).toBe(true);
    const before = exact.getSnapshot();

    expect(exact.apply(data('/note', '😀'))).toMatchObject({
      ok: false,
      errors: [
        {
          code: 'RETAINED_STRING_LIMIT',
          message: 'runtime exceeds 35 retained UTF-8 string bytes',
          path: '/',
          surfaceId: 'surface',
        },
      ],
    });
    expect(exact.getSnapshot()).toBe(before);
    expect(exact.getSnapshot().surfaces[0]?.data).toEqual({ note: 'abc' });

    const aggregate = createA2UIRuntime({
      catalog,
      maxSurfaces: 3,
      maxRetainedStringBytes: 48,
    });
    expect(aggregate.apply(create('one')).ok).toBe(true);
    expect(aggregate.apply(create('two')).ok).toBe(true);
    expect(aggregate.apply(create('tri'))).toMatchObject({
      ok: false,
      errors: [{ code: 'RETAINED_STRING_LIMIT', surfaceId: 'tri' }],
    });
    expect(aggregate.getSnapshot().surfaces.map((surface) => surface.id)).toEqual(['one', 'two']);
  });

  it('bounds lifetime ID tombstones and expires pending actions without reusing IDs', async () => {
    const surfaces = createA2UIRuntime({ catalog, maxSeenSurfaceIds: 1 });
    surfaces.apply(create('one'));
    surfaces.apply({ version: 'v0.9', [deleteKey]: { surfaceId: 'one' } });
    expect(surfaces.apply(create('two'))).toMatchObject({
      ok: false,
      errors: [{ code: 'SURFACE_LIMIT' }],
    });

    let actionSequence = 0;
    const seenActions = createA2UIRuntime({
      catalog,
      acceptedVersions: ['v1.0'],
      actions: { request: vi.fn() },
      nextActionId: () => `action-${++actionSequence}`,
      maxSeenActionIds: 1,
    });
    seenActions.apply({
      version: 'v1.0',
      [createKey]: {
        surfaceId: 'surface',
        components: [
          {
            id: 'root',
            component: 'Button',
            label: 'Request',
            action: { event: { name: 'request', wantResponse: true } },
          },
        ],
      },
    });
    expect((await seenActions.dispatchNodeAction('surface', 'root')).ok).toBe(true);
    seenActions.apply({
      version: 'v1.0',
      actionId: 'action-1',
      [responseKey]: { value: true },
    });
    await expect(seenActions.dispatchNodeAction('surface', 'root')).resolves.toMatchObject({
      ok: false,
      error: { code: 'ACTION_REJECTED' },
    });

    let nowMs = 0;
    let expiringSequence = 0;
    const expiring = createA2UIRuntime({
      catalog,
      acceptedVersions: ['v1.0'],
      actions: { request: vi.fn() },
      nextActionId: () => `expiring-${++expiringSequence}`,
      now: () => new Date(nowMs),
      maxPendingActions: 1,
      pendingActionTtlMs: 10,
    });
    expiring.apply({
      version: 'v1.0',
      [createKey]: {
        surfaceId: 'surface',
        components: [
          {
            id: 'root',
            component: 'Button',
            label: 'Request',
            action: { event: { name: 'request', wantResponse: true } },
          },
        ],
      },
    });
    expect((await expiring.dispatchNodeAction('surface', 'root')).ok).toBe(true);
    nowMs = 20;
    expect((await expiring.dispatchNodeAction('surface', 'root')).ok).toBe(true);
    expect(
      expiring.apply({
        version: 'v1.0',
        actionId: 'expiring-1',
        [responseKey]: { value: true },
      }),
    ).toMatchObject({ ok: false, errors: [{ code: 'INVALID_MESSAGE' }] });
  });
});

describe('A2UIRuntime unknown-component degradation', () => {
  const honestState = {
    props: z.object({
      status: z.enum(['measured', 'empty', 'unavailable', 'unwired']),
      value: z.string().max(128).optional(),
      label: z.string().max(200),
      emptyCopy: z.string().max(2_000).optional(),
      unavailableCopy: z.string().max(2_000).optional(),
      unwiredCopy: z.string().max(2_000).optional(),
      actionLabel: z.string().max(120).optional(),
      state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']),
    }),
    acceptsChildren: false,
    description: 'The honest stand-in used when a reading cannot be taken.',
    render: ({ props }) => ({ honestState: props }),
  } satisfies A2UIComponentDefinition;

  const degrading = { ...catalog, HonestState: honestState };

  function degradingRuntime() {
    const runtime = createA2UIRuntime({
      catalog: degrading,
      onUnknownComponent: 'text-fallback',
    });
    runtime.apply(create());
    return runtime;
  }

  it('rejects an unregistered component by default even when a fallback exists', () => {
    const runtime = createA2UIRuntime({ catalog: degrading });
    runtime.apply(create());
    runtime.apply(nodes([{ id: 'root', component: 'Text', text: 'Valid' }]));
    const before = runtime.getSnapshot();

    const result = runtime.apply(nodes([{ id: 'bad', component: 'Script', source: 'alert(1)' }]));

    expect(result).toMatchObject({ ok: false, errors: [{ code: 'INVALID_COMPONENT' }] });
    expect(runtime.getSnapshot()).toBe(before);
    expect(runtime.getSnapshot().surfaces[0]?.nodes).toHaveLength(1);
  });

  it('rejects an unknown option value rather than guessing a policy', () => {
    expect(() =>
      createA2UIRuntime({
        catalog: degrading,
        onUnknownComponent: 'render-anyway' as unknown as 'error',
      }),
    ).toThrow(/onUnknownComponent/);
  });

  it('still fails closed when the catalog registers no HonestState', () => {
    const runtime = createA2UIRuntime({ catalog, onUnknownComponent: 'text-fallback' });
    runtime.apply(create());
    expect(runtime.apply(nodes([{ id: 'root', component: 'Script', source: 'x' }]))).toMatchObject({
      ok: false,
      errors: [{ code: 'INVALID_COMPONENT' }],
    });
    expect(runtime.getSnapshot().surfaces[0]?.nodes).toEqual([]);
  });

  it('substitutes exactly one HonestState carrying bounded text, and records the error', () => {
    const runtime = degradingRuntime();
    const result = runtime.apply(
      nodes([
        { id: 'root', component: 'Panel', label: 'Profile', children: ['bad'] },
        {
          id: 'bad',
          component: 'ExperimentalChart',
          caption: 'x'.repeat(300),
          series: { path: '/points' },
          count: 12,
        },
      ]),
    );

    expect(result.ok).toBe(true);
    const surface = result.snapshot.surfaces[0]!;
    expect(surface.errors).toMatchObject([
      {
        code: 'INVALID_COMPONENT',
        path: '/components/bad/component',
        componentId: 'bad',
        message: expect.stringContaining('ExperimentalChart'),
      },
    ]);
    expect(surface.nodes.filter((node) => node.type === 'HonestState')).toHaveLength(1);
    const fallback = surface.nodes.find((node) => node.id === 'bad')!;
    expect(fallback).toMatchObject({
      type: 'HonestState',
      fallbackFor: 'ExperimentalChart',
      props: {
        label: 'Unsupported component: ExperimentalChart',
        state: 'ready',
        status: 'unavailable',
      },
    });

    const copy = fallback.props.unavailableCopy as string;
    expect(copy).toContain('ExperimentalChart');
    expect(copy).toContain('caption: xxx');
    expect(copy).toMatch(/…/u);
    expect(copy.length).toBeLessThanOrEqual(1_000);
    expect(copy).not.toContain('x'.repeat(97));
    // A binding is not a string, so it is never read, resolved, or echoed.
    expect(copy).not.toContain('/points');
    expect(copy).not.toContain('count');

    expect(runtime.resolveSurface('surface')).toMatchObject({
      id: 'root',
      children: [{ id: 'bad', type: 'HonestState', children: [] }],
    });
    expect(runtime.renderSurface('surface')).toMatchObject({
      props: { label: 'Profile' },
      children: { honestState: { status: 'unavailable' } },
    });
  });

  it('drops the children an unknown node declared', () => {
    const runtime = degradingRuntime();
    runtime.apply(
      nodes([
        { id: 'root', component: 'Panel', children: ['bad'] },
        { id: 'bad', component: 'Unknown', children: ['leaf'], primary: 'leaf' },
        { id: 'leaf', component: 'Text', text: 'Should never render' },
      ]),
    );

    const resolved = runtime.resolveSurface('surface');
    expect(resolved).toMatchObject({
      children: [{ id: 'bad', type: 'HonestState', children: [] }],
    });
    expect(JSON.stringify(resolved)).not.toContain('Should never render');
    const fallback = runtime
      .getSnapshot()
      .surfaces[0]!.nodes.find((node) => node.id === 'bad')!;
    expect(fallback).toMatchObject({ slots: {} });
    expect(fallback.children).toBeUndefined();
    // A named slot holds a component ID: structure, so it is not described either.
    expect(fallback.props.unavailableCopy as string).not.toContain('leaf');
  });

  it('carries hostile markup through as text, never as markup or a new component', () => {
    const runtime = degradingRuntime();
    const result = runtime.apply(
      nodes([
        {
          id: 'root',
          component: 'Injected',
          html: '<script>alert(1)</script>',
          style: 'body{display:none}',
          onclick: 'alert(2)',
        },
      ]),
    );

    expect(result.ok).toBe(true);
    const node = result.snapshot.surfaces[0]!.nodes[0]!;
    expect(node.type).toBe('HonestState');
    expect(Object.keys(node.props).sort()).toEqual(['label', 'state', 'status', 'unavailableCopy']);
    const copy = node.props.unavailableCopy as string;
    expect(copy).toContain('html: <script>alert(1)</script>');
    expect(copy).toContain('style: body{display:none}');
    expect(runtime.renderSurface('surface')).toEqual({
      honestState: {
        label: 'Unsupported component: Injected',
        state: 'ready',
        status: 'unavailable',
        unavailableCopy: copy,
      },
    });
  });
});
