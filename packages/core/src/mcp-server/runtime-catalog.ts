import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import type { validationMessage } from '../validation-messages.js';
import type { CatalogSource } from './source.js';

/**
 * The Zod props schema for one manifest entry, loaded from the SAME built
 * modules `scripts/catalog.mts` reads to project the Blazor catalog —
 * `packages/core/dist/index.js` plus every component's own built module.
 *
 * `catalog-document.ts` deliberately types `catalog.json` on its own rather
 * than importing `../manifest.js`, so that most of this server never pulls
 * Lit into a DOM-less process. `validate_props` and `generate_usage` are the
 * two tools that genuinely need the live schema rather than its JSON-schema
 * projection, so THIS module — imported only by them, only when called —
 * carries that cost lazily instead of at server start-up.
 *
 * This is safe under plain Node with no DOM and no jsdom: `lit` ships a
 * `"node"` package-export condition whose `@customElement` decorator is a
 * no-op (no `customElements.define`), so importing a built component module
 * registers its manifest entry without ever touching a browser global. The
 * build pipeline already relies on exactly this to project the Blazor
 * catalog; nothing new is asked of Lit or of Node here.
 */
export interface RuntimePropsSchema {
  readonly safeParse: (value: unknown, options?: { readonly error: typeof validationMessage }) =>
    | { readonly success: true; readonly data: unknown }
    | {
        readonly success: false;
        readonly error: { readonly issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[] };
      };
}

export interface RuntimeCatalogEntry {
  readonly name: string;
  readonly tagName: string;
  readonly props: RuntimePropsSchema;
}

interface ManifestModule {
  readonly getCatalog: () => readonly RuntimeCatalogEntry[];
}

const cache = new Map<string, Promise<ReadonlyMap<string, RuntimeCatalogEntry>>>();

async function load(distDir: string, components: CatalogSource['catalog']['components']): Promise<ReadonlyMap<string, RuntimeCatalogEntry>> {
  const packageRoot = join(distDir, '..');
  // `distDir` is `<packageRoot>/dist`; `modulePath` in catalog.json is
  // written relative to `packageRoot` (e.g. `dist/components/badge/badge.js`),
  // so it is resolved against the package root, not against `distDir` itself.
  const indexUrl = pathToFileURL(join(distDir, 'index.js')).href;
  const core = (await import(indexUrl)) as ManifestModule;
  for (const component of components) {
    await import(pathToFileURL(join(packageRoot, component.modulePath)).href);
  }
  const entries = core.getCatalog();
  return new Map(entries.map((entry) => [entry.name, entry]));
}

/**
 * Every manifest entry's live Zod props schema, keyed by entry `name`. Loaded
 * once per `distDir` and cached: importing 81 component modules is cheap once
 * but not something a tool should redo on every call.
 */
export function loadRuntimeCatalog(source: CatalogSource): Promise<ReadonlyMap<string, RuntimeCatalogEntry>> {
  const cached = cache.get(source.distDir);
  if (cached) return cached;
  const loading = load(source.distDir, source.catalog.components);
  cache.set(source.distDir, loading);
  return loading;
}

/** Test-only: forces the next call to reload rather than reuse a cached map. */
export function resetRuntimeCatalogCache(): void {
  cache.clear();
}
