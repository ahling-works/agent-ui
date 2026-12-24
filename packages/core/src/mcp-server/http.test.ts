// @vitest-environment node
//
// happy-dom's `fetch` enforces same-origin/CORS like a real browser, and
// refuses a cross-origin request to the ephemeral localhost port this test
// starts. The `node` environment uses Node's own `fetch`, which has no such
// restriction — the right behavior for a server-side HTTP client test.
import { afterEach, describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { createCatalogMcpServer } from './server.js';
import { readCatalogSource } from './source.js';
import { startHttpServer, type HttpServerHandle } from './http.js';

const source = readCatalogSource(join(import.meta.dirname, '../../dist'));

let handle: HttpServerHandle | undefined;
afterEach(async () => {
  await handle?.close();
  handle = undefined;
});

async function post(url: string, body: unknown): Promise<{ status: number; json: unknown }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const status = response.status;
  const json = status === 204 ? undefined : await response.json();
  return { status, json };
}

describe('Streamable HTTP transport', () => {
  it('binds 127.0.0.1 on an ephemeral port and round-trips initialize and tools/list', async () => {
    handle = await startHttpServer(createCatalogMcpServer(source), { port: 0 });
    expect(handle.host).toBe('127.0.0.1');
    expect(handle.port).toBeGreaterThan(0);
    const base = `http://${handle.host}:${handle.port}`;

    const initialize = await post(base + '/', { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect(initialize.status).toBe(200);
    expect((initialize.json as { result: { serverInfo: { name: string } } }).result.serverInfo.name).toBe('agent-ui-kit');

    const list = await post(base + '/', { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(list.status).toBe(200);
    const tools = (list.json as { result: { tools: { name: string }[] } }).result.tools;
    expect(tools.length).toBeGreaterThan(10);
  });

  it('answers a notification with 204 No Content, never a body', async () => {
    handle = await startHttpServer(createCatalogMcpServer(source), { port: 0 });
    const response = await fetch(`http://${handle.host}:${handle.port}/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    });
    expect(response.status).toBe(204);
  });

  it('refuses GET with 405, and an unrecognised path with 404', async () => {
    handle = await startHttpServer(createCatalogMcpServer(source), { port: 0 });
    const base = `http://${handle.host}:${handle.port}`;
    expect((await fetch(base + '/')).status).toBe(405);
    expect((await fetch(base + '/nope', { method: 'POST', body: '{}' })).status).toBe(404);
  });

  it('accepts an explicit host', async () => {
    handle = await startHttpServer(createCatalogMcpServer(source), { port: 0, host: '127.0.0.1' });
    expect(handle.host).toBe('127.0.0.1');
  });

  it('refuses a POST that a page on another site sent', async () => {
    handle = await startHttpServer(createCatalogMcpServer(source), { port: 0 });
    const post = (origin?: string) => fetch(`http://127.0.0.1:${handle!.port}/`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain', ...(origin ? { origin } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    }).then((response) => response.status);
    expect(await post()).toBe(200);
    expect(await post('http://localhost:5173')).toBe(200);
    expect(await post('https://evil.example')).toBe(403);
    expect(await post('http://localhost.evil.example')).toBe(403);
    expect(await post('null')).toBe(403);
  });
});
