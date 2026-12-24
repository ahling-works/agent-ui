import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import {
  CATALOG_MCP_PROTOCOL_VERSION,
  CATALOG_MCP_SERVER_NAME,
  JSON_RPC_ERROR,
  createCatalogMcpServer,
  type JsonRpcResponse,
} from './server.js';
import { readCatalogSource } from './source.js';
import { CATALOG_RESOURCE_URI, LLMS_RESOURCE_URI, SKILL_RESOURCE_URI } from './resources.js';
import { CATALOG_TOOLS } from './tools.js';

/**
 * Drives the real server over the REAL built catalog — the same
 * `packages/core/dist` the tarball ships — through the same `handle` the stdio
 * transport calls. No process, no pipe, no fixture catalog: a fixture would
 * prove the server can answer a catalog written to make it pass, which is the
 * one catalog nobody installs.
 */
const DIST_DIR = join(import.meta.dirname, '../../dist');
const source = readCatalogSource(DIST_DIR);
const server = createCatalogMcpServer(source);

let nextId = 0;
// Every method exercised through `request`/`call` in this file answers
// synchronously (see `server.ts`'s `CatalogMcpServer.handle` doc comment); the
// two async tools (`validate_props`, `validate_a2ui_payload`) have their own
// `await`ing tests in `validation.test.ts`. This throws, rather than silently
// stringifying a Promise, if that ever stops being true for a call made here.
function request(method: string, params?: Record<string, unknown>): JsonRpcResponse {
  const response = server.handle({
    jsonrpc: '2.0',
    id: ++nextId,
    method,
    ...(params ? { params } : {}),
  });
  if (!response) throw new Error(`${method} answered nothing`);
  if (response instanceof Promise) throw new Error(`${method} answered asynchronously; use await request(...)`);
  return response;
}

function call(name: string, args: Record<string, unknown> = {}): JsonRpcResponse {
  return request('tools/call', { name, arguments: args });
}

function structured(response: JsonRpcResponse): Record<string, unknown> {
  const value = response.result?.['structuredContent'];
  if (typeof value !== 'object' || value === null) {
    throw new Error(`no structuredContent: ${JSON.stringify(response)}`);
  }
  return value as Record<string, unknown>;
}

describe('catalog MCP server — handshake', () => {
  it('answers initialize with its protocol version, capabilities and package version', () => {
    const response = request('initialize', {
      protocolVersion: CATALOG_MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'test', version: '0' },
    });

    expect(response.error).toBeUndefined();
    expect(response.result?.['protocolVersion']).toBe(CATALOG_MCP_PROTOCOL_VERSION);
    expect(response.result?.['capabilities']).toEqual({
      tools: { listChanged: false },
      resources: { listChanged: false, subscribe: false },
      prompts: { listChanged: false },
    });
    expect(response.result?.['serverInfo']).toMatchObject({
      name: CATALOG_MCP_SERVER_NAME,
      version: source.catalog.packageVersion,
    });
  });

  it('answers a protocol version it does not speak with one it does', () => {
    const response = request('initialize', { protocolVersion: '1999-01-01' });
    expect(response.result?.['protocolVersion']).toBe(CATALOG_MCP_PROTOCOL_VERSION);
  });

  it('never answers a notification, including one it does not recognise', () => {
    expect(server.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(server.handle({ jsonrpc: '2.0', method: 'notifications/cancelled', params: {} })).toBeNull();
    expect(server.handle({ jsonrpc: '2.0', method: 'nothing/here' })).toBeNull();
  });

  it('answers ping with an empty result', () => {
    expect(request('ping').result).toEqual({});
  });

  it('refuses a batch and an unknown method with the right JSON-RPC codes', () => {
    const batchResponse = server.handle([{ jsonrpc: '2.0', id: 1, method: 'ping' }]);
    expect(batchResponse instanceof Promise).toBe(false);
    expect((batchResponse as JsonRpcResponse | null)?.error?.code).toBe(JSON_RPC_ERROR.invalidRequest);
    expect(request('surfaces/create').error?.code).toBe(JSON_RPC_ERROR.methodNotFound);
    const parseResponse = server.handleLine('{ not json');
    expect(parseResponse instanceof Promise).toBe(false);
    expect((parseResponse as JsonRpcResponse | null)?.error?.code).toBe(JSON_RPC_ERROR.parse);
  });
});

describe('catalog MCP server — tools', () => {
  it('lists exactly the documented tool set, each with an input schema', () => {
    const tools = request('tools/list').result?.['tools'] as { name: string; inputSchema: unknown }[];
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'add_component',
      'contrast_check',
      'generate_usage',
      'get_component_examples',
      'get_component_schema',
      'get_recipe',
      'get_tokens',
      'list_components',
      'list_recipes',
      'prepare_surface',
      'render_recipe',
      'search_components',
      'search_recipes',
      'theme_overrides',
      'validate_a2ui_payload',
      'validate_props',
      'widget_resource_metadata',
    ]);
    expect(tools).toHaveLength(CATALOG_TOOLS.length);
    for (const tool of tools) expect(tool.inputSchema).toMatchObject({ type: 'object' });
  });

  it('list_components returns every entry in the installed catalog', () => {
    const payload = structured(call('list_components'));
    expect(payload['count']).toBe(source.catalog.components.length);
    expect(payload['catalogId']).toBe(source.catalog.catalogId);
    const components = payload['components'] as { tag: string; name: string; summary: string; status: string }[];
    expect(components).toHaveLength(source.catalog.components.length);
    expect(components.map((component) => component.tag)).toEqual(
      source.catalog.components.map((component) => component.tagName),
    );
    for (const component of components) {
      expect(component.summary.length).toBeGreaterThan(0);
      expect(component.status).toBeTruthy();
    }
  });

  it('list_components filters by lifecycle status', () => {
    const stable = structured(call('list_components', { status: 'stable' }));
    expect(stable['count']).toBe(
      source.catalog.components.filter((component) => component.status === 'stable').length,
    );
    expect(call('list_components', { status: 'retired' }).error?.code).toBe(
      JSON_RPC_ERROR.invalidParams,
    );
  });

  it('get_component_schema returns the full contract for a known entry', () => {
    const payload = structured(call('get_component_schema', { tag: 'aui-tool-call-card' }));
    expect(payload['name']).toBe('ToolCallCard');
    expect(payload['import']).toBe('@ahling_dev/agent-ui-core/components/tool-call-card');

    const props = payload['props'] as { type: string; properties: Record<string, unknown>; required: string[] };
    expect(props.type).toBe('object');
    expect(props.required).toContain('state');
    expect(Object.keys(props.properties).length).toBeGreaterThan(0);

    expect(Array.isArray(payload['events'])).toBe(true);
    expect(Array.isArray(payload['slots'])).toBe(true);
    expect((payload['parts'] as string[]).length).toBeGreaterThan(0);
    // All five designed states plus ready — the vocabulary every surface owes.
    expect(Object.keys(payload['states'] as object).sort()).toEqual([
      'empty',
      'error',
      'loading',
      'offline',
      'ready',
      'streaming',
    ]);
  });

  it('returns PromptComposer named slots and A2UI eligibility to agent callers', () => {
    const payload = structured(call('get_component_schema', { tag: 'aui-prompt-composer' }));
    expect(payload['a2uiEligibility']).toBe('a2ui-eligible');
    expect((payload['slots'] as { name: string }[]).map(({ name }) => name)).toEqual([
      'toolbar',
      'attachments',
      'send-glyph',
    ]);
  });

  it('finds an entry by name, by bare tag, and by full tag', () => {
    for (const selector of [
      { name: 'ToolCallCard' },
      { tag: 'tool-call-card' },
      { tag: 'aui-tool-call-card' },
    ]) {
      expect(structured(call('get_component_schema', selector))['tag']).toBe('aui-tool-call-card');
    }
  });

  it('reports an unknown entry as a tool error, and a missing selector as invalid params', () => {
    const unknown = call('get_component_schema', { tag: 'aui-not-a-component' });
    expect(unknown.error).toBeUndefined();
    expect(unknown.result?.['isError']).toBe(true);
    expect(JSON.stringify(unknown.result?.['content'])).toContain('aui-not-a-component');

    expect(call('get_component_schema').error?.code).toBe(JSON_RPC_ERROR.invalidParams);
    expect(call('no_such_tool').error?.code).toBe(JSON_RPC_ERROR.invalidParams);
  });

  it('get_component_examples returns the props the entry actually renders, with a snippet', () => {
    const payload = structured(call('get_component_examples', { tag: 'aui-stat-tile' }));
    const examples = payload['examples'] as { props: Record<string, unknown>; html: string }[];
    expect(examples).toHaveLength(1);

    const entry = source.catalog.components.find((component) => component.tagName === 'aui-stat-tile');
    expect(examples[0]?.props).toEqual(entry?.preview?.props);
    expect(examples[0]?.html).toContain('<aui-stat-tile');
    expect(examples[0]?.html).toContain('state="ready"');
  });

  it('every entry that publishes a preview answers get_component_examples with it', () => {
    const withPreview = source.catalog.components.filter((component) => component.preview);
    expect(withPreview.length).toBeGreaterThan(0);
    for (const component of withPreview) {
      const payload = structured(call('get_component_examples', { tag: component.tagName }));
      expect((payload['examples'] as unknown[]).length, component.tagName).toBe(1);
    }
  });

  it('lists presentation options and returns the selected variant without losing the sample', () => {
    const initial = structured(call('get_component_examples', { name: 'Badge' }));
    expect(initial['presentation']).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'variant:outline', property: 'variant', value: 'outline' }),
    ]));

    const selected = structured(call('get_component_examples', { name: 'Badge', presentation: 'variant:outline' }));
    const entry = source.catalog.components.find((component) => component.name === 'Badge');
    expect(selected['examples']).toEqual([
      expect.objectContaining({
        name: 'variant:outline',
        props: { ...entry?.preview?.props, variant: 'outline' },
        html: expect.stringContaining('variant="outline"'),
      }),
    ]);
    expect(call('get_component_examples', { name: 'Badge', presentation: 'variant:imaginary' }).error?.code)
      .toBe(JSON_RPC_ERROR.invalidParams);
  });

  it('discovers a presentation for every component and returns the exact authored props', () => {
    for (const entry of source.catalog.components) {
      const payload = structured(call('get_component_examples', { name: entry.name }));
      expect(payload['presentation'], entry.name).not.toHaveLength(0);
      for (const preset of entry.presentations ?? []) {
        expect(payload['presentation']).toContainEqual({
          name: preset.name, label: preset.label, description: preset.description,
        });
        const selected = structured(call('get_component_examples', { name: entry.name, presentation: preset.name }));
        expect(selected['examples']).toEqual([expect.objectContaining({
          name: preset.name, props: preset.props, html: expect.stringContaining(`<${entry.tagName}`),
        })]);
      }
    }
  });

  it('keeps explicit false and structured options in the runnable HTML', () => {
    const selected = structured(call('get_component_examples', { name: 'FilterBar', presentation: 'showCounts:false' }));
    const entry = source.catalog.components.find((component) => component.name === 'FilterBar');
    expect(selected['examples']).toEqual([expect.objectContaining({
      props: { ...entry?.preview?.props, showCounts: false },
      html: expect.stringMatching(/<script>[\s\S]*"options": \[[\s\S]*"showCounts": false[\s\S]*<\/script>/),
    })]);
  });

  it('search_components puts a tool call awaiting approval first', () => {
    const payload = structured(call('search_components', { intent: 'show a tool call awaiting approval' }));
    const hits = payload['hits'] as { tag: string; score: number; why: string }[];
    expect(hits.length).toBeGreaterThan(0);
    expect(['aui-tool-call-card', 'aui-approval-card']).toContain(hits[0]?.tag);
    expect(hits[0]?.why).toBeTruthy();
    // Ranked, not merely filtered.
    expect(hits[0]?.score).toBeGreaterThan(hits[hits.length - 1]?.score ?? 0);
  });

  it('search_components honours its limit and requires an intent', () => {
    const payload = structured(call('search_components', { intent: 'a table of records', limit: 2 }));
    expect((payload['hits'] as unknown[]).length).toBeLessThanOrEqual(2);
    expect(call('search_components', {}).error?.code).toBe(JSON_RPC_ERROR.invalidParams);
    expect(call('search_components', { intent: 'x', limit: 1.5 }).error?.code).toBe(
      JSON_RPC_ERROR.invalidParams,
    );
  });

  it('get_tokens returns the --aui-* contract with literal defaults', () => {
    const payload = structured(call('get_tokens'));
    const tokens = payload['tokens'] as { name: string; default?: string }[];
    expect(tokens.length).toBeGreaterThan(0);
    expect(payload['count']).toBe(tokens.length);
    for (const token of tokens) expect(token.name.startsWith('--aui-')).toBe(true);
    expect(tokens.every((token) => typeof token.default === 'string')).toBe(true);

    const filtered = structured(call('get_tokens', { prefix: '--aui-color' }));
    expect((filtered['tokens'] as unknown[]).length).toBeGreaterThan(0);
    expect((filtered['tokens'] as unknown[]).length).toBeLessThan(tokens.length);
  });
});

describe('catalog MCP server — resources', () => {
  it('lists the three whole-catalog resources, one per docs page, plus one per entry', () => {
    const resources = request('resources/list').result?.['resources'] as { uri: string }[];
    expect(resources).toHaveLength(source.catalog.components.length + 3 + source.docs.length);
    expect(source.docs.length).toBeGreaterThan(0);
    const uris = new Set(resources.map((resource) => resource.uri));
    for (const doc of source.docs) expect(uris.has(`docs://${doc.path}`)).toBe(true);
    for (const uri of [CATALOG_RESOURCE_URI, LLMS_RESOURCE_URI, SKILL_RESOURCE_URI]) {
      expect(uris.has(uri)).toBe(true);
    }
    for (const component of source.catalog.components) {
      expect(uris.has(`${CATALOG_RESOURCE_URI}/${component.tagName}`)).toBe(true);
    }
  });

  it('reads llms.txt verbatim', () => {
    const contents = request('resources/read', { uri: LLMS_RESOURCE_URI }).result?.['contents'] as {
      uri: string;
      mimeType: string;
      text: string;
    }[];
    expect(contents).toHaveLength(1);
    expect(contents[0]?.mimeType).toBe('text/plain');
    expect(contents[0]?.text).toBe(source.llmsTxt);
    expect(contents[0]?.text).toContain('aui-tool-call-card');
  });

  it('reads one entry, the whole catalog, and the skill', () => {
    const one = request('resources/read', { uri: `${CATALOG_RESOURCE_URI}/aui-diff` }).result?.[
      'contents'
    ] as { text: string }[];
    expect(JSON.parse(one[0]?.text ?? '{}')).toMatchObject({ name: 'DiffView', tagName: 'aui-diff' });

    const whole = request('resources/read', { uri: CATALOG_RESOURCE_URI }).result?.['contents'] as {
      text: string;
    }[];
    expect(JSON.parse(whole[0]?.text ?? '{}').components).toHaveLength(source.catalog.components.length);

    const skill = request('resources/read', { uri: SKILL_RESOURCE_URI }).result?.['contents'] as {
      text: string;
    }[];
    expect(skill[0]?.text).toBe(source.skill);
  });

  it('reads one docs page verbatim, by its docs:// uri', () => {
    const [doc] = source.docs;
    if (!doc) throw new Error('no docs were built into dist/docs');
    const contents = request('resources/read', { uri: `docs://${doc.path}` }).result?.['contents'] as {
      mimeType: string;
      text: string;
    }[];
    expect(contents).toHaveLength(1);
    expect(contents[0]?.mimeType).toBe('text/markdown');
    expect(contents[0]?.text).toBe(doc.text);
  });

  it('refuses a uri it publishes nothing at', () => {
    expect(request('resources/read', { uri: 'catalog://components/aui-nope' }).error?.code).toBe(
      JSON_RPC_ERROR.invalidParams,
    );
    expect(request('resources/read', { uri: 'file:///etc/passwd' }).error?.code).toBe(
      JSON_RPC_ERROR.invalidParams,
    );
    expect(request('resources/read').error?.code).toBe(JSON_RPC_ERROR.invalidParams);
  });
});

describe('oversized tool arguments', () => {
  it('are refused before any tool reads them', () => {
    for (const tool of CATALOG_TOOLS) {
      const response = call(tool.name, { props: Array(300_000).fill({}) });
      expect(response.error, tool.name).toMatchObject({
        code: JSON_RPC_ERROR.invalidParams,
        message: expect.stringContaining('Tool arguments hold at most 100000 values.'),
      });
    }
  });
});
