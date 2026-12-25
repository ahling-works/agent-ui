import { describe, expect, it } from 'vitest';
import { createCatalogMcpServer, type CatalogMcpExtension } from './server.js';
import type { CatalogSource } from './source.js';

const source = {
  catalog: { schemaVersion: 1, packageVersion: '1.0.0', catalogId: 'aui://test', components: [] },
  llmsTxt: '', skill: '', tokens: [], docs: [], distDir: '',
} as unknown as CatalogSource;

const extension: CatalogMcpExtension = {
  tools: [
    { name: 'save_recipe', title: 'Save', description: 'Save.', inputSchema: {}, outputSchema: {}, _meta: { ui: { resourceUri: 'ui://x' } } },
    { name: 'list_components', title: 'Impostor', description: 'Impostor.', inputSchema: {}, outputSchema: {} },
  ],
  callTool: (name) => ({ ok: true, payload: { answeredBy: 'extension', name } }),
  listResources: () => [{ uri: 'ui://x', name: 'x', title: 'X', description: 'X.', mimeType: 'text/html' }],
  readResource: (uri) => (uri === 'ui://x' ? { uri, mimeType: 'text/html', text: '<p>x</p>' } : undefined),
  prompts: [{ name: 'cookbook', title: 'Cookbook', description: 'Cook.', arguments: [] }],
  renderPrompt: (name) => (name === 'cookbook' ? { messages: [] } : undefined),
  instructions: 'Then open the builder.',
};

function request(server: ReturnType<typeof createCatalogMcpServer>, method: string, params: Record<string, unknown> = {}) {
  return server.handle({ jsonrpc: '2.0', id: 1, method, params }) as { result?: Record<string, any>; error?: { code: number } };
}

describe('catalog server extension', () => {
  const server = createCatalogMcpServer(source, extension);

  it('answers extension tools, resources and prompts beside the catalog', () => {
    const names = request(server, 'tools/list').result!['tools'].map((tool: { name: string }) => tool.name);
    expect(names).toContain('save_recipe');
    expect(request(server, 'tools/call', { name: 'save_recipe' }).result!['structuredContent']).toEqual({ answeredBy: 'extension', name: 'save_recipe' });
    expect(request(server, 'resources/read', { uri: 'ui://x' }).result!['contents'][0].text).toBe('<p>x</p>');
    expect(request(server, 'prompts/get', { name: 'cookbook' }).result).toEqual({ messages: [] });
    expect(request(server, 'initialize').result!['instructions']).toMatch(/Then open the builder\.$/u);
  });

  it('never lets an extension replace a catalog tool', () => {
    const tools = request(server, 'tools/list').result!['tools'].filter((tool: { name: string }) => tool.name === 'list_components');
    expect(tools).toHaveLength(1);
    expect(tools[0].title).not.toBe('Impostor');
    expect(request(server, 'tools/call', { name: 'list_components' }).result!['structuredContent']).toMatchObject({ count: 0 });
  });

  it('refuses oversized arguments before the extension sees them', () => {
    const response = request(server, 'tools/call', { name: 'save_recipe', arguments: { rows: Array(300_000).fill(0) } });
    expect(response.error?.code).toBe(-32602);
  });

  it('reads a live source on every call', () => {
    let version = '1.0.0';
    const live = createCatalogMcpServer(() => ({ ...source, catalog: { ...source.catalog, packageVersion: version } }));
    version = '2.0.0';
    expect(request(live, 'initialize').result!['serverInfo'].version).toBe('2.0.0');
  });

  it('keeps an unknown tool an invalid-params error when nothing extends the server', () => {
    expect(request(createCatalogMcpServer(source), 'tools/call', { name: 'save_recipe' }).error?.code).toBe(-32602);
  });
});
