// @vitest-environment jsdom
/** jsdom for the same reason a11y.test.ts uses it — see that file's header. */
import { describe, it, expect, beforeAll } from 'vitest';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { mountEntry } from './a11y-harness.js';
import { entryVariants } from './variants.js';

beforeAll(loadRealCatalog);

/**
 * Mounts the entry, reads the CSS actually landed in its shadow root, and
 * cleans up immediately -- not deferred to afterEach. Stacking mounts in
 * document.body let page-scoped rules fire across unrelated components in
 * Task 1's a11y sweep; reading one entry at a time and removing it before the
 * next mount avoids the same trap here.
 *
 * `props` defaults to the same single `samplePayload` instance mountEntry
 * itself falls back to; a caller sweeping variants passes its own.
 */
async function stylesheetOf(entryName: string, props?: Record<string, unknown>): Promise<string> {
  const entry = getCatalog().find((e) => e.name === entryName)!;
  const surface = props ? await mountEntry(entry, 'ready', props) : await mountEntry(entry, 'ready');
  const css = [...surface.root.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n');
  surface.cleanup();
  return css;
}

type RenderedStyles = {
  readonly name: string;
  readonly props: Record<string, unknown>;
  readonly css: string;
};

describe('motion contract guard', () => {
  /** Every prop variant of every entry, rendered once and read by both tests below. */
  const rendered: RenderedStyles[] = [];
  const uncoveredByEntry: string[] = [];
  let totalDropped = 0;

  beforeAll(async () => {
    for (const entry of getCatalog()) {
      const { variants, dropped, uncovered } = entryVariants(entry, { exclude: ['state'] });
      totalDropped += dropped;
      if (uncovered.length > 0) uncoveredByEntry.push(`${entry.name}: ${uncovered.join(', ')}`);
      for (const props of variants) {
        rendered.push({ name: entry.name, props, css: await stylesheetOf(entry.name, props) });
      }
    }
  });

  it('every component that declares @keyframes also declares a reduced-motion block, in every prop variant', () => {
    // A keyframes animation is the one motion form the duration tokens cannot
    // flatten: setting --aui-dur-* to 0ms does nothing to an `animation`
    // whose duration comes from its own shorthand. Those components must
    // switch it off explicitly.
    //
    // Swept across every prop variant, not just the sample payload: nothing
    // here assumes a component's stylesheet is prop-invariant -- this guard
    // is manifest-driven and does not know which components conditionally
    // render styles.
    const failures: string[] = [];
    let withKeyframes = 0;
    for (const { name, props, css } of rendered) {
      if (!css.includes('@keyframes')) continue;
      withKeyframes += 1;
      if (!/@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(css)) {
        failures.push(`${name} ${JSON.stringify(props)} declares @keyframes but no prefers-reduced-motion block`);
      }
    }
    // Non-vacuity: at least one component really does animate. Without this,
    // a change that removed every animation would make the guard pass while
    // checking nothing.
    expect(withKeyframes).toBeGreaterThan(0);
    console.log(`propVariants dropped ${totalDropped} combination(s) across the catalog (bounded by VARIANT_CAP)`);
    expect(uncoveredByEntry, `uncovered enum values:\n${uncoveredByEntry.join('\n')}`).toEqual([]);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('no component hard-codes a colour outside a var() fallback in its rendered stylesheet, in every prop variant', () => {
    // The token-coverage guard already scans source. This asserts the same
    // property on what actually reaches the shadow root, which is what a
    // reader sees -- a build step that inlined a colour would slip past a
    // source scan.
    const failures: string[] = [];
    expect(rendered.length).toBeGreaterThan(0);
    for (const { name, props, css } of rendered) {
      // Non-vacuity, per entry/variant. This scan has no aggregate
      // non-vacuity check (unlike the @keyframes test above), so an empty
      // stylesheet would otherwise pass silently -- the same failure mode
      // keyboard.test.ts's :focus-visible check had under Vitest's old
      // `css: false`.
      expect(css.length, `${name} ${JSON.stringify(props)} rendered no CSS to scan`).toBeGreaterThan(0);
      // Comments first: a measured value quoted in the comment that EXPLAINS
      // a colour choice is documentation, not a declaration, and flagging it
      // teaches people to delete the explanation instead of fixing the code.
      const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
      const stripped = withoutComments.replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '');
      const raw = stripped.match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/gi);
      if (raw) failures.push(`${name} ${JSON.stringify(props)}: ${[...new Set(raw)].join(', ')}`);
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });
});
