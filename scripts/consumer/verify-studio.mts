import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const TIMEOUT_MS = 20_000;

/** A line-delimited JSON-RPC client over the installed command's own stdio. */
function connect(command: string, args: readonly string[], cwd: string) {
  const env = { ...process.env, XDG_STATE_HOME: join(cwd, 'state') };
  const child = spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'inherit'], shell: process.platform === 'win32' });
  const waiting = new Map<number, (message: any) => void>();
  createInterface({ input: child.stdout }).on('line', (line) => {
    const message = JSON.parse(line);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });
  let id = 0;
  return {
    async request(method: string, params: Record<string, unknown> = {}): Promise<any> {
      id += 1;
      const answer = Promise.withResolvers<any>();
      waiting.set(id, answer.resolve);
      const timer = setTimeout(() => answer.reject(new Error(`agent-ui-studio did not answer ${method}`)), TIMEOUT_MS);
      child.once('exit', (code) => answer.reject(new Error(`agent-ui-studio exited ${code} before answering ${method}`)));
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      const message = await answer.promise.finally(() => clearTimeout(timer));
      assert.equal(message.error, undefined, JSON.stringify(message.error));
      return message.result;
    },
    close: () => child.stdin.end(),
  };
}

/** Installs nothing: drives the already-packed studio the way an MCP client does. */
export async function verifyStudio(consumer: string, version: string): Promise<void> {
  const project = join(consumer, 'studio-project');
  await mkdir(project);
  const shim = join(consumer, 'node_modules', '.bin', process.platform === 'win32' ? 'agent-ui-studio.cmd' : 'agent-ui-studio');
  const client = connect(shim, ['--recipes', 'recipes'], project);
  try {
    const hello = await client.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'verify-packages', version } });
    assert.equal(hello.serverInfo.version, version);
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.request('tools/call', { name, arguments: args });
      assert.notEqual(result.isError, true, result.content?.[0]?.text);
      return result.structuredContent;
    };
    const { draftId, ready } = await call('open_recipe_builder', {
      root: { component: 'Stack', props: { state: 'ready' }, children: [{ component: 'Badge', props: { label: 'Ready', state: 'ready' } }] },
    });
    assert.equal(ready, true);
    await call('edit_recipe_draft', {
      draftId,
      summary: 'Named it',
      operations: [{ op: 'set-details', name: 'packed-proof', title: 'Packed proof', summary: 'Saved by the packed studio.', category: 'custom', whenToUse: ['Use to prove the package.'] }],
    });
    await call('save_recipe', { draftId });
    assert.deepEqual(await readdir(join(project, 'recipes')), ['packed-proof.recipe.json']);
    const found = await call('get_recipe', { name: 'packed-proof' });
    assert.match(JSON.stringify(found), /aui-badge/);

    // Claude runs a second copy for the builder on screen, which has to find the same draft.
    const panel = connect(shim, ['--recipes', 'recipes'], project);
    try {
      const seen = await panel.request('tools/call', { name: 'sync_recipe_draft', arguments: { draftId, knownRevision: 1 } });
      assert.equal(seen.structuredContent?.recipe?.title, 'Packed proof', JSON.stringify(seen));
    } finally {
      panel.close();
    }
  } finally {
    client.close();
  }
  console.log('VERIFIED packed studio opens, edits and saves a recipe, serves it back over stdio, and shares its draft with a second copy');
}
