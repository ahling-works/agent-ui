// The entry Node resolves, through the "node" condition in package.json. It
// differs from index.ts in one way: without a catalog it loads the installed one.
import { buildAgentUi, type AgentUi } from './agent-ui.js';
import type { AgentUiOptions } from './index.js';

export * from './index.js';

export async function createAgentUi(options: AgentUiOptions = {}): Promise<AgentUi> {
  if (options.catalog) return buildAgentUi(options.catalog, options.recipes ?? []);
  const { loadInstalledCatalog } = await import('./installed-catalog.js');
  const installed = await loadInstalledCatalog();
  return buildAgentUi(installed.catalog, options.recipes ?? installed.recipes);
}
