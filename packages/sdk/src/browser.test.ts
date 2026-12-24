// @vitest-environment node
import { join } from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { createAgentUi, type AgentUiOptions } from './index.js';
import { createAgentUi as createNodeAgentUi } from './index.node.js';

const installed = await createNodeAgentUi();
const catalog: NonNullable<AgentUiOptions['catalog']> = installed.components.list();

describe('the browser entry', () => {
  it('bundles for a browser without any Node module', async () => {
    const { metafile } = await build({
      entryPoints: [join(import.meta.dirname, 'index.ts')],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      write: false,
      metafile: true,
      logLevel: 'silent',
    });
    const inputs = Object.keys(metafile.inputs);
    expect(inputs.some((path) => path.endsWith('mcp-server/search.js'))).toBe(true);
    expect(inputs.filter((path) => /installed-catalog|mcp-server\/(?!search\.js)/.test(path))).toEqual([]);
  });

  it('works from a catalog the host loaded', async () => {
    const ui = await createAgentUi({ catalog });
    const surface = ui.surface('browser', ui.Badge({ label: 'Ready', state: 'ready' }));
    expect(surface.issues()).toEqual([]);
    expect(ui.recipes.list()).toEqual([]);
    expect(() => ui.recipes.open('dashboard')).toThrow('Pass `recipes`');
  });

  it('asks for a catalog when it has none', async () => {
    await expect(createAgentUi()).rejects.toThrow('needs a loaded catalog');
  });

  it('reports an entry the loaded catalog lacks instead of crashing', async () => {
    const ui = await createAgentUi({ catalog: catalog.filter(({ name }) => name !== 'Badge') });
    const surface = ui.surface('partial', ui.Badge({ label: 'Ready', state: 'ready' }));
    expect(surface.issues()).toMatchObject([{ code: 'unknown-component', nodeId: 'root' }]);
  });
});
