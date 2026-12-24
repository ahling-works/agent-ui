import { DEFAULT_CATALOG_STATUS, type CatalogEntry } from '@ahling_dev/agent-ui-core';
import { searchComponents, type SearchHit } from '@ahling_dev/agent-ui-core/search';

export interface ComponentCollection {
  /** Every loaded catalog entry. */
  list(): readonly CatalogEntry[];
  /** Ranks entries against a plain-language intent, best first. */
  search(intent: string, limit?: number): readonly SearchHit[];
  /** The live entry: its Zod `props`, slots, events, guidance and preview. */
  get(name: string): CatalogEntry | undefined;
}

export function createComponentCollection(catalog: readonly CatalogEntry[]): ComponentCollection {
  const searchable = catalog.map((entry) => ({ ...entry, status: entry.status ?? DEFAULT_CATALOG_STATUS }));
  return {
    list: () => catalog,
    search: (intent, limit) => searchComponents(searchable, intent, limit),
    get: (name) => catalog.find((entry) => entry.name === name),
  };
}
