import { describe, it, expect, beforeAll } from 'vitest';
import { getCatalog, SURFACE_STATES } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { mountEntry } from './a11y-harness.js';
import { entryVariants } from './variants.js';
import { readText } from './source-scan.js';

/**
 * The CSS Shadow Parts guard.
 *
 * `::part()` is the only styling hook that crosses a shadow boundary, so the
 * parts a component declares ARE its public styling API. Two failures follow,
 * and both are silent:
 *
 *   1. A declared part that is never emitted. The consumer writes
 *      `aui-toggle::part(track) { … }`, it matches nothing, and nothing
 *      reports an error — CSS has no concept of an unknown selector. They
 *      conclude the component cannot be adapted and rebuild it, which is the
 *      exact outcome parts exist to prevent. Measured 2026-08-18: `toggle` had
 *      shipped since 0.2.4 while the installer hand-rolled its own in ten files.
 *
 *   2. An emitted part that is NOT declared. Consumers find it, style against
 *      it, and it becomes a contract nobody agreed to — then a refactor removes
 *      it and breaks them. That is how a private implementation detail becomes
 *      load-bearing by accident.
 *
 * So the assertion is equality in BOTH directions, per component — never
 * "declared is a subset of emitted".
 */

/** Every `part="…"` token emitted anywhere inside a shadow root. */
function emittedParts(root: ShadowRoot): Set<string> {
  const found = new Set<string>();
  for (const el of root.querySelectorAll('[part]')) {
    for (const token of (el.getAttribute('part') ?? '').split(/\s+/)) {
      if (token) found.add(token);
    }
  }
  return found;
}

/** Each component's published example props, read from the built catalog. */
function publishedPresentations(): ReadonlyMap<string, readonly Record<string, unknown>[]> {
  const built = JSON.parse(readText('packages/core/dist/catalog.json')) as {
    components: { name: string; presentations?: { props: Record<string, unknown> }[] }[];
  };
  return new Map(built.components.map((component) => [component.name, (component.presentations ?? []).map(({ props }) => props)]));
}

/**
 * Union across states, prop variants AND authored catalog presentations.
 *
 * Both axes are required, and the first version of this guard got it wrong by
 * sweeping states alone. `root` renders only in `ready` while `state` renders
 * only in the others, so no single STATE satisfies a whole declaration — but
 * some parts are gated on a PROP instead: ToolCallCard's `error` renders only
 * when `phase` is failed, and its `actions` only when a decision is pending.
 * Held at the preview payload's phase, neither ever appears, and the guard
 * accused a correct component of breaking its contract.
 *
 * `entryVariants` is the same sweep a11y and keyboard already use, so a part
 * reachable in ANY designed configuration counts as delivered.
 *
 * Some configurations are data rather than an enum, and one preview cannot hold
 * two of them: RadialMap has a single `selected`, so a chosen dot and chosen
 * artwork never render together. The presentations published in the catalog
 * are the other designed configurations, so they are mounted too, and the
 * undeclared-part check covers them as well.
 */
async function observedParts(entry: ReturnType<typeof getCatalog>[number]): Promise<{
  parts: Set<string>;
  uncovered: readonly string[];
}> {
  const seen = new Set<string>();
  const { variants, uncovered } = entryVariants(entry, { exclude: ['state'] });
  const designed = publishedPresentations().get(entry.name) ?? [];
  for (const state of SURFACE_STATES) {
    for (const props of [...variants, ...designed]) {
      const surface = await mountEntry(entry, state, props);
      try {
        for (const part of emittedParts(surface.root)) seen.add(part);
      } finally {
        surface.cleanup();
      }
    }
  }
  return { parts: seen, uncovered };
}

describe('parts contract', () => {
  beforeAll(async () => {
    await loadRealCatalog();
  });

  it('polices a real, non-empty catalog', () => {
    // Without this the whole suite passes vacuously if the loader returns
    // nothing — the same failure every other guard here pins.
    expect(getCatalog().length).toBeGreaterThanOrEqual(5);
  });

  it('every component declares at least a root and a state part', () => {
    // Not style policing. `root` is the only handle on the component's own box,
    // and `state` is the shared loading/error surface a consumer needs ONE
    // selector for across every component in the catalog.
    const offenders = getCatalog()
      .filter((entry) => !entry.parts.includes('root') || !entry.parts.includes('state'))
      .map((entry) => `${entry.name} [${entry.parts.join(', ')}]`);
    expect(offenders, `missing root and/or state: ${offenders.join(' | ')}`).toEqual([]);
  });

  it('no component declares a duplicate part', () => {
    const offenders = getCatalog()
      .filter((entry) => new Set(entry.parts).size !== entry.parts.length)
      .map((entry) => `${entry.name}: ${entry.parts.join(', ')}`);
    expect(offenders).toEqual([]);
  });

  it('every part name is a kebab-case identifier', () => {
    // A name with a space is two parts to the browser; a capital is a selector
    // that silently never matches in an HTML document.
    const offenders: string[] = [];
    for (const entry of getCatalog()) {
      for (const part of entry.parts) {
        if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(part)) offenders.push(`${entry.name}/${part}`);
      }
    }
    expect(offenders, `not kebab-case: ${offenders.join(', ')}`).toEqual([]);
  });

  it('catalog.json carries the parts, or every non-JS consumer is blind to them', () => {
    // catalog.json is the published protocol-neutral view of the catalog.
    // Declaring parts here and stopping was exactly half the job: the styling
    // contract existed in TypeScript and did not exist for declarative or
    // embedded consumers. Caught by the docs-site
    // generator, which wanted the field and could not find it.
    //
    // Read from DISK rather than by calling readBuiltBindingCatalog(): that
    // helper re-imports every built component for its registration side effect
    // and collides with the catalog this suite already loaded
    // ("the name aui-action-card has already been used with this registry").
    // Reading the artifact is also the more faithful assertion — it checks what
    // actually shipped, not what a second build would produce.
    const built = JSON.parse(readText('packages/core/dist/catalog.json')) as {
      components: {
        name: string;
        parts?: string[];
        description?: string;
        states?: Record<string, { title?: string }>;
      }[];
    };
    const byName = new Map(built.components.map((component) => [component.name, component]));

    const problems: string[] = [];
    for (const entry of getCatalog()) {
      const emitted = byName.get(entry.name);
      if (!emitted) {
        problems.push(`${entry.name} is absent from catalog.json entirely`);
        continue;
      }
      const declared = [...entry.parts].sort();
      const carried = [...(emitted.parts ?? [])].sort();
      if (declared.join(',') !== carried.join(',')) {
        problems.push(
          `${entry.name}: manifest declares [${declared.join(', ')}] but catalog.json carries [${carried.join(', ')}]`,
        );
      }
    }
    expect(problems, problems.join(' | ')).toEqual([]);
    expect(byName.size, 'catalog.json carried no components').toBeGreaterThanOrEqual(5);
  });

  it('catalog.json carries description and states too', () => {
    // The same failure shape as parts, found at the same time and worth pinning
    // together: catalog-conformance has always required every entry to carry a
    // description, and states.ts has always required five designed states — but
    // neither crossed into catalog.json, so a wrapper generator produced
    // components with no XML docs and no way to know the state vocabulary
    // exists. The data was never missing; only its route to a non-JS consumer.
    const built = JSON.parse(readText('packages/core/dist/catalog.json')) as {
      components: {
        name: string;
        description?: string;
        states?: Record<string, { title?: string }>;
      }[];
    };

    const noDescription = built.components
      .filter((component) => !component.description?.trim())
      .map((component) => component.name);
    expect(noDescription, `no description in catalog.json: ${noDescription.join(', ')}`).toEqual([]);

    const requiredStates = ['loading', 'streaming', 'empty', 'error', 'offline'];
    const badStates = built.components
      .filter((component) =>
        requiredStates.some((state) => !component.states?.[state]?.title?.trim()),
      )
      .map((component) => component.name);
    expect(badStates, `missing state copy in catalog.json: ${badStates.join(', ')}`).toEqual([]);
  });

  it('keeps the core catalog protocol-neutral and generates controlled declarations', () => {
    const generic = JSON.parse(readText('packages/core/dist/catalog.json')) as {
      components: Array<{
        name: string;
        tagName: string;
        properties: Array<Record<string, unknown>>;
        events: Array<{
          name: string;
          browserName: string;
          detail: Array<Record<string, unknown>>;
          [key: string]: unknown;
        }>;
      }>;
    };
    const declarations = readText('packages/core/dist/controlled.d.ts');
    expect(generic.components.map(component => component.tagName).sort())
      .toEqual(getCatalog().map(entry => entry.tagName).sort());

    const forbidden = new Set([
      'parameterName',
      'blazorName',
      'callbackName',
      'eventArgsName',
    ]);
    const leaks: string[] = [];
    const visit = (value: unknown, path: string): void => {
      if (Array.isArray(value)) {
        value.forEach((item, index) => visit(item, `${path}[${index}]`));
        return;
      }
      if (!value || typeof value !== 'object') return;
      for (const [key, nested] of Object.entries(value)) {
        if (forbidden.has(key)) leaks.push(`${path}.${key}`);
        visit(nested, `${path}.${key}`);
      }
    };
    visit(generic, 'catalog');
    expect(leaks, `adapter metadata leaked into core catalog: ${leaks.join(', ')}`).toEqual([]);

    for (const component of generic.components) {
      expect(declarations).toContain(JSON.stringify(component.tagName));
      for (const event of component.events) expect(declarations).toContain(JSON.stringify(event.browserName));
    }
  });

  it('every declared part is emitted, and every emitted part is declared', async () => {
    const problems: string[] = [];
    const uncoveredByEntry: string[] = [];
    let observed = 0;

    for (const entry of getCatalog()) {
      const { parts: emitted, uncovered } = await observedParts(entry);
      observed += emitted.size;

      // The same escape hatch a11y asserts on: an enum too large for
      // VARIANT_CAP silently degrades this to partial coverage, and a part
      // reachable only through a dropped combination would read as
      // undelivered. Fail loudly rather than let the sweep quietly shrink.
      if (uncovered.length > 0) {
        uncoveredByEntry.push(`${entry.name}: ${uncovered.join(', ')}`);
      }

      const undelivered = entry.parts.filter((part) => !emitted.has(part));
      if (undelivered.length > 0) {
        problems.push(
          `${entry.name} promises ::part(${undelivered.join('), ::part(')}) but never emits it — a consumer's selector would silently match nothing`,
        );
      }

      const undeclared = [...emitted].filter((part) => !entry.parts.includes(part));
      if (undeclared.length > 0) {
        problems.push(
          `${entry.name} emits ::part(${undeclared.join('), ::part(')}) without declaring it — consumers will style against it and a refactor will break them`,
        );
      }
    }

    expect(
      uncoveredByEntry,
      `prop variants were dropped, so coverage is partial: ${uncoveredByEntry.join(' | ')}`,
    ).toEqual([]);
    expect(problems, problems.join('\n')).toEqual([]);

    // Non-vacuity: if mountEntry silently produced empty shadow roots, every
    // "emitted" set would be empty, the undeclared check would pass for the
    // wrong reason, and only the undelivered half would speak. Assert parts
    // were actually seen.
    expect(observed, 'no parts were observed in any shadow root').toBeGreaterThan(
      getCatalog().length,
    );
  });
});
