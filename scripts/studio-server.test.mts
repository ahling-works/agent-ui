import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { REPO_ROOT } from './package-config.mts';

// The built server, not its source: loading the source under Vitest would
// register every component twice, and the built one is what ships.
const { readCatalogSource } = await import(join(REPO_ROOT, 'packages/core/dist/mcp-server/index.js'));
const { createRecipeStore, createStudioMcpServer } = await import(join(REPO_ROOT, 'packages/studio/dist/server/index.js'));

type Result = { readonly isError?: boolean; readonly structuredContent?: any; readonly content?: { readonly text: string }[] };

const source = readCatalogSource();
let directory: string;
let project: string;
let server;

async function request(method: string, params: Record<string, unknown> = {}): Promise<any> {
  const response = await server.handle({ jsonrpc: '2.0', id: 1, method, params });
  if (response?.error) throw new Error(response.error.message);
  return response?.result;
}
const call = (name: string, args: Record<string, unknown> = {}): Promise<Result> => request('tools/call', { name, arguments: args });
const errorText = (result: Result) => (result.isError ? result.content![0]!.text : `unexpected success: ${JSON.stringify(result.structuredContent)}`);

function assertContains(text: string, part: string): void {
  assert.ok(text.includes(part), `expected ${JSON.stringify(text.slice(0, 300))} to contain ${JSON.stringify(part)}`);
}
function assertIncludes(items: readonly string[], wanted: readonly string[]): void {
  assert.deepEqual(wanted.filter((item) => !items.includes(item)), []);
}

const DETAILS = { op: 'set-details', name: 'ship-check', title: 'Ship check', summary: 'Is it ready?', category: 'custom', whenToUse: ['Use before a release.'] };
const TREE = { component: 'Stack', props: { state: 'ready' }, children: [{ component: 'Badge', props: { label: 'Ready', state: 'ready' } }] };

async function openAndSave(): Promise<{ draftId: string; revision: string }> {
  const { draftId } = (await call('open_recipe_builder', { root: TREE })).structuredContent;
  await call('edit_recipe_draft', { draftId, operations: [DETAILS], summary: 'Named it' });
  const saved = await call('save_recipe', { draftId });
  return { draftId, revision: saved.structuredContent.revision };
}

const scratch = mkdtempSync(join(tmpdir(), 'aui-studio-'));
let run = 0;
beforeEach(async () => {
  directory = join(scratch, `run-${run += 1}`);
  project = join(scratch, `project-${run}`);
  mkdirSync(project);
  server = await createStudioMcpServer({ projectDirectory: project, recipesDirectory: directory, source });
});
after(() => rmSync(scratch, { recursive: true, force: true }));

describe('studio server', () => {
  it('serves the catalog tools and its own on one connection', async () => {
    const names = (await request('tools/list')).tools.map((tool: { name: string }) => tool.name);
    assertIncludes(names, ['search_components', 'render_recipe', 'cookbook', 'open_recipe_builder', 'save_recipe']);
    assertIncludes((await request('prompts/list')).prompts.map((prompt: { name: string }) => prompt.name), ['cookbook', 'make-recipe']);
  });

  it('writes nothing until a recipe is saved, then lists it beside the shipped ones', async () => {
    const { draftId } = (await call('open_recipe_builder', { root: TREE })).structuredContent;
    assert.throws(() => readdirSync(directory));
    await call('edit_recipe_draft', { draftId, operations: [DETAILS], summary: 'Named it' });
    const saved = await call('save_recipe', { draftId });
    assert.partialDeepStrictEqual(saved.structuredContent, { name: 'ship-check', path: join(directory, 'ship-check.recipe.json') });
    assert.deepEqual(readdirSync(directory), ['ship-check.recipe.json']);

    const rendered = (await call('render_recipe', { name: 'ship-check', mode: 'html' })).structuredContent;
    assertContains(JSON.stringify(rendered), 'aui-badge');
    const hits = (await call('search_recipes', { intent: 'ship check before a release' })).structuredContent.hits;
    assert.equal(hits[0].name, 'ship-check');
    assertContains((await call('cookbook', { recipe: 'ship-check' })).structuredContent.guide, 'ui.Badge(');
  });

  it('shows the model what the person changed, and the person what the model changed', async () => {
    const { draftId, revision } = (await call('open_recipe_builder', { root: TREE })).structuredContent;
    const mine = (await call('sync_recipe_draft', { draftId, knownRevision: revision, operations: [{ op: 'set-props', id: 'badge', props: { label: 'Mine' } }] })).structuredContent;
    assert.partialDeepStrictEqual((await call('get_recipe_draft', { draftId })).structuredContent, { outline: '- Stack #root\n  - Badge #badge', lastChange: { by: 'person' } });
    assert.deepEqual((await call('sync_recipe_draft', { draftId, knownRevision: mine.revision })).structuredContent, { changed: false, revision: mine.revision });

    await call('edit_recipe_draft', { draftId, operations: [{ op: 'set-props', id: 'badge', props: { tone: 'success' } }], summary: 'Made it green' });
    const theirs = (await call('sync_recipe_draft', { draftId, knownRevision: mine.revision })).structuredContent;
    assert.partialDeepStrictEqual(theirs, { changed: true, lastChange: { by: 'agent', summary: 'Made it green', touched: ['badge'] } });
    assert.deepEqual(theirs.recipe.root.children[0].props, { label: 'Mine', state: 'ready', tone: 'success' });
  });

  it('answers an edit based on an old revision with the current draft', async () => {
    const { draftId, revision } = (await call('open_recipe_builder', { root: TREE })).structuredContent;
    await call('edit_recipe_draft', { draftId, operations: [{ op: 'set-props', id: 'badge', props: { label: 'Newer' } }], summary: 'Renamed' });
    const stale = (await call('sync_recipe_draft', { draftId, knownRevision: revision, operations: [{ op: 'remove', id: 'badge' }] })).structuredContent;
    assert.partialDeepStrictEqual(stale, { rejected: 'stale', revision: revision + 1 });
    assert.equal(stale.recipe.root.children.length, 1);
  });

  it('says what is missing or broken instead of saving it', async () => {
    const { draftId } = (await call('open_recipe_builder', { root: { component: 'Stack', props: { state: 'sideways' } } })).structuredContent;
    assert.equal(errorText(await call('save_recipe', { draftId })), 'Add a title, a name, a summary, when to use it before saving.');
    await call('edit_recipe_draft', { draftId, operations: [DETAILS], summary: 'Named it' });
    assert.match(errorText(await call('save_recipe', { draftId })), /^Fix this problem before saving: .*state/u);
    await call('edit_recipe_draft', { draftId, operations: [{ ...DETAILS, name: 'dashboard' }, { op: 'set-props', id: 'root', props: { state: 'ready' } }], summary: 'x' });
    assertContains(errorText(await call('save_recipe', { draftId })), 'ships with the kit');
    assert.throws(() => readdirSync(directory));
  });

  it('refuses to save over a recipe that changed on disk', async () => {
    const { draftId } = await openAndSave();
    const path = join(directory, 'ship-check.recipe.json');
    writeFileSync(path, readFileSync(path, 'utf8').replace('Ship check', 'Edited elsewhere'));
    assertContains(errorText(await call('save_recipe', { draftId })), 'changed since you opened it');
    assertContains(readFileSync(path, 'utf8'), 'Edited elsewhere');
  });

  it('refuses to overwrite a recipe with a new draft of the same name', async () => {
    await openAndSave();
    const { draftId } = (await call('open_recipe_builder', {})).structuredContent;
    await call('edit_recipe_draft', { draftId, operations: [DETAILS], summary: 'Same name' });
    assertContains(errorText(await call('save_recipe', { draftId })), 'already exists');
  });

  it('deletes only the revision it was shown', async () => {
    const { revision } = await openAndSave();
    assertContains(errorText(await call('delete_saved_recipe', { name: 'ship-check', revision: 'old' })), 'changed since');
    assert.deepEqual((await call('delete_saved_recipe', { name: 'ship-check', revision })).structuredContent, { name: 'ship-check', deleted: true });
    assert.deepEqual(readdirSync(directory), []);
  });

  it('opens a shipped recipe as an editable copy with its own name', async () => {
    const opened = (await call('open_recipe_builder', { recipe: 'dashboard', variant: 'chat-summary' })).structuredContent;
    assert.partialDeepStrictEqual(opened, { ready: true, issues: [], recipe: { name: 'my-dashboard' } });
    assertContains(errorText(await call('open_recipe_builder', { recipe: 'nope' })), 'There is no recipe called "nope"');
  });

  it('explains every shipped recipe in every language', async () => {
    const index = (await call('cookbook')).structuredContent.guide as string;
    for (const recipe of source.recipes!.recipes) {
      assertContains(index, `**${recipe.name}**`);
      for (const language of ['typescript', 'python', 'html', 'a2ui', 'effect']) {
        const result = await call('cookbook', { recipe: recipe.name, language });
        assert.ok(!result.isError, `${recipe.name} ${language}`);
      }
    }
  });
});

describe('recipe store', () => {
  it('never reads or writes outside its directory', () => {
    const store = createRecipeStore(directory);
    for (const name of ['../escape', 'a/b', '..', 'A', '']) assert.partialDeepStrictEqual(store.read(name), { ok: false, reason: 'not-found' });
  });

  it('reports an unreadable file and keeps the rest', async () => {
    await openAndSave();
    writeFileSync(join(directory, 'broken.recipe.json'), '{');
    writeFileSync(join(scratch, 'outside.json'), '{}');
    symlinkSync(join(scratch, 'outside.json'), join(directory, 'linked.recipe.json'));
    const { recipes, unreadable } = (await call('list_saved_recipes')).structuredContent;
    assert.deepEqual(recipes.map((recipe: { name: string }) => recipe.name), ['ship-check']);
    assert.deepEqual(unreadable, [
      { file: 'broken.recipe.json', message: 'broken.recipe.json is not valid JSON.' },
      { file: 'linked.recipe.json', message: 'linked.recipe.json is not a regular file.' },
    ]);
  });

  it('puts a recipe in the project as each kind of file', async () => {
    const { draftId } = await openAndSave();
    for (const [as, file, part] of [['page', 'ship-check.html', '<aui-badge'], ['typescript', 'ship-check.ts', 'ui.Badge('], ['python', 'ship_check.py', 'ui.Badge('], ['a2ui', 'ship-check.a2ui.json', '"createSurface"']] as const) {
      const { structuredContent } = await call('export_recipe', { draftId, as });
      assert.deepEqual(structuredContent, { written: true, file, path: join(project, file), change: 'created' });
      assertContains(readFileSync(join(project, file), 'utf8').replace(/^.*<body>/s, ''), part);
    }
    assert.equal((await call('export_recipe', { recipe: 'approval-checkpoint', as: 'page', file: 'pages/approval.html' })).structuredContent.path, join(project, 'pages/approval.html'));
  });

  it('keeps a file that is already there until told to replace it', async () => {
    const { draftId } = await openAndSave();
    writeFileSync(join(project, 'ship-check.ts'), 'mine');
    assert.equal((await call('export_recipe', { draftId, as: 'typescript' })).structuredContent.written, false);
    assert.equal(readFileSync(join(project, 'ship-check.ts'), 'utf8'), 'mine');
    assert.equal((await call('export_recipe', { draftId, as: 'typescript', replace: true })).structuredContent.change, 'replaced');
    assert.equal((await call('export_recipe', { draftId, as: 'typescript' })).structuredContent.change, 'unchanged');
  });

  it('exports only inside the project', async () => {
    const { draftId } = await openAndSave();
    symlinkSync(scratch, join(project, 'link'));
    for (const file of ['../out.ts', '/tmp/out.ts', 'C:\\out.ts', 'src/../../out.ts', '.git/hooks/out.ts', 'node_modules/x/out.ts', 'link/out.ts', 'link/new/out.ts', 'out.sh', '.ts', 'src//out.ts']) {
      assert.equal((await call('export_recipe', { draftId, as: 'typescript', file })).isError, true, file);
    }
    assert.deepEqual(readdirSync(project), ['link']);
    assert.ok(!readdirSync(scratch).includes('out.ts'));
  });

  it('writes recipe text into a page as text, never as code', async () => {
    const label = '</script><img src=x onerror=alert(1)>';
    const root = { component: 'Stack', props: { state: 'ready' }, children: [{ component: 'Badge', props: { label, state: 'ready' } }] };
    const { draftId } = (await call('open_recipe_builder', { root, title: '<b>Hi</b>' })).structuredContent;
    const { path } = (await call('export_recipe', { draftId, as: 'page', file: 'x.html' })).structuredContent;
    const page = readFileSync(path, 'utf8');
    assert.equal(page.match(/<\/script/gi)!.length, 1);
    assert.ok(!page.includes('<img src=x'));
    assertContains(page, '<title>&lt;b&gt;Hi&lt;/b&gt;</title>');
  });

  it('keeps a theme and page details through saving, opening and every export', async () => {
    const { draftId } = await openAndSave();
    const theme = { base: 'dark', tokens: { '--aui-color-primary': '#c026d3' } };
    const operations = [{ op: 'set-theme', ...theme }, { op: 'set-page', title: 'Ship "it" <now>', language: 'ar', direction: 'rtl', image: 'https://example.com/a.png' }];
    assert.equal((await call('edit_recipe_draft', { draftId, operations })).structuredContent.ready, true);
    await call('save_recipe', { draftId });
    const { recipe } = (await call('open_recipe_builder', { recipe: 'ship-check' })).structuredContent;
    assert.deepEqual(recipe.theme, theme);
    const written = async (as: string, file: string) => readFileSync((await call('export_recipe', { recipe: 'ship-check', as, file })).structuredContent.path, 'utf8');
    const page = await written('page', 'themed.html');
    for (const part of ['<html lang="ar" dir="rtl" data-theme="dark">', '<title>Ship &quot;it&quot; &lt;now&gt;</title>', '<meta property="og:image" content="https://example.com/a.png">', ':root { --aui-color-primary: #c026d3; }</style>']) assertContains(page, part);
    assertContains(await written('typescript', 'themed.ts'), 'export const theme = {');
    assertContains(await written('python', 'themed.py'), 'THEME = {');
    assert.deepEqual(JSON.parse(await written('a2ui', 'themed.a2ui.json'))[0].createSurface.theme, theme);
  });

  it('still lists a saved recipe that no longer fits the catalog, with what is wrong', async () => {
    await openAndSave();
    const file = join(directory, 'ship-check.recipe.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"Badge"', '"RetiredBadge"'));
    const { recipes } = (await call('list_saved_recipes')).structuredContent;
    assert.deepEqual(recipes.map(({ name, problems }) => [name, problems]), [['ship-check', 1]]);
  });
});
