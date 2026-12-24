// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createAgentUi } from './index.node.js';
import { AgentUiError } from './index.js';

const ui = await createAgentUi();
const badge = (label: string, id?: string) => ui.Badge({ label, state: 'ready', ...(id ? { id } : {}) });
const stack = (...children: ReturnType<typeof badge>[]) => ui.surface('test', ui.Stack({ state: 'ready' }, children));
const ids = (surface: ReturnType<typeof stack>) => surface.toJSON().children?.map((child) => child.id);

describe('element ids', () => {
  it('are readable, and the same tree always gets the same ones', () => {
    const build = () => stack(badge('One'), badge('Two'), ui.StatTile({ label: 'Runs', value: '3', state: 'ready' }));
    expect(build().toJSON().id).toBe('root');
    expect(ids(build())).toEqual(['badge', 'badge-2', 'stat-tile']);
    expect(build().toJSON()).toEqual(build().toJSON());
  });

  it('never collide with an explicit id, wherever it is in the tree', () => {
    expect(ids(stack(badge('One'), badge('Two'), badge('Three', 'badge'), badge('Four', 'badge-2')))).toEqual(['badge-3', 'badge-4', 'badge', 'badge-2']);
  });

  it('are given per position when one element is used twice', () => {
    const shared = badge('Same');
    expect(ids(stack(shared, shared))).toEqual(['badge', 'badge-2']);
  });

  it('leave a repeated explicit id for validation to report', () => {
    expect(stack(badge('One', 'same'), badge('Two', 'same')).issues()).toMatchObject([{ code: 'duplicate-id', nodeId: 'same' }]);
    expect(stack(badge('One', 'root')).issues()).toMatchObject([{ code: 'duplicate-id', nodeId: 'root' }]);
  });
});

describe('children and props', () => {
  it('skips falsy children and drops undefined props', () => {
    const surface = ui.surface('test', ui.Stack({ state: 'ready' }, [false, null, undefined, ui.Badge({ label: 'A', state: 'ready', tone: undefined })]));
    expect(surface.toJSON().children).toEqual([{ id: 'badge', component: 'Badge', props: { label: 'A', state: 'ready' } }]);
  });

  it('places children by slot name', () => {
    const element = ui.Card({ state: 'ready' }, { default: [badge('Body')], actions: [badge('Action')] });
    expect(element.children?.map(({ slot }) => slot)).toEqual([undefined, 'actions']);
  });

  it('names the slot that did not get a list', () => {
    const untyped = ui.Card as unknown as (props: object, children: unknown) => unknown;
    expect(() => untyped({ state: 'ready' }, { actions: badge('One') })).toThrow('Slot "actions" takes an array');
  });
});

describe('issues and exports', () => {
  it('reports every issue, not only the first', () => {
    const untyped = ui.Badge as unknown as (props: object) => ReturnType<typeof badge>;
    const surface = stack(untyped({ state: 'sideways' }), untyped({ label: 'B', state: 'ready', colour: 'red' }));
    expect(surface.issues().map(({ code, nodeId, path }) => [code, nodeId, path])).toEqual([
      ['invalid-props', 'badge', 'label'],
      ['invalid-props', 'badge', 'state'],
      ['unknown-prop', 'badge-2', 'colour'],
    ]);
  });

  it('refuses to export an invalid surface, and says why', () => {
    const surface = stack(badge('One', 'same'), badge('Two', 'same'));
    for (const exportSurface of [() => surface.toA2UI(), () => surface.toHtml(), () => surface.toEffect(), () => surface.toData(), () => surface.uses()]) {
      expect(exportSurface).toThrow(AgentUiError);
      expect(exportSurface).toThrow('duplicate element id "same"');
    }
    expect(surface.toJSON().children).toHaveLength(2);
  });

  it('reports a tree over the size limit', () => {
    const surface = stack(...Array.from({ length: 500 }, (_, index) => badge(String(index))));
    expect(surface.issues()).toMatchObject([{ code: 'invalid-shape', message: expect.stringContaining('500') }]);
  });

  it('exports HTML, its props by id, Effect code and JSON that reads back', () => {
    const surface = stack(badge('Ready'));
    expect(surface.toHtml()).toBe('<aui-stack id="root">\n  <aui-badge id="badge"></aui-badge>\n</aui-stack>');
    expect(surface.toData()).toEqual({ root: { state: 'ready' }, badge: { label: 'Ready', state: 'ready' } });
    expect(surface.uses()).toEqual(['aui-badge', 'aui-stack']);
    expect(surface.toEffect()).toContain('mountControlled("aui-badge"');
    expect(ui.surface('test', JSON.parse(JSON.stringify(surface))).toJSON()).toEqual(surface.toJSON());
  });
});

describe('editing', () => {
  it('chains edits, and new elements avoid the ids already there', () => {
    const surface = stack(badge('One'))
      .update('badge', { label: 'Changed', tone: 'success' })
      .update('badge', { tone: undefined })
      .append('root', [badge('Two')]);
    expect(surface.toJSON().children).toEqual([
      { id: 'badge', component: 'Badge', props: { label: 'Changed', state: 'ready' } },
      { id: 'badge-2', component: 'Badge', props: { label: 'Two', state: 'ready' } },
    ]);
    expect(ids(surface.remove('badge'))).toEqual(['badge-2']);
  });

  it('replaces an element in place, keeping its id and slot', () => {
    const surface = ui.surface('test', ui.Card({ state: 'ready' }, { actions: [badge('Old', 'go')] }));
    surface.replace('go', ui.Button({ label: 'New', state: 'ready' }));
    expect(surface.get('go')).toEqual({ id: 'go', slot: 'actions', component: 'Button', props: { label: 'New', state: 'ready' } });
  });

  it('leaves JSON exported earlier unchanged', () => {
    const surface = stack(badge('One'));
    const before = surface.toJSON();
    surface.update('badge', { label: 'Two' });
    expect(before.children?.[0]?.props['label']).toBe('One');
  });

  it('names the ids it does have when one is unknown', () => {
    expect(() => stack(badge('One')).update('ghost', {})).toThrow('no element "ghost". It has: root, badge.');
    expect(() => stack().remove('root')).toThrow('cannot be removed');
  });
});

describe('recipes and components', () => {
  /** What the first message says about the surface. The guard keeps the message's own name inside a2ui.ts. */
  const opening = ([first]: ReturnType<ReturnType<typeof stack>['toA2UI']>) => Object.values(first).find((part) => typeof part === 'object');
  const details = { name: 'ship-it', title: 'Ship it', summary: 'One status.', category: 'release', whenToUse: ['A release is ready.'] };

  it('saves a surface as a recipe and opens it again', () => {
    const saved = stack(badge('Ready')).toRecipe(details);
    expect(saved).toMatchObject({ schemaVersion: 1, name: 'ship-it' });
    const opened = ui.recipes.load(JSON.parse(JSON.stringify(saved)));
    expect(opened.id).toBe('ship-it');
    expect(opened.toJSON()).toEqual(saved.root);
  });

  it('keeps a recipe\'s theme and page details, sends the theme, and lets both change', () => {
    const look = { theme: { base: 'dark', tokens: { '--aui-color-accent': '#6d28d9' } }, page: { title: 'Release', language: 'en' } } as const;
    const surface = ui.recipes.load({ ...stack(badge('Ready')).toRecipe(details), ...look });
    expect(surface.toRecipe(details)).toMatchObject(look);
    expect(opening(surface.toA2UI())).toHaveProperty('theme', look.theme);
    surface.theme = { base: 'light' };
    surface.page = undefined;
    expect(surface.toRecipe(details)).toMatchObject({ theme: { base: 'light' } });
    expect(surface.toRecipe(details)).not.toHaveProperty('page');
    surface.theme = undefined;
    expect(opening(surface.toA2UI())).toBeDefined();
    expect(opening(surface.toA2UI())).not.toHaveProperty('theme');
  });

  it('saves its own look over an older one, and exports a copy', () => {
    const surface = stack(badge('Ready'));
    const tokens = { '--aui-color-accent': 'red' };
    surface.theme = { base: 'light', tokens };
    const older = { ...details, theme: { base: 'dark' }, page: { title: 'Old' } };
    expect(surface.toRecipe(older).theme).toEqual({ base: 'light', tokens: { '--aui-color-accent': 'red' } });
    expect(surface.toRecipe(older)).not.toHaveProperty('page');
    const messages = surface.toA2UI();
    tokens['--aui-color-accent'] = 'blue';
    expect(opening(messages)).toHaveProperty('theme.tokens', { '--aui-color-accent': 'red' });
  });

  it('refuses a theme that could load something', () => {
    const surface = stack(badge('Ready'));
    surface.theme = { tokens: { '--aui-color-accent': 'url(https://example.com/a.png)' } };
    expect(surface.issues()).toMatchObject([{ code: 'invalid-shape', path: 'theme.tokens.--aui-color-accent' }]);
    expect(() => surface.toA2UI()).toThrow(AgentUiError);
  });

  it('refuses a recipe with bad details, an invalid surface or an unreadable document', () => {
    expect(() => stack(badge('Ready')).toRecipe({ ...details, name: 'Ship It' })).toThrow('must be kebab-case');
    expect(() => stack(badge('A', 'x'), badge('B', 'x')).toRecipe(details)).toThrow(AgentUiError);
    expect(() => ui.recipes.load({ name: 'nope' })).toThrow(AgentUiError);
  });

  it('lists, searches and opens shipped recipes', () => {
    expect(ui.recipes.list().find(({ name }) => name === 'dashboard')?.variants).toContain('chat-summary');
    expect(ui.recipes.search('approve a release')[0]?.score).toBeGreaterThan(0);
    expect(ui.recipes.search('approve a release', 1)).toHaveLength(1);
    expect(ui.recipes.open('dashboard').id).toBe('dashboard');
    expect(ui.recipes.open('dashboard', 'chat-summary', 'mine').id).toBe('mine');
    expect(() => ui.recipes.open('ghost')).toThrow('No recipe named "ghost"');
    expect(() => ui.recipes.open('dashboard', 'ghost')).toThrow('It has: default, chat-summary.');
  });

  it('searches and reads catalog entries', () => {
    expect(ui.components.search('approve a destructive action').length).toBeGreaterThan(0);
    expect(ui.components.get('Badge')?.tagName).toBe('aui-badge');
    expect(ui.components.get('Ghost')).toBeUndefined();
  });
});
