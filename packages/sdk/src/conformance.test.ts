// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hasErrors } from '@ahling_dev/agent-ui-core/recipes';
import { describe, expect, it } from 'vitest';
import { createAgentUi } from './index.node.js';
import type { CompositionIssue, CompositionNode, SurfaceElement } from './index.js';

type PropsCase = { readonly omit?: string; readonly set?: Record<string, unknown>; readonly valid: boolean };
type Conformance = {
  readonly accepted: readonly { name: string; surfaceId: string; root: CompositionNode; html: string; uses: string[]; a2ui: Record<string, unknown> }[];
  readonly rejected: readonly { name: string; root: CompositionNode; issues: Pick<CompositionIssue, 'code' | 'severity' | 'nodeId'>[] }[];
  readonly props: readonly { component: string; cases: PropsCase[] }[];
};

const fixtures: Conformance = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../core/dist/sdk-conformance.json'), 'utf8'),
);
const ui = await createAgentUi();

/** Calls the factory by name, so the case also proves the factory passes props through. */
function build(component: string, props: Record<string, unknown>): SurfaceElement {
  const factories = ui as unknown as Record<string, (props: Record<string, unknown>) => SurfaceElement>;
  return factories[component]!(props);
}

describe('sdk-conformance.json', () => {
  it('carries all three kinds of fixture', () => {
    expect(fixtures.accepted.length).toBeGreaterThan(30);
    expect(fixtures.rejected.length).toBeGreaterThan(5);
    expect(fixtures.props).toHaveLength(ui.components.list().length);
  });

  it.each(fixtures.accepted)('exports $name exactly', ({ surfaceId, root, html, uses, a2ui }) => {
    const surface = ui.surface(surfaceId, root);
    expect(hasErrors(surface.issues())).toBe(false);
    expect(surface.toHtml()).toBe(html);
    expect(surface.uses()).toEqual(uses);
    expect(surface.toA2UI()).toEqual(Object.values(a2ui));
    expect(surface.toJSON()).toEqual(root);
  });

  // A recipe's fixture is named recipe/variant. The others are plain trees.
  it.each(fixtures.accepted.filter(({ name }) => name.includes('/')))('opens the shipped recipe behind $name', ({ name, root }) => {
    const [recipe, variant] = name.split('/') as [string, string];
    expect(ui.recipes.open(recipe, variant).toJSON()).toEqual(root);
  });

  it.each(fixtures.rejected)('reports $name', ({ root, issues }) => {
    const found = ui.surface('rejected', root).issues();
    expect(found.map(({ code, severity, nodeId }) => ({ code, severity, nodeId }))).toEqual(issues);
  });

  it.each(fixtures.props)('gives $component props the same verdicts', ({ component, cases }) => {
    const preview = ui.components.get(component)!.preview!.props as Record<string, unknown>;
    const verdicts = cases.map(({ omit, set }) => {
      const props = { ...preview, ...set };
      if (omit) delete props[omit];
      return !hasErrors(ui.surface('case', build(component, props)).issues());
    });
    expect(verdicts).toEqual(cases.map(({ valid }) => valid));
  });
});
