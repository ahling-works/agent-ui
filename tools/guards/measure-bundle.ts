import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { componentCssLayerPlugin } from '../../scripts/css-layer.mts';

/**
 * 12 KB gzipped per component, measured with `lit` and `zod` external.
 *
 * This is the controlled/declarative-consumer measure: a host app that
 * already has `lit` in its own module graph (a plain script import, a bundle
 * shared across many components in one document) pays for it once, so it is
 * not charged against any individual component's budget here.
 *
 * It is NOT the same number as an MCP Apps widget document's total weight.
 * An embedded-mode widget is a separate document in a separate iframe with
 * `connect-src 'none'` — it cannot fetch `lit` at runtime, so `lit` (and
 * everything else) has to be inlined into that document's own bundle. That
 * is a per-widget-document budget, a different question this guard does not
 * measure; see tools/guards/widget-csp.test.ts, which bundles the real
 * embedded entry point with `lit` inlined (23.2 KB gzipped for
 * Surface/Shell) rather than asserting against this budget.
 */
export const BUDGET_BYTES = 12 * 1024;

/**
 * Blocks get their own ceiling, and it is a CLASS, not a raised number.
 *
 * A block is assembled out of other entries and carries a richer schema, so it
 * costs more than a primitive by construction. MembersTable measured 14,318
 * bytes against the 12 KiB primitive budget on the day it was written, and the
 * cost was measured rather than guessed: 8,447 bytes of its source is shipped
 * model-facing prose (the description and 15 `.describe()` calls -- comments
 * are stripped by minify), and the rest is the inlined CSS and the zod schema.
 * Trimming the description by 200 bytes moved almost nothing, because prose was
 * never the whole story.
 *
 * The tempting fix is to raise BUDGET_BYTES. That would be the weakening this
 * repo keeps refusing: it buys one component's pass by removing the pressure
 * from all fifty. Naming the class instead keeps the primitive ceiling exactly
 * where it was, and puts every entry that gets the larger one on a list a
 * reviewer can read in a diff.
 *
 * 20 KiB is deliberately close, not comfortable -- MembersTable sits at 70% of
 * it, so a block that doubles in size still fails.
 */
export const BLOCK_BUDGET_BYTES = 20 * 1024;

/**
 * The entries that get `BLOCK_BUDGET_BYTES`. Adding a name here is a claim that
 * the entry composes other catalog entries rather than being a primitive, and
 * `bundle-budget.test.ts` holds it to that claim in both directions: a name
 * here that does not import from `@ahling_dev/agent-ui-core/components/` fails,
 * and so does one that already fits the primitive budget -- an entry that no
 * longer needs the allowance must give it back, or the list rots into a place
 * people put things to make the guard quiet.
 */
// members-table gave its allowance back when sibling entries stopped being
// inlined into the measurement (see the external list below): its own closure
// is 6.8 KiB, well inside the primitive ceiling. The BLOCK class stays for the
// next genuine composite.
export const BLOCKS: readonly string[] = [
  // Chart composes the framework button for its accessible value-table control.
  'chart',
  // DataGrid composes framework buttons for host-controlled and local paging.
  'data-grid',
  // ScheduleGrid composes Avatar for attendee rows. It measured 11,837 bytes before the shared
  // sideways-scroll cue and 12,470 with it: the cue's 633 bytes moved it past the primitive ceiling.
  'schedule-grid',
  // WorkbookBuilder composes buttons, selects and stat tiles into an authoring surface.
  'workbook-builder',
];

/** The ceiling that applies to one entry directory. */
export function budgetFor(componentDir: string): number {
  return BLOCKS.includes(componentDir) ? BLOCK_BUDGET_BYTES : BUDGET_BYTES;
}

/**
 * Sibling PACKAGE ENTRY POINTS the shipped per-component bundle imports rather
 * than inlines.
 *
 * The same correction the `/components/*` entry above makes, one level out.
 * `packages/core/dist/components/app-host/app-host.js` ends in
 * `from"@ahling_dev/agent-ui-mcp-apps"`: the policy layer is a peer module the
 * consumer loads once, exactly like `lit`, and inlining it here charged
 * app-host 2 KB gzipped for bytes no consumer downloads twice. That is a
 * mismeasurement, not an allowance — the number this guard prints is supposed
 * to be what a consumer actually fetches.
 *
 * `bundle-budget.test.ts` holds the list to that claim: every name here must
 * appear as a bare import in a shipped component bundle, so a package that
 * stops being externalized in the real build — or was never externalized —
 * fails rather than quietly discounting a component.
 */
export const SIBLING_PACKAGES: readonly string[] = [
  '@ahling_dev/agent-ui-core/expandable',
  '@ahling_dev/agent-ui-core/prop-schemas',
  '@ahling_dev/agent-ui-core/surface-element',
  '@ahling_dev/agent-ui-mcp-apps',
];

export async function measureComponent(entryPath: string): Promise<number> {
  const result = await build({
    entryPoints: [entryPath],
    bundle: true,
    minify: true,
    format: 'esm',
    write: false,
    loader: { '.css': 'text' },
    // The plugin is what a stylesheet's TEXT goes through on every shipping
    // path — the `@layer aui.components` wrapper on, the author comments
    // off — so the budget measures exactly the bytes a consumer downloads.
    // Bundling the raw file instead would charge every component for prose it
    // does not ship and credit it for a wrapper it does.
    plugins: [componentCssLayerPlugin()],
    // External because this measures the controlled/declarative-consumer
    // case — see the budget doc comment above, not a claim about embedded
    // mode, which cannot externalize anything.
    //
    // Sibling COMPONENT entries are external for the same reason the
    // component-reachability guard mandates bare specifiers for sibling
    // composition: at runtime a sibling loads as its own module and is NOT
    // inlined. Bundling it here inlined the sibling's PREBUNDLED dist
    // monolith instead, double-counting the shared base (surface-element,
    // states, manifest, localization) inside the composing component's
    // number. Deliberately NARROW — only `/components/*`, not the package
    // root: the core runtime (defineComponent, registerComponent) is part of
    // every component's own closure and keeps being counted, so the budget
    // still fails closed on growth in the code a component actually ships.
    external: ['lit', 'lit/*', 'zod', '@ahling_dev/agent-ui-core/components/*', ...SIBLING_PACKAGES],
  });
  const output = result.outputFiles?.[0];
  if (!output) throw new Error(`esbuild produced no output for ${entryPath}`);
  return gzipSync(Buffer.from(output.contents)).byteLength;
}

/**
 * Every entry, measured once each. `bundle-budget.test.ts` used to call
 * `measureComponent` up to three times for the same entry across its
 * separate assertions (the per-component sweep, the BLOCKS re-check, and the
 * "measures something real" smoke test) — each call is its own esbuild
 * process setup, so the redundancy was real cost paid on every `pnpm test`,
 * not just a style nit. One pass here, cached by entry path, gives every
 * assertion the same numbers without re-bundling anything twice.
 */
export async function measureComponents(
  entryPaths: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  const sizes = new Map<string, number>();
  for (const entryPath of entryPaths) {
    if (!sizes.has(entryPath)) sizes.set(entryPath, await measureComponent(entryPath));
  }
  return sizes;
}
