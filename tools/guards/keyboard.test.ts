// @vitest-environment jsdom
/** jsdom for the same reason a11y.test.ts uses it — see that file's header. */
import { describe, it, expect, beforeAll } from 'vitest';
import { getCatalog, SURFACE_STATES } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { mountEntry, focusableWithin, isRovingCompositeMember } from './a11y-harness.js';
import { entryVariants } from './variants.js';

beforeAll(loadRealCatalog);

function accessibleName(node: HTMLElement): string {
  const root = node.getRootNode();
  const searchableRoot = root as ParentNode;
  const labelledBy = (node.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((id) =>
      Array.from(searchableRoot.querySelectorAll<HTMLElement>('[id]')).find(
        (candidate) => candidate.id === id,
      )?.textContent?.trim() ?? '',
    )
    .filter(Boolean)
    .join(' ');
  const nativeLabels = node.id
    ? Array.from(searchableRoot.querySelectorAll('label'))
        .filter((label) => label.htmlFor === node.id)
        .map((label) => label.textContent?.trim() ?? '')
        .filter(Boolean)
        .join(' ')
    : '';

  return (
    labelledBy ||
    node.getAttribute('aria-label')?.trim() ||
    nativeLabels ||
    node.closest('label')?.textContent?.trim() ||
    node.getAttribute('title')?.trim() ||
    node.textContent?.trim() ||
    ''
  );
}

/** Charts preserve native table semantics: prove their actual arrow path instead
 * of declaring every role=group to be a roving widget. */
function chartTableIsReachable(container: Element): boolean {
  const root = container.getRootNode();
  if (!(root instanceof ShadowRoot) || root.host.localName !== 'aui-chart') return false;
  const buttons = [...container.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  const entry = buttons.filter((button) => button.tabIndex === 0);
  if (buttons.length === 0 || entry.length !== 1) return false;
  const reached = new Set<HTMLButtonElement>(entry);
  const pending = [...entry];
  while (pending.length) {
    const current = pending.shift()!;
    for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
      current.focus();
      current.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      const active = root.activeElement as HTMLButtonElement | null;
      if (!active || !buttons.includes(active)) return false;
      if (!reached.has(active)) { reached.add(active); pending.push(active); }
    }
  }
  entry[0]!.focus();
  const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  entry[0]!.dispatchEvent(tab);
  return reached.size === buttons.length && !tab.defaultPrevented
    && buttons.filter((button) => button.tabIndex === 0).length === 1;
}

describe('keyboard traversal guard', () => {
  it('finds interactive elements in at least one component — otherwise it proves nothing', async () => {
    // The whole suite would pass trivially over components with no interactive
    // elements at all. This is the assertion that says the sweep has a subject.
    let total = 0;
    for (const entry of getCatalog()) {
      const surface = await mountEntry(entry, 'ready');
      total += focusableWithin(surface.root).length;
      surface.cleanup();
    }
    expect(total).toBeGreaterThan(0);
  });

  it('every focusable element has an accessible name, in every state and prop variant', async () => {
    const failures: string[] = [];
    const uncoveredByEntry: string[] = [];
    let checked = 0;
    let expectedChecked = 0;
    let totalDropped = 0;
    for (const entry of getCatalog()) {
      const { variants, dropped, uncovered } = entryVariants(entry, { exclude: ['state'] });
      totalDropped += dropped;
      // Same escape-hatch concern as the a11y sweep: `uncovered` must be read
      // by something, or a future >VARIANT_CAP-member enum silently loses
      // coverage with nothing here to notice.
      if (uncovered.length > 0) {
        uncoveredByEntry.push(`${entry.name}: ${uncovered.join(', ')}`);
      }
      expectedChecked += SURFACE_STATES.length * variants.length;
      for (const state of SURFACE_STATES) {
        for (const props of variants) {
          const surface = await mountEntry(entry, state, props);
          for (const node of focusableWithin(surface.root)) {
            const name = accessibleName(node);
            if (!name) {
              failures.push(
                `${entry.name} [${state}] ${JSON.stringify(props)} <${node.tagName.toLowerCase()}> has no accessible name`,
              );
            }
          }
          surface.cleanup();
          checked += 1;
        }
      }
    }
    // Non-vacuity: the sweep is now components x states x variants. Assert
    // the size explicitly rather than trusting the nested loop ran to completion.
    expect(checked).toBe(expectedChecked);
    console.log(`propVariants dropped ${totalDropped} combination(s) across the catalog (bounded by VARIANT_CAP)`);
    expect(uncoveredByEntry, `uncovered enum values:\n${uncoveredByEntry.join('\n')}`).toEqual([]);
    expect(failures, failures.join('\n')).toEqual([]);
    // Mounts the whole catalog, which takes 10 to 20 s; vitest 4 fails a test that overruns.
  }, 60_000);

  it('no element is removed from the tab order with a negative tabindex while still being interactive, in every prop variant', async () => {
    // The one legitimate `tabindex="-1"`: a member of a WAI-ARIA composite
    // widget that keeps exactly ONE tab stop, so Tab enters the group and
    // arrow keys move within it. Everything else still fails —
    // `isRovingCompositeMember` is deliberately narrow and is proven in both
    // directions below.
    const failures: string[] = [];
    let checked = 0;
    let expectedChecked = 0;
    let exempted = 0;
    for (const entry of getCatalog()) {
      const { variants } = entryVariants(entry, { exclude: ['state'] });
      expectedChecked += variants.length;
      for (const props of variants) {
        const surface = await mountEntry(entry, 'ready', props);
        const chartTables = new Set<Element>();
        if (entry.name === 'Chart') {
          for (const container of surface.root.querySelectorAll('.table-view')) {
            if (chartTableIsReachable(container)) chartTables.add(container);
          }
        }
        for (const node of surface.root.querySelectorAll('button, a[href], input, select, textarea')) {
          const tabindex = node.getAttribute('tabindex');
          if (tabindex !== null && Number(tabindex) < 0) {
            const table = node.closest('.table-view');
            if (isRovingCompositeMember(node) || (table !== null && chartTables.has(table))) {
              exempted += 1;
              continue;
            }
            failures.push(
              `${entry.name} ${JSON.stringify(props)} <${node.tagName.toLowerCase()}> has tabindex="${tabindex}"`,
            );
          }
        }
        surface.cleanup();
        checked += 1;
      }
    }
    expect(checked).toBe(expectedChecked);
    // Non-vacuity for the exemption itself: some component in the catalog
    // really does rove. If none did, the branch above would be dead code that
    // nothing here would notice — the same trap the `withKeyframes` counter
    // closes in the motion-contract guard.
    expect(exempted).toBeGreaterThan(0);
    expect(failures, failures.join('\n')).toEqual([]);
  });

  // The exemption is only as trustworthy as its discrimination. Built in
  // memory from plain DOM — nothing is registered into the real catalog.
  describe('isRovingCompositeMember', () => {
    // Detached on purpose: `closest` and `querySelectorAll` both work on a
    // detached tree, and nothing here should leave nodes in the document for
    // the catalog sweeps in this same file to trip over.
    function build(html: string): Element {
      const host = document.createElement('div');
      host.innerHTML = html;
      return host.querySelector('#subject')!;
    }

    it('exempts a member of a composite that keeps exactly one tab stop', () => {
      const subject = build(
        '<div role="radiogroup"><button tabindex="0"></button><button id="subject" tabindex="-1"></button></div>',
      );
      expect(isRovingCompositeMember(subject)).toBe(true);
    });

    it('refuses a composite with NO tab stop — the whole group is unreachable', () => {
      const subject = build(
        '<div role="radiogroup"><button tabindex="-1"></button><button id="subject" tabindex="-1"></button></div>',
      );
      expect(isRovingCompositeMember(subject)).toBe(false);
    });

    it('refuses a composite with more than one tab stop — it is not roving', () => {
      const subject = build(
        '<div role="radiogroup"><button tabindex="0"></button><button tabindex="0"></button><button id="subject" tabindex="-1"></button></div>',
      );
      expect(isRovingCompositeMember(subject)).toBe(false);
    });

    it('refuses an element with no composite ancestor at all', () => {
      const subject = build('<div><button id="subject" tabindex="-1"></button></div>');
      expect(isRovingCompositeMember(subject)).toBe(false);
    });

    it('refuses a plain role="group" — a checkbox group does not rove', () => {
      const subject = build(
        '<div role="group"><button tabindex="0"></button><button id="subject" tabindex="-1"></button></div>',
      );
      expect(isRovingCompositeMember(subject)).toBe(false);
    });
  });

  it('reaches the approval controls, not just the first enum value', async () => {
    // The blind spot this plan exists to close: ToolCallCard renders its
    // approval buttons only at phase='awaiting-approval', and every guard used
    // to mount it at phase='queued'. Two real defects planted on the Decline
    // button went undetected by all three guards.
    const names: string[] = [];
    for (const entry of getCatalog()) {
      for (const { variants } of [entryVariants(entry, { exclude: ['state'] })]) {
        for (const props of variants) {
          const surface = await mountEntry(entry, 'ready', props);
          for (const node of focusableWithin(surface.root)) {
            names.push(node.textContent?.trim() || node.getAttribute('aria-label') || '');
          }
          surface.cleanup();
        }
      }
    }
    expect(names.join(' | ')).toContain("Don't run it");
  });

  it('every component declaring a focus style scopes it to :focus-visible, not :focus', async () => {
    // :focus paints a ring on mouse click too, which reads as a bug and trains
    // people to remove focus styling altogether. The distinction is the whole
    // reason :focus-visible exists.
    const failures: string[] = [];
    for (const entry of getCatalog()) {
      const surface = await mountEntry(entry, 'ready');
      const css = [...surface.root.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n');
      // Non-vacuity, per entry. Without this the scan below passes on an empty
      // string — which is exactly what happened under Vitest's old `css: false`,
      // where this assertion was silently inert and only motion-contract.test.ts
      // failed loudly enough to notice. Do not rely on another guard to be the
      // one that screams.
      expect(css.length, `${entry.name} rendered no CSS to scan`).toBeGreaterThan(0);
      // Comments are prose, not rules. Menu carries the comment
      // ":focus-visible, never :focus." directly above its correct rule, and
      // this guard flagged it for saying so. A guard that fires on its own
      // documentation teaches people to delete the explanation rather than fix
      // the code — third instance of this exact shape found today. Strip
      // first, match second.
      const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
      const bareFocus = /(^|[^-\w:]):focus(?![-\w(])/.test(rules);
      if (bareFocus) failures.push(`${entry.name} styles :focus rather than :focus-visible`);
      surface.cleanup();
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });
});
