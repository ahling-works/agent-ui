import { beforeAll, describe, expect, it } from 'vitest';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { missingPreviewAssets } from './preview-assets.js';
import { PREVIEW_ASSETS_DIR } from '../visual/page.js';

beforeAll(loadRealCatalog);

/**
 * Closes #100: Avatar's preview pointed at `./avatar-preview.png`, which did
 * not exist anywhere in the repo, so every builder that mounted Avatar's
 * `ready` preview rendered its silent 404-to-initials fallback instead of
 * the picture. This guard is the fix's regression lock -- manifest-driven
 * (it walks the real catalog, never a per-component list), so a future
 * component whose preview names a relative image, and forgets to ship it
 * under `tools/preview-assets/`, fails here instead of shipping a quiet
 * broken image the way Avatar's did.
 */
describe('preview asset references (#100)', () => {
  it('every relative asset a preview references exists under tools/preview-assets/', () => {
    const missing = missingPreviewAssets(getCatalog(), PREVIEW_ASSETS_DIR);
    expect(missing).toEqual([]);
  });

  it('flags a planted reference to a missing asset -- red proof', () => {
    // Not a real catalog entry: a synthetic fixture proving the checker
    // itself fails loudly on exactly the defect #100 reported, rather than
    // only ever seeing a repo that already passes.
    const planted = [
      { name: 'PlantedFixture', preview: { props: { imageUrl: './missing.png#aui-catalog-preview' } } },
    ];

    expect(missingPreviewAssets(planted, PREVIEW_ASSETS_DIR)).toEqual([
      { entry: 'PlantedFixture', ref: './missing.png' },
    ]);
  });

  it('ignores strings that are not relative asset references', () => {
    const planted = [
      {
        name: 'PlantedFixture',
        preview: {
          props: {
            label: 'not an asset',
            absoluteUrl: 'https://example.com/pic.png',
            note: './readme.md',
          },
        },
      },
    ];

    expect(missingPreviewAssets(planted, PREVIEW_ASSETS_DIR)).toEqual([]);
  });
});
