import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { createCatalogMcpServer, type JsonRpcResponse } from './server.js';
import { readCatalogSource } from './source.js';
import { validateA2uiPayload, type A2uiLoader } from './validation.js';
import { callToolInProcess, toolStructuredContent } from './spawn-server.test-helper.js';

const source = readCatalogSource(join(import.meta.dirname, '../../dist'));

/**
 * Deliberately does NOT call `resetRuntimeCatalogCache` between tests — see
 * the identical note in `scaffolding.test.ts`.
 */
function serverAsync() {
  const server = createCatalogMcpServer(source);
  let nextId = 0;
  async function call(name: string, args: Record<string, unknown> = {}): Promise<JsonRpcResponse> {
    const response = await Promise.resolve(
      server.handle({ jsonrpc: '2.0', id: ++nextId, method: 'tools/call', params: { name, arguments: args } }),
    );
    if (!response) throw new Error(`${name} answered nothing`);
    return response;
  }
  function structured(response: JsonRpcResponse): Record<string, unknown> {
    const value = response.result?.['structuredContent'];
    if (typeof value !== 'object' || value === null) throw new Error(`no structuredContent: ${JSON.stringify(response)}`);
    return value as Record<string, unknown>;
  }
  return { call, structured };
}

describe('validate_props', () => {
  // Through a real child process — see spawn-server.test-helper.ts for why
  // `runtime-catalog.ts`'s dynamic import of every built component module
  // cannot run reliably inside Vitest's own module runner.
  it('accepts props that satisfy the real schema, loaded from the built module', () => {
    const payload = toolStructuredContent(
      callToolInProcess('validate_props', { tag: 'aui-tool-call-card', props: { toolName: 'search', phase: 'succeeded', state: 'ready' } }),
    );
    expect(payload['valid']).toBe(true);
    expect(payload['tag']).toBe('aui-tool-call-card');
  });

  it('reports every issue by field path for props that violate the schema', () => {
    const payload = toolStructuredContent(
      callToolInProcess('validate_props', { tag: 'aui-tool-call-card', props: { state: 'not-a-real-state' } }),
    );
    expect(payload['valid']).toBe(false);
    const issues = payload['issues'] as { path: string; message: string }[];
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some((issue) => issue.path === 'state')).toBe(true);
  });

  it('answers invalid params for a missing selector or a non-object props', async () => {
    const { call } = serverAsync();
    expect((await call('validate_props', { props: {} })).error?.code).toBe(-32602);
    expect((await call('validate_props', { tag: 'aui-badge', props: 'nope' })).error?.code).toBe(-32602);
    expect((await call('validate_props', { tag: 'aui-badge' })).error?.code).toBe(-32602);
  });

  it('answers a tool error, not a protocol error, for an unknown entry', async () => {
    const { call } = serverAsync();
    const response = await call('validate_props', { tag: 'aui-not-a-component', props: {} });
    expect(response.error).toBeUndefined();
    expect(response.result?.['isError']).toBe(true);
  });
});

describe('validate_a2ui_payload — with an injected loader (unit)', () => {
  const fakeSchema = {
    safeParse: (value: unknown) => {
      if (typeof value === 'object' && value !== null && 'version' in value) {
        return { success: true as const };
      }
      return { success: false as const, error: { issues: [{ path: ['version'], message: 'Required' }] } };
    },
  };
  const fakeLoader: A2uiLoader = () => Promise.resolve({ a2uiAgentMessageSchema: fakeSchema });

  it('reports valid: true for a payload the injected schema accepts', async () => {
    const outcome = await validateA2uiPayload({ payload: { version: 'v1.0' } }, fakeLoader);
    expect(outcome).toEqual({ ok: true, payload: { valid: true } });
  });

  it('reports issues by path for a payload the injected schema rejects', async () => {
    const outcome = await validateA2uiPayload({ payload: {} }, fakeLoader);
    expect(outcome.ok).toBe(true);
    expect(outcome.ok && outcome.payload['valid']).toBe(false);
    expect(outcome.ok && outcome.payload['issues']).toEqual([{ path: 'version', message: 'Required' }]);
  });

  it('names the missing package in a clear tool error when the loader rejects', async () => {
    const failingLoader: A2uiLoader = () => Promise.reject(new Error('Cannot find module'));
    const outcome = await validateA2uiPayload({ payload: {} }, failingLoader);
    expect(outcome.ok).toBe(false);
    expect(!outcome.ok && outcome.invalidParams).toBe(false);
    expect(!outcome.ok && outcome.message).toContain('@ahling_dev/agent-ui-a2ui');
  });

  it('refuses an oversized payload before loading the schema that would read it', async () => {
    const unread: A2uiLoader = () => Promise.reject(new Error('loaded the schema'));
    const outcome = await validateA2uiPayload({ payload: Array(100_000).fill({}) }, unread);
    expect(outcome).toEqual({ ok: false, invalidParams: true, message: 'Tool arguments hold at most 100000 values.' });
    const hidden = Object.defineProperty({}, 'payload', { value: Array(100_000).fill({}) });
    expect(await validateA2uiPayload(hidden, unread)).toEqual(outcome);
  });

  it('requires "payload", as invalid params', async () => {
    const outcome = await validateA2uiPayload({}, fakeLoader);
    expect(outcome).toEqual({ ok: false, invalidParams: true, message: '"payload" is required.' });
  });
});

describe('validate_a2ui_payload — through the server, with the DEFAULT loader', () => {
  it('names @ahling_dev/agent-ui-a2ui when it is not resolvable from here', async () => {
    // `packages/core` never depends on `packages/a2ui` (the dependency runs
    // the other way — see `validation.ts`'s doc comment), so from THIS test's
    // own module resolution the package genuinely is not installed, and this
    // proves the wrapper's real (non-injected) failure path end to end. The
    // opposite case — the package IS resolvable, because a consumer installed
    // both — is proven by `tools/mcp-server-a2ui-integration.ts`, run from a
    // place in the workspace that actually has `@ahling_dev/agent-ui-a2ui` in
    // its own dependency graph.
    const { call } = serverAsync();
    const response = await call('validate_a2ui_payload', { payload: { version: 'v1.0' } });
    expect(response.error).toBeUndefined();
    expect(response.result?.['isError']).toBe(true);
    expect(JSON.stringify(response.result?.['content'])).toContain('@ahling_dev/agent-ui-a2ui');
  });
});
