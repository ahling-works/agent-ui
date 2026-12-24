import type { CatalogEntry } from '@ahling_dev/agent-ui-core';
import { loadRuntimeCatalog, readCatalogSource } from '@ahling_dev/agent-ui-core/mcp-server';
import type { RecipeSource } from './recipes.js';

/** The catalog and recipes of the installed core package, with live Zod schemas. Node only. */
export async function loadInstalledCatalog(): Promise<{
  readonly catalog: readonly CatalogEntry[];
  readonly recipes: readonly RecipeSource[];
}> {
  const source = readCatalogSource();
  const entries = await loadRuntimeCatalog(source);
  return {
    // The loader types only the fields the MCP tools read; the values are the registry's own entries.
    catalog: [...entries.values()] as unknown as readonly CatalogEntry[],
    recipes: source.recipes?.recipes ?? [],
  };
}
