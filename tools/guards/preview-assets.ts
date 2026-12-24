import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { CatalogEntry } from '@ahling_dev/agent-ui-core';

/**
 * A same-origin relative asset reference the way `avatar.ts`'s preview
 * writes one: `./avatar-preview.png`. Deliberately narrow -- an absolute
 * URL, a data URI, or a bare filename with no leading `./` is not a
 * same-origin relative reference and is out of scope for this guard.
 */
const ASSET_REF = /^\.\/.+\.(?:png|jpe?g|svg|webp|gif)$/i;

/**
 * Walks a preview prop value (object, array, or primitive) and collects
 * every string that looks like a relative asset reference. Recursive so a
 * reference nested inside an array or nested object (a list of sample rows
 * with an `avatarUrl` field, say) is found the same as a top-level one --
 * this guard is manifest-driven precisely because it does not assume which
 * prop, or how deep, a future component's asset reference lives at.
 */
function collectAssetRefs(value: unknown, refs: Set<string>): void {
  if (typeof value === 'string') {
    const path = value.split('#', 1)[0] ?? value;
    if (ASSET_REF.test(path)) refs.add(path);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAssetRefs(item, refs);
    return;
  }
  if (value && typeof value === 'object') {
    for (const nested of Object.values(value)) collectAssetRefs(nested, refs);
  }
}

/** Every relative asset reference a catalog entry's curated preview names. */
export function previewAssetRefs(entry: Pick<CatalogEntry, 'preview'>): string[] {
  const refs = new Set<string>();
  if (entry.preview) collectAssetRefs(entry.preview.props, refs);
  return [...refs];
}

export type MissingPreviewAsset = { readonly entry: string; readonly ref: string };

/**
 * Every relative preview asset reference, across every catalog entry, whose
 * named file does not exist under `assetsDir`. A relative reference always
 * takes the form `./<filename>` (see `ASSET_REF` above) so resolving it
 * against `assetsDir` is a plain basename join -- the same flat, no-nesting
 * assumption `tools/visual/page.ts`'s `stagePreviewAssets` and
 * `docs-site/build.mts` both make when they copy this directory.
 */
export function missingPreviewAssets(
  entries: ReadonlyArray<Pick<CatalogEntry, 'name' | 'preview'>>,
  assetsDir: string,
): MissingPreviewAsset[] {
  const missing: MissingPreviewAsset[] = [];
  for (const entry of entries) {
    for (const ref of previewAssetRefs(entry)) {
      const filename = ref.slice(2);
      if (!existsSync(join(assetsDir, filename))) {
        missing.push({ entry: entry.name, ref });
      }
    }
  }
  return missing;
}
