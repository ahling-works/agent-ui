export const PACKAGE_NAME = '@ahling_dev/agent-ui-core';
export * from './states.js';
export * from './manifest.js';
export * from './localization.js';
export { checkValue } from './check-value.js';
export { MAX_JSON_VALUES, exceedsJsonValues } from './json-size.js';
export { validationMessage } from './validation-messages.js';
export { createCatalogResolver } from './resolver/index.js';
export type {
  CatalogResolution,
  CatalogResolver,
  CatalogResolverOptions,
  ResolutionKind,
  UnresolvedMode,
} from './resolver/index.js';
export { OverlayController } from './controllers/overlay-controller.js';
export type {
  OverlayControllerOptions,
  OverlayHost,
  OverlayEdge,
  FocusProbe,
} from './controllers/overlay-controller.js';
export { RovingTabindexController } from './controllers/roving-tabindex-controller.js';
export type {
  RovingTabindexOptions,
  RovingTabindexHost,
  RovingOrientation,
} from './controllers/roving-tabindex-controller.js';
export { FormValueController } from './controllers/form-value-controller.js';
export type {
  FormValueOptions,
  FormValueHost,
  FormValue,
} from './controllers/form-value-controller.js';
// Development diagnostics live behind ONE switch, and every component reads
// that switch through this entry point rather than through a relative import.
// A relative import would be inlined into each component's own bundle -- 80
// private copies of `let enabled`, so `enableDevWarnings()` would flip the one
// copy the consumer imported and none of the ones doing the checking. The
// package root is the only module every component already shares at runtime
// (the build externalizes it out of each component bundle), which is what makes
// a single switch possible at all. See dev-warnings.ts.
export * from './dev-warnings.js';

// Deliberately does NOT re-export components/* here. This package has no
// "sideEffects": false, so a barrel re-exported from this entry point would
// make every consumer of @ahling_dev/agent-ui-core -- even one that only wants
// `defineComponent` or a type -- pull in every registered component's Lit
// element as an unremovable side effect, defeating tree-shaking and
// silently busting the 12KB-per-component bundle budget
// (tools/guards/bundle-budget.test.ts already bundles each component's file
// directly, bypassing this entry point, for exactly that reason). The
// catalog-wide consumer this library anticipates (@ahling_dev/agent-ui-a2ui,
// spec §8) lives in its own package, not a subpath of this one. See
// tools/guards/load-real-components.ts for how the guard suite sees every
// registered component without this package ever loading them all itself.
//
// A consumer that wants ONE component imports it by its own subpath --
// `@ahling_dev/agent-ui-core/components/data-grid` -- which is a
// separate entry point and so pulls in that component alone. That is the
// supported way to take a single element: it is the barrel, not the
// per-component import, that would cost every consumer everything.
