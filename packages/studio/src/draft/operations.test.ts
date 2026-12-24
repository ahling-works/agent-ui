import { describe, expect, it } from 'vitest';
import { flattenComposition } from '@ahling_dev/agent-ui-core/recipes';
import { EMPTY_DRAFT, type RecipeDraft } from './draft.js';
import { applyOperations, parseOperations } from './operations.js';
import { outline } from './tree.js';

function edit(draft: RecipeDraft, ...operations: unknown[]): RecipeDraft {
  const parsed = parseOperations(operations);
  if (!parsed.ok) throw new Error(parsed.message);
  const result = applyOperations(draft, parsed.operations);
  if (!result.ok) throw new Error(result.message);
  return result.draft;
}

const insert = (component: string, extra: Record<string, unknown> = {}) =>
  ({ op: 'insert', parentId: 'root', node: { component, props: {} }, ...extra });

const three = edit(EMPTY_DRAFT, insert('Badge'), insert('Text'), insert('Card'));
const order = (draft: RecipeDraft) => draft.root.children?.map((node) => node.id);

describe('draft operations', () => {
  it('gives inserted elements unique, readable ids', () => {
    const draft = edit(EMPTY_DRAFT, insert('ApprovalCard'), insert('ApprovalCard'), insert('Badge', { node: { component: 'Badge', id: 'root' } }));
    expect(order(draft)).toEqual(['approval-card', 'approval-card-2', 'badge']);
  });

  it('moves within one parent to the place the caller pointed at', () => {
    expect(order(edit(three, { op: 'move', id: 'badge', parentId: 'root', index: 1 }))).toEqual(['text', 'badge', 'card']);
    expect(order(edit(three, { op: 'move', id: 'card', parentId: 'root', index: 0 }))).toEqual(['card', 'badge', 'text']);
  });

  it('keeps a slot when reordering, and drops it when the parent changes', () => {
    const slotted = edit(three, insert('Button', { slot: 'actions' }), { op: 'move', id: 'button', parentId: 'root', index: 0 });
    expect(slotted.root.children?.[0]).toMatchObject({ id: 'button', slot: 'actions' });
    const moved = edit(slotted, { op: 'move', id: 'button', parentId: 'card' });
    expect(moved.root.children?.at(-1)?.children?.[0]).not.toHaveProperty('slot');
  });

  it('refuses to move an element inside itself', () => {
    const nested = edit(three, { op: 'insert', parentId: 'card', node: { component: 'Stack' } });
    const parsed = parseOperations([{ op: 'move', id: 'card', parentId: 'stack' }]);
    expect(parsed.ok && applyOperations(nested, parsed.operations)).toMatchObject({ ok: false, message: expect.stringContaining('inside itself') });
  });

  it('keeps nothing when one change in a batch fails', () => {
    const parsed = parseOperations([insert('Badge'), { op: 'remove', id: 'missing' }]);
    const result = parsed.ok ? applyOperations(three, parsed.operations) : undefined;
    expect(result).toMatchObject({ ok: false, message: 'Change 2 (remove) failed: No element has the id "missing". Nothing was changed.' });
    expect(order(three)).toEqual(['badge', 'text', 'card']);
  });

  it('merges and unsets props', () => {
    const draft = edit(three, { op: 'set-props', id: 'badge', props: { label: 'A', tone: 'info' } }, { op: 'set-props', id: 'badge', props: { label: 'B' }, unset: ['tone'] });
    expect(draft.root.children?.[0]?.props).toEqual({ label: 'B' });
  });

  it('replaces the whole tree and keeps every id unique', () => {
    const draft = edit(three, { op: 'replace', id: 'root', node: { id: 'x', component: 'Grid', slot: 'actions', children: [
      { component: 'Badge', children: [{ component: 'Badge' }] }, { component: 'Badge' }, { id: 'root', component: 'Text' },
    ] } });
    const ids = flattenComposition(draft.root).map((node) => node.id);
    expect(ids).toEqual(['root', 'badge', 'badge-2', 'badge-3', 'text']);
    expect(draft.root).not.toHaveProperty('slot');
  });

  it('refuses a node nested deep enough to exhaust the stack', () => {
    let node: Record<string, unknown> = { component: 'Stack' };
    for (let level = 0; level < 50_000; level += 1) node = { component: 'Stack', children: [node] };
    expect(parseOperations([{ op: 'insert', parentId: 'root', node }])).toMatchObject({ ok: false });
  });

  it('refuses growth past the size limit', () => {
    const wide = { component: 'Stack', children: Array.from({ length: 400 }, () => ({ component: 'Text' })) };
    const parsed = parseOperations([{ op: 'insert', parentId: 'root', node: wide }, { op: 'insert', parentId: 'root', node: wide }]);
    expect(parsed.ok && applyOperations(EMPTY_DRAFT, parsed.operations)).toMatchObject({ ok: false, message: expect.stringContaining('at most 500') });
  });

  it('outlines a tree for a model to read', () => {
    expect(outline(edit(three, insert('Button', { slot: 'actions' })).root)).toBe(
      '- Stack #root\n  - Badge #badge\n  - Text #text\n  - Card #card\n  - Button #button [actions]',
    );
  });

  it('renames a part and refuses an id that is taken', () => {
    expect(order(edit(three, { op: 'rename', id: 'text', to: 'intro' }))).toEqual(['badge', 'intro', 'card']);
    expect(applyOperations(three, [{ op: 'rename', id: 'text', to: 'card' }])).toEqual({ ok: false, message: 'Another element already has the id "card". Nothing was changed.' });
    expect(applyOperations(three, [{ op: 'rename', id: 'root', to: 'top' }]).ok).toBe(false);
  });

  it('merges theme changes, and leaves nothing behind when the last one is taken back', () => {
    const themed = edit(EMPTY_DRAFT, { op: 'set-theme', base: 'dark', tokens: { '--aui-text': '#eeeeee' } }, { op: 'set-theme', tokens: { '--aui-density': '1.2' } });
    expect(themed.theme).toEqual({ base: 'dark', tokens: { '--aui-text': '#eeeeee', '--aui-density': '1.2' } });
    expect(edit(themed, { op: 'set-theme', replace: true, tokens: { '--aui-density': '1' } }).theme).toEqual({ tokens: { '--aui-density': '1' } });
    expect(edit(themed, { op: 'set-theme', base: null, tokens: { '--aui-text': null, '--aui-density': null } })).toEqual(EMPTY_DRAFT);
  });

  it.each(['red; color: blue', 'url(https://x.test/a)', 'URL("x")', 'rgb(0,0,0', '"open', 'a/*b', 'image-set("x" 1x)', '#fff}', '</style>', '\\75rl(x)', 'var(--host-image)', 'VAR( --host-image, red)', 'light-dark(var(--aui-text), var(--x))', ''])('refuses the token value %s', (value) => {
    expect(parseOperations([{ op: 'set-theme', tokens: { '--aui-text': value } }]).ok).toBe(false);
  });

  it('refuses a custom property that is not a design token', () => {
    expect(parseOperations([{ op: 'set-theme', tokens: { '--other': 'red' } }]).ok).toBe(false);
    expect(parseOperations([{ op: 'set-theme', tokens: { 'color': 'red' } }]).ok).toBe(false);
  });

  it('checks page details by the saved recipe’s rules', () => {
    expect(edit(EMPTY_DRAFT, { op: 'set-page', title: 'Approve', language: 'pt-BR' }, { op: 'set-page', title: '' }).page).toEqual({ language: 'pt-BR' });
    expect(applyOperations(EMPTY_DRAFT, [{ op: 'set-page', image: 'javascript:alert(1)' }])).toEqual({ ok: false, message: "The page's image must be an https address. Nothing was changed." });
    expect(applyOperations(EMPTY_DRAFT, [{ op: 'set-page', language: '"><script>' }]).ok).toBe(false);
  });
});

describe('oversized changes', () => {
  const setTheme = (count: number) => ({ op: 'set-theme', tokens: Object.fromEntries(Array.from({ length: count }, (_, index) => [`--aui-${index}`, 7])) });

  it('are refused before any schema reads them', () => {
    expect(parseOperations([{ op: 'set-props', id: 'root', props: { rows: Array(300_000).fill(0) } }]))
      .toEqual({ ok: false, message: 'The changes hold more than 100000 values.' });
    expect(parseOperations([setTheme(1_001)])).toEqual({ ok: false, message: 'A change may set at most 1000 tokens.' });
  });

  it('are refused for a list of children too long to hold, without reading the list', () => {
    const children = Object.assign(Array(501), { [Symbol.iterator]: () => { throw new Error('read the list'); } });
    expect(parseOperations([insert('Stack', { node: { component: 'Stack', children } })]))
      .toEqual({ ok: false, message: expect.stringMatching(/^A change may add at most 500 elements/) });
  });

  it('cannot add up to a recipe that is too large to save', () => {
    const rows = { rows: Array(60_000).fill(0) };
    const parsed = parseOperations([insert('Badge', { node: { component: 'Badge', props: rows } })]);
    if (!parsed.ok) throw new Error(parsed.message);
    const once = applyOperations(EMPTY_DRAFT, parsed.operations);
    if (!once.ok) throw new Error(once.message);
    expect(applyOperations(once.draft, parsed.operations)).toEqual({
      ok: false,
      message: 'A recipe holds at most 100000 values. Nothing was changed.',
    });
  });
});
