/**
 * Enforces P1: protocol contact is confined to protocol adapter boundaries.
 *
 * MCP Apps went stable eight weeks before this was written; A2UI is pre-1.0 and
 * has already renamed its whole message vocabulary once; AG-UI has removals
 * scheduled for 1.0.0. If protocol awareness leaks into DataGrid, every spec
 * revision becomes a library-wide migration. Confined to dedicated adapters,
 * a breaking change stays out of the component kernel.
 *
 * The list below also covers deprecated/obsolete forms (A2UI v0.8 names,
 * AG-UI's soon-to-be-removed THINKING_ prefix, the flat `_meta["ui/resourceUri"]`
 * form, OpenAI's compatibility alias). Those are deliberately included, not an
 * oversight: this is the obsolete API surface the spec flags as anti-guidance —
 * where model training data and tutorials are most confidently wrong — so a
 * developer or a model reaching for protocol vocabulary is *more* likely to
 * reproduce the old name than the current one. A guard that only recognises
 * current vocabulary would miss the leak it is most likely to face.
 *
 * Path-based, not import-based, deliberately: a leak is usually a hand-written
 * string literal, not an import.
 */

const ALLOWED_DIRS = [
  'packages/core/src/components/surface-shell/',
  // U-042. The read-only catalog MCP server is a protocol adapter, not a
  // component: it speaks JSON-RPC over stdio and reads the published
  // catalog's own `catalogId` compatibility key. It gets a boundary for the
  // same reason surface-shell/ has one -- P1 confines protocol contact to
  // named adapter sites, and the answer to a new protocol is a new site, not
  // vocabulary spread through the component kernel. Nothing under it renders,
  // imports a component, or touches the DOM.
  'packages/core/src/mcp-server/',
  // U-164. Recipes derive an A2UI-shaped preview payload (`createSurface`,
  // `updateComponents`) from their own controlled-mode markup so the two
  // never hand-drift apart -- see recipes/a2ui.ts's header. `packages/core`
  // can never import `packages/a2ui` (the dependency runs the other way), so
  // that derivation has to speak the wire shape as a plain data literal
  // inside core, not through the real runtime. It is a named adapter site for
  // the same reason mcp-server/ above is one: nothing under it renders,
  // imports a component, or touches the DOM, and every other recipe module
  // stays free of protocol vocabulary.
  'packages/core/src/recipes/a2ui.ts',
  // The SDK hands a host the same payload as an ordered pair of messages. One
  // file names them; every other SDK module stays policed.
  'packages/sdk/src/a2ui.ts',
  // The recipe studio's MCP server is an adapter for the same reason core's
  // is: it answers JSON-RPC and explains the A2UI messages a recipe becomes.
  // The draft model and the builder app beside it stay policed.
  'packages/studio/src/server/',
  'packages/mcp-apps/src/',
  'packages/ag-ui/src/',
  'packages/a2ui/src/',
] as const;

/** Dedicated adapter packages own wire vocabulary; core components do not. */
export function isAllowedPath(path: string): boolean {
  const p = normalise(path);
  return ALLOWED_DIRS.some((allowed) => p.includes(allowed));
}

export const PROTOCOL_TOKENS: readonly string[] = [
  // MCP Apps
  'ui/initialize',
  'ui/open-link',
  'ui/message',
  'ui/request-display-mode',
  'ui/update-model-context',
  'ui/notifications/',
  'ui/resource-teardown',
  '_meta.ui',
  'text/html;profile=mcp-app',
  'io.modelcontextprotocol/ui',
  // MCP Apps — deprecated/compat forms (removal before GA)
  'ui/resourceUri', // the flat `_meta["ui/resourceUri"]` form, superseded by `_meta.ui`
  'openai/outputTemplate', // OpenAI's compatibility alias for `_meta.ui.resourceUri`
  // A2UI (current — v0.9+)
  'updateComponents',
  'updateDataModel',
  'createSurface',
  'catalogId',
  // A2UI v0.8 — renamed in v0.9. `beginRendering` is specific enough to keep
  // (no idiomatic reason a component would name a lifecycle hook with that
  // exact gerund); `dataModelUpdate` is deliberately left out — see below.
  'surfaceUpdate', // v0.8 name for `updateComponents`
  'beginRendering', // v0.8, removed in v0.9
  // AG-UI
  'TOOL_CALL_START',
  'TEXT_MESSAGE_CHUNK',
  'STATE_DELTA',
  'RUN_STARTED',
  'REASONING_',
  'THINKING_', // deprecated, scheduled for removal at 1.0.0 — renamed REASONING_*
];

/**
 * Deliberately NOT in PROTOCOL_TOKENS: `dataModelUpdate` (A2UI v0.8 name for
 * `updateDataModel`). Unlike `beginRendering`, this is a plausible name for a
 * component's own internal event or handler completely unrelated to A2UI —
 * this library's own components (DataGrid and friends) manage data models as
 * a core, generic concept, and "the data model updated" is an organic name
 * for an internal callback/event a component might invent on its own. Adding
 * it risks the guard rejecting correct code, which is the failure mode this
 * gate exists to avoid (see repo history: three prior guards shipped broken
 * this way). If a real A2UI v0.8 leak surfaces via this exact string, prefer
 * a narrower match (e.g. requiring adjacent A2UI context) over adding the
 * bare token back.
 */

function normalise(path: string): string {
  return path.replace(/\\/g, '/');
}

export function findProtocolLeaks(
  files: readonly string[],
  read: (path: string) => string,
): string[] {
  const leaks: string[] = [];
  for (const file of files) {
    if (isAllowedPath(file)) continue;
    const src = read(file);
    for (const token of PROTOCOL_TOKENS) {
      if (src.includes(token)) {
        leaks.push(`${file}: mentions "${token}" — P1 confines protocol contact to adapter packages`);
      }
    }
  }
  return leaks;
}
