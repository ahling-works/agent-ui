import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCatalogMcpServer, type JsonRpcResponse } from './server.js';
import { readCatalogSource, type CatalogSource } from './source.js';
import type { RecipesDocument } from './recipes-document.js';

/**
 * `list_recipes`, `get_recipe`, `search_recipes`, `render_recipe`.
 *
 * The conformance describe block below runs over the REAL `dist/recipes.json`
 * (built by a separate group, U-164, against the RECIPES.JSON CONTRACT in
 * `recipes-document.ts`) — count 67, a known recipe renders in all three
 * modes, an obvious intent ranks the obvious recipe first. A separate FIXTURE
 * `recipes.json` (two entries) still drives the invalid-params checks: those
 * only need a shape that satisfies the contract, not the specific recipe names,
 * and stay independent of whatever the recipes group renames or adds next.
 */

const DIST_DIR = join(import.meta.dirname, '../../dist');
const FIXTURE_RECIPES: RecipesDocument = JSON.parse(
  readFileSync(join(import.meta.dirname, 'fixtures/recipes.json'), 'utf8'),
);

function sourceWithFixtureRecipes(): CatalogSource {
  const base = readCatalogSource(DIST_DIR);
  return { ...base, recipes: FIXTURE_RECIPES };
}

function realSource(): CatalogSource {
  return readCatalogSource(DIST_DIR);
}

function serverFor(source: CatalogSource) {
  const server = createCatalogMcpServer(source);
  let nextId = 0;
  function call(name: string, args: Record<string, unknown> = {}): JsonRpcResponse {
    const response = server.handle({ jsonrpc: '2.0', id: ++nextId, method: 'tools/call', params: { name, arguments: args } });
    if (!response || response instanceof Promise) throw new Error(`${name} did not answer synchronously`);
    return response;
  }
  function structured(response: JsonRpcResponse): Record<string, unknown> {
    const value = response.result?.['structuredContent'];
    if (typeof value !== 'object' || value === null) throw new Error(`no structuredContent: ${JSON.stringify(response)}`);
    return value as Record<string, unknown>;
  }
  return { call, structured };
}

describe('recipe tools — against the real dist/recipes.json', () => {
  const { call, structured } = serverFor(realSource());

  it('list_recipes returns all 67 real recipes, filterable by group and category', () => {
    const all = structured(call('list_recipes'));
    expect(all['count']).toBe(67);
    expect((all['recipes'] as unknown[]).length).toBe(67);

    const approvals = structured(call('list_recipes', { category: 'approvals' }));
    expect((approvals['recipes'] as { name: string }[]).map((r) => r.name).sort()).toEqual([
      'approval-checkpoint',
      'declined-with-reason',
      'interrupt-with-choices',
    ]);

    const agentOnly = structured(call('list_recipes', { group: 'agent' }));
    expect((agentOnly['recipes'] as { name: string }[]).length).toBeGreaterThan(0);
    for (const recipe of agentOnly['recipes'] as { name: string }[]) {
      expect(structured(call('get_recipe', { name: recipe.name }))['group']).toBe('agent');
    }
  });

  it('get_recipe returns the full record for a known recipe, and a tool error for an unknown name', () => {
    const payload = structured(call('get_recipe', { name: 'approval-checkpoint' }));
    expect(payload['title']).toBe('Approval checkpoint');
    expect(payload['a2ui']).toBeTruthy();
    expect(payload['effect']).toContain('aui-approval-card');
    expect(payload['states']).toEqual(expect.arrayContaining(['ready']));

    const missing = call('get_recipe', { name: 'not-a-recipe' });
    expect(missing.error).toBeUndefined();
    expect(missing.result?.['isError']).toBe(true);
  });

  it('search_recipes ranks the obvious recipe first for an obvious intent', () => {
    const payload = structured(call('search_recipes', { intent: 'approve a tool call before it runs' }));
    const hits = payload['hits'] as { name: string; why: string; score: number }[];
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.name).toBe('approval-checkpoint');
    expect(hits[0]?.why).toBeTruthy();
  });

  it('render_recipe renders a known recipe in all three modes', () => {
    const html = structured(call('render_recipe', { name: 'approval-checkpoint', mode: 'html' }));
    expect(html['html']).toContain('<aui-approval-card');

    const a2ui = structured(call('render_recipe', { name: 'approval-checkpoint', mode: 'a2ui' }));
    expect(a2ui['createSurface']).toBeTruthy();
    expect(a2ui['updateComponents']).toBeTruthy();

    const effect = structured(call('render_recipe', { name: 'approval-checkpoint', mode: 'effect' }));
    expect(effect['effect']).toContain('aui-approval-card');
  });

  it('renders a compact variant in each mode instead of silently returning the full dashboard', () => {
    const args = { name: 'dashboard', variant: 'chat-summary' };
    const html = structured(call('render_recipe', { ...args, mode: 'html' }));
    expect(html['html']).not.toContain('aui-chart');
    expect(html['html']).toContain('aui-stat-tile');
    const a2ui = structured(call('render_recipe', { ...args, mode: 'a2ui', surfaceId: 'chat-21' }));
    expect(a2ui['createSurface']).toMatchObject({ createSurface: { surfaceId: 'chat-21' } });
    expect(a2ui['updateComponents']).toMatchObject({ updateComponents: { surfaceId: 'chat-21' } });
    expect(JSON.stringify(a2ui['updateComponents'])).not.toContain('Chart');
    expect(a2ui['packageVersion']).toBe(realSource().catalog.packageVersion);
    expect(a2ui['imports']).toContain('@ahling_dev/agent-ui-core/components/stat-tile');
    const effect = structured(call('render_recipe', { ...args, mode: 'effect' }));
    expect(effect['effect']).toContain('aui-stat-tile');
    expect(effect['effect']).not.toContain('aui-chart');

    const original = structured(call('render_recipe', { name: 'dashboard', mode: 'a2ui' }));
    expect(original['createSurface']).toMatchObject({ createSurface: { surfaceId: 'dashboard' } });
    expect(JSON.stringify(original['updateComponents'])).toContain('Chart');
  });

  it('rejects invalid instance ids and unknown variants in all modes', () => {
    for (const mode of ['html', 'a2ui', 'effect']) {
      expect(call('render_recipe', { name: 'dashboard', mode, variant: 'missing' }).result?.['isError']).toBe(true);
    }
    for (const surfaceId of ['', 12, 'a'.repeat(129), 'bad\u0000id']) {
      expect(call('render_recipe', { name: 'dashboard', mode: 'a2ui', surfaceId }).error?.code).toBe(-32602);
    }
    expect(call('render_recipe', { name: 'dashboard', mode: 'html', surfaceId: 'a' }).error?.code).toBe(-32602);
  });

  it.each([
    ['inline', 320, 'chat-summary'],
    ['pane', 560, 'default'],
    ['full-width', 960, 'default'],
  ])('chooses the dashboard variant for %s at %ipx', (placement, widthPx, variant) => {
    const payload = structured(call('prepare_surface', {
      intent: 'dashboard', mode: 'a2ui', context: { placement, widthPx },
    }));
    expect(payload).toMatchObject({
      status: 'prepared',
      selection: { name: 'dashboard', variant, strategy: 'placement-and-intent' },
      usage: { variant },
    });
  });

  it.each([undefined, 559])('asks for selection when the dashboard pane lacks a suitable width (%s)', (widthPx) => {
    const payload = structured(call('prepare_surface', {
      intent: 'dashboard', name: 'dashboard', mode: 'html',
      context: { placement: 'pane', ...(widthPx === undefined ? {} : { widthPx }) },
    }));
    expect(payload).toMatchObject({
      status: 'needs-selection',
      candidates: [],
      excluded: expect.arrayContaining([expect.objectContaining({ variants: ['default'], why: expect.stringContaining('560') })]),
    });
  });

  it('checks explicit variants against the supplied host context', () => {
    const payload = structured(call('prepare_surface', {
      intent: 'dashboard', name: 'dashboard', mode: 'html', variant: 'default',
      context: { placement: 'inline', widthPx: 320 },
    }));
    expect(payload).toMatchObject({ status: 'needs-selection', excluded: [{ name: 'dashboard', variants: ['default'] }] });
    expect(call('prepare_surface', {
      intent: 'dashboard', mode: 'html', context: { placement: 'inline', widthPx: 0 },
    }).error?.code).toBe(-32602);
  });

  it.each([
    { name: 'missing-recipe' },
    { name: 'dashboard', variant: 'missing-variant' },
    { variant: 'missing-variant' },
  ])('keeps the selector error for an unknown explicit choice (%j)', (choice) => {
    const args = { intent: 'dashboard', mode: 'html', ...choice };
    const legacy = call('prepare_surface', args);
    const contextual = call('prepare_surface', { ...args, context: { placement: 'inline' } });
    expect(legacy.result?.['isError']).toBe(true);
    expect(contextual.result).toEqual(legacy.result);
  });

  it('asks for selection when only a weaker intent match fits the placement', () => {
    const payload = structured(call('prepare_surface', {
      intent: 'dashboard summary review chart trend', mode: 'html', context: { placement: 'pane', widthPx: 400 },
    }));
    expect(payload).toMatchObject({
      status: 'needs-selection',
      // All five match on "review". Dashboard needs 560 px and does not fit this pane.
      candidates: [
        expect.objectContaining({ name: 'access-review', variants: ['default'] }),
        expect.objectContaining({ name: 'clause-review', variants: ['default'] }),
        expect.objectContaining({ name: 'document-review', variants: ['default'] }),
        expect.objectContaining({ name: 'review-queue', variants: ['default'] }),
        expect.objectContaining({ name: 'invoice-review', variants: ['default'] }),
      ],
      excluded: expect.arrayContaining([expect.objectContaining({ name: 'dashboard', variants: ['default'] })]),
    });
  });

  it('returns the review queue with the host team change event', () => {
    const payload = structured(call('prepare_surface', {
      intent: 'document review queue', mode: 'html', context: { placement: 'inline', widthPx: 320 },
    }));
    expect(payload).toMatchObject({
      status: 'prepared',
      selection: { name: 'review-queue', variant: 'default' },
      events: expect.arrayContaining([expect.objectContaining({ tag: 'aui-select' })]),
      usage: { data: { team: { value: 'operations' }, count: { value: 12 } } },
    });
  });

  it('prepares versioned usage, styles and host contracts from intent in one call', () => {
    const prepared = structured(call('prepare_surface', {
      intent: 'dashboard', mode: 'a2ui', variant: 'chat-summary', surfaceId: 'brief-1',
      preferences: { theme: 'dark', density: 'compact', radius: 'none' },
    }));
    expect(prepared).toMatchObject({
      status: 'prepared',
      packageVersion: realSource().catalog.packageVersion,
      selection: { name: 'dashboard', variant: 'chat-summary', strategy: 'lexical-intent' },
      theme: { hostAttributes: { 'data-theme': 'dark' } },
      validation: { status: 'not-run' },
      requirements: { sampleData: true, actionsConnected: false },
    });
    const usage = prepared['usage'] as Record<string, unknown>;
    expect(usage['createSurface']).toMatchObject({ createSurface: { surfaceId: 'brief-1' } });
    expect(JSON.stringify(usage['updateComponents'])).not.toContain('Chart');
    const validationCalls = (prepared['validation'] as { calls: { name: string }[] }).calls;
    expect(validationCalls.filter((entry) => entry.name === 'validate_props')).toHaveLength(4);
    expect(validationCalls).toContainEqual({
      name: 'validate_props', arguments: { tag: 'aui-heading', props: { text: 'Account summary', headingLevel: 'h2', rank: 'subsection', state: 'ready' } },
    });
    expect(validationCalls.filter((entry) => entry.name === 'validate_a2ui_payload')).toHaveLength(2);
    expect(prepared['dependencies']).toEqual(expect.arrayContaining([
      { name: '@ahling_dev/agent-ui-a2ui', version: realSource().catalog.packageVersion },
    ]));
    const effect = structured(call('prepare_surface', { intent: 'dashboard', mode: 'effect', variant: 'chat-summary' }));
    expect(effect).toMatchObject({
      selection: { status: 'candidate' },
      usage: {
        imports: ['@ahling_dev/agent-ui-core/controlled'],
        stylesheets: ['@ahling_dev/agent-ui-tokens/root.css'],
      },
    });
    expect((effect['validation'] as { calls: { name: string }[] }).calls.map((entry) => entry.name))
      .toEqual(['validate_props', 'validate_props', 'validate_props', 'validate_props']);
  });

  it('requests a choice when no recipe matches and rejects unsupported preferences or modes', () => {
    expect(structured(call('prepare_surface', { intent: 'qzxvplmn', mode: 'html' }))).toMatchObject({ status: 'needs-selection', candidates: [] });
    for (const preferences of [{ density: 'unknown' }, { accent: 42, theme: 'dark' }, { textScale: 5 }, { css: 'arbitrary' }, []]) {
      expect(call('prepare_surface', { intent: 'dashboard', mode: 'html', preferences }).error?.code).toBe(-32602);
    }
    expect(call('prepare_surface', { intent: 'dashboard', mode: 'unknown' }).error?.code).toBe(-32602);
  });

  it('returns tied candidates until the agent chooses a recipe explicitly', () => {
    const source = realSource();
    const recipe = source.recipes!.recipes.find((entry) => entry.name === 'dashboard')!;
    const { call: tiedCall, structured: tiedStructured } = serverFor({ ...source,
      recipes: { ...source.recipes!, count: 2, recipes: [recipe, { ...recipe, name: 'dashboard-alternative' }] },
    });
    expect(tiedStructured(tiedCall('prepare_surface', { intent: 'dashboard', mode: 'html' }))['status']).toBe('needs-selection');
    const chosen = tiedStructured(tiedCall('prepare_surface', { intent: 'dashboard', mode: 'html', name: 'dashboard-alternative' }));
    expect(chosen).toMatchObject({ status: 'prepared', selection: { name: 'dashboard-alternative', strategy: 'explicit' } });
  });
});

describe('recipe tools — invalid params, against a fixture recipes.json', () => {
  const { call, structured } = serverFor(sourceWithFixtureRecipes());

  it('list_recipes rejects an unknown group', () => {
    const agentOnly = structured(call('list_recipes', { group: 'agent' }));
    expect(agentOnly['count']).toBe(1);
    expect((agentOnly['recipes'] as { name: string }[])[0]?.name).toBe('approval-request');

    expect(call('list_recipes', { group: 'not-a-group' }).result?.['isError']).toBeUndefined();
    expect(call('list_recipes', { group: 'not-a-group' }).error?.code).toBe(-32602);
  });

  it('get_recipe requires "name"', () => {
    expect(call('get_recipe', {}).error?.code).toBe(-32602);
  });

  it('search_recipes requires "intent"', () => {
    expect(call('search_recipes', {}).error?.code).toBe(-32602);
  });

  it('render_recipe rejects an unknown mode and an unknown variant', () => {
    expect(call('render_recipe', { name: 'approval-request', mode: 'not-a-mode' }).error?.code).toBe(-32602);
    expect(call('render_recipe', { name: 'approval-request', variant: 'not-a-variant', mode: 'html' }).result?.['isError']).toBe(true);
  });

  it('keeps old preview projections usable but refuses to substitute them for an unprojected variant', () => {
    const recipe = FIXTURE_RECIPES.recipes[0]!;
    const { call: legacyCall, structured: legacyStructured } = serverFor({
      ...sourceWithFixtureRecipes(),
      recipes: { ...FIXTURE_RECIPES, recipes: [{ ...recipe, variants: [...recipe.variants, { ...recipe.variants[0]!, name: 'unprojected' }] }] },
    });
    for (const mode of ['a2ui', 'effect']) {
      expect(legacyStructured(legacyCall('render_recipe', { name: recipe.name, mode }))['mode']).toBe(mode);
      expect(legacyCall('render_recipe', { name: recipe.name, mode, variant: 'unprojected' }).result?.['isError']).toBe(true);
    }
  });
});

describe('recipe tools — no recipes.json shipped', () => {
  // Explicitly clears `recipes` rather than relying on DIST_DIR lacking
  // recipes.json — the real build now always produces one, so absence can no
  // longer be reproduced by pointing at an under-built dist.
  const { recipes: _recipes, ...withoutRecipes } = realSource();
  const { call } = serverFor(withoutRecipes);

  it('answers every recipe tool with a clear (not protocol-error) tool error', () => {
    for (const [name, args] of [
      ['list_recipes', {}],
      ['get_recipe', { name: 'x' }],
      ['search_recipes', { intent: 'x' }],
      ['render_recipe', { name: 'x', mode: 'html' }],
      ['prepare_surface', { intent: 'x', mode: 'html' }],
    ] as const) {
      const response = call(name, args);
      expect(response.error, name).toBeUndefined();
      expect(response.result?.['isError'], name).toBe(true);
      expect(JSON.stringify(response.result?.['content']), name).toContain('recipes.json');
    }
  });
});
