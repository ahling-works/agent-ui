// Bare specifier — see define.ts's header comment for why a relative import
// of manifest.js would be the wrong (permanently separate) module instance
// under Vitest. CATALOG_ID is a plain constant, so identity does not matter
// for IT, but keeping every catalog-touching import in one place is worth
// the consistency.
import { CATALOG_ID } from '@ahling_dev/agent-ui-core';
import type { RecipeTheme } from './appearance.js';
import { flattenRecipeMarkup, type RecipeNode } from './markup.js';

/**
 * Derives a recipe's declarative payload from its controlled-mode tree,
 * rather than asking every recipe file to hand-author a second, parallel
 * description of the same composition. `guard 2` (the a2ui round-trip guard)
 * still runs the REAL A2UI runtime end to end — resolving this payload,
 * rendering it, and comparing the rendered tag set back against the html
 * variant's — so deriving the payload mechanically does not make that guard
 * vacuous: it still catches a runtime regression, a catalog registration gap,
 * or an unknown-component fallback. It only removes the class of error where
 * a hand-written a2ui payload quietly drifts from the html beside it.
 *
 * The wire shape matches `packages/a2ui/src/protocol.ts`'s v0.9 messages:
 * `createSurface` names the surface and catalog; `updateComponents` carries a
 * flat array of `{ id, component, ...props, children? }` nodes, referencing
 * each other by id. The runtime always looks for a node id of `root`
 * (`packages/a2ui/src/runtime.ts`), which is why `markup.ts` requires it too.
 */

export type RecipeA2UIPayload = {
  readonly createSurface: Readonly<Record<string, unknown>>;
  readonly updateComponents: Readonly<Record<string, unknown>>;
};

export function deriveRecipeA2UI(
  root: RecipeNode,
  data: Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined,
  tagToEntryName: ReadonlyMap<string, string>,
  surfaceId: string,
): RecipeA2UIPayload {
  const components = flattenRecipeMarkup(root).map((node) => {
    const entryName = tagToEntryName.get(node.tag);
    if (!entryName) {
      throw new Error(`a2ui derivation: no catalog entry registered for <${node.tag}>.`);
    }
    const props = data?.[node.id] ?? {};

    // Children without a `slot` fill the default slot (the wire's `children`
    // field); children WITH one fill that named slot instead — the generic
    // vocabulary `packages/a2ui/src/protocol.ts` calls A2UI_NAMED_CHILD_SLOTS.
    const defaultChildren: string[] = [];
    const namedSlots: Record<string, string[]> = {};
    for (const child of node.children) {
      if (child.slot) {
        (namedSlots[child.slot] ??= []).push(child.id);
      } else {
        defaultChildren.push(child.id);
      }
    }

    return {
      id: node.id,
      component: entryName,
      ...props,
      ...(defaultChildren.length > 0 ? { children: defaultChildren } : {}),
      ...namedSlots,
    };
  });

  return {
    createSurface: {
      version: 'v0.9',
      createSurface: { surfaceId, catalogId: CATALOG_ID },
    },
    updateComponents: {
      version: 'v0.9',
      updateComponents: { surfaceId, components },
    },
  };
}

/** Puts a theme on the message that creates the surface, which is where v0.9 carries one. */
export function withSurfaceTheme(payload: RecipeA2UIPayload, theme: RecipeTheme | undefined): RecipeA2UIPayload {
  if (!theme) return payload;
  const surface = payload.createSurface['createSurface'] as Readonly<Record<string, unknown>>;
  return { ...payload, createSurface: { ...payload.createSurface, createSurface: { ...surface, theme } } };
}
