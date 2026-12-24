// @vitest-environment node
import { describe, expect, expectTypeOf, it } from 'vitest';
import { COMPONENT_NAMES, type AgentUi, type BadgeProps, type SurfaceElement } from './index.js';

function compileTimeContract(ui: AgentUi): void {
  ui.Badge({ label: 'Ready', state: 'ready', tone: 'success' });
  ui.Badge({ id: 'status', label: 'Ready', state: 'ready', tone: undefined });
  // @ts-expect-error -- a misspelled prop is rejected.
  ui.Badge({ label: 'Ready', state: 'ready', tonne: 'success' });
  // @ts-expect-error -- an enum prop accepts only its catalog values.
  ui.Badge({ label: 'Ready', state: 'ready', tone: 'purple' });
  // @ts-expect-error -- label is required.
  ui.Badge({ state: 'ready' });
  // @ts-expect-error -- Badge does not accept children.
  ui.Badge({ label: 'Ready', state: 'ready' }, []);
  // @ts-expect-error -- a property only the controlled element has is not a catalog prop.
  ui.Badge({ label: 'Ready', state: 'ready', liveRegionMode: 'delegated' });

  const badge = ui.Badge({ label: 'Ready', state: 'ready' });
  ui.Stack({ state: 'ready' }, [badge, false, null, undefined]);
  // @ts-expect-error -- children are a list, not one element.
  ui.Stack({ state: 'ready' }, badge);
  // @ts-expect-error -- text is not an element.
  ui.Stack({ state: 'ready' }, ['Ready']);

  ui.SplitShell({ state: 'ready', primaryWidth: 320 }, { primary: [badge], secondary: [badge] });
  // @ts-expect-error -- SplitShell declares no toolbar slot.
  ui.SplitShell({ state: 'ready', primaryWidth: 320 }, { toolbar: [badge] });
  ui.Section({ state: 'ready' }, { default: [badge] });
  // @ts-expect-error -- Section declares that it has no named slots.
  ui.Section({ state: 'ready' }, { primary: [badge] });

  // @ts-expect-error -- the catalog has no such entry.
  void ui.GhostCard;
  // @ts-expect-error -- a surface needs an element, not a list.
  ui.surface('one', [badge]);

  expectTypeOf(badge).toEqualTypeOf<SurfaceElement>();
  expectTypeOf<BadgeProps['label']>().toEqualTypeOf<string>();
}

void compileTimeContract;

describe('typed factories', () => {
  it('names every factory once', () => {
    expect(new Set(COMPONENT_NAMES).size).toBe(COMPONENT_NAMES.length);
    expect(COMPONENT_NAMES).toContain('Badge');
  });
});
